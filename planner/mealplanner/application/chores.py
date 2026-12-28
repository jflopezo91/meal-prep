"""Mark a chore as done for a day, or not done after all. Everyone in the household sees the same state."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, datetime
from typing import Any

from ..domain.chore import ChoreCompletion
from .ports import ChoreRepository


def chore_view(chore: str, day: date, done: ChoreCompletion | None) -> dict[str, Any]:
    return {
        "chore": chore,
        "date": day.isoformat(),
        "done": done is not None,
        "done_by": done.done_by if done else None,
        "done_at": done.done_at.isoformat() if done else None,
    }


class ChoreService:
    def __init__(self, repository: ChoreRepository, clock: Callable[[], datetime]) -> None:
        self._repository = repository
        self._clock = clock

    def get(self, chore: str, day: date) -> dict[str, Any]:
        return chore_view(chore, day, self._repository.get(chore, day))

    def mark_done(self, chore: str, day: date, username: str) -> dict[str, Any]:
        """Idempotent: whoever marked it first stays on record."""
        self._repository.add(ChoreCompletion(chore, day, username, self._clock()))
        return self.get(chore, day)

    def mark_not_done(self, chore: str, day: date) -> dict[str, Any]:
        self._repository.delete(chore, day)
        return self.get(chore, day)
