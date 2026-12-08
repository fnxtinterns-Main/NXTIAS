"""Shared pytest fixtures for NXT IAS test suite."""

from django.core.management import call_command
import pytest


@pytest.fixture(autouse=True)
def seeded_db(db):
    call_command("seed_nxtias", demo=True)
