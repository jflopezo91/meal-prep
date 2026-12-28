"""SQLite storage for chores marked as done."""

from __future__ import annotations

import sqlite3
from contextlib import closing
from datetime import date, datetime
from pathlib import Path

from ...domain.chore import ChoreCompletion
from .migrations import connect, open_database


class SqliteChoreRepository:
    """Implements ChoreRepository. One short-lived connection per call."""

    def __init__(self, db_path: Path | str) -> None:
        open_database(db_path).close()  # creates/migrates, like the other SQLite repositories
        self._path = db_path

    def _conn(self) -> closing[sqlite3.Connection]:
        return closing(connect(self._path))

    def get(self, chore: str, day: date) -> ChoreCompletion | None:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT done_by, done_at FROM chore_completions WHERE chore = ? AND date = ?", (chore, day.isoformat())
            ).fetchone()
        return ChoreCompletion(chore, day, row["done_by"], datetime.fromisoformat(row["done_at"])) if row else None

    def add(self, completion: ChoreCompletion) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO chore_completions (chore, date, done_by, done_at) VALUES (?, ?, ?, ?)"
                " ON CONFLICT (chore, date) DO NOTHING",
                (completion.chore, completion.date.isoformat(), completion.done_by, completion.done_at.isoformat()),
            )

    def delete(self, chore: str, day: date) -> None:
        with self._conn() as conn:
            conn.execute("DELETE FROM chore_completions WHERE chore = ? AND date = ?", (chore, day.isoformat()))
