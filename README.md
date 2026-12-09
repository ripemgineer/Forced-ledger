# FORCED partner ledger

Shared expense tracker for the three FORCED partners: who paid what, receipts (PDF/photo), and who owes whom.

Hosted on Vercel. Needs:
- a **private Vercel Blob store** connected to the project (sets `BLOB_READ_WRITE_TOKEN`)
- env vars `PASS_MAHMOUD`, `PASS_OMAR`, `PASS_MUHAMMED`: each partner's personal password (must all differ). The password decides who you are; you can only add, edit and delete your own expenses.

Storage: private Blob store "forced-ledger" (fra1), connected 2026-12-09.
