from sqlalchemy import inspect
from sqlmodel import SQLModel

from .handler import models  # Register all Handler tables with SQLModel.


def initialise_database(engine):
    """Upgrade the original P2 operation table and keep its transcripts intact."""
    with engine.begin() as conn:
        conn.exec_driver_sql("BEGIN IMMEDIATE")
        schema = inspect(conn)
        legacy = schema.has_table("operation") and any(
            column["name"] == "transcript" for column in schema.get_columns("operation")
        )
        if legacy:
            conn.exec_driver_sql("ALTER TABLE operation RENAME TO p2_operation_archive")
        SQLModel.metadata.create_all(conn)
        if legacy:
            conn.exec_driver_sql("""
                INSERT INTO operation
                    (id, analysis_id, mode, status, scammer_email, started_at, persona_json, turn_count)
                SELECT id, analysis_id, mode, status, scammer_email, started_at, '{}', 0
                FROM p2_operation_archive
            """)
            conn.exec_driver_sql("""
                INSERT INTO message (op_id, role, text, channel, ts)
                SELECT id, 'scammer', transcript, mode, started_at FROM p2_operation_archive
            """)
