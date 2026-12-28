"""HTTP tests for the shared "done" state of household chores."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from mealplanner.entrypoints.db_cli import import_inputs
from mealplanner.entrypoints.http.app import create_app

from auth_helpers import logged_in_client, login
from test_read_api import source_repository
from test_shopping_trips_api import ROOT, fail, ok

NOW = datetime(2026, 10, 20, 23, 0, tzinfo=timezone.utc)
URL = "/api/v1/chores/freezer/2026-10-20"
OPEN = {"chore": "freezer", "date": "2026-10-20", "done": False, "done_by": None, "done_at": None}


@pytest.fixture
def app(tmp_path):
    path = tmp_path / "plans.db"
    import_inputs(path, ROOT / "data")
    return create_app(db_path=path, clock=lambda: NOW)


def test_done_is_shared_and_can_be_undone(app) -> None:
    client, visitor = logged_in_client(app), app.test_client()
    assert ok(visitor.get(URL), 200, "Chore") == OPEN
    done = ok(client.put(URL), 200, "Chore")
    assert done == {**OPEN, "done": True, "done_by": "tester", "done_at": NOW.isoformat()}
    assert ok(visitor.get(URL), 200, "Chore") == done
    assert ok(visitor.get("/api/v1/chores/freezer/2026-10-21"), 200, "Chore")["done"] is False
    assert ok(client.delete(URL), 200, "Chore") == OPEN
    assert ok(client.delete(URL), 200, "Chore") == OPEN


def test_the_first_person_stays_on_record(app) -> None:
    first = logged_in_client(app)
    ok(first.put(URL), 200)
    second = login(app.test_client(), app, username="second")
    assert ok(second.put(URL), 200, "Chore")["done_by"] == "tester"


def test_changes_need_a_login(app) -> None:
    visitor = app.test_client()
    fail(visitor.put(URL), 401, "unauthenticated")
    fail(visitor.delete(URL), 401, "unauthenticated")
    assert ok(visitor.get(URL), 200, "Chore") == OPEN


def test_unknown_chore_and_bad_dates(app) -> None:
    client = logged_in_client(app)
    fail(client.get("/api/v1/chores/dishes/2026-10-20"), 404, "chore_not_found")
    for day in ("2026-02-30", "20261020", "tomorrow"):
        fail(client.put(f"/api/v1/chores/freezer/{day}"), 400, "invalid_request")


def test_without_a_database_nothing_is_done_and_changes_are_refused() -> None:
    app = create_app(source_repository())
    client = logged_in_client(app)
    assert ok(client.get(URL), 200, "Chore") == OPEN
    fail(client.put(URL), 403, "read_only")
