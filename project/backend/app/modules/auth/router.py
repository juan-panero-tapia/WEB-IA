from fastapi import APIRouter, HTTPException, status

from app.core.deps import CurrentUser, DB
from app.modules.auth import service
from app.modules.auth.schemas import ChangePasswordBody, LoginRequest, RefreshRequest, RegisterRequest, TokenResponse, UserOut
from app.modules.auth import repository
from app.shared.schemas import ok

# Any changes to these routes must be reflected in docs/api-reference.md
router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: DB):
    return await service.login(db, body.email, body.password)


@router.post("/register", response_model=TokenResponse, status_code=201)
async def register(body: RegisterRequest, db: DB):
    return await service.register(db, body)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: DB):
    return await service.refresh(db, body.refresh_token)


@router.post("/logout")
async def logout(_: CurrentUser):
    # JWT is stateless — logout is handled client-side by discarding tokens.
    # A future sprint can add a Redis token blocklist if needed.
    return ok({"message": "Logged out"})


@router.get("/me")
async def me(payload: CurrentUser, db: DB):
    user = await repository.get_user_by_id(db, int(payload["sub"]))
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return ok(UserOut.model_validate(user))


@router.post("/change-password")
async def change_password(body: ChangePasswordBody, payload: CurrentUser, db: DB):
    await service.change_password(db, int(payload["sub"]), body.current_password, body.new_password)
    return ok({"message": "Password updated"})
