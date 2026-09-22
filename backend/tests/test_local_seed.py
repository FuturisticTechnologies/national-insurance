"""Startup seeding of the development admin and default tenant."""
from __future__ import annotations

from uuid import UUID

import pytest
from app.core import database
from app.core.payroll_framework import DEFAULT_TENANT_ID
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from structlog.testing import capture_logs


def test_seed_runs_in_the_default_tenant_context(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Without it, FORCE ROW LEVEL SECURITY hides and blocks the tenant rows."""
    real = database.set_tenant_context
    seen: list[UUID] = []

    async def spy(session, tenant_id: UUID, **kwargs) -> None:  # type: ignore[no-untyped-def]
        seen.append(tenant_id)
        await real(session, tenant_id, **kwargs)

    monkeypatch.setattr(database, "set_tenant_context", spy)
    client.portal.call(database.init_local_database)

    assert seen == [DEFAULT_TENANT_ID]


def test_seed_failure_is_logged(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def failing_session():  # type: ignore[no-untyped-def]
        raise OperationalError(
            "SELECT", {}, Exception('permission denied for table "tenants"')
        )

    monkeypatch.setattr(database, "AsyncSessionLocal", failing_session)
    with capture_logs() as logs:
        client.portal.call(database.init_local_database)

    assert [
        (entry["log_level"], entry["event"], entry["reason"]) for entry in logs
    ] == [("error", "database.seed_failed", 'permission denied for table "tenants"')]
