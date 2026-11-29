"""Google authorization-code sign-in. ReviewTrust issues the same opaque session as password login."""

import base64
import hashlib
import secrets
from datetime import timedelta
from urllib.parse import urlencode

import httpx
import jwt
from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pymongo.errors import DuplicateKeyError

from .auth import (TOKEN, clear_cookie, cookie_token, db_for, digest, email_key, new_user, now,
                   rate_limit, require_origin, set_cookie, start_session)

router = APIRouter(prefix="/api/auth/google")
GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
GOOGLE_KEYS = jwt.PyJWKClient("https://www.googleapis.com/oauth2/v3/certs", timeout=5)
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")
FLOW_SECONDS = 600


@router.post("/start", dependencies=[Depends(require_origin)])
def start(request: Request, response: Response):
    settings = request.app.state.auth
    if not settings.google_enabled:
        raise HTTPException(503, "Google sign-in is not configured.")
    rate_limit(request, "google-start", limit=40)
    flows = db_for(request).oauth_flows
    existing = cookie_token(request, "google")
    if existing:
        flows.delete_one({"_id": digest(existing)})
    state, nonce, verifier = (secrets.token_hex(32) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    flows.insert_one({"_id": digest(state), "nonce": nonce, "verifier": verifier,
                      "expiresAt": now() + timedelta(seconds=FLOW_SECONDS)})
    set_cookie(request, response, state, FLOW_SECONDS, kind="google")
    query = urlencode({
        "client_id": settings.google_client_id, "redirect_uri": settings.google_redirect_uri, "scope": "openid email profile",
        "response_type": "code", "state": state, "nonce": nonce, "code_challenge": challenge, "code_challenge_method": "S256",
    })
    return {"url": f"{GOOGLE_AUTHORIZE}?{query}"}


def exchange_code(settings, code, flow):
    with httpx.Client(timeout=8, follow_redirects=False, trust_env=False) as client:
        exchange = client.post(GOOGLE_TOKEN, data={
            "code": code, "client_id": settings.google_client_id, "client_secret": settings.google_client_secret,
            "redirect_uri": settings.google_redirect_uri, "grant_type": "authorization_code", "code_verifier": flow["verifier"],
        })
        exchange.raise_for_status()
    payload = exchange.json()
    token = payload.get("id_token") if isinstance(payload, dict) else None
    if not isinstance(token, str) or len(token) > 16_000:
        raise ValueError("Invalid ID token")
    key = GOOGLE_KEYS.get_signing_key_from_jwt(token)
    claims = jwt.decode(token, key.key, algorithms=["RS256"], audience=settings.google_client_id,
                        issuer=GOOGLE_ISSUERS, options={"require": ["exp", "iat", "sub", "iss", "aud", "nonce"]})
    if (claims["nonce"] != flow["nonce"] or claims.get("email_verified") is not True
            or claims.get("azp", settings.google_client_id) != settings.google_client_id
            or not isinstance(claims.get("email"), str) or not 1 <= len(claims["sub"]) <= 255):
        raise ValueError("Invalid Google identity")
    email = validate_email(claims["email"], check_deliverability=False).normalized
    name = claims.get("name")
    name = name.strip()[:80] if isinstance(name, str) and name.strip().isprintable() else email
    return claims["sub"], email, name


def google_user(db, subject, email, name):
    user = db.users.find_one({"googleSub": subject})
    if user:
        return user
    if db.users.find_one({"emailKey": email_key(email)}, {"_id": 1}):
        return None
    user = new_user(email, name, googleSub=subject)
    try:
        db.users.insert_one(user)
    except DuplicateKeyError:
        return db.users.find_one({"googleSub": subject})
    return user


@router.get("/callback")
def callback(request: Request, state: str = "", code: str = "", error: str = ""):
    settings = request.app.state.auth

    def redirect(path):
        response = RedirectResponse(settings.origin + path, status_code=303, headers={"Referrer-Policy": "no-referrer"})
        clear_cookie(request, response, kind="google")
        return response

    if not settings.google_enabled:
        return redirect("/login?google=unavailable")
    rate_limit(request, "google-callback", limit=80)
    cookie = cookie_token(request, "google")
    if not TOKEN.fullmatch(state) or not cookie or not secrets.compare_digest(state, cookie):
        return redirect("/login?google=failed")
    db = db_for(request)
    flow = db.oauth_flows.find_one_and_delete({"_id": digest(state), "expiresAt": {"$gt": now()}})
    if not flow or error or not 1 <= len(code) <= 2048:
        return redirect("/login?google=failed")
    try:
        subject, email, name = exchange_code(settings, code, flow)
    except (httpx.HTTPError, jwt.PyJWTError, ValueError, UnicodeError, EmailNotValidError):
        return redirect("/login?google=failed")
    user = google_user(db, subject, email, name)
    if user is None:
        return redirect("/login?google=existing")
    response = redirect("/profile")
    start_session(request, response, user)
    return response
