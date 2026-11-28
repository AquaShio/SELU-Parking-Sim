from collections.abc import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from app.config import settings

# SQLite connection configuration
connect_args = {"check_same_thread": False} if "sqlite" in settings.database_url else {}

engine = create_engine(
    settings.database_url,
    connect_args=connect_args,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def ensure_schema_migrations():
    """Safely add new columns to existing SQLite databases without dropping data."""
    if "sqlite" not in settings.database_url:
        return
    with engine.begin() as conn:
        player_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(players)"))}
        if player_cols and "vehicle_config" not in player_cols:
            conn.execute(text("ALTER TABLE players ADD COLUMN vehicle_config TEXT"))

        run_cols = {row[1] for row in conn.execute(text("PRAGMA table_info(runs)"))}
        if run_cols and "vehicle_id" not in run_cols:
            conn.execute(text("ALTER TABLE runs ADD COLUMN vehicle_id VARCHAR(50)"))
        if run_cols and "vehicle_plate" not in run_cols:
            conn.execute(text("ALTER TABLE runs ADD COLUMN vehicle_plate VARCHAR(16)"))


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
