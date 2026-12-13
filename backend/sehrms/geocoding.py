"""Optional address lookup against a configured Nominatim service."""

import json
import os
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request as URLRequest
from urllib.request import urlopen

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError

from .models import Point

router = APIRouter(tags=["Map, notifications and reporting"])


class Address(BaseModel):
    address: str = Field(min_length=3, max_length=240)


@router.post("/public/geocode", response_model=list[Point])
def geocode(data: Address, request: Request):
    """Resolve an address before submitting coordinates. Requires a configured provider."""
    base = os.getenv("SEHRMS_GEOCODER_URL")
    if not base:
        raise HTTPException(503, "Address lookup is disabled. Supply coordinates")
    request.app.state.limiter.check("geocode", request)
    query = urlencode({"q": data.address, "format": "jsonv2", "limit": 3})
    lookup = URLRequest(
        base.rstrip("/") + "/search?" + query, headers={"User-Agent": "SEHRMS-demo/1.0"}
    )
    try:
        with urlopen(lookup, timeout=5) as response:
            matches = json.loads(response.read(65536))
        return [Point(latitude=m["lat"], longitude=m["lon"]) for m in matches[:3]]
    except (
        URLError,
        TimeoutError,
        ValueError,
        KeyError,
        TypeError,
        ValidationError,
    ) as exc:
        raise HTTPException(502, "Address lookup unavailable") from exc
