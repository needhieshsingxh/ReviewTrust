"""Account identity, opaque sessions and the proof-of-possession legacy claim."""

import hashlib
import ipaddress
import os
import re
import secrets
import base64
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Annotated
from urllib.parse import urlsplit
from uuid import uuid4

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

router = APIRouter(prefix="/api/auth")
TOKEN = re.compile(r"[a-f0-9]{64}")
EXTENSION_ID = "jnidcblgjlgpekhpjgeljhfnifikjagd"
EXTENSION_ID_PATTERN = re.compile(r"^[a-p]{32}$")
ACCOUNT_PREFIX = "account:"
PASSWORDS = PasswordHasher(time_cost=3, memory_cost=32768, parallelism=1)
# A fixed decoy makes unknown-account and wrong-password logins use the same Argon2 cost.
DECOY = PASSWORDS.hash(secrets.token_hex(32))
WINDOW_SECONDS = 10 * 60


@dataclass(frozen=True)
class Settings:
    origin: str
    session_seconds: int
    google_client_id: str = ""
    google_client_secret: str = field(default="", repr=False)
    trusted_proxies: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...] = ()
    client_ip_header: str = "x-forwarded-for"
    extension_id: str = EXTENSION_ID

    @classmethod
    def from_env(cls):
        origin = os.environ.get("REVIEWTRUST_PUBLIC_ORIGIN", "http://127.0.0.1:3000").rstrip("/")
        url = urlsplit(origin)
        if (url.scheme not in {"http", "https"} or not url.hostname or url.username is not None
                or url.password is not None or url.path or url.query or url.fragment
                or (url.scheme == "http" and url.hostname not in {"127.0.0.1", "localhost", "::1"})):
            raise ValueError("Set REVIEWTRUST_PUBLIC_ORIGIN to the public HTTPS origin or loopback HTTP origin.")
        lifetime = int(os.environ.get("REVIEWTRUST_SESSION_HOURS", "168"))
        if not 1 <= lifetime <= 720:
            raise ValueError("REVIEWTRUST_SESSION_HOURS must be between 1 and 720.")
        extension_id = os.environ.get("REVIEWTRUST_EXTENSION_ID", EXTENSION_ID).strip().lower()
        if not EXTENSION_ID_PATTERN.fullmatch(extension_id):
            raise ValueError("REVIEWTRUST_EXTENSION_ID must be a 32-character Chromium extension ID.")
        proxies = []
        for entry in os.environ.get("REVIEWTRUST_TRUSTED_PROXIES", "").split(","):
            if text := entry.strip():
                proxies.append(ipaddress.ip_network(text, strict=False))
        header = os.environ.get("REVIEWTRUST_CLIENT_IP_HEADER", "x-forwarded-for").strip().lower() or "x-forwarded-for"
        if header not in {"x-forwarded-for", "x-real-ip"}:
            raise ValueError("REVIEWTRUST_CLIENT_IP_HEADER must be x-forwarded-for or x-real-ip.")
        return cls(
            origin, lifetime * 3600, os.environ.get("GOOGLE_OAUTH_CLIENT_ID", "").strip(),
            os.environ.get("GOOGLE_OAUTH_CLIENT_SECRET", "").strip(), tuple(proxies), header, extension_id,
        )

    @property
    def secure(self):
        return self.origin.startswith("https://")

    @property
    def google_enabled(self):
        return bool(self.google_client_id and self.google_client_secret)

    def cookie_name(self, kind="session"):
        return ("__Host-" if self.secure else "") + f"reviewtrust_{kind}"

    @property
    def google_redirect_uri(self):
        return self.origin + "/api/reviewtrust/auth/google/callback"

    @property
    def extension_origin(self):
        return "chrome-extension://" + self.extension_id

    @property
    def extension_redirect_uri(self):
        return f"https://{self.extension_id}.chromiumapp.org/"


def now():
    return datetime.now(timezone.utc)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def db_for(request):
    state = request.app.state
    db = state.collection.database
    if not state.auth_ready:
        initialize_indexes(db)
        state.auth_ready = True
    return db


def initialize_indexes(db):
    db.users.create_index("emailKey", unique=True)
    db.users.create_index("googleSub", unique=True, sparse=True)
    for collection in (
        db.sessions, db.auth_limits, db.oauth_flows, db.extension_codes, db.extension_sessions,
        db.extension_requests,
    ):
        collection.create_index("expiresAt", expireAfterSeconds=0)


def require_origin(request: Request):
    if request.headers.get("origin") != request.app.state.auth.origin:
        raise HTTPException(403, "Open ReviewTrust at its configured address before submitting this request.")


def require_extension_origin(request: Request):
    origin = request.headers.get("origin")
    if origin == request.app.state.auth.extension_origin:
        return
    if origin is None and request.method in {"GET", "HEAD"}:
        return
    raise HTTPException(403, "This request must come from the installed ReviewTrust extension.")


def _parse_ip(raw):
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    if not text:
        return None
    try:
        return ipaddress.ip_address(text)
    except ValueError:
        return None


def _is_trusted_proxy(address, networks):
    return any(address in network for network in networks)


def client_peer(request):
    """Return the client peer address, honoring forwarding headers only from trusted proxies."""
    direct = request.client.host if request.client else "unknown"
    settings = getattr(request.app.state, "auth", None)
    trusted = getattr(settings, "trusted_proxies", ()) if settings else ()
    if not trusted:
        return direct, False
    direct_ip = _parse_ip(direct)
    if direct_ip is None or not _is_trusted_proxy(direct_ip, trusted):
        return direct, False
    header = getattr(settings, "client_ip_header", "x-forwarded-for")
    if header == "x-real-ip":
        candidate = _parse_ip(request.headers.get("x-real-ip", ""))
        if candidate is not None and not _is_trusted_proxy(candidate, trusted):
            return str(candidate), True
        return direct, False
    forwarded = request.headers.get("x-forwarded-for", "")
    if not forwarded:
        return direct, False
    parts = [part.strip() for part in forwarded.split(",") if part.strip()]
    for part in reversed(parts):
        candidate = _parse_ip(part)
        if candidate is None:
            return direct, False
        if not _is_trusted_proxy(candidate, trusted):
            return str(candidate), True
    return direct, False


def rate_limit(request, action, *, email=None, limit=60, account_limit=10, per_account_only=False):
    instant = now()
    slot = int(instant.timestamp()) // WINDOW_SECONDS
    until = datetime.fromtimestamp((slot + 1) * WINDOW_SECONDS, timezone.utc)
    peer, _ = client_peer(request)
    keys = []
    if not per_account_only or email is None:
        keys.append(("peer", peer, limit))
    if email is not None:
        keys.append(("email", email, account_limit))
    for dimension, value, allowance in keys:
        query = {"_id": f"{action}:{dimension}:{slot}:{digest(value)}"}
        update = {"$inc": {"attempts": 1}, "$setOnInsert": {"expiresAt": until}}
        try:
            record = db_for(request).auth_limits.find_one_and_update(
                query, update, upsert=True, return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            record = db_for(request).auth_limits.find_one_and_update(query, update, return_document=ReturnDocument.AFTER)
        if record["attempts"] > allowance:
            raise HTTPException(429, "Too many attempts. Wait before trying again.",
                                headers={"Retry-After": str(max(1, int((until - instant).total_seconds())))})


def cookie_token(request, kind="session"):
    token = request.cookies.get(request.app.state.auth.cookie_name(kind), "")
    return token if TOKEN.fullmatch(token) else None


def set_cookie(request, response, token, lifetime, *, kind="session"):
    settings = request.app.state.auth
    response.set_cookie(settings.cookie_name(kind), token, max_age=lifetime, path="/",
                        httponly=True, secure=settings.secure, samesite="lax")


def clear_cookie(request, response, kind="session"):
    set_cookie(request, response, "", 0, kind=kind)


def account(request):
    token = cookie_token(request)
    if token is None:
        return None
    db = db_for(request)
    session = db.sessions.find_one({"_id": digest(token), "expiresAt": {"$gt": now()}}, {"userId": 1})
    return db.users.find_one({"_id": session["userId"]}) if session else None


def extension_account(request: Request, required_scope: str | None = None):
    require_extension_origin(request)
    authorization = request.headers.get("authorization", "")
    scheme, _, raw_token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not TOKEN.fullmatch(raw_token):
        raise HTTPException(401, "Sign in to ReviewTrust in the extension.")
    db = db_for(request)
    session = db.extension_sessions.find_one(
        {"_id": digest(raw_token), "expiresAt": {"$gt": now()}},
        {"userId": 1, "scopes": 1},
    )
    if session is None:
        raise HTTPException(401, "The extension session expired. Sign in again.")
    if required_scope and required_scope not in session.get("scopes", []):
        raise HTTPException(403, "The extension session does not allow this action.")
    user = db.users.find_one({"_id": session["userId"]})
    if user is None:
        raise HTTPException(401, "The ReviewTrust account is no longer available.")
    return user


def extension_origin_from_env():
    extension_id = os.environ.get("REVIEWTRUST_EXTENSION_ID", EXTENSION_ID).strip().lower()
    if not EXTENSION_ID_PATTERN.fullmatch(extension_id):
        raise ValueError("REVIEWTRUST_EXTENSION_ID must be a 32-character Chromium extension ID.")
    return "chrome-extension://" + extension_id


def require_account(request: Request):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        require_origin(request)
    user = account(request)
    if user is None:
        raise HTTPException(401, "Sign in to use private ReviewTrust analyses.")
    return user


def account_owner(user):
    return ACCOUNT_PREFIX + user["_id"]


def owner_key(user: Annotated[dict, Depends(require_account)]):
    return account_owner(user)


Owner = Annotated[str, Depends(owner_key)]


def public_user(user):
    return {"id": user["_id"], "name": user["name"], "email": user["email"],
            "method": "google" if "googleSub" in user else "password", "createdAt": user["createdAt"]}


def start_session(request, response, user):
    sessions = db_for(request).sessions
    previous = cookie_token(request)
    if previous:
        sessions.delete_one({"_id": digest(previous)})
    token = secrets.token_hex(32)
    lifetime = request.app.state.auth.session_seconds
    sessions.insert_one({"_id": digest(token), "userId": user["_id"], "expiresAt": now() + timedelta(seconds=lifetime)})
    set_cookie(request, response, token, lifetime)


def email_key(email):
    return str(email).casefold()


def new_user(email, name, **identity):
    return {"_id": uuid4().hex, "email": str(email), "emailKey": email_key(email),
            "name": name, "createdAt": now().isoformat(), **identity}


class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class RegistrationInput(LoginInput):
    name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=12, max_length=256)


class LegacyInput(BaseModel):
    token: str = Field(pattern=r"^[a-f0-9]{64}$", min_length=64, max_length=64)


class ExtensionCodeInput(BaseModel):
    code_challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$", min_length=43, max_length=43)
    redirect_uri: str = Field(min_length=1, max_length=256)


class ExtensionTokenInput(BaseModel):
    code: str = Field(pattern=r"^[a-f0-9]{64}$", min_length=64, max_length=64)
    code_verifier: str = Field(pattern=r"^[A-Za-z0-9._~-]{43,128}$", min_length=43, max_length=128)
    redirect_uri: str = Field(min_length=1, max_length=256)


@router.get("/session")
def session(request: Request):
    user = account(request)
    return {"user": public_user(user) if user else None, "googleEnabled": request.app.state.auth.google_enabled}


@router.post("/register", status_code=201, dependencies=[Depends(require_origin)])
def register(request: Request, response: Response, body: RegistrationInput):
    key = email_key(body.email)
    rate_limit(request, "register", email=key, limit=20, account_limit=5)
    name = body.name.strip()
    if not name or not name.isprintable():
        raise HTTPException(422, "Enter a display name without control characters.")
    db = db_for(request)
    user = new_user(body.email, name, passwordHash=PASSWORDS.hash(body.password))
    try:
        db.users.insert_one(user)
    except DuplicateKeyError as error:
        raise HTTPException(409, "This email is already registered. Sign in with your original method.") from error
    start_session(request, response, user)
    return {"user": public_user(user)}


@router.post("/login", dependencies=[Depends(require_origin)])
def login(request: Request, response: Response, body: LoginInput):
    key = email_key(body.email)
    rate_limit(request, "login", email=key)
    db = db_for(request)
    user = db.users.find_one({"emailKey": key})
    password_hash = user.get("passwordHash") if user else None
    try:
        matches = PASSWORDS.verify(password_hash or DECOY, body.password)
    except (VerificationError, InvalidHashError):
        matches = False
    if not password_hash or not matches:
        raise HTTPException(401, "Email or password is incorrect.")
    if PASSWORDS.check_needs_rehash(password_hash):
        db.users.update_one({"_id": user["_id"], "passwordHash": password_hash},
                            {"$set": {"passwordHash": PASSWORDS.hash(body.password)}})
    start_session(request, response, user)
    return {"user": public_user(user)}


@router.post("/logout", status_code=204, dependencies=[Depends(require_origin)])
def logout(request: Request):
    token = cookie_token(request)
    if token:
        db_for(request).sessions.delete_one({"_id": digest(token)})
    response = Response(status_code=204)
    clear_cookie(request, response)
    return response


@router.post("/extension/code", status_code=201, dependencies=[Depends(require_origin)])
def create_extension_code(request: Request, body: ExtensionCodeInput, owner: Owner):
    settings = request.app.state.auth
    if body.redirect_uri != settings.extension_redirect_uri:
        raise HTTPException(400, "The extension authorization redirect is invalid.")
    rate_limit(request, "extension-code", email=owner, limit=30, account_limit=10, per_account_only=True)
    code = secrets.token_hex(32)
    db_for(request).extension_codes.insert_one({
        "_id": digest(code), "userId": owner.removeprefix(ACCOUNT_PREFIX),
        "codeChallenge": body.code_challenge, "redirectUri": body.redirect_uri,
        "expiresAt": now() + timedelta(minutes=2),
    })
    return {"code": code, "expiresIn": 120}


@router.post("/extension/token")
def exchange_extension_code(request: Request, body: ExtensionTokenInput):
    require_extension_origin(request)
    if body.redirect_uri != request.app.state.auth.extension_redirect_uri:
        raise HTTPException(400, "The extension authorization redirect is invalid.")
    challenge = base64.urlsafe_b64encode(hashlib.sha256(body.code_verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    db = db_for(request)
    authorization = db.extension_codes.find_one_and_delete({
        "_id": digest(body.code), "codeChallenge": challenge,
        "redirectUri": body.redirect_uri, "expiresAt": {"$gt": now()},
    })
    if authorization is None:
        raise HTTPException(401, "The extension authorization code is invalid, expired or already used.")
    token = secrets.token_hex(32)
    lifetime = 8 * 60 * 60
    db.extension_sessions.insert_one({
        "_id": digest(token), "userId": authorization["userId"],
        "scopes": ["marketplace:read", "marketplace:analyze"],
        "expiresAt": now() + timedelta(seconds=lifetime),
    })
    return {
        "access_token": token, "token_type": "Bearer", "expires_in": lifetime,
        "scope": "marketplace:read marketplace:analyze",
    }


@router.post("/extension/revoke", status_code=204)
def revoke_extension_session(request: Request):
    require_extension_origin(request)
    scheme, _, raw_token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not TOKEN.fullmatch(raw_token):
        raise HTTPException(401, "The extension session is invalid.")
    db_for(request).extension_sessions.delete_one({"_id": digest(raw_token)})
    return Response(status_code=204)


@router.post("/claim-browser-history")
def claim_legacy(request: Request, body: LegacyInput, owner: Owner):
    rate_limit(request, "claim", email=owner, limit=60, account_limit=10, per_account_only=True)
    db = db_for(request)
    legacy = digest(body.token)
    claim = db.legacy_claims.find_one({"_id": legacy})
    if claim is None:
        if not db.analyses.find_one({"owner": legacy}, {"_id": 1}):
            return {"imported": 0}
        try:
            db.legacy_claims.insert_one({"_id": legacy, "owner": owner, "claimedAt": now()})
            claim = {"owner": owner}
        except DuplicateKeyError:
            claim = db.legacy_claims.find_one({"_id": legacy})
    if claim["owner"] != owner:
        raise HTTPException(409, "This browser history was already claimed.")
    # The unique claim lets its owner retry after an interrupted multi-record migration.
    changed = db.analyses.update_many({"owner": legacy}, {"$set": {"owner": owner}})
    return {"imported": changed.modified_count}
