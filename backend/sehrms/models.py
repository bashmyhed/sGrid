from datetime import date
from typing import Annotated, Literal, get_args

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

Bed = Literal["general", "icu", "ccu", "picu", "ot", "isolation"]
Equipment = Literal["ventilator", "monitor", "oxygen", "defibrillator", "dialysis"]
Group = Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
Component = Literal["whole", "red_cells", "platelets", "plasma"]
Item = Bed | Equipment | Group
GROUPS = get_args(Group)
BEDS = get_args(Bed)
Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Longitude = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Count = Annotated[int, Field(ge=0, le=1_000_000, strict=True)]
Units = Annotated[int, Field(ge=1, le=1_000_000, strict=True)]
Name = Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")]
Email = Annotated[str, Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
Priority = Literal["immediate", "urgent", "minor"]
UnitType = Literal["basic", "advanced", "cardiac", "neonatal"]
Role = Literal["admin", "dispatcher", "hospital", "viewer", "bank", "driver", "citizen"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Point(Input):
    latitude: Latitude
    longitude: Longitude

    @field_validator("latitude", "longitude", mode="before")
    @classmethod
    def number_only(cls, value):
        if isinstance(value, bool):
            raise ValueError("Coordinates must be numbers")  # noqa: TRY004 - Pydantic converts ValueError to a field error.
        return value


class DriverFix(Point):
    observed_at: AwareDatetime | None = None


class Facility(Point):
    kind: Literal["hospital", "bank"]
    name: Name
    address: str = Field(default="", max_length=240)
    contact: str = Field(default="", max_length=120)


class Unit(Point):
    name: Name
    unit_type: UnitType


class Credentials(Input):
    email: Email
    password: str = Field(min_length=1, max_length=256)


class Membership(Input):
    manage_staff: bool = False
    role: Role
    facility_id: int | None = None
    ambulance_id: int | None = None


class Account(Credentials, Membership):
    password: str = Field(min_length=10, max_length=256)


class Preferences(Input):
    email_enabled: bool


class Active(Input):
    active: bool


class Inventory(Input):
    item: Item
    component: Component | None = None
    expires: date | None = None
    total: Count
    occupied: Count = 0
    version: Count = 0


class ResourceRequest(Input):
    urgency: Literal["routine", "urgent", "emergency"] = "routine"
    reason: str = Field(default="", max_length=240)
    supplier_id: int
    item: Item
    component: Component | None = None
    units: Units


class Decision(Input):
    status: Literal[
        "approved",
        "declined",
        "cancelled",
        "fulfilled",
        "partially_fulfilled",
        "expired",
    ]
    fulfilled_units: Units | None = None


class Needs(Input):
    priority: Priority
    bed: Bed | None = None
    equipment: Equipment | None = None
    needs_ambulance: bool = True
    unit_type: UnitType | None = None
    blood_group: Group | None = None
    component: Component = "whole"
    units: Units = 1


class Incident(Point, Needs):
    kind: Literal[
        "trauma",
        "cardiac",
        "respiratory",
        "neurological",
        "obstetric",
        "paediatric",
        "burns",
        "poisoning",
        "drowning",
        "assault",
        "psychiatric",
        "other",
    ]
    description: str = Field(default="", max_length=500)


class Triage(Needs):
    reason: str = Field(default="", max_length=240)


class Assignment(Input):
    reason: str = Field(default="", max_length=240)
    ambulance_id: int | None = None
    hospital_id: int | None = None
    bank_id: int | None = None


class Destination(Input):
    hospital_id: int
    bed: Bed | None = None
    equipment: Equipment | None = None
    reason: Name


class Stage(Input):
    status: Literal[
        "en_route",
        "on_scene",
        "transporting",
        "at_hospital",
        "handover",
        "resolved",
        "cancelled",
        "resolved_on_scene",
        "unreachable",
    ]


class Duty(Input):
    status: Literal["idle", "out_of_service"]


class Search(Point):
    radius_km: Annotated[float, Field(gt=0, le=20020)] = 20020


class HospitalSearch(Search):
    bed: Bed = "general"


class BankSearch(Search):
    group: Group
    component: Component = "whole"
