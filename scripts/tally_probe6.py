"""Probe round 6 — verify extended Fetch fixes sub-part suppression.

Root cause of empty ledger_entries:
  Fetch on TS_VOC_COLL listed only scalar fields.  TallyPrime then only
  pre-loaded those scalars and suppressed the AllLedgerEntries / AllInventory-
  Entries sub-parts, leaving ledger_entries=0 in the DB.

Fix tested here (TS_PV4_REPORT):
  Fetch list extended to include AllLedgerEntries.LedgerName / Amount /
  IsDeemedPositive.  If this works, each VOUCHER element will contain both
  <PARTYLEDGERNAME> populated AND one or more <ALLLEDGERENTRIES.LIST> children.

BEFORE running:
  1. Press Ctrl+Alt+R inside TallyPrime to reload tallysync_exports.tdl.
  2. Confirm no error dialog.
  3. Run: .venv/Scripts/python scripts/tally_probe6.py

Success looks like:
  <VOUCHER>
    <VOUCHERNUMBER>...</VOUCHERNUMBER>
    <PARTYLEDGERNAME>non-empty</PARTYLEDGERNAME>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>...</LEDGERNAME>
      <AMOUNT>...</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
    ...
  </VOUCHER>
"""

from __future__ import annotations

import os

import requests

HOST    = os.getenv("TALLY_HOST", "localhost")
PORT    = int(os.getenv("TALLY_PORT", "9000"))
URL     = f"http://{HOST}:{PORT}"
COMPANY = os.getenv("TALLYSYNC_TALLY__COMPANY_NAME", "").strip()
HEADERS = {"Content-Type": "text/xml;charset=utf-8"}
TIMEOUT = 60

VOC_FROM = "20250601"
VOC_TO   = "20250630"


def _build(report_name: str, from_date: str = "", to_date: str = "") -> str:
    sv: list[str] = ["<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>"]
    if COMPANY:
        sv.append(f"<SVCURRENTCOMPANY>{COMPANY}</SVCURRENTCOMPANY>")
    if from_date and to_date:
        sv.append(f"<SVFROMDATE>{from_date}</SVFROMDATE>")
        sv.append(f"<SVTODATE>{to_date}</SVTODATE>")
    sv_block = "\n          ".join(sv)
    return (
        "<ENVELOPE>\n"
        "  <HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>\n"
        "  <BODY>\n"
        "    <EXPORTDATA>\n"
        "      <REQUESTDESC>\n"
        f"        <REPORTNAME>{report_name}</REPORTNAME>\n"
        "        <STATICVARIABLES>\n"
        f"          {sv_block}\n"
        "        </STATICVARIABLES>\n"
        "      </REQUESTDESC>\n"
        "    </EXPORTDATA>\n"
        "  </BODY>\n"
        "</ENVELOPE>"
    )


def _send(label: str, xml: str, truncate: int = 5000) -> None:
    print(f"\n{'='*72}")
    print(f"PROBE: {label}")
    print("=" * 72)
    try:
        r = requests.post(URL, data=xml.encode("utf-8"), headers=HEADERS, timeout=TIMEOUT)
        body = r.text
        print(f"HTTP {r.status_code}  len={len(body)}")
        print(body[:truncate])
        if len(body) > truncate:
            print(f"... [{len(body) - truncate} chars truncated]")
    except Exception as exc:
        print(f"ERROR: {exc}")


_send(
    "P_V4 — Voucher: extended Fetch (AllLedgerEntries.*) + AllLedgerEntries sub-part",
    _build("TS_PV4_REPORT", from_date=VOC_FROM, to_date=VOC_TO),
)

print(f"\n{'='*72}")
print("PROBE 6 COMPLETE — paste output back.")
print("=" * 72)
