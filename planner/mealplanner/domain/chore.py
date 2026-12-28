"""Household chores: which ones exist, and the record that one is done for a day."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime

FREEZER = "freezer"  # take tomorrow's frozen food out
CHORES = frozenset({FREEZER})


@dataclass(frozen=True)
class ChoreCompletion:
    chore: str
    date: date
    done_by: str
    done_at: datetime
