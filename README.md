# FORCED partner ledger

Shared expense tracker for the three FORCED partners: who paid what, receipts (PDF/photo), and who owes whom.

Hosted on Vercel. Needs:
- a **private Vercel Blob store** connected to the project (sets `BLOB_READ_WRITE_TOKEN`)
- env var `TEAM_PASSWORD`: the shared login password
