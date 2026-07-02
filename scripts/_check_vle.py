"""Quick check: voucher_ledger_entries and voucher_inventory_entries row counts."""
from __future__ import annotations

from sqlalchemy import text

from app.config.settings import Settings
from app.database.engine import build_engine

settings = Settings.from_yaml("config.yaml")
engine = build_engine(settings.database)

with engine.connect() as c:
    vle = c.execute(text("SELECT count(*) FROM voucher_ledger_entries")).scalar_one()
    vie = c.execute(text("SELECT count(*) FROM voucher_inventory_entries")).scalar_one()
    amt = c.execute(
        text("SELECT count(*) FROM voucher_ledger_entries WHERE amount != 0")
    ).scalar_one()
    neg = c.execute(
        text("SELECT count(*) FROM voucher_ledger_entries WHERE amount < 0")
    ).scalar_one()
    print(f"ledger_entries={vle}  inventory_entries={vie}")
    print(f"  with_nonzero_amount={amt}  with_negative_amount={neg}")
