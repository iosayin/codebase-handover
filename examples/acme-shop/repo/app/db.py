from contextlib import contextmanager

import psycopg

from app.settings import load_settings


@contextmanager
def connect():
    """Open a connection; commit on success, roll back on error."""
    conn = psycopg.connect(load_settings().database_url)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
