"""
Update user role.

Usage:
    python scripts/update_role.py <email> <role>

Example:
    python scripts/update_role.py roval@xfragil.org admin
"""

import asyncio
import os
import sys

# Allow running from the backend/ directory
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.modules.auth.models import User, UserRole


async def update_role(email: str, role_str: str) -> None:
    async with AsyncSessionLocal() as db:
        # Find user
        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        
        if not user:
            print(f"❌ Usuario no encontrado: {email}")
            return
        
        # Validate role
        try:
            new_role = UserRole[role_str]
        except KeyError:
            print(f"❌ Rol inválido: {role_str}")
            print(f"   Roles válidos: {', '.join([r.name for r in UserRole])}")
            return
        
        old_role = user.role
        user.role = new_role
        await db.commit()
        
        print(f"✅ Rol actualizado exitosamente!")
        print(f"   Usuario: {user.email}")
        print(f"   Rol anterior: {old_role.value}")
        print(f"   Rol nuevo: {new_role.value}")


async def main():
    if len(sys.argv) < 3:
        print("Error: Faltan argumentos")
        print("Uso: python scripts/update_role.py <email> <role>")
        print("\nEjemplo: python scripts/update_role.py roval@xfragil.org admin")
        print("\nRoles válidos: admin, athlete")
        sys.exit(1)
    
    email = sys.argv[1]
    role = sys.argv[2]
    
    print(f"\n👤 Actualizando rol para: {email}\n")
    await update_role(email, role)
    print()


if __name__ == "__main__":
    asyncio.run(main())
