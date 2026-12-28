"""Chore routes. Reads are open; changes need a login (app-wide guard) and the SQLite-backed API."""

from __future__ import annotations

import re
import sqlite3
from collections.abc import Callable
from datetime import date
from typing import Any

from ...application.chores import ChoreService, chore_view
from ...domain.chore import CHORES

DATE_PATTERN = re.compile(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")
CHORE_PATH = "/api/v1/chores/<chore>/<day>"


def register_chore_routes(app: Any, error: Callable[..., Any]) -> None:
    from flask import g, jsonify

    def service() -> ChoreService | None:
        return app.config.get("CHORE_SERVICE")

    def respond(chore: str, day: str, use: Callable[[date], dict[str, Any]]):
        if chore not in CHORES:
            return error(404, "chore_not_found", "No such chore.")
        try:
            parsed = date.fromisoformat(day) if DATE_PATTERN.fullmatch(day) else None
        except ValueError:
            parsed = None
        if parsed is None:
            return error(400, "invalid_request", "The date is invalid.",
                         [{"field": "date", "message": "Must be a real date as YYYY-MM-DD."}])
        try:
            return jsonify(use(parsed))
        except (sqlite3.Error, OSError):
            return error(503, "source_unavailable", "The chore data is temporarily unavailable.")

    def read_only():
        return error(403, "read_only", "Changes need the SQLite-backed API (MEALPLANNER_DB).")

    @app.get(CHORE_PATH)
    def get_chore(chore: str, day: str):
        current = service()
        return respond(chore, day, lambda when: current.get(chore, when) if current else chore_view(chore, when, None))

    @app.put(CHORE_PATH)
    def mark_chore_done(chore: str, day: str):
        current = service()
        if current is None:
            return read_only()
        return respond(chore, day, lambda when: current.mark_done(chore, when, g.auth.username))

    @app.delete(CHORE_PATH)
    def mark_chore_not_done(chore: str, day: str):
        current = service()
        if current is None:
            return read_only()
        return respond(chore, day, lambda when: current.mark_not_done(chore, when))
