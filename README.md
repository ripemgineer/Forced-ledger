# FORCED partner ledger

Shared expense tracker for the three FORCED partners: who paid what, receipts (PDF/photo), and who owes whom.

Hosted on Vercel. Needs:
- a **private Vercel Blob store** connected to the project (sets `BLOB_READ_WRITE_TOKEN`)
- env var `TEAM_PASSWORD`: one-time team code. Each partner uses it once to create a personal password (stored hashed in ledger/users.json). Name + personal password decide who you are; you can only add, edit and delete your own expenses. To reset someone, delete their entry from ledger/users.json in the Blob store.

Storage: private Blob store "forced-ledger" (fra1), connected 2026-12-09.
