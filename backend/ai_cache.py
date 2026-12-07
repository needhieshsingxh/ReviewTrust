"""Account-owned summary reservations and cache shared by pages and exports."""

import re
from datetime import timedelta
from uuid import uuid4

from fastapi import HTTPException
from pymongo.errors import DuplicateKeyError

from .ai import LOCAL_SUMMARY_PROVIDER, metadata, pair_summary, review_summary
from .auth import now, rate_limit


def cache(request):
    return request.app.state.collection.database.ai_summaries


def lookup(owner, ids):
    return {"_id": ":".join([owner, *sorted(ids)]), "owner": owner}


def cached_summary(request, owner, ids):
    record = cache(request).find_one({**lookup(owner, ids), "$or": [
        {"expiresAt": {"$exists": False}}, {"expiresAt": {"$gt": now()}},
    ]}, {"summary": 1})
    summary = record.get("summary") if record else None
    if summary and summary.get("provider") == LOCAL_SUMMARY_PROVIDER:
        return None
    if summary:
        items = list(request.app.state.collection.find(
            {"owner": owner, "_id": {"$in": ids}},
            {"inputSource": 1, "reviewArchive": 1},
        ))
        if len(items) != len(ids) or metadata(items, summary)["status"] != "ready":
            return None
    if summary and len(ids) == 2 and ids[0] > ids[1]:
        summary["observations"] = [
            re.sub(r"\bProduct ([AB])\b", lambda match: "Product B" if match[1] == "A" else "Product A", text)
            for text in summary["observations"]
        ]
    return summary


def analyses_exist(request, owner, ids):
    return request.app.state.collection.count_documents({"owner": owner, "_id": {"$in": ids}}) == len(ids)


def create_summary(request, owner, items):
    ids = [item["id"] for item in items]
    saved = cached_summary(request, owner, ids)
    state = metadata(items, saved)
    if saved:
        return state
    if state["status"] != "available":
        raise HTTPException(409, state["detail"])
    collection = cache(request)
    key = lookup(owner, ids)
    instant = now()
    collection.delete_one({**key, "summary.provider": LOCAL_SUMMARY_PROVIDER})
    collection.delete_one({**key, "expiresAt": {"$lte": instant}})
    reservation = uuid4().hex
    try:
        collection.insert_one({**key, "analysisIds": ids, "reservation": reservation,
                               "expiresAt": instant + timedelta(seconds=90)})
    except DuplicateKeyError:
        saved = cached_summary(request, owner, ids)
        if saved:
            return metadata(items, saved)
        raise HTTPException(409, "A summary is already generating. Open this analysis again to check for the result.") from None

    pending = {**key, "reservation": reservation}
    try:
        if not analyses_exist(request, owner, ids):
            raise HTTPException(404, "At least one analysis was deleted.")
        rate_limit(request, "ai-summary", email=owner, limit=20, account_limit=5, per_account_only=True)
        generated = (review_summary(items[0], state["mode"]) if len(items) == 1
                     else pair_summary(*sorted(items, key=lambda item: item["id"])))
        if not analyses_exist(request, owner, ids):
            raise HTTPException(404, "At least one analysis was deleted.")
        if generated["provider"] == LOCAL_SUMMARY_PROVIDER:
            return metadata(items, generated)
        fields = {"summary": generated}
        updated = collection.update_one(pending, {"$set": fields, "$unset": {"reservation": "", "expiresAt": ""}})
        if not updated.matched_count:
            raise HTTPException(404, "At least one analysis was deleted or the summary request expired.")
        saved = cached_summary(request, owner, ids)
        if not saved:
            raise HTTPException(404, "At least one analysis was deleted.")
        return metadata(items, saved)
    finally:
        collection.delete_one(pending)


def delete_summaries(request, owner, ids=None):
    criteria = {"owner": owner}
    if ids is not None:
        criteria["analysisIds"] = {"$in": ids}
    cache(request).delete_many(criteria)
