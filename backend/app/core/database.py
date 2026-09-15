"""Async database engine, session factory and FastAPI dependency."""
from __future__ import annotations

from collections.abc import AsyncIterator
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings
from app.core.logging import get_logger
from app.models import Base
from app.models.user import User

settings = get_settings()
log = get_logger(__name__)

is_sqlite = settings.database_url.startswith("sqlite")

engine_kwargs = {
    "echo": settings.app_debug,
    "future": True,
}
if is_sqlite:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    engine_kwargs.update(
        {
            "pool_pre_ping": True,
            "pool_size": 10,
            "max_overflow": 20,
        }
    )

engine = create_async_engine(settings.database_url, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency that yields a scoped async session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await clear_tenant_context(session)
            await session.close()


async def set_tenant_context(
    session: AsyncSession,
    tenant_id: UUID,
    *,
    is_superuser: bool = False,
) -> None:
    """Set the Postgres tenant context used by row-level security policies."""
    if is_sqlite:
        return
    await session.execute(
        text("SELECT set_config('app.tenant_id', :tenant_id, true)"),
        {"tenant_id": str(tenant_id)},
    )
    await session.execute(
        text("SELECT set_config('app.is_superuser', :is_superuser, true)"),
        {"is_superuser": "true" if is_superuser else "false"},
    )


async def clear_tenant_context(session: AsyncSession) -> None:
    """Clear tenant context before returning pooled Postgres connections."""
    if is_sqlite:
        return
    try:
        await session.execute(
            text("SELECT set_config('app.tenant_id', '', true)")
        )
        await session.execute(
            text("SELECT set_config('app.is_superuser', 'false', true)")
        )
    except SQLAlchemyError:
        return


async def init_local_database() -> None:
    """Create SQLite tables and seed a development admin when possible."""
    if settings.app_env == "production":
        return

    from app.core.payroll_framework import (
        DEFAULT_TENANT,
        DEFAULT_TENANT_ID,
        ROLE_PERMISSION_CODES,
        SYSTEM_PERMISSIONS,
        SYSTEM_ROLES,
    )
    from app.core.security import hash_password
    from app.models.rbac import Permission, Role, RolePermission, UserTenantRole
    from app.models.tenant import Tenant

    try:
        if is_sqlite:
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
                await _migrate_sqlite_m2(connection)
                await _migrate_sqlite_m4(connection)
                await _migrate_sqlite_m5(connection)

        async with AsyncSessionLocal() as session:
            from datetime import date

            from app.core.ni import NI_TAX_YEAR_REFERENCES
            from app.core.paye import PAYE_TAX_YEAR_REFERENCES
            from app.models.ni import NationalInsuranceTaxYearReference
            from app.models.paye import PayeTaxYearReference

            # tenants and user_tenant_roles use FORCE ROW LEVEL SECURITY, so a
            # role that is not a Postgres superuser can neither see nor write
            # them without a tenant context. Seed as the default tenant; the
            # setting lasts until the commit below.
            await set_tenant_context(session, DEFAULT_TENANT_ID)
            tenant = await session.get(Tenant, DEFAULT_TENANT_ID)
            if tenant is None:
                result = await session.execute(
                    select(Tenant).where(Tenant.slug == DEFAULT_TENANT["slug"])
                )
                tenant = result.scalar_one_or_none()
            if tenant is None:
                tenant = Tenant(**DEFAULT_TENANT)
                session.add(tenant)
                await session.flush()

            role_by_code: dict[str, Role] = {}
            for role_data in SYSTEM_ROLES:
                result = await session.execute(
                    select(Role).where(Role.code == role_data["code"])
                )
                role = result.scalar_one_or_none()
                if role is None:
                    role = Role(**role_data)
                    session.add(role)
                    await session.flush()
                role_by_code[role.code] = role

            permission_by_code: dict[str, Permission] = {}
            for permission_data in SYSTEM_PERMISSIONS:
                result = await session.execute(
                    select(Permission).where(Permission.code == permission_data["code"])
                )
                permission = result.scalar_one_or_none()
                if permission is None:
                    permission = Permission(**permission_data)
                    session.add(permission)
                    await session.flush()
                permission_by_code[permission.code] = permission

            for role_code, permission_codes in ROLE_PERMISSION_CODES.items():
                role = role_by_code[role_code]
                for permission_code in permission_codes:
                    permission = permission_by_code[permission_code]
                    result = await session.execute(
                        select(RolePermission).where(
                            RolePermission.role_id == role.id,
                            RolePermission.permission_id == permission.id,
                        )
                    )
                    if result.scalar_one_or_none() is None:
                        session.add(
                            RolePermission(
                                role_id=role.id,
                                permission_id=permission.id,
                            )
                        )

            for reference in PAYE_TAX_YEAR_REFERENCES:
                result = await session.execute(
                    select(PayeTaxYearReference).where(
                        PayeTaxYearReference.tax_year == reference["tax_year"],
                        PayeTaxYearReference.region == reference["region"],
                    )
                )
                if result.scalar_one_or_none() is None:
                    session.add(
                        PayeTaxYearReference(
                            tax_year=reference["tax_year"],
                            region=reference["region"],
                            personal_allowance=reference["personal_allowance"],
                            basic_rate_limit=reference["basic_rate_limit"],
                            higher_rate_limit=reference["higher_rate_limit"],
                            basic_rate=reference["basic_rate"],
                            higher_rate=reference["higher_rate"],
                            additional_rate=reference["additional_rate"],
                            emergency_tax_code=reference["emergency_tax_code"],
                            effective_from=date.fromisoformat(
                                reference["effective_from"]
                            ),
                            effective_to=date.fromisoformat(reference["effective_to"]),
                            source=reference["source"],
                        )
                    )

            for reference in NI_TAX_YEAR_REFERENCES:
                result = await session.execute(
                    select(NationalInsuranceTaxYearReference).where(
                        NationalInsuranceTaxYearReference.tax_year == reference["tax_year"],
                        NationalInsuranceTaxYearReference.region == reference["region"],
                    )
                )
                if result.scalar_one_or_none() is None:
                    session.add(
                        NationalInsuranceTaxYearReference(
                            tax_year=reference["tax_year"],
                            region=reference["region"],
                            lower_earnings_limit=reference["lower_earnings_limit"],
                            primary_threshold=reference["primary_threshold"],
                            secondary_threshold=reference["secondary_threshold"],
                            freeport_upper_secondary_threshold=reference[
                                "freeport_upper_secondary_threshold"
                            ],
                            investment_zone_upper_secondary_threshold=reference[
                                "investment_zone_upper_secondary_threshold"
                            ],
                            upper_secondary_threshold=reference[
                                "upper_secondary_threshold"
                            ],
                            apprentice_upper_secondary_threshold=reference[
                                "apprentice_upper_secondary_threshold"
                            ],
                            veterans_upper_secondary_threshold=reference[
                                "veterans_upper_secondary_threshold"
                            ],
                            upper_earnings_limit=reference["upper_earnings_limit"],
                            employee_main_rate=reference["employee_main_rate"],
                            employee_reduced_rate=reference["employee_reduced_rate"],
                            employee_deferred_rate=reference["employee_deferred_rate"],
                            employee_additional_rate=reference[
                                "employee_additional_rate"
                            ],
                            employer_rate=reference["employer_rate"],
                            effective_from=date.fromisoformat(
                                reference["effective_from"]
                            ),
                            effective_to=date.fromisoformat(reference["effective_to"]),
                            source=reference["source"],
                        )
                    )

            result = await session.execute(
                select(User).where(User.email == settings.local_admin_email)
            )
            user = result.scalar_one_or_none()
            if user is None:
                user = User(
                    email=settings.local_admin_email,
                    full_name="Local Administrator",
                    hashed_password=hash_password(settings.local_admin_password),
                    role="super_admin",
                    is_active=True,
                    is_superuser=True,
                )
                session.add(user)
                await session.flush()

            tenant_owner = role_by_code["tenant_owner"]
            result = await session.execute(
                select(UserTenantRole).where(
                    UserTenantRole.user_id == user.id,
                    UserTenantRole.tenant_id == tenant.id,
                    UserTenantRole.role_id == tenant_owner.id,
                )
            )
            if result.scalar_one_or_none() is None:
                session.add(
                    UserTenantRole(
                        user_id=user.id,
                        tenant_id=tenant.id,
                        role_id=tenant_owner.id,
                        is_active=True,
                    )
                )

            await session.commit()
    except SQLAlchemyError as exc:
        # Liveness can still pass when a native dev database is not running;
        # readiness remains the source of truth for DB availability. Say so,
        # though: without the seed there is no admin and every login is a 401.
        log.error(
            "database.seed_failed",
            reason=str(getattr(exc, "orig", None) or exc),
        )


async def _migrate_sqlite_m2(connection) -> None:  # type: ignore[no-untyped-def]
    """Patch an existing local SQLite M1 database into the M2 shape."""
    from app.core.payroll_framework import DEFAULT_TENANT_ID

    result = await connection.execute(text("PRAGMA table_info(employees)"))
    columns = {row[1] for row in result.fetchall()}
    if not columns:
        return

    additions = {
        "tenant_id": "ALTER TABLE employees ADD COLUMN tenant_id CHAR(32)",
        "employee_number": "ALTER TABLE employees ADD COLUMN employee_number VARCHAR(40)",
        "ni_category": (
            "ALTER TABLE employees ADD COLUMN ni_category VARCHAR(1) NOT NULL DEFAULT 'A'"
        ),
        "employment_status": (
            "ALTER TABLE employees ADD COLUMN employment_status VARCHAR(20) "
            "NOT NULL DEFAULT 'active'"
        ),
    }
    for column, statement in additions.items():
        if column not in columns:
            await connection.execute(text(statement))

    await connection.execute(
        text(
            "UPDATE employees SET tenant_id = :tenant_id "
            "WHERE tenant_id IS NULL OR tenant_id = ''"
        ),
        {"tenant_id": DEFAULT_TENANT_ID.hex},
    )
    await connection.execute(
        text(
            "UPDATE employees "
            "SET employee_number = 'EMP-' || upper(substr(hex(randomblob(4)), 1, 8)) "
            "WHERE employee_number IS NULL OR employee_number = ''"
        )
    )


async def _migrate_sqlite_m4(connection) -> None:  # type: ignore[no-untyped-def]
    """Patch existing local SQLite payroll tables into the M4 PAYE shape."""
    result = await connection.execute(text("PRAGMA table_info(pay_runs)"))
    pay_run_columns = {row[1] for row in result.fetchall()}
    if pay_run_columns and "total_paye_tax" not in pay_run_columns:
        await connection.execute(
            text(
                "ALTER TABLE pay_runs ADD COLUMN total_paye_tax NUMERIC(14, 2) "
                "NOT NULL DEFAULT 0.00"
            )
        )

    result = await connection.execute(text("PRAGMA table_info(payroll_run_lines)"))
    line_columns = {row[1] for row in result.fetchall()}
    if not line_columns:
        return
    additions = {
        "taxable_pay": (
            "ALTER TABLE payroll_run_lines ADD COLUMN taxable_pay NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "paye_tax": (
            "ALTER TABLE payroll_run_lines ADD COLUMN paye_tax NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "tax_code": (
            "ALTER TABLE payroll_run_lines ADD COLUMN tax_code VARCHAR(10) "
            "NOT NULL DEFAULT '1257L'"
        ),
        "tax_basis": (
            "ALTER TABLE payroll_run_lines ADD COLUMN tax_basis VARCHAR(20) "
            "NOT NULL DEFAULT 'cumulative'"
        ),
        "tax_allowance": (
            "ALTER TABLE payroll_run_lines ADD COLUMN tax_allowance NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "tax_due_to_date": (
            "ALTER TABLE payroll_run_lines ADD COLUMN tax_due_to_date NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "tax_paid_to_date": (
            "ALTER TABLE payroll_run_lines ADD COLUMN tax_paid_to_date NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
    }
    for column, statement in additions.items():
        if column not in line_columns:
            await connection.execute(text(statement))


async def _migrate_sqlite_m5(connection) -> None:  # type: ignore[no-untyped-def]
    """Patch existing local SQLite payroll tables into the M5 NI shape."""
    result = await connection.execute(text("PRAGMA table_info(employees)"))
    employee_columns = {row[1] for row in result.fetchall()}
    employee_additions = {
        "is_director": (
            "ALTER TABLE employees ADD COLUMN is_director BOOLEAN NOT NULL DEFAULT 0"
        ),
        "director_ni_method": (
            "ALTER TABLE employees ADD COLUMN director_ni_method VARCHAR(20) "
            "NOT NULL DEFAULT 'annual'"
        ),
        "director_appointment_date": (
            "ALTER TABLE employees ADD COLUMN director_appointment_date DATE"
        ),
    }
    for column, statement in employee_additions.items():
        if employee_columns and column not in employee_columns:
            await connection.execute(text(statement))

    result = await connection.execute(text("PRAGMA table_info(pay_runs)"))
    pay_run_columns = {row[1] for row in result.fetchall()}
    pay_run_additions = {
        "total_employee_ni": (
            "ALTER TABLE pay_runs ADD COLUMN total_employee_ni NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "total_employer_ni": (
            "ALTER TABLE pay_runs ADD COLUMN total_employer_ni NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "employer_payroll_cost": (
            "ALTER TABLE pay_runs ADD COLUMN employer_payroll_cost NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
    }
    for column, statement in pay_run_additions.items():
        if pay_run_columns and column not in pay_run_columns:
            await connection.execute(text(statement))

    result = await connection.execute(text("PRAGMA table_info(payroll_run_lines)"))
    line_columns = {row[1] for row in result.fetchall()}
    line_additions = {
        "ni_category": (
            "ALTER TABLE payroll_run_lines ADD COLUMN ni_category VARCHAR(1) "
            "NOT NULL DEFAULT 'A'"
        ),
        "niable_pay": (
            "ALTER TABLE payroll_run_lines ADD COLUMN niable_pay NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "employee_ni": (
            "ALTER TABLE payroll_run_lines ADD COLUMN employee_ni NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "employer_ni": (
            "ALTER TABLE payroll_run_lines ADD COLUMN employer_ni NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "ni_calculation_basis": (
            "ALTER TABLE payroll_run_lines ADD COLUMN ni_calculation_basis VARCHAR(32) "
            "NOT NULL DEFAULT 'period'"
        ),
        "ni_primary_threshold": (
            "ALTER TABLE payroll_run_lines ADD COLUMN ni_primary_threshold NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "ni_secondary_threshold": (
            "ALTER TABLE payroll_run_lines ADD COLUMN ni_secondary_threshold NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "ni_upper_earnings_limit": (
            "ALTER TABLE payroll_run_lines ADD COLUMN ni_upper_earnings_limit NUMERIC(14, 2) "
            "NOT NULL DEFAULT 0.00"
        ),
        "employee_ni_due_to_date": (
            "ALTER TABLE payroll_run_lines ADD COLUMN employee_ni_due_to_date "
            "NUMERIC(14, 2) NOT NULL DEFAULT 0.00"
        ),
        "employee_ni_paid_to_date": (
            "ALTER TABLE payroll_run_lines ADD COLUMN employee_ni_paid_to_date "
            "NUMERIC(14, 2) NOT NULL DEFAULT 0.00"
        ),
        "employer_ni_due_to_date": (
            "ALTER TABLE payroll_run_lines ADD COLUMN employer_ni_due_to_date "
            "NUMERIC(14, 2) NOT NULL DEFAULT 0.00"
        ),
        "employer_ni_paid_to_date": (
            "ALTER TABLE payroll_run_lines ADD COLUMN employer_ni_paid_to_date "
            "NUMERIC(14, 2) NOT NULL DEFAULT 0.00"
        ),
    }
    for column, statement in line_additions.items():
        if line_columns and column not in line_columns:
            await connection.execute(text(statement))

    result = await connection.execute(text("PRAGMA table_info(payroll_line_items)"))
    item_columns = {row[1] for row in result.fetchall()}
    if item_columns and "niable" not in item_columns:
        await connection.execute(
            text(
                "ALTER TABLE payroll_line_items ADD COLUMN niable BOOLEAN "
                "NOT NULL DEFAULT 1"
            )
        )
