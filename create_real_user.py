"""Create real user roval@xfragil.org"""
import asyncio
from datetime import date
from app.core.database import AsyncSessionLocal
from app.core.auth import hash_password
from app.modules.auth.models import User, UserRole
from app.modules.athletes.models import AthleteProfile

async def create():
    async with AsyncSessionLocal() as db:
        # Create user
        user = User(
            email='roval@xfragil.org',
            hashed_password=hash_password('Juanpa00'),
            role=UserRole.athlete,
            is_active=True
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        
        # Create profile
        profile = AthleteProfile(
            user_id=user.id,
            first_name='Juan',
            last_name='Roval',
            birth_date=date(1985, 1, 1),
            ftp_watts=210
        )
        db.add(profile)
        await db.commit()
        
        print(f'✓ Usuario creado: {user.email}')
        print(f'  Password: Juanpa00')
        print(f'  FTP: 210W')

asyncio.run(create())
