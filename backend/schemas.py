import re
from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

MAX_REVIEWS = 300
MAX_FILE_BYTES = 2_000_000
MAX_BATCH_TEXT = 600_000

Identifier = Annotated[str, StringConstraints(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_~.-]+$")]


class Review(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    review_id: Identifier | None = None
    review_text: str = Field(min_length=1, max_length=8000)
    rating: int = Field(ge=1, le=5)
    review_date: date | None = None
    reviewer_id: str | None = Field(default=None, max_length=160)
    product_id: str | None = Field(default=None, max_length=160)
    helpful_votes: int | None = Field(default=None, ge=0, le=2_147_483_647)
    verified_purchase: bool | None = None

    @field_validator("rating", "helpful_votes", mode="before")
    @classmethod
    def reject_boolean_counts(cls, value):
        if isinstance(value, bool):
            raise ValueError("Enter a whole number.")
        return value

    @field_validator("review_date", mode="before")
    @classmethod
    def validate_date(cls, value):
        if value is not None and (not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)):
            raise ValueError("Enter a date in YYYY-MM-DD format or leave it blank.")
        return value

    @field_validator("review_id")
    @classmethod
    def reject_path_segments(cls, value):
        if value in {".", ".."}:
            raise ValueError("Use a review ID other than . or ..")
        return value


class ManualInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    reviews: list[Review] = Field(max_length=MAX_REVIEWS)
    productName: str | None = Field(default=None, max_length=200)
    allowExternalTranslation: bool = False


def prepare_reviews(records):
    if sum(len(review.review_text) for review in records) > MAX_BATCH_TEXT:
        raise ValueError(f"Use at most {MAX_BATCH_TEXT:,} review characters per analysis.")
    used = set()
    for review in records:
        if review.review_id is not None:
            if review.review_id in used:
                raise ValueError(f"Duplicate review ID {review.review_id}. Give each review a unique ID.")
            used.add(review.review_id)

    prepared = []
    for index, review in enumerate(records, 1):
        data = review.model_dump(mode="json", exclude_none=True)
        if review.review_id is None:
            candidate = f"review-{index}"
            while candidate in used:
                candidate += "_"
            data["review_id"] = candidate
            used.add(candidate)
        prepared.append(data)
    return prepared
