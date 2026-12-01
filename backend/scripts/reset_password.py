"""
Reset password for a specific user.

Usage:
    python scripts/reset_password.py <email> <new_password>

Example:
    python scripts/reset_password.py roval@example.com admin123
"""

import asyncio
import os
import sys

# Allow running from the backend/ directory
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select

from app.core.auth import hash_password
from app.core.database import AsyncSessionLocal
from app.modules.auth.models import User


async def reset_password(email: str, new_password: str) -> None:
    async with AsyncSessionLocal() as db:
        # Find user
        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        
        if not user:
            print(f"❌ Usuario no encontrado: {email}")
            print("\nUsuarios disponibles:")
            all_users = await db.execute(select(User))
            for u in all_users.scalars():
                print(f"  • {u.email} ({u.role.value})")
            return
        
        # Update password
        user.hashed_password = hash_password(new_password)
        await db.commit()
        
        print(f"✅ Contraseña actualizada exitosamente!")
        print(f"   Usuario: {user.email}")
        print(f"   Rol: {user.role.value}")
        print(f"   Nueva contraseña: {new_password}")


async def main():
    if len(sys.argv) < 3:
        print("Error: Faltan argumentos")
        print("Uso: python scripts/reset_password.py <email> <nueva_contraseña>")
        print("\nEjemplo: python scripts/reset_password.py roval@example.com admin123")
        sys.exit(1)
    
    email = sys.argv[1]
    new_password = sys.argv[2]
    
    print(f"\n🔐 Reseteando contraseña para: {email}\n")
    await reset_password(email, new_password)
    print()


if __name__ == "__main__":
    asyncio.run(main())
