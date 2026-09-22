"""User accounts and their role in a tenant.

Until now the only way to have an account was to be the admin the application
seeds at startup, which made role-based access untestable: every session was a
superuser, so every screen looked the same and every permission was granted.

A user is created with a role, and the role is what the token carries and what
every endpoint checks. The role assignment is a row in user_tenant_roles, so
the same person can hold different roles for different employers - which is the
point of the table, and why the role is not simply a column on the user.
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.v1.pagination import PageLimit, PageOffset
from app.core.database import set_tenant_context
from app.core.rbac import AccessContext, require_permission
from app.core.security import hash_password
from app.models.rbac import Role, UserTenantRole
from app.models.user import User
from app.schemas.user import UserCreate, UserRead

router = APIRouter()


@router.get("", response_model=list[UserRead])
async def list_users(
    access: AccessContext = Depends(require_permission("rbac:manage")),
    limit: PageLimit = 100,
    offset: PageOffset = 0,
) -> list[UserRead]:
    db = access.db
    await set_tenant_context(db, access.tenant_id, is_superuser=access.user.is_superuser)

    result = await db.execute(
        select(User, Role)
        .join(UserTenantRole, UserTenantRole.user_id == User.id, isouter=True)
        .join(Role, Role.id == UserTenantRole.role_id, isouter=True)
        .order_by(User.email)
        .limit(limit)
        .offset(offset)
    )
    users: list[UserRead] = []
    for user, role in result.all():
        users.append(
            UserRead(
                id=user.id,
                email=user.email,
                full_name=user.full_name,
                role=role.code if role is not None else user.role,
                is_active=user.is_active,
                is_superuser=user.is_superuser,
                created_at=user.created_at,
            )
        )
    return users


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    access: AccessContext = Depends(require_permission("rbac:manage")),
) -> UserRead:
    """Create an account and give it a role in the current tenant.

    The role must be one the system defines. Accepting a free-text role would
    produce an account whose token carries a role no policy matches, which
    fails as "no permissions" rather than as "unknown role" - a confusing way
    to discover a typo.
    """
    db = access.db
    tenant_id = access.tenant_id
    await set_tenant_context(db, tenant_id, is_superuser=access.user.is_superuser)

    role = (
        await db.execute(select(Role).where(Role.code == payload.role))
    ).scalar_one_or_none()
    if role is None:
        known = (await db.execute(select(Role.code).order_by(Role.code))).scalars().all()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unknown role '{payload.role}'. Known roles: {', '.join(known)}.",
        )

    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        # The column is a coarse label kept in step with the assignment below;
        # user_tenant_roles is what actually grants anything.
        role=payload.role,
        is_active=True,
        is_superuser=False,
    )
    db.add(user)

    try:
        await db.flush()
        db.add(UserTenantRole(user_id=user.id, tenant_id=tenant_id, role_id=role.id))
        await db.flush()
        response = UserRead(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=role.code,
            is_active=user.is_active,
            is_superuser=user.is_superuser,
            created_at=user.created_at,
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists",
        ) from exc
    return response


@router.get("/{user_id}", response_model=UserRead)
async def get_user(
    user_id: UUID,
    access: AccessContext = Depends(require_permission("rbac:manage")),
) -> UserRead:
    db = access.db
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    assignment = (
        await db.execute(
            select(Role)
            .join(UserTenantRole, UserTenantRole.role_id == Role.id)
            .where(UserTenantRole.user_id == user.id)
        )
    ).scalar_one_or_none()
    return UserRead(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=assignment.code if assignment else user.role,
        is_active=user.is_active,
        is_superuser=user.is_superuser,
        created_at=user.created_at,
    )
