"""Payroll framework catalog schemas."""
from __future__ import annotations

from pydantic import BaseModel


class PayFrequency(BaseModel):
    code: str
    label: str
    periods_per_tax_year: int
    hmrc_payment_frequency: str


class CatalogItem(BaseModel):
    code: str
    label: str


class TaxCodeTreatment(BaseModel):
    code: str
    label: str
    description: str


class RoleCatalogItem(BaseModel):
    code: str
    name: str
    description: str


class PermissionCatalogItem(BaseModel):
    code: str
    description: str


class TaxYearOption(BaseModel):
    tax_year: int
    label: str
    starts_on: str
    ends_on: str
    provisional: bool
    source: str


class PayrollFrameworkRead(BaseModel):
    tax_years: list[TaxYearOption]
    pay_frequencies: list[PayFrequency]
    contract_types: list[CatalogItem]
    ni_categories: list[CatalogItem]
    tax_code_treatments: list[TaxCodeTreatment]
    roles: list[RoleCatalogItem]
    permissions: list[PermissionCatalogItem]
