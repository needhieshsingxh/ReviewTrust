"""Account, history, and Google callback integration checks with a disposable MongoDB."""

import hashlib
import base64
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from threading import Event
from time import time
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from pymongo import MongoClient

from backend.auth import Settings, digest, now
from backend.google_login import google_return_path
from backend.main import app
from backend.tests.auth_support import ORIGIN, PASSWORD, ensure_test_bundle, register

MONGO_URI = os.environ.get("REVIEWTRUST_TEST_MONGO_URI")
ORIGIN_HEADER = {"Origin": ORIGIN}
LEGACY = "1" * 64


class GoogleReturnPathTests(unittest.TestCase):
    def test_extension_authorization_return_is_validated_and_same_origin(self):
        settings = Settings(ORIGIN, 604800)
        next_path = (
            "/extension/authorize?code_challenge=" + "a" * 43 + "&state=" + "b" * 43
            + "&redirect_uri=" + settings.extension_redirect_uri.replace(":", "%3A").replace("/", "%2F")
        )
        self.assertEqual(google_return_path(next_path, settings), next_path)
        self.assertEqual(google_return_path("https://attacker.invalid/extension/authorize", settings), "/profile")
        self.assertEqual(
            google_return_path("/extension/authorize?state=bad&redirect_uri=https%3A%2F%2Fattacker.invalid", settings),
            "/profile",
        )


class ExtensionCorsTests(unittest.TestCase):
    def test_extension_preflight_allows_only_the_configured_origin_and_headers(self):
        client = TestClient(app)
        allowed_origin = "chrome-extension://jnidcblgjlgpekhpjgeljhfnifikjagd"
        response = client.options(
            "/api/auth/extension/token",
            headers={
                "Origin": allowed_origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers.get("access-control-allow-origin"), allowed_origin)
        self.assertIn("POST", response.headers.get("access-control-allow-methods", ""))
        allowed_headers = response.headers.get("access-control-allow-headers", "").lower()
        self.assertIn("authorization", allowed_headers)
        self.assertIn("content-type", allowed_headers)

        rejected = client.options(
            "/api/auth/extension/token",
            headers={
                "Origin": "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertNotEqual(rejected.headers.get("access-control-allow-origin"), "*")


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
            "REVIEWTRUST_EXTENSION_ID": "jnidcblgjlgpekhpjgeljhfnifikjagd",
        }))
        self.client = self.enterContext(TestClient(app))
        self.enterContext(ensure_test_bundle(app))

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

    def test_extension_pkce_scopes_owner_isolation_revocation_and_idempotency(self):
        user, website = register(self.client, "ExtensionOwner")
        _, other_website = register(self.client, "ExtensionOther")
        own_analysis = self.make("Extension-owned product", website)
        other_analysis = self.make("Other account product", other_website)
        self.db.analyses.update_one({"_id": own_analysis}, {"$set": {"analysisSource": "browser_extension"}})

        extension_origin = app.state.auth.extension_origin
        redirect_uri = app.state.auth.extension_redirect_uri
        verifier = "v" * 43
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        code_response = self.client.post(
            "/api/auth/extension/code", headers=website,
            json={"code_challenge": challenge, "redirect_uri": redirect_uri},
        )
        self.assertEqual(code_response.status_code, 201, code_response.text)
        code = code_response.json()["code"]

        missing_origin = self.client.post(
            "/api/auth/extension/token",
            json={"code": code, "code_verifier": verifier, "redirect_uri": redirect_uri},
        )
        self.assertEqual(missing_origin.status_code, 403)
        wrong_origin = self.client.post(
            "/api/auth/extension/token",
            headers={"Origin": "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
            json={"code": code, "code_verifier": verifier, "redirect_uri": redirect_uri},
        )
        self.assertEqual(wrong_origin.status_code, 403)
        extension_headers = {"Origin": extension_origin}
        wrong_verifier = self.client.post(
            "/api/auth/extension/token", headers=extension_headers,
            json={"code": code, "code_verifier": "x" * 43, "redirect_uri": redirect_uri},
        )
        self.assertEqual(wrong_verifier.status_code, 401)
        exchanged = self.client.post(
            "/api/auth/extension/token", headers=extension_headers,
            json={"code": code, "code_verifier": verifier, "redirect_uri": redirect_uri},
        )
        self.assertEqual(exchanged.status_code, 200, exchanged.text)
        token = exchanged.json()["access_token"]
        session_headers = {**extension_headers, "Authorization": f"Bearer {token}"}
        self.assertEqual(exchanged.json()["expires_in"], 8 * 60 * 60)
        self.assertEqual(exchanged.json()["scope"], "marketplace:read marketplace:analyze")
        stored_session = self.db.extension_sessions.find_one({"_id": digest(token)})
        self.assertIsNotNone(stored_session)
        expires_at = stored_session["expiresAt"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        self.assertLessEqual(expires_at, now() + timedelta(hours=8))
        self.assertGreater(expires_at, now())
        self.assertEqual(self.client.post(
            "/api/auth/extension/token", headers=extension_headers,
            json={"code": code, "code_verifier": verifier, "redirect_uri": redirect_uri},
        ).status_code, 401)
        self.assertEqual(
            self.client.get("/api/extension/session", headers={"Authorization": f"Bearer {token}"}).json()["user"]["id"],
            user["id"],
        )
        self.assertEqual(
            self.client.get(
                "/api/extension/session",
                headers={"Authorization": f"Bearer {token}",
                         "Origin": "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/extension/session", headers=session_headers).json()["user"]["id"], user["id"])
        extension_analysis_response = self.client.get(
            f"/api/extension/analyses/{own_analysis}", headers=session_headers,
        )
        self.assertEqual(extension_analysis_response.status_code, 200, extension_analysis_response.text)
        extension_analysis = extension_analysis_response.json()
        self.assertEqual(extension_analysis["analysisSource"], "browser_extension")
        self.assertNotIn("analyzedReviews", extension_analysis)
        self.assertNotIn("unassessedReviews", extension_analysis)
        history = self.client.get("/api/analyses", headers=website).json()["entries"]
        history_entry = next(item for item in history if item["id"] == own_analysis)
        self.assertEqual(history_entry["analysisSource"], "browser_extension")
        self.assertEqual(self.client.get(f"/api/analyses/{own_analysis}", headers=website).status_code, 200)
        self.assertEqual(self.client.get(
            f"/api/extension/analyses/{other_analysis}", headers=session_headers,
        ).status_code, 404)

        request_id = "f" * 32
        job_id = "e" * 32
        owner_id = "account:" + user["id"]
        self.db.marketplace_jobs.insert_one({
            "_id": job_id, "owner": owner_id, "stage": "running", "active": True,
            "deadline": time() + 600, "marketplace": "Amazon", "provider": "Apify",
            "productId": "B08N5WRWNW", "reviewLimit": 5, "providerRunId": "private-provider-run",
        })
        self.db.extension_requests.insert_one({
            "_id": digest(f"{owner_id}:{request_id}"), "owner": owner_id,
            "requestId": request_id, "productKey": "amazon.in:B08N5WRWNW", "jobId": job_id,
        })
        status = self.client.get(f"/api/extension/requests/{request_id}", headers=session_headers)
        self.assertEqual(status.status_code, 200, status.text)
        self.assertEqual(status.json()["stage"], "running")
        self.assertNotIn("providerRunId", status.json())

        with patch("backend.main.configured_live_source", side_effect=AssertionError("provider selection should not run")):
            replay = self.client.post(
                "/api/analyze/url/live",
                headers={**session_headers, "X-ReviewTrust-Request-ID": request_id},
                data={"url": "https://www.amazon.in/dp/B08N5WRWNW"},
            )
        self.assertEqual(replay.status_code, 202, replay.text)
        self.assertEqual(replay.json()["id"], job_id)
        other_token = self.client.post(
            "/api/auth/extension/code",
            headers=other_website,
            json={"code_challenge": challenge, "redirect_uri": redirect_uri},
        )
        self.assertEqual(other_token.status_code, 201, other_token.text)
        other_code = other_token.json()["code"]
        other_exchange = self.client.post(
            "/api/auth/extension/token", headers=extension_headers,
            json={"code": other_code, "code_verifier": verifier, "redirect_uri": redirect_uri},
        )
        self.assertEqual(other_exchange.status_code, 200, other_exchange.text)
        other_headers = {**extension_headers, "Authorization": f"Bearer {other_exchange.json()['access_token']}"}
        self.assertEqual(self.client.get(
            f"/api/extension/requests/{request_id}", headers=other_headers,
        ).status_code, 404)

        self.db.extension_sessions.update_one(
            {"_id": digest(token)}, {"$set": {"expiresAt": now() - timedelta(seconds=1)}},
        )
        self.assertEqual(
            self.client.post(
                "/api/auth/extension/revoke",
                headers={"Authorization": f"Bearer {token}"},
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/extension/session", headers=session_headers).status_code, 401)
        revoked = self.client.post("/api/auth/extension/revoke", headers=session_headers)
        self.assertEqual(revoked.status_code, 204)
        self.assertIsNone(self.db.extension_sessions.find_one({"_id": digest(token)}))
        self.assertEqual(self.client.get("/api/extension/session", headers=session_headers).status_code, 401)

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

        def start_flow(next_path=None):
            options = {"params": {"next": next_path}} if next_path else {}
            response = self.client.post(start, headers=ORIGIN_HEADER, **options)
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
            return_path = (
                "/extension/authorize?code_challenge=" + "a" * 43 + "&state=" + "b" * 43
                + "&redirect_uri=" + settings.extension_redirect_uri.replace(":", "%3A").replace("/", "%2F")
            )
            params = start_flow(return_path)
            outcome = complete(params, "fresh-google-subject", "fresh@example.com")
            self.assertEqual(outcome.headers["location"], ORIGIN + return_path)
            self.assertEqual(self.client.get("/api/auth/session").json()["user"]["method"], "google")
            self.assertIsNone(self.db.users.find_one({"emailKey": "fresh@example.com"}).get("passwordHash"))
            self.assertEqual(self.client.get(callback, params={"state": params["state"], "code": "code"},
                                             follow_redirects=False).headers["location"], ORIGIN + "/login?google=failed")
            self.client.cookies.clear()
            self.assertEqual(self.client.get("/api/auth/session", headers=owner).json()["user"]["method"], "password")

    def test_reverse_proxy_rate_limiting_isolates_users_and_ignores_spoofed_headers(self):
        _, owner_a = register(self.client, "ProxyUserA")
        _, owner_b = register(self.client, "ProxyUserB")
        sample = {"reviews": [{"review_text": "The clamp works properly on my desk.", "rating": 4}]}

        with patch("backend.auth.now", return_value=now()):
            # Authenticated limits are scoped per owner so one user behind Next.js cannot exhaust another.
            for attempt in range(16):
                response = self.client.post("/api/analyze/manual", headers=owner_a, json=sample)
                self.assertEqual(response.status_code, 201 if attempt < 15 else 429)
            self.assertEqual(self.client.post("/api/analyze/manual", headers=owner_b, json=sample).status_code, 201)

            with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch(
                "backend.ai_cache.review_summary", return_value={
                    "provider": "Gemini", "model": "test", "generatedAt": "2026-11-29",
                    "mode": "aggregates", "overall": "Summary", "considerations": [],
                },
            ):
                doc = self.db.analyses.find_one({"owner": {"$regex": "^account:"}})
                owner_a_id = "account:" + self.client.get("/api/auth/session", headers=owner_a).json()["user"]["id"]
                owner_b_id = "account:" + self.client.get("/api/auth/session", headers=owner_b).json()["user"]["id"]
                for owner_key, prefix in ((owner_a_id, "a"), (owner_b_id, "b")):
                    for idx in range(6):
                        aid = f"{prefix}{idx:031x}"
                        self.db.analyses.insert_one({**doc, "_id": aid, "id": aid, "owner": owner_key, "inputSource": "Manual entry"})
                for idx in range(6):
                    resp = self.client.post(f"/api/analyses/a{idx:031x}/ai-summary", headers=owner_a, json={"consent": True})
                    self.assertEqual(resp.status_code, 200 if idx < 5 else 429, resp.text)
                self.assertEqual(self.client.post("/api/analyses/b0" + "0" * 30 + "/ai-summary",
                                                  headers=owner_b, json={"consent": True}).status_code, 200)

        # Untrusted forwarding headers are ignored by default and cannot bypass or poison IP limits.
        untrusted = TestClient(app, client=("198.51.100.5", 50000))
        self.addCleanup(untrusted.close)
        with patch("backend.auth.now", return_value=now()), patch.object(
            app.state, "auth", app.state.auth.__class__(ORIGIN, 604800, "test-client", "test-secret"),
        ):
            for idx in range(41):
                resp = untrusted.post("/api/auth/google/start", headers={
                    **ORIGIN_HEADER, "X-Forwarded-For": f"203.0.113.{idx + 1}", "X-Real-IP": f"203.0.113.{idx + 1}",
                })
                self.assertEqual(resp.status_code, 200 if idx < 40 else 429)

        # Trusted proxy uses rightmost untrusted hop from X-Forwarded-For and ignores untrusted direct peers.
        with patch.dict(os.environ, {
            "GOOGLE_OAUTH_CLIENT_ID": "test-client", "GOOGLE_OAUTH_CLIENT_SECRET": "test-secret",
            "REVIEWTRUST_TRUSTED_PROXIES": "127.0.0.1/8", "REVIEWTRUST_CLIENT_IP_HEADER": "x-forwarded-for",
        }):
            trusted_auth = app.state.auth.__class__.from_env()
        proxy_client = TestClient(app, client=("127.0.0.1", 50000))
        self.addCleanup(proxy_client.close)
        with patch("backend.auth.now", return_value=now()), patch.object(app.state, "auth", trusted_auth):
            for idx in range(41):
                resp = proxy_client.post("/api/auth/google/start", headers={
                    **ORIGIN_HEADER, "X-Forwarded-For": f"198.51.100.{idx + 1}, 203.0.113.10, 127.0.0.1",
                })
                self.assertEqual(resp.status_code, 200 if idx < 40 else 429)
            # Second client behind the same proxy retains its full allowance.
            self.assertEqual(proxy_client.post("/api/auth/google/start", headers={
                **ORIGIN_HEADER, "X-Forwarded-For": "203.0.113.20",
            }).status_code, 200)
            # Spoofed leftmost header cannot evade rate limit when rightmost untrusted hop is exhausted.
            self.assertEqual(proxy_client.post("/api/auth/google/start", headers={
                **ORIGIN_HEADER, "X-Forwarded-For": "203.0.113.20, 203.0.113.10",
            }).status_code, 429)
            # Malformed rightmost token cannot fall back to an earlier spoofed IP.
            self.assertEqual(proxy_client.post("/api/auth/google/start", headers={
                **ORIGIN_HEADER, "X-Forwarded-For": "203.0.113.10, not-an-ip",
            }).status_code, 200)
            # Direct untrusted peer that already hit 40 cannot bypass limit by spoofing X-Forwarded-For.
            self.assertEqual(untrusted.post("/api/auth/google/start", headers={
                **ORIGIN_HEADER, "X-Forwarded-For": "203.0.113.20",
            }).status_code, 429)

        untrusted_fresh = TestClient(app, client=("198.51.100.6", 50000))
        self.addCleanup(untrusted_fresh.close)
        with patch("backend.auth.now", return_value=now()), patch.object(app.state, "auth", trusted_auth):
            # Direct untrusted peer cannot poison an exhausted client's IP bucket via X-Forwarded-For.
            self.assertEqual(untrusted_fresh.post("/api/auth/google/start", headers={
                **ORIGIN_HEADER, "X-Forwarded-For": "203.0.113.10",
            }).status_code, 200)

        with patch.dict(os.environ, {
            "GOOGLE_OAUTH_CLIENT_ID": "test-client", "GOOGLE_OAUTH_CLIENT_SECRET": "test-secret",
            "REVIEWTRUST_TRUSTED_PROXIES": "127.0.0.1/8", "REVIEWTRUST_CLIENT_IP_HEADER": "x-real-ip",
        }):
            real_ip_auth = app.state.auth.__class__.from_env()
        with patch("backend.auth.now", return_value=now()), patch.object(app.state, "auth", real_ip_auth):
            for idx in range(41):
                resp = proxy_client.post("/api/auth/google/start", headers={
                    **ORIGIN_HEADER, "X-Real-IP": "203.0.113.30",
                })
                self.assertEqual(resp.status_code, 200 if idx < 40 else 429)
            self.assertEqual(proxy_client.post("/api/auth/google/start", headers={
                **ORIGIN_HEADER, "X-Real-IP": "203.0.113.31",
            }).status_code, 200)

    def test_clear_history_while_local_analysis_is_running_prevents_reappearance(self):
        _, owner = register(self.client, "ClearWhileRunning")
        entered, release = Event(), Event()
        progress_id = "b" * 32

        def slow_analyze(*args, **kwargs):
            entered.set()
            release.wait(5)
            return {
                "productName": "Should Not Appear", "productId": None, "marketplace": "Manual Input",
                "inputSource": "Manual entry", "isDemoDataset": False, "provenance": None,
                "analysisDate": "2026-11-29T00:00:00+00:00", "modelName": "Logistic Regression",
                "datasetDigest": "fixture", "modelDataset": "Fixture", "modelPositiveLabel": "fixture",
                "totalReviews": 1, "trustScore": 50.0, "trustStatus": "Experimental indicator",
                "screening": {"method": "ml-only", "threshold": 49, "source": "Test"},
                "scoringVersion": "ml-screening-v2", "originalRating": 4, "adjustedRating": 4,
                "classificationCounts": {"likelyGenuine": 1, "likelyGenuinePct": 100, "uncertain": 0, "uncertainPct": 0,
                                         "suspicious": 0, "suspiciousPct": 0},
                "sentimentCounts": {"positive": 1, "positivePct": 100, "neutral": 0, "neutralPct": 0,
                                    "negative": 0, "negativePct": 0},
                "suspiciousPatternCounts": {"duplicateCount": 0, "ratingMismatchCount": 0, "burstCount": 0,
                                            "unusualReviewerCount": 0, "extremeSentimentCount": 0,
                                            "promotionalLanguageCount": 0},
                "ratingDistribution": [{"star": 4, "count": 1, "percentage": 100, "adjustedCount": 1}],
                "timeline": [], "positiveTopics": [], "negativeTopics": [], "analyzedReviews": [],
                "unassessedReviews": [],
                "languageCoverage": {"received": 1, "direct": 1, "translated": 0, "unassessed": 0,
                                     "languages": {"en": 1}, "translators": {}},
            }

        with patch("backend.main.analyze_multilingual", side_effect=slow_analyze), ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(
                self.client.post, "/api/analyze/manual",
                headers={**owner, "X-ReviewTrust-Progress": progress_id},
                json={"reviews": [{"review_text": "Clear test clamp.", "rating": 4}]},
            )
            try:
                self.assertTrue(entered.wait(5))
                cleared = self.client.delete("/api/analyses", headers=owner)
                self.assertEqual(cleared.status_code, 200)
            finally:
                release.set()
            response = pending.result(5)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.client.get("/api/analyses", headers=owner).json()["entries"], [])
        self.assertEqual(self.db.analyses.count_documents({}), 0)
        self.assertEqual(self.client.get(f"/api/analysis-progress/{progress_id}", headers=owner).json()["stage"], "cancelled")
