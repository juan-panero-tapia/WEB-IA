import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.core.database import Base

# Import all models so Alembic discovers them
import app.modules.auth.models  # noqa: F401
import app.modules.athletes.models  # noqa: F401
import app.modules.form.models  # noqa: F401
import app.modules.integrations.models  # noqa: F401
import app.modules.sleep.models  # noqa: F401
import app.modules.stress_tests.models  # noqa: F401
import app.modules.wellness.models  # noqa: F401
import app.modules.reports.models  # noqa: F401
import app.modules.ai_chat.models  # noqa: F401
import app.modules.academy.models  # noqa: F401
import app.modules.measurements.models  # noqa: F401
import app.modules.workout_templates.models  # noqa: F401
import app.modules.dynamics.models  # noqa: F401
import app.modules.trainingpeaks.models  # noqa: F401

config = context.config
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL)

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection):
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    connectable = create_async_engine(settings.DATABASE_URL, poolclass=pool.NullPool)
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
