from contextlib import contextmanager
from unittest.mock import patch

ORIGIN = "http://127.0.0.1:3000"
PASSWORD = "a strong testing password"


def synthetic_test_bundle():
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import Pipeline

    texts = [
        "sturdy desk clamp works great daily",
        "solid build quality fits my setup",
        "easy setup clear instructions reliable",
        "broken defective fake buy coupon now",
        "awful waste money stopped working immediately",
        "terrible product scam duplicate review text",
    ]
    labels = [0, 0, 0, 1, 1, 1]
    pipeline = Pipeline([("tfidf", TfidfVectorizer()), ("clf", LogisticRegression())])
    model = CalibratedClassifierCV(pipeline, cv=2)
    model.fit(texts, labels)
    return {
        "model": model,
        "evaluation": {
            "study": "amazon",
            "selectedModel": "Logistic Regression",
            "datasetDigest": "ci-synthetic-fixture",
            "dataset": "CI Synthetic Regression Fixture",
            "positiveLabel": "fixture-positive",
            "recommendedForDeployment": True,
        },
    }


@contextmanager
def ensure_test_bundle(app, *, amazon_cutoff=False):
    patches = []
    if getattr(app.state, "bundle", None) is None:
        patches.append(patch.object(app.state, "bundle", synthetic_test_bundle()))
    if amazon_cutoff and getattr(app.state, "screening", None) != {
        "method": "ml-only", "threshold": 49, "source": "Amazon validation",
    }:
        patches.append(patch.object(app.state, "screening", {
            "method": "ml-only", "threshold": 49, "source": "Amazon validation",
        }))
    with patches[0] if patches else _noop():
        if len(patches) > 1:
            with patches[1]:
                yield
        else:
            yield


@contextmanager
def _noop():
    yield


def register(client, name, origin=ORIGIN):
    response = client.post("/api/auth/register", headers={"Origin": origin}, json={
        "name": name, "email": f"{name.lower()}@example.com", "password": PASSWORD,
    })
    assert response.status_code == 201, response.text
    cookie = response.headers["set-cookie"].split(";", 1)[0]
    client.cookies.clear()
    return response.json()["user"], {"Origin": origin, "Cookie": cookie}
