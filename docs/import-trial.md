# Trial on a real TallyPrime (owner's Windows PC)

Use a NEW DUMMY company. Turn on GST in it (F11) with a dummy GSTIN. Never a real company.

## Steps
1. Start TallySync (`cd agent && npm ci && npm run dev`, or the installed app). Tray icon, Open dashboard, then **Import**. Sync must not be paused.
2. Choose the dummy company. If Tally stops responding here, note it: stop and report.
3. Download sample. Upload it. Send.
4. Upload the same file again. Expect all 9 skipped.
5. Make one ledger per GST Type (Regular with GSTIN, Composition, Unregistered) from the template.
6. Give one existing ledger an alias. Upload a ledger with that alias as its name: expect "Already in Tally".
7. Upload a voucher with a ledger name that does not exist: expect an error before sending.
8. Set Sales voucher numbering to Automatic. Send one Sales with a Number.
9. Send one Purchase with a supplier invoice number. Upload it again.
10. Send a voucher with no Number. Change nothing, quit TallySync, delete `import-run.jsonl` in its data folder, start again, upload again: expect "Same date and amount in Tally". Proves amounts are read.
11. Note the exact numbering method names Tally shows for your voucher types.

## Check in Tally
| Check | Pass? | Notes |
|---|---|---|
| Each voucher: date, amounts, Dr/Cr, party | | |
| Ledger: group, opening balance Dr/Cr, address, state | | |
| Ledger: GSTIN and registration type (TallyPrime 7 may need `LEDGSTREGDETAILS.LIST`) | | |
| Purchase: supplier invoice number in Reference | | |
| Automatic numbering behaviour | | |
| No duplicate entries | | |
| Alias found | | |
| Failed entry shows Tally's reason | | |

Write Tally's exact reply XML for one success and one failure here. Every failed line needs a fix with a test before real use.
