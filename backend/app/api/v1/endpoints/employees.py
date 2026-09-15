"""Employee endpoints."""
from __future__ import annotations

from datetime import date
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.v1.pagination import PageLimit, PageOffset
from app.core.database import set_tenant_context
from app.core.idempotency import (
    complete_idempotency_reservation,
    lookup_idempotency_key,
)
from app.core.paye import infer_tax_basis
from app.core.rbac import AccessContext, require_permission
from app.core.tenancy import resolve_tenant_id
from app.models.employee import Employee
from app.models.paye import TaxCodeHistory
from app.schemas.employee import EmployeeCreate, EmployeeRead, EmployeeUpdate

router = APIRouter()


def _employee_number() -> str:
    return f"EMP-{uuid4().hex[:8].upper()}"


async def _tenant_for_request(
    access: AccessContext,
    requested_tenant_id: UUID | None,
) -> UUID:
    tenant_id = requested_tenant_id or access.tenant_id
    if tenant_id != access.tenant_id and not access.user.is_superuser:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied for requested tenant",
        )
    await set_tenant_context(
        access.db,
        tenant_id,
        is_superuser=access.user.is_superuser,
    )
    return await resolve_tenant_id(access.db, tenant_id)


@router.get("", response_model=list[EmployeeRead])
async def list_employees(
    access: AccessContext = Depends(require_permission("employees:read")),
    limit: PageLimit = 100,
    offset: PageOffset = 0,
    tenant_id: UUID | None = None,
) -> list[EmployeeRead]:
    db = access.db
    resolved_tenant_id = await _tenant_for_request(access, tenant_id)
    stmt = (
        select(Employee)
        .where(Employee.tenant_id == resolved_tenant_id)
        .order_by(Employee.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    result = await db.execute(stmt)
    return [EmployeeRead.model_validate(e) for e in result.scalars().all()]


@router.post("", response_model=EmployeeRead, status_code=status.HTTP_201_CREATED)
async def create_employee(
    payload: EmployeeCreate,
    request: Request,
    access: AccessContext = Depends(require_permission("employees:write")),
) -> EmployeeRead:
    db = access.db
    data = payload.model_dump()
    tenant_id = await _tenant_for_request(access, data["tenant_id"])
    cached, reservation = await lookup_idempotency_key(
        db,
        request,
        payload,
        tenant_id=tenant_id,
    )
    if cached is not None:
        return EmployeeRead.model_validate(cached)

    data.pop("tenant_id")
    employee_number = data.pop("employee_number") or _employee_number()
    employee = Employee(
        **data,
        tenant_id=tenant_id,
        employee_number=employee_number,
    )
    db.add(employee)
    try:
        await db.flush()
        db.add(
            TaxCodeHistory(
                tenant_id=tenant_id,
                employee_id=employee.id,
                tax_code=employee.tax_code,
                tax_basis=infer_tax_basis(employee.tax_code),
                status="active",
                source="employee_create",
                effective_from=employee.employment_start_date,
                context={"seeded_from_employee_record": True},
                created_by_user_id=access.user.id,
            )
        )
        await db.refresh(employee)
        response = EmployeeRead.model_validate(employee)

        if reservation is not None:
            complete_idempotency_reservation(
                reservation,
                response.model_dump(mode="json"),
                status_code=status.HTTP_201_CREATED,
            )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Employee already exists for this tenant",
        ) from exc
    return response


@router.get("/{employee_id}", response_model=EmployeeRead)
async def get_employee(
    employee_id: UUID,
    access: AccessContext = Depends(require_permission("employees:read")),
) -> EmployeeRead:
    employee = await access.db.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )
    return EmployeeRead.model_validate(employee)


@router.patch("/{employee_id}", response_model=EmployeeRead)
async def update_employee(
    employee_id: UUID,
    payload: EmployeeUpdate,
    access: AccessContext = Depends(require_permission("employees:write")),
) -> EmployeeRead:
    """Change part of an employee record.

    Only the fields present in the request body are touched - ``exclude_unset``
    rather than ``exclude_none``, so that clearing an optional field by sending
    an explicit null still works and omitting it still means "leave it alone".

    A tax code change writes to the tax code history and supersedes whatever
    was in force, exactly as recording one on the Tax codes screen does. Left
    to a plain column update, editing a tax code here would move the number
    payroll uses while leaving the audit trail claiming the old one - and the
    audit trail is the thing HMRC asks to see.
    """
    db = access.db
    employee = await db.get(Employee, employee_id)
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found",
        )
    await _tenant_for_request(access, employee.tenant_id)

    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        return EmployeeRead.model_validate(employee)

    new_tax_code = changes.get("tax_code")
    tax_code_changed = new_tax_code is not None and new_tax_code != employee.tax_code

    for field, value in changes.items():
        setattr(employee, field, value)

    # A director must have an appointment date, and somebody who is no longer a
    # director must not keep one. The create path enforces this in the schema;
    # a partial update can arrive with either half missing, so it is enforced
    # against the resulting record rather than against the request.
    if employee.is_director and employee.director_appointment_date is None:
        employee.director_appointment_date = employee.employment_start_date
    elif not employee.is_director:
        employee.director_appointment_date = None

    if tax_code_changed:
        result = await db.execute(
            select(TaxCodeHistory).where(
                TaxCodeHistory.employee_id == employee.id,
                TaxCodeHistory.status == "active",
            )
        )
        for previous in result.scalars():
            previous.status = "superseded"
        db.add(
            TaxCodeHistory(
                tenant_id=employee.tenant_id,
                employee_id=employee.id,
                tax_code=employee.tax_code,
                tax_basis=infer_tax_basis(employee.tax_code),
                status="active",
                source="manual",
                effective_from=date.today(),
                context={"changed_via": "employee_update"},
                created_by_user_id=access.user.id,
            )
        )

    try:
        await db.flush()
        await db.refresh(employee)
        response = EmployeeRead.model_validate(employee)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another employee already uses that email or NI number",
        ) from exc
    return response
