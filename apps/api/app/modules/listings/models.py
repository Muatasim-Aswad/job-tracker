from typing import Any

from pydantic import BaseModel, Field

from app.shared.enums import ListingAvailability


class ListingAvailabilitySummary(BaseModel):
    open_count: int = 0
    linkedin_open_count: int = 0
    unavailable_count: int = 0
    closed_count: int = 0
    unavailable_observed_at: str | None = None
    closed_at: str | None = None

    @property
    def state(self) -> ListingAvailability:
        if self.open_count > 0:
            return ListingAvailability.OPEN
        if self.unavailable_count > 0:
            return ListingAvailability.UNAVAILABLE
        if self.closed_count > 0:
            return ListingAvailability.CLOSED
        return ListingAvailability.UNKNOWN


class Listing(BaseModel):
    id: str
    job_id: str
    platform: str
    platform_id: str
    url: str | None = None
    title: str | None = None
    company: str | None = None
    apply_type: str | None = None
    meta: dict[str, Any] = Field(default_factory=dict)
    captured_at: str | None = None
    last_detail_captured_at: str | None = None
    closed_at: str | None = None
    availability: ListingAvailability = ListingAvailability.UNKNOWN
    availability_message: str | None = None
    availability_observed_at: str | None = None
    updated_at: str | None = None
