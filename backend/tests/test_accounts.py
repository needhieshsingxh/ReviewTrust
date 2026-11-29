"""Account, history, and Google callback integration checks with a disposable MongoDB."""

import hashlib
import os
import unittest
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.auth import digest, now
from backend.main import app
from backend.tests.auth_support import ORIGIN, PASSWORD, register

MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
ORIGIN_HEADER = {"Origin": ORIGIN}
LEGACY = "1" * 64


@unittest.skipUnless(MONGO_URI, "Set REVIEWTRUST_TEST_MONGO_URI for real MongoDB integration tests.")
class AccountTests(unittest.TestCase):
    def setUp(self):
        name = "reviewtrust_test_" + uuid4().hex
        mongo = MongoClient(MONGO_URI, serverSelectionTimeoutMS=2000)
        self.addCleanup(mongo.close)
        self.addCleanup(mongo.drop_database, name)
        self.db = mongo[name]
        self.enterContext(patch.dict(os.environ, {
            "REVIEWTRUST_MONGO_URI": MONGO_URI, "REVIEWTRUST_MONGO_DB": name, "REVIEWTRUST_PUBLIC_ORIGIN": ORIGIN,
            "REVIEWTRUST_SESSION_HOURS": "168", "GOOGLE_OAUTH_CLIENT_ID": "", "GOOGLE_OAUTH_CLIENT_SECRET": "",
        }))
        self.client = self.enterContext(TestClient(app))

    def make(self, title, headers):
        result = self.client.post("/api/analyze/manual", headers=headers, json={
            "productName": title, "reviews": [{"review_text": "The clamp is sturdy when fully tightened.", "rating": 4}],
        })
        self.assertEqual(result.status_code, 201, result.text)
        return result.json()["id"]

    def test_password_validation_hash_secure_cookie_and_revocation(self):
        payload = {"name": "Researcher", "email": "researcher@example.com", "password": PASSWORD}
        self.assertEqual(self.client.post("/api/auth/register", json=payload).status_code, 403)
        self.assertEqual(self.client.post("/api/auth/register", headers=ORIGIN_HEADER,
                                         json={**payload, "password": "short"}).status_code, 422)
        self.assertEqual(self.client.post("/api/auth/register", headers=ORIGIN_HEADER,
                                         json={**payload, "email": "invalid"}).status_code, 422)
        secure = app.state.auth.__class__("https://example.org", 604800)
        with patch.object(app.state, "auth", secure):
            response = self.client.post("/api/auth/register", headers={"Origin": secure.origin}, json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        cookie = response.headers["set-cookie"]
        self.assertIn("__Host-reviewtrust_session=", cookie)
        self.assertIn("HttpOnly", cookie)
        self.assertIn("Secure", cookie)
        self.assertIn("SameSite=lax", cookie)
        self.assertIn("Max-Age=604800", cookie)
        self.assertEqual(response.headers["cache-control"], "private, no-store")
        stored = self.db.users.find_one({"_id": response.json()["user"]["id"]})
        self.assertTrue(stored["passwordHash"].startswith("$argon2id$"))
        self.assertNotIn("password", stored)
        self.assertNotIn(stored["passwordHash"], response.text)
        self.client.cookies.clear()

        login = {"email": payload["email"].upper(), "password": PASSWORD}
        response = self.client.post("/api/auth/login", headers=ORIGIN_HEADER, json=login)
        self.assertEqual(response.status_code, 200, response.text)
        first_token = self.client.cookies.get("reviewtrust_session")
        self.assertIsNotNone(self.db.sessions.find_one({"_id": digest(first_token)}))
        self.assertIsNone(self.db.sessions.find_one({"_id": first_token}))
        self.assertEqual(self.client.get("/api/auth/session").json()["user"]["method"], "password")
        tampered = ("0" if first_token[0] != "0" else "1") + first_token[1:]
        self.assertEqual(self.client.get("/api/analyses", headers={"Cookie": f"reviewtrust_session={tampered}"}).status_code, 401)

        second = self.client.post("/api/auth/login", headers=ORIGIN_HEADER, json=login)
        self.assertEqual(second.status_code, 200)
        second_token = self.client.cookies.get("reviewtrust_session")
        self.assertNotEqual(first_token, second_token)
        self.assertIsNone(self.db.sessions.find_one({"_id": digest(first_token)}))
        foreign_origin = {"Origin": "https://elsewhere.example"}
        self.assertEqual(self.client.post("/api/auth/logout", headers=foreign_origin).status_code, 403)
        self.assertEqual(self.client.delete("/api/analyses", headers=foreign_origin).status_code, 403)
        self.assertEqual(self.client.post("/api/auth/logout", headers=ORIGIN_HEADER).status_code, 204)
        self.assertIsNone(self.db.sessions.find_one({"_id": digest(second_token)}))
        self.assertEqual(self.client.get("/api/analyses", headers={"Cookie": f"reviewtrust_session={second_token}"}).status_code, 401)
        self.assertIsNone(self.client.get("/api/auth/session").json()["user"])

    def test_expiry_and_rate_limit(self):
        _, owner = register(self.client, "Owner")
        raw = owner["Cookie"].split("=", 1)[1]
        self.db.sessions.update_one({"_id": digest(raw)}, {"$set": {"expiresAt": now() - timedelta(seconds=1)}})
        self.assertEqual(self.client.get("/api/analyses", headers=owner).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/register", headers=ORIGIN_HEADER, json={
            "name": "Duplicate", "email": "owner@EXAMPLE.com", "password": PASSWORD,
        }).status_code, 409)
        with patch("backend.auth.now", return_value=now()):
            for attempt in range(11):
                response = self.client.post("/api/auth/login", headers=ORIGIN_HEADER,
                                            json={"email": "owner@example.com", "password": "incorrect"})
                self.assertEqual(response.status_code, 401 if attempt < 10 else 429)
        self.assertIn("Retry-After", response.headers)
        unknown = self.client.post("/api/auth/login", headers=ORIGIN_HEADER,
                                   json={"email": "unknown@example.com", "password": "incorrect"})
        self.assertEqual(unknown.json()["detail"], "Email or password is incorrect.")

    def test_account_isolation_history_search_filters_and_all_deletion_modes(self):
        user, owner = register(self.client, "Owner")
        _, other = register(self.client, "Other")
        first = self.make("Alpha desk clamp", owner)
        second = self.make("Beta stand", owner)
        third = self.make("Gamma mat", owner)
        foreign = self.make("Alpha private fixture", other)
        account_owner = "account:" + user["id"]
        self.assertEqual(self.db.analyses.find_one({"_id": first})["owner"], account_owner)
        self.db.analyses.update_one({"_id": third}, {"$set": {"marketplace": "Amazon", "productId": "B0USEDFROM"}})
        self.db.analyses.update_one({"_id": first}, {"$set": {"analysisDate": "2025-01-02T23:50:49.321Z"}})
        cases = [
            ({"search": "ALPHA", "start": "2025-01-02", "end": "2025-01-02"}, [first]),
            ({"marketplace": "Amazon", "search": "B0USEDFROM"}, [third]),
            ({"search": ".*"}, []),
        ]
        for filters, expected in cases:
            response = self.client.get("/api/analyses", headers=owner, params=filters)
            self.assertEqual([entry["id"] for entry in response.json()["entries"]], expected)
        self.assertEqual(self.client.get("/api/analyses", headers=owner,
                                         params={"start": "2025-10-01", "end": "2025-01-01"}).status_code, 422)
        self.assertEqual(self.client.get(f"/api/analyses/{foreign}", headers=owner).status_code, 404)
        self.assertEqual(self.client.get(f"/api/analyses/{foreign}/report/pdf", headers=owner).status_code, 404)
        self.assertEqual(self.client.get(f"/api/analyses/{foreign}/report/csv", headers=owner).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/analyses/{foreign}", headers=owner).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/analyses/{first}", headers=owner).json(), {"deleted": 1})
        self.assertIsNone(self.db.analyses.find_one({"_id": first}))
        self.assertEqual(self.client.post("/api/analyses/delete", headers=owner,
                                          json={"ids": [second, foreign, second]}).json(), {"deleted": 1})
        self.assertIsNone(self.db.analyses.find_one({"_id": second}))
        self.assertEqual(self.client.delete("/api/analyses", headers=owner).json(), {"deleted": 1})
        self.assertIsNone(self.db.analyses.find_one({"_id": third}))
        self.assertEqual(self.client.get("/api/analyses", headers=owner).json()["entries"], [])
        self.assertEqual(self.client.get(f"/api/analyses/{foreign}", headers=other).status_code, 200)

    def test_legacy_claim_is_explicit_exclusive_and_retryable(self):
        user, owner = register(self.client, "Owner")
        _, other = register(self.client, "Other")
        analysis_id = self.make("Legacy fixture", owner)
        self.db.analyses.update_one({"_id": analysis_id}, {"$set": {"owner": hashlib.sha256(LEGACY.encode()).hexdigest()}})
        claim = "/api/auth/claim-browser-history"
        path = f"/api/analyses/{analysis_id}"
        self.assertEqual(self.client.get(path, headers={"Authorization": f"Bearer {LEGACY}"}).status_code, 401)
        self.assertEqual(self.client.post(claim, headers=ORIGIN_HEADER, json={"token": LEGACY}).status_code, 401)
        self.assertEqual(self.client.post(claim, headers=other, json={"token": "2" * 64}).json(), {"imported": 0})
        self.assertEqual(self.client.get(path, headers=owner).status_code, 404)
        self.assertEqual(self.client.post(claim, headers=owner, json={"token": LEGACY}).json(), {"imported": 1})
        self.assertEqual(self.db.analyses.find_one({"_id": analysis_id})["owner"], "account:" + user["id"])
        self.assertEqual(self.client.post(claim, headers=owner, json={"token": LEGACY}).json(), {"imported": 0})
        self.assertEqual(self.client.post(claim, headers=other, json={"token": LEGACY}).status_code, 409)
        self.assertEqual(self.client.get(path, headers=other).status_code, 404)
        self.assertTrue(self.client.get(f"{path}/report/csv", headers=owner).content)

    def test_google_state_pkce_signed_claims_and_no_automatic_linking(self):
        _, owner = register(self.client, "Owner")
        start = "/api/auth/google/start"
        callback = "/api/auth/google/callback"
        self.assertEqual(self.client.post(start, headers=ORIGIN_HEADER).status_code, 503)
        settings = app.state.auth.__class__(ORIGIN, 604800, "test-client", "test-secret")
        signing_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

        def start_flow():
            response = self.client.post(start, headers=ORIGIN_HEADER)
            self.assertEqual(response.status_code, 200, response.text)
            params = {name: values[0] for name, values in parse_qs(urlsplit(response.json()["url"]).query).items()}
            self.assertEqual(params["code_challenge_method"], "S256")
            self.assertEqual(params["redirect_uri"], ORIGIN + "/api/reviewtrust/auth/google/callback")
            self.assertIn("HttpOnly", response.headers["set-cookie"])
            return params

        def complete(params, subject, email, *, audience="test-client"):
            instant = now()
            token = jwt.encode({
                "sub": subject, "aud": audience, "iss": "https://accounts.google.com", "iat": instant,
                "exp": instant + timedelta(minutes=5), "nonce": params["nonce"],
                "email_verified": True, "email": email, "name": "Google User",
            }, signing_key, algorithm="RS256")
            with patch("backend.google_login.httpx.Client") as transport, patch(
                "backend.google_login.GOOGLE_KEYS.get_signing_key_from_jwt",
                return_value=SimpleNamespace(key=signing_key.public_key()),
            ):
                upstream = transport.return_value.__enter__.return_value
                upstream.post.return_value = httpx.Response(
                    200, json={"id_token": token}, request=httpx.Request("POST", "https://oauth2.googleapis.com/token"),
                )
                response = self.client.get(callback, params={"state": params["state"], "code": "code"},
                                           follow_redirects=False)
                self.assertTrue(upstream.post.call_args.kwargs["data"]["code_verifier"])
            return response

        with patch.object(app.state, "auth", settings):
            params = start_flow()
            self.assertTrue(self.client.get(callback, params={"state": "f" * 64, "code": "code"},
                                            follow_redirects=False).headers["location"].endswith("google=failed"))
            params = start_flow()
            self.assertTrue(complete(params, "invalid", "fresh@example.com", audience="wrong").headers["location"].endswith("google=failed"))
            self.assertTrue(complete(start_flow(), "claimed", "owner@example.com").headers["location"].endswith("google=existing"))
            params = start_flow()
            outcome = complete(params, "fresh-google-subject", "fresh@example.com")
            self.assertEqual(outcome.headers["location"], ORIGIN + "/profile")
            self.assertEqual(self.client.get("/api/auth/session").json()["user"]["method"], "google")
            self.assertIsNone(self.db.users.find_one({"emailKey": "fresh@example.com"}).get("passwordHash"))
            self.assertEqual(self.client.get(callback, params={"state": params["state"], "code": "code"},
                                             follow_redirects=False).headers["location"], ORIGIN + "/login?google=failed")
            self.client.cookies.clear()
            self.assertEqual(self.client.get("/api/auth/session", headers=owner).json()["user"]["method"], "password")
