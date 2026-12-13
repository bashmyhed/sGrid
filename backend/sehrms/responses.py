"""Wire contracts consumed by the connected browser client."""

from pydantic import BaseModel

from .models import Role


class Summary(BaseModel):
    on_duty: int


class Session(BaseModel):
    access_token: str
    token_type: str
    expires_in: int


class Identity(BaseModel):
    id: int
    email: str
    role: Role
    manage_staff: bool
    facility_id: int | None
    ambulance_id: int | None


class ReportStatus(BaseModel):
    id: int
    status: str


class Receipt(ReportStatus):
    tracking_token: str


class FinderResult(BaseModel):
    id: int
    name: str
    latitude: float
    longitude: float
    distance_km: float
    availability: str
    updated_at: str | None


class Stock(BaseModel):
    id: int
    facility_id: int
    item: str
    component: str
    expires: str
    total: int
    occupied: int
    reserved: int
    available: int
    version: int
    updated_at: str


class Vehicle(BaseModel):
    id: int
    name: str
    unit_type: str
    latitude: float
    longitude: float
    base_latitude: float
    base_longitude: float
    status: str
    tracking_since: str | None
    last_fix: str | None
    updated_at: str


class RankedVehicle(Vehicle):
    distance_km: float


class Matches(BaseModel):
    hospitals: list[FinderResult]
    ambulances: list[RankedVehicle]
    blood_banks: list[FinderResult]


class Case(ReportStatus):
    source: str
    reporter_id: int | None
    kind: str
    priority: str
    description: str
    latitude: float
    longitude: float
    bed: str | None
    equipment: str | None
    unit_type: str | None
    needs_ambulance: int
    blood_group: str | None
    component: str
    units: int
    ambulance_id: int | None
    hospital_id: int | None
    bank_id: int | None
    created_at: str


class PublicFacility(BaseModel):
    id: int
    kind: str
    name: str
    latitude: float
    longitude: float
    availability: str
    updated_at: str | None


class MovingMarker(BaseModel):
    id: int
    kind: str
    latitude: float
    longitude: float
    status: str
    name: str | None = None


class SupplyOrder(BaseModel):
    id: int
    requester_id: int
    supplier_id: int
    item: str
    component: str
    urgency: str
    reason: str
    fulfilled_units: int
    units: int
    status: str
    created_at: str


class Notification(BaseModel):
    id: int
    user_id: int
    event: str
    entity_id: int
    priority: str
    created_at: str
    acknowledged_at: str | None


class AuditEntry(BaseModel):
    id: int
    entity: str
    entity_id: int
    action: str
    actor: int | None
    created_at: str
    before: dict | None
    after: dict | None


class Analytics(BaseModel):
    incidents_by_type: dict[str, int]
    incidents_by_status: dict[str, int]
    average_response_seconds: float | None
    demand_by_day: dict[str, int]
    heatmap: dict[str, int]
    occupancy_trend: list[dict]
    blood_units_requested: dict[str, int]
    blood_units_issued: dict[str, int]
    in_app_delivery: dict[str, int]
