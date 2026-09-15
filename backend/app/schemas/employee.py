"""Employee request/response schemas."""
from __future__ import annotations

import re
from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.ni import normalize_director_ni_method
from app.core.paye import normalize_tax_code
from app.core.payroll_framework import EMPLOYMENT_STATUS_CODES, NI_CATEGORY_CODES

# Format: 2 letters, 6 digits, 1 letter — e.g. AB123456C.
# Real HMRC rules exclude certain prefixes; enforced at service layer later.
_NI_RE = re.compile(r"^[A-CEGHJ-PR-TW-Z]{2}\d{6}[A-D]$")


def _normalize_employment_status(v: object) -> str:
    if not isinstance(v, str) or v.strip().lower() not in EMPLOYMENT_STATUS_CODES:
        known = ", ".join(sorted(EMPLOYMENT_STATUS_CODES))
        raise ValueError(f"Unsupported employment status; use one of {known}")
    return v.strip().lower()

class EmployeeBase(BaseModel):
    tenant_id: UUID | None = None
    employee_number: str | None = Field(default=None, max_length=40)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    national_insurance_number: str = Field(min_length=9, max_length=9)
    tax_code: str = Field(default="1257L", min_length=2, max_length=10)
    ni_category: str = Field(default="A", min_length=1, max_length=1)
    is_director: bool = False
    director_ni_method: str = Field(default="annual", max_length=20)
    director_appointment_date: date | None = None
    employment_start_date: date
    employment_status: str = Field(default="active", max_length=20)
    job_title: str | None = Field(default=None, max_length=150)

    @field_validator("national_insurance_number", mode="before")
    @classmethod
    def _normalize_ni(cls, v: str) -> str:
        if not isinstance(v, str):
            raise ValueError("NI number must be a string")
        cleaned = v.replace(" ", "").upper()
        if not _NI_RE.fullmatch(cleaned):
            raise ValueError("Invalid UK National Insurance number")
        return cleaned

    @field_validator("tax_code", mode="before")
    @classmethod
    def _normalize_tax_code(cls, v: str) -> str:
        if not isinstance(v, str):
            raise ValueError("Tax code must be a string")
        return normalize_tax_code(v)

    @field_validator("ni_category", mode="before")
    @classmethod
    def _normalize_ni_category(cls, v: str) -> str:
        if not isinstance(v, str):
            raise ValueError("NI category must be a string")
        cleaned = v.strip().upper()
        if cleaned not in NI_CATEGORY_CODES:
            raise ValueError("Unsupported NI category")
        return cleaned

    @field_validator("director_ni_method", mode="before")
    @classmethod
    def _normalize_director_ni_method(cls, v: str | None) -> str:
        return normalize_director_ni_method(v)

    @model_validator(mode="after")
    def _director_state_is_consistent(self) -> EmployeeBase:
        if not self.is_director:
            self.director_appointment_date = None
        elif self.director_appointment_date is None:
            self.director_appointment_date = self.employment_start_date
        return self


class EmployeeCreate(EmployeeBase):
    @field_validator("employment_status", mode="before")
    @classmethod
    def _valid_employment_status(cls, v: object) -> str:
        return _normalize_employment_status(v)


class EmployeeUpdate(BaseModel):
    """A partial change to an employee.

    Every field is optional and unset means unchanged, so a form that submits
    one field does not blank the rest. That is the whole reason this is a
    separate model rather than EmployeeCreate with defaults: EmployeeCreate
    would silently reset tax_code to 1257L and ni_category to A on any request
    that omitted them.

    Identity is not editable here. The NI number and the employee number are
    what HMRC matches a person on across submissions, and changing either is a
    correction with consequences for previously filed RTI, not a form edit.
    """

    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)
    email: EmailStr | None = None
    tax_code: str | None = Field(default=None, min_length=2, max_length=10)
    ni_category: str | None = Field(default=None, min_length=1, max_length=1)
    is_director: bool | None = None
    director_ni_method: str | None = Field(default=None, max_length=20)
    director_appointment_date: date | None = None
    employment_status: str | None = Field(default=None, max_length=20)
    job_title: str | None = Field(default=None, max_length=150)

    @field_validator("tax_code", mode="before")
    @classmethod
    def _normalize_tax_code(cls, v: str | None) -> str | None:
        return None if v is None else normalize_tax_code(v)

    @field_validator("ni_category", mode="before")
    @classmethod
    def _normalize_ni_category(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = str(v).strip().upper()
        if cleaned not in NI_CATEGORY_CODES:
            raise ValueError("Unsupported NI category")
        return cleaned

    @field_validator("director_ni_method", mode="before")
    @classmethod
    def _normalize_director_ni_method(cls, v: str | None) -> str | None:
        return None if v is None else normalize_director_ni_method(v)

    @field_validator("employment_status", mode="before")
    @classmethod
    def _valid_employment_status(cls, v: object) -> str:
        return _normalize_employment_status(v)


class EmployeeRead(EmployeeBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: UUID
    employee_number: str
    created_at: datetime
    updated_at: datetime
