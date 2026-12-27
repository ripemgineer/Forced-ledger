# FORCED partner ledger

Shared expense dashboard for the three FORCED partners: who paid what, receipts (PDF/photo), analytics, and who owes whom.
Installable on iPhone via Safari > Share > Add to Home Screen (PWA: `manifest.webmanifest`, `icons/`).

Hosted on Vercel (static `index.html` + functions in `api/`). Needs:
- a **private Vercel Blob store** connected to the project (sets `BLOB_READ_WRITE_TOKEN`)
- `TEAM_PASSWORD`: one-time team code. Each partner uses it once to create a personal password (scrypt hash in `ledger/users.json`).
- optional `SESSION_SECRET`: signs login sessions (falls back to the Blob token). Changing it logs everyone out.
- optional SMS password reset (Twilio Verify): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID`. Without these, Mahmoud resets partners from Settings (temporary password).

Rules: you can only add, edit and delete your own expenses. 5 wrong passwords lock that account for 10 minutes. Changing a password ends that person's other sessions.

API: `/api/auth` (login, setup, forgot-start/finish, change-password, phone-start/finish, admin-reset), `/api/expenses`, `/api/receipt` (uploads up to 4.4 MB), `/api/upload` (direct uploads for bigger files), `/api/health` (storage self-test).

Functions run in Frankfurt (`regions` in `vercel.json`), next to the storage. Keep the two in the same region: every request reads storage.

Fonts are served from `fonts/` (open licences in `fonts/LICENSES.txt`). They are cached for a year, so give a changed font a new file name.

Notifications: each partner turns them on per device in Settings (on iPhone, only from the Home Screen app). When someone adds, edits or deletes an expense, the other partners get a push notification. `api/push.js` keeps the devices and the generated push keys in `ledger/push.json`; `sw.js` shows the alerts. Logging out or changing a password stops alerts on devices that were left logged in.

Storage: private Blob store "forced-ledger" (fra1). Data: `ledger/expenses.json`, `ledger/users.json`, `ledger/receipts/`.
