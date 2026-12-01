from fastapi import HTTPException, status
from sqlalchemy import case, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import hash_password
from app.modules.athletes.models import AthleteProfile, CoachAthlete, UserPermission
from app.modules.auth.models import User, UserRole
from app.modules.coaches.schemas import CoachAthleteOut, CoachCreate, CoachOut

MAX_ATHLETES_PER_COACH = 8


async def list_coaches(db: AsyncSession) -> list[CoachOut]:
    counts = (
        select(CoachAthlete.coach_id, func.count(CoachAthlete.id).label("athlete_count"))
        .group_by(CoachAthlete.coach_id)
        .subquery()
    )
    rows = (
        await db.execute(
            select(User, AthleteProfile, func.coalesce(counts.c.athlete_count, 0))
            .outerjoin(AthleteProfile, AthleteProfile.user_id == User.id)
            .outerjoin(counts, counts.c.coach_id == User.id)
            .where(User.role.in_([UserRole.coach, UserRole.admin]))
            .order_by(case((User.role == UserRole.admin, 0), else_=1), User.email)
        )
    ).all()

    return [
        CoachOut(
            id=user.id,
            email=user.email,
            first_name=profile.first_name if profile else user.email.split("@")[0],
            last_name=profile.last_name if profile else "",
            is_active=user.is_active,
            athlete_count=int(athlete_count or 0),
            role=getattr(user.role, "value", str(user.role)),
        )
        for user, profile, athlete_count in rows
    ]


async def create_coach(db: AsyncSession, body: CoachCreate) -> CoachOut:
    existing = await db.scalar(select(User).where(User.email == body.email))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(
        email=body.email,
        hashed_password=hash_password(body.password),
        role=UserRole.coach,
    )
    db.add(user)
    await db.flush()

    db.add(
        AthleteProfile(
            user_id=user.id,
            first_name=body.first_name,
            last_name=body.last_name,
        )
    )
    db.add(UserPermission(user_id=user.id, features={}))
    await db.commit()
    await db.refresh(user)

    return CoachOut(
        id=user.id,
        email=user.email,
        first_name=body.first_name,
        last_name=body.last_name,
        is_active=user.is_active,
        athlete_count=0,
        role="coach",
    )


async def _get_coach(db: AsyncSession, coach_id: int) -> User:
    coach = await db.get(User, coach_id)
    if not coach or coach.role not in (UserRole.coach, UserRole.admin):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coach not found")
    return coach


async def list_athletes_for_coach(db: AsyncSession, coach_id: int) -> list[CoachAthleteOut]:
    await _get_coach(db, coach_id)
    rows = (
        await db.execute(
            select(User, AthleteProfile)
            .join(CoachAthlete, CoachAthlete.athlete_id == User.id)
            .outerjoin(AthleteProfile, AthleteProfile.user_id == User.id)
            .where(CoachAthlete.coach_id == coach_id)
            .order_by(AthleteProfile.last_name, AthleteProfile.first_name, User.email)
        )
    ).all()

    return [
        CoachAthleteOut(
            user_id=user.id,
            email=user.email,
            first_name=profile.first_name if profile else user.email.split("@")[0],
            last_name=profile.last_name if profile else "",
            is_active=user.is_active,
            ftp_watts=profile.ftp_watts if profile else None,
        )
        for user, profile in rows
    ]


async def set_athletes_for_coach(
    db: AsyncSession, coach_id: int, athlete_ids: list[int]
) -> list[CoachAthleteOut]:
    await _get_coach(db, coach_id)

    unique_ids = sorted({int(a) for a in athlete_ids})
    if len(unique_ids) > MAX_ATHLETES_PER_COACH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Un entrenador puede tener como máximo {MAX_ATHLETES_PER_COACH} atletas "
                f"asignados (has seleccionado {len(unique_ids)})"
            ),
        )
    if unique_ids:
        rows = (
            await db.execute(
                select(User.id).where(
                    User.id.in_(unique_ids),
                    # Un entrenador o un admin también pueden ser entrenados (encargo de Juan)
                    User.role.in_([UserRole.athlete, UserRole.coach, UserRole.admin]),
                    User.is_active.is_(True),
                )
            )
        ).scalars().all()
        valid_ids = set(rows)
        invalid_ids = [athlete_id for athlete_id in unique_ids if athlete_id not in valid_ids]
        if invalid_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid or inactive athlete ids: {invalid_ids}",
            )

    await db.execute(delete(CoachAthlete).where(CoachAthlete.coach_id == coach_id))
    if unique_ids:
        db.add_all(
            [CoachAthlete(coach_id=coach_id, athlete_id=athlete_id) for athlete_id in unique_ids]
        )
    await db.commit()

    return await list_athletes_for_coach(db, coach_id)
