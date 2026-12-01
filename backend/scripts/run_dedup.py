import asyncio
import os
import sys

# Insert app path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import AsyncSessionLocal
from app.modules.integrations.repository import run_dedup_for_user
from sqlalchemy import select
from app.modules.auth.models import User

async def main():
    async with AsyncSessionLocal() as db:
        # Find all users
        result = await db.execute(select(User))
        users = result.scalars().all()
        
        print("\n── Running manual deduplication for all users ──\n")
        for user in users:
            print(f"Checking user {user.email} (id={user.id})...")
            try:
                merged_count = await run_dedup_for_user(db, user.id)
                print(f"  -> Successfully merged {merged_count} duplicate activities!")
            except Exception as exc:
                print(f"  -> Error running dedup: {exc}")
        print("\nDone!\n")

if __name__ == "__main__":
    asyncio.run(main())
