"""Milestone 5 payroll calculation engine with PAYE and National Insurance."""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import UTC, date, datetime
from decimal import Decimal
from hashlib import sha256
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import desc, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ni import (
    NationalInsuranceReference,
    calculate_national_insurance,
    default_ni_reference,
)
from app.core.paye import (
    PayeReference,
    calculate_paye,
    default_paye_reference,
    infer_tax_basis,
    money,
)
from app.core.payroll_framework import PAY_FREQUENCIES
from app.models.employee import Employee
from app.models.employment import EmploymentContract
from app.models.ni import NationalInsuranceTaxYearReference
from app.models.paye import PayeTaxYearReference, TaxCodeHistory
from app.models.payroll import (
    PayPeriod,
    PayrollLedgerEntry,
    PayrollLineItem,
    PayrollRun,
    PayrollRunLine,
)
from app.schemas.payroll import PayrollAdjustmentCreate, PayRunCreate

CALCULATION_VERSION = "m5-ni-v1"


def _money(value: Decimal) -> Decimal:
    return money(value)


def _periods_per_year(pay_frequency: str) -> Decimal:
    for frequency in PAY_FREQUENCIES:
        if frequency["code"] == pay_frequency:
            return Decimal(str(frequency["periods_per_tax_year"]))
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail="Unsupported pay frequency",
    )


async def calculate_and_persist_pay_run(
    db: AsyncSession,
    tenant_id: UUID,
    payload: PayRunCreate,
    *,
    created_by_user_id: UUID | None,
) -> PayrollRun:
    period = await _get_or_create_pay_period(db, tenant_id, payload)
    existing_run = await db.execute(
        select(PayrollRun.id).where(
            PayrollRun.tenant_id == tenant_id,
            PayrollRun.pay_period_id == period.id,
        )
    )
    if existing_run.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Payroll run already exists for this pay period",
        )

    eligible_rows = await _eligible_employee_contracts(db, tenant_id, payload)
    if not eligible_rows:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No active employees with matching primary contracts for this pay period",
        )

    adjustments = _adjustments_by_employee(payload.adjustments)
    _ensure_adjustments_match_eligible_employees(adjustments, eligible_rows)

    now = datetime.now(UTC)
    pay_run = PayrollRun(
        tenant_id=tenant_id,
        pay_period_id=period.id,
        status="calculated",
        employee_count=0,
        gross_earnings=Decimal("0.00"),
        total_deductions=Decimal("0.00"),
        net_pay=Decimal("0.00"),
        currency="GBP",
        calculation_version=CALCULATION_VERSION,
        calculated_at=now,
        created_by_user_id=created_by_user_id,
    )
    db.add(pay_run)
    await db.flush()

    lines: list[PayrollRunLine] = []
    line_items: list[PayrollLineItem] = []
    periods = _periods_per_year(payload.pay_frequency)
    paye_reference = await _paye_reference(db, payload.tax_year)
    ni_reference = await _ni_reference(db, payload.tax_year)

    total_gross = Decimal("0.00")
    total_paye_tax = Decimal("0.00")
    total_employee_ni = Decimal("0.00")
    total_employer_ni = Decimal("0.00")
    total_deductions = Decimal("0.00")
    total_net = Decimal("0.00")
    for employee, contract in eligible_rows:
        employee_adjustments = adjustments.get(employee.id, [])
        line, items = await _calculate_employee_line(
            db,
            pay_run.id,
            tenant_id,
            payload,
            employee,
            contract,
            periods,
            employee_adjustments,
            paye_reference,
            ni_reference,
        )
        db.add(line)
        await db.flush()
        for item in items:
            item.pay_run_line_id = line.id
            db.add(item)
        lines.append(line)
        line_items.extend(items)
        total_gross += line.gross_pay
        total_paye_tax += line.paye_tax
        total_employee_ni += line.employee_ni
        total_employer_ni += line.employer_ni
        total_deductions += line.total_deductions
        total_net += line.net_pay

    pay_run.employee_count = len(lines)
    pay_run.gross_earnings = _money(total_gross)
    pay_run.total_paye_tax = _money(total_paye_tax)
    pay_run.total_employee_ni = _money(total_employee_ni)
    pay_run.total_employer_ni = _money(total_employer_ni)
    pay_run.total_deductions = _money(total_deductions)
    pay_run.net_pay = _money(total_net)
    pay_run.employer_payroll_cost = _money(total_gross + total_employer_ni)
    await db.flush()

    ledger_entry = await _append_ledger_entry(
        db,
        tenant_id,
        pay_run,
        period,
        lines,
        line_items,
        created_by_user_id=created_by_user_id,
        created_at=now,
    )
    pay_run.ledger_entry_hash = ledger_entry.entry_hash
    await db.flush()
    await db.refresh(pay_run)
    return pay_run


async def _get_or_create_pay_period(
    db: AsyncSession,
    tenant_id: UUID,
    payload: PayRunCreate,
) -> PayPeriod:
    result = await db.execute(
        select(PayPeriod).where(
            PayPeriod.tenant_id == tenant_id,
            PayPeriod.tax_year == payload.tax_year,
            PayPeriod.pay_frequency == payload.pay_frequency,
            PayPeriod.period_number == payload.period_number,
        )
    )
    period = result.scalar_one_or_none()
    if period is not None:
        if (
            period.period_start != payload.period_start
            or period.period_end != payload.period_end
            or period.payment_date != payload.payment_date
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Existing pay period has different dates",
            )
        return period

    period = PayPeriod(
        tenant_id=tenant_id,
        tax_year=payload.tax_year,
        period_number=payload.period_number,
        pay_frequency=payload.pay_frequency,
        period_start=payload.period_start,
        period_end=payload.period_end,
        payment_date=payload.payment_date,
        status="open",
    )
    db.add(period)
    await db.flush()
    return period


async def _eligible_employee_contracts(
    db: AsyncSession,
    tenant_id: UUID,
    payload: PayRunCreate,
) -> list[tuple[Employee, EmploymentContract]]:
    stmt = (
        select(Employee, EmploymentContract)
        .join(
            EmploymentContract,
            EmploymentContract.employee_id == Employee.id,
        )
        .where(
            Employee.tenant_id == tenant_id,
            Employee.employment_status == "active",
            EmploymentContract.tenant_id == tenant_id,
            EmploymentContract.is_primary.is_(True),
            EmploymentContract.pay_frequency == payload.pay_frequency,
            EmploymentContract.effective_from <= payload.period_end,
            or_(
                EmploymentContract.effective_to.is_(None),
                EmploymentContract.effective_to >= payload.period_start,
            ),
        )
        .order_by(Employee.employee_number)
    )
    if payload.employee_ids is not None:
        stmt = stmt.where(Employee.id.in_(payload.employee_ids))

    result = await db.execute(stmt)
    return list(result.all())


def _adjustments_by_employee(
    adjustments: list[PayrollAdjustmentCreate],
) -> dict[UUID, list[PayrollAdjustmentCreate]]:
    grouped: dict[UUID, list[PayrollAdjustmentCreate]] = defaultdict(list)
    for adjustment in adjustments:
        grouped[adjustment.employee_id].append(adjustment)
    return grouped


def _ensure_adjustments_match_eligible_employees(
    adjustments: dict[UUID, list[PayrollAdjustmentCreate]],
    eligible_rows: list[tuple[Employee, EmploymentContract]],
) -> None:
    eligible_employee_ids = {employee.id for employee, _contract in eligible_rows}
    unknown_employee_ids = set(adjustments) - eligible_employee_ids
    if unknown_employee_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Adjustments reference employees outside this pay run",
        )


async def _calculate_employee_line(
    db: AsyncSession,
    pay_run_id: UUID,
    tenant_id: UUID,
    payload: PayRunCreate,
    employee: Employee,
    contract: EmploymentContract,
    periods_per_year: Decimal,
    adjustments: list[PayrollAdjustmentCreate],
    paye_reference: PayeReference,
    ni_reference: NationalInsuranceReference,
) -> tuple[PayrollRunLine, list[PayrollLineItem]]:
    annual_salary = contract.annual_salary or Decimal("0.00")
    base_salary = _money(annual_salary / periods_per_year)
    earnings = _money(
        sum(
            (adjustment.amount for adjustment in adjustments if adjustment.item_type == "earning"),
            Decimal("0.00"),
        )
    )
    deductions = _money(
        sum(
            (
                adjustment.amount
                for adjustment in adjustments
                if adjustment.item_type == "deduction"
            ),
            Decimal("0.00"),
        )
    )
    gross = _money(base_salary + earnings)
    niable_pay = _money(
        max(
            Decimal("0.00"),
            base_salary
            + sum(
                (
                    adjustment.amount
                    for adjustment in adjustments
                    if adjustment.item_type == "earning" and adjustment.niable
                ),
                Decimal("0.00"),
            ),
        )
    )
    taxable_pay = _money(
        max(
            Decimal("0.00"),
            base_salary
            + sum(
                (
                    adjustment.amount
                    for adjustment in adjustments
                    if adjustment.item_type == "earning" and adjustment.taxable
                ),
                Decimal("0.00"),
            )
            - sum(
                (
                    adjustment.amount
                    for adjustment in adjustments
                    if adjustment.item_type == "deduction" and adjustment.taxable
                ),
                Decimal("0.00"),
            ),
        )
    )
    tax_state = await _tax_code_for_employee(
        db,
        tenant_id,
        employee,
        payload.payment_date,
    )
    previous_taxable_pay_ytd, previous_paye_tax_ytd = await _previous_paye_ytd(
        db,
        tenant_id,
        employee.id,
        payload,
    )
    paye = calculate_paye(
        gross_pay=gross,
        taxable_pay=taxable_pay,
        tax_code=tax_state["tax_code"],
        tax_basis=tax_state["tax_basis"],
        pay_frequency=payload.pay_frequency,
        period_number=payload.period_number,
        previous_taxable_pay_ytd=previous_taxable_pay_ytd,
        previous_paye_tax_ytd=previous_paye_tax_ytd,
        reference=paye_reference,
    )
    previous_niable_pay_ytd, previous_employee_ni_ytd, previous_employer_ni_ytd = (
        await _previous_ni_ytd(
            db,
            tenant_id,
            employee.id,
            payload,
        )
    )
    national_insurance = calculate_national_insurance(
        niable_pay=niable_pay,
        ni_category=employee.ni_category,
        pay_frequency=payload.pay_frequency,
        period_number=payload.period_number,
        previous_niable_pay_ytd=previous_niable_pay_ytd,
        previous_employee_ni_ytd=previous_employee_ni_ytd,
        previous_employer_ni_ytd=previous_employer_ni_ytd,
        is_director=employee.is_director,
        director_ni_method=employee.director_ni_method,
        reference=ni_reference,
    )
    total_deductions = _money(deductions + paye.paye_tax + national_insurance.employee_ni)
    net = _money(gross - total_deductions)
    if net < Decimal("0.00"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Deductions, PAYE and employee NI cannot exceed gross pay",
        )

    line = PayrollRunLine(
        tenant_id=tenant_id,
        pay_run_id=pay_run_id,
        employee_id=employee.id,
        contract_id=contract.id,
        employee_number=employee.employee_number,
        employee_name=f"{employee.first_name} {employee.last_name}",
        base_salary=base_salary,
        additional_earnings=earnings,
        gross_pay=gross,
        taxable_pay=paye.taxable_pay,
        paye_tax=paye.paye_tax,
        tax_code=paye.tax_code,
        tax_basis=paye.tax_basis,
        tax_allowance=paye.tax_allowance,
        tax_due_to_date=paye.tax_due_to_date,
        tax_paid_to_date=paye.tax_paid_to_date,
        ni_category=national_insurance.ni_category,
        niable_pay=national_insurance.niable_pay,
        employee_ni=national_insurance.employee_ni,
        employer_ni=national_insurance.employer_ni,
        ni_calculation_basis=national_insurance.calculation_basis,
        ni_primary_threshold=national_insurance.primary_threshold,
        ni_secondary_threshold=national_insurance.secondary_threshold,
        ni_upper_earnings_limit=national_insurance.upper_earnings_limit,
        employee_ni_due_to_date=national_insurance.employee_ni_due_to_date,
        employee_ni_paid_to_date=national_insurance.employee_ni_paid_to_date,
        employer_ni_due_to_date=national_insurance.employer_ni_due_to_date,
        employer_ni_paid_to_date=national_insurance.employer_ni_paid_to_date,
        total_deductions=total_deductions,
        net_pay=net,
        currency=contract.currency,
    )
    items = [
        PayrollLineItem(
            tenant_id=tenant_id,
            pay_run_id=pay_run_id,
            pay_run_line_id=pay_run_id,
            employee_id=employee.id,
            item_type="earning",
            code="BASIC",
            description="Base salary",
            amount=base_salary,
            taxable=True,
            pensionable=True,
            niable=True,
            source="contract",
        )
    ]
    for adjustment in adjustments:
        items.append(
            PayrollLineItem(
                tenant_id=tenant_id,
                pay_run_id=pay_run_id,
                pay_run_line_id=pay_run_id,
                employee_id=employee.id,
                item_type=adjustment.item_type,
                code=adjustment.code,
                description=adjustment.description,
                amount=_money(adjustment.amount),
                taxable=adjustment.taxable,
                pensionable=adjustment.pensionable,
                niable=adjustment.niable,
                source="manual",
            )
        )
    items.append(
        PayrollLineItem(
            tenant_id=tenant_id,
            pay_run_id=pay_run_id,
            pay_run_line_id=pay_run_id,
            employee_id=employee.id,
            item_type="deduction",
            code="PAYE",
            description="PAYE income tax",
            amount=paye.paye_tax,
            taxable=False,
            pensionable=False,
            niable=False,
            source="paye",
        )
    )
    items.append(
        PayrollLineItem(
            tenant_id=tenant_id,
            pay_run_id=pay_run_id,
            pay_run_line_id=pay_run_id,
            employee_id=employee.id,
            item_type="deduction",
            code="EE_NI",
            description="Employee National Insurance",
            amount=national_insurance.employee_ni,
            taxable=False,
            pensionable=False,
            niable=False,
            source="national_insurance",
        )
    )
    items.append(
        PayrollLineItem(
            tenant_id=tenant_id,
            pay_run_id=pay_run_id,
            pay_run_line_id=pay_run_id,
            employee_id=employee.id,
            item_type="employer_contribution",
            code="ER_NI",
            description="Employer National Insurance",
            amount=national_insurance.employer_ni,
            taxable=False,
            pensionable=False,
            niable=False,
            source="national_insurance",
        )
    )
    return line, items


async def _paye_reference(db: AsyncSession, tax_year: int) -> PayeReference:
    result = await db.execute(
        select(PayeTaxYearReference).where(
            PayeTaxYearReference.tax_year == tax_year,
            PayeTaxYearReference.region == "uk",
        )
    )
    reference = result.scalar_one_or_none()
    if reference is None:
        return default_paye_reference(tax_year)
    return PayeReference(
        tax_year=reference.tax_year,
        personal_allowance=reference.personal_allowance,
        basic_rate_limit=reference.basic_rate_limit,
        higher_rate_limit=reference.higher_rate_limit,
        basic_rate=reference.basic_rate,
        higher_rate=reference.higher_rate,
        additional_rate=reference.additional_rate,
        emergency_tax_code=reference.emergency_tax_code,
        source=reference.source,
    )


async def _ni_reference(db: AsyncSession, tax_year: int) -> NationalInsuranceReference:
    result = await db.execute(
        select(NationalInsuranceTaxYearReference).where(
            NationalInsuranceTaxYearReference.tax_year == tax_year,
            NationalInsuranceTaxYearReference.region == "uk",
        )
    )
    reference = result.scalar_one_or_none()
    if reference is None:
        return default_ni_reference(tax_year)
    return NationalInsuranceReference(
        tax_year=reference.tax_year,
        lower_earnings_limit=reference.lower_earnings_limit,
        primary_threshold=reference.primary_threshold,
        secondary_threshold=reference.secondary_threshold,
        freeport_upper_secondary_threshold=reference.freeport_upper_secondary_threshold,
        investment_zone_upper_secondary_threshold=(
            reference.investment_zone_upper_secondary_threshold
        ),
        upper_secondary_threshold=reference.upper_secondary_threshold,
        apprentice_upper_secondary_threshold=reference.apprentice_upper_secondary_threshold,
        veterans_upper_secondary_threshold=reference.veterans_upper_secondary_threshold,
        upper_earnings_limit=reference.upper_earnings_limit,
        employee_main_rate=reference.employee_main_rate,
        employee_reduced_rate=reference.employee_reduced_rate,
        employee_deferred_rate=reference.employee_deferred_rate,
        employee_additional_rate=reference.employee_additional_rate,
        employer_rate=reference.employer_rate,
        source=reference.source,
    )


async def _tax_code_for_employee(
    db: AsyncSession,
    tenant_id: UUID,
    employee: Employee,
    payment_date: date,
) -> dict[str, str]:
    result = await db.execute(
        select(TaxCodeHistory)
        .where(
            TaxCodeHistory.tenant_id == tenant_id,
            TaxCodeHistory.employee_id == employee.id,
            TaxCodeHistory.effective_from <= payment_date,
            or_(
                TaxCodeHistory.effective_to.is_(None),
                TaxCodeHistory.effective_to >= payment_date,
            ),
        )
        .order_by(TaxCodeHistory.effective_from.desc(), TaxCodeHistory.created_at.desc())
        .limit(1)
    )
    history = result.scalar_one_or_none()
    if history is not None:
        return {
            "tax_code": history.tax_code,
            "tax_basis": history.tax_basis,
        }
    return {
        "tax_code": employee.tax_code,
        "tax_basis": infer_tax_basis(employee.tax_code),
    }


async def _previous_paye_ytd(
    db: AsyncSession,
    tenant_id: UUID,
    employee_id: UUID,
    payload: PayRunCreate,
) -> tuple[Decimal, Decimal]:
    result = await db.execute(
        select(
            func.coalesce(func.sum(PayrollRunLine.taxable_pay), Decimal("0.00")),
            func.coalesce(func.sum(PayrollRunLine.paye_tax), Decimal("0.00")),
        )
        .join(PayrollRun, PayrollRun.id == PayrollRunLine.pay_run_id)
        .join(PayPeriod, PayPeriod.id == PayrollRun.pay_period_id)
        .where(
            PayrollRunLine.tenant_id == tenant_id,
            PayrollRunLine.employee_id == employee_id,
            PayPeriod.tenant_id == tenant_id,
            PayPeriod.tax_year == payload.tax_year,
            PayPeriod.pay_frequency == payload.pay_frequency,
            PayPeriod.period_number < payload.period_number,
        )
    )
    previous_taxable_pay, previous_paye_tax = result.one()
    return (
        _money(Decimal(str(previous_taxable_pay or "0.00"))),
        _money(Decimal(str(previous_paye_tax or "0.00"))),
    )


async def _previous_ni_ytd(
    db: AsyncSession,
    tenant_id: UUID,
    employee_id: UUID,
    payload: PayRunCreate,
) -> tuple[Decimal, Decimal, Decimal]:
    result = await db.execute(
        select(
            func.coalesce(func.sum(PayrollRunLine.niable_pay), Decimal("0.00")),
            func.coalesce(func.sum(PayrollRunLine.employee_ni), Decimal("0.00")),
            func.coalesce(func.sum(PayrollRunLine.employer_ni), Decimal("0.00")),
        )
        .join(PayrollRun, PayrollRun.id == PayrollRunLine.pay_run_id)
        .join(PayPeriod, PayPeriod.id == PayrollRun.pay_period_id)
        .where(
            PayrollRunLine.tenant_id == tenant_id,
            PayrollRunLine.employee_id == employee_id,
            PayPeriod.tenant_id == tenant_id,
            PayPeriod.tax_year == payload.tax_year,
            PayPeriod.pay_frequency == payload.pay_frequency,
            PayPeriod.period_number < payload.period_number,
        )
    )
    previous_niable_pay, previous_employee_ni, previous_employer_ni = result.one()
    return (
        _money(Decimal(str(previous_niable_pay or "0.00"))),
        _money(Decimal(str(previous_employee_ni or "0.00"))),
        _money(Decimal(str(previous_employer_ni or "0.00"))),
    )


async def _append_ledger_entry(
    db: AsyncSession,
    tenant_id: UUID,
    pay_run: PayrollRun,
    period: PayPeriod,
    lines: list[PayrollRunLine],
    line_items: list[PayrollLineItem],
    *,
    created_by_user_id: UUID | None,
    created_at: datetime,
) -> PayrollLedgerEntry:
    await _lock_tenant_ledger(db, tenant_id)
    previous = await db.execute(
        select(PayrollLedgerEntry)
        .where(PayrollLedgerEntry.tenant_id == tenant_id)
        .order_by(desc(PayrollLedgerEntry.sequence_number))
        .limit(1)
        .with_for_update()
    )
    previous_entry = previous.scalar_one_or_none()
    sequence_number = 1 if previous_entry is None else previous_entry.sequence_number + 1
    previous_hash = None if previous_entry is None else previous_entry.entry_hash

    payload = _ledger_payload(pay_run, period, lines, line_items)
    payload_hash = _hash_json(payload)
    entry_hash = sha256(
        f"{previous_hash or ''}:{payload_hash}:{sequence_number}:pay_run_calculated".encode()
    ).hexdigest()
    entry = PayrollLedgerEntry(
        tenant_id=tenant_id,
        pay_run_id=pay_run.id,
        sequence_number=sequence_number,
        entry_type="pay_run_calculated",
        payload_hash=payload_hash,
        previous_hash=previous_hash,
        entry_hash=entry_hash,
        payload=payload,
        created_by_user_id=created_by_user_id,
        created_at=created_at,
    )
    db.add(entry)
    await db.flush()
    return entry


async def _lock_tenant_ledger(db: AsyncSession, tenant_id: UUID) -> None:
    """Serialize tenant ledger appends before deriving the next chain sequence."""
    bind = db.get_bind()
    if bind.dialect.name != "postgresql":
        return

    await db.execute(
        text("SELECT pg_advisory_xact_lock(:lock_key)"),
        {"lock_key": _tenant_ledger_lock_key(tenant_id)},
    )


def _tenant_ledger_lock_key(tenant_id: UUID) -> int:
    high = tenant_id.int >> 64
    low = tenant_id.int & ((1 << 64) - 1)
    lock_key = (high ^ low) & ((1 << 64) - 1)
    if lock_key >= (1 << 63):
        lock_key -= 1 << 64
    return lock_key


def _ledger_payload(
    pay_run: PayrollRun,
    period: PayPeriod,
    lines: list[PayrollRunLine],
    line_items: list[PayrollLineItem],
) -> dict[str, object]:
    items_by_employee: dict[UUID, list[PayrollLineItem]] = defaultdict(list)
    for item in line_items:
        items_by_employee[item.employee_id].append(item)

    return {
        "calculation_version": pay_run.calculation_version,
        "pay_run_id": str(pay_run.id),
        "pay_period": {
            "id": str(period.id),
            "tax_year": period.tax_year,
            "period_number": period.period_number,
            "pay_frequency": period.pay_frequency,
            "period_start": period.period_start.isoformat(),
            "period_end": period.period_end.isoformat(),
            "payment_date": period.payment_date.isoformat(),
        },
        "totals": {
            "employee_count": pay_run.employee_count,
            "gross_earnings": str(pay_run.gross_earnings),
            "total_paye_tax": str(pay_run.total_paye_tax),
            "total_employee_ni": str(pay_run.total_employee_ni),
            "total_employer_ni": str(pay_run.total_employer_ni),
            "total_deductions": str(pay_run.total_deductions),
            "net_pay": str(pay_run.net_pay),
            "employer_payroll_cost": str(pay_run.employer_payroll_cost),
            "currency": pay_run.currency,
        },
        "lines": [
            {
                "employee_id": str(line.employee_id),
                "employee_number": line.employee_number,
                "employee_name": line.employee_name,
                "contract_id": str(line.contract_id),
                "base_salary": str(line.base_salary),
                "additional_earnings": str(line.additional_earnings),
                "gross_pay": str(line.gross_pay),
                "taxable_pay": str(line.taxable_pay),
                "paye_tax": str(line.paye_tax),
                "tax_code": line.tax_code,
                "tax_basis": line.tax_basis,
                "tax_allowance": str(line.tax_allowance),
                "tax_due_to_date": str(line.tax_due_to_date),
                "tax_paid_to_date": str(line.tax_paid_to_date),
                "ni_category": line.ni_category,
                "niable_pay": str(line.niable_pay),
                "employee_ni": str(line.employee_ni),
                "employer_ni": str(line.employer_ni),
                "ni_calculation_basis": line.ni_calculation_basis,
                "ni_primary_threshold": str(line.ni_primary_threshold),
                "ni_secondary_threshold": str(line.ni_secondary_threshold),
                "ni_upper_earnings_limit": str(line.ni_upper_earnings_limit),
                "employee_ni_due_to_date": str(line.employee_ni_due_to_date),
                "employee_ni_paid_to_date": str(line.employee_ni_paid_to_date),
                "employer_ni_due_to_date": str(line.employer_ni_due_to_date),
                "employer_ni_paid_to_date": str(line.employer_ni_paid_to_date),
                "total_deductions": str(line.total_deductions),
                "net_pay": str(line.net_pay),
                "items": [
                    {
                        "item_type": item.item_type,
                        "code": item.code,
                        "description": item.description,
                        "amount": str(item.amount),
                        "taxable": item.taxable,
                        "pensionable": item.pensionable,
                        "niable": item.niable,
                        "source": item.source,
                    }
                    for item in items_by_employee[line.employee_id]
                ],
            }
            for line in lines
        ],
    }


def _hash_json(value: dict[str, object]) -> str:
    canonical = json.dumps(value, sort_keys=True, separators=(",", ":"))
    return sha256(canonical.encode()).hexdigest()
