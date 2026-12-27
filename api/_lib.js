import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { timingSafeEqual, randomBytes, scryptSync, createHmac } from "node:crypto";

export const FILE = "ledger/expenses.json";
export const USERS = "ledger/users.json";
export const PEOPLE = ["mahmoud", "omar", "muhammed"];
export const OWNER = "mahmoud";
export const CATS = ["Fabric & materials", "Tailor", "Printing (DTF / ink)", "Packaging", "Marketing & ads", "Website & apps", "Shipping & delivery", "Samples", "Equipment", "Fees & government", "Other"];

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// Every handler goes through this so failures come back as readable JSON and show in Vercel logs.
export function route(fn) {
  return async (request) => {
    try { return await fn(request); }
    catch (e) {
      console.error("[ledger]", request.method, new URL(request.url).pathname, e);
      const busy = String(e?.message) === "busy";
      return json({ error: busy ? "Someone else saved at the same moment. Try again." : "Server error: " + (e?.message || e) }, busy ? 409 : 500);
    }
  };
}

export const same = (want, got) => {
  if (!want || !got) return false;
  const a = Buffer.from(String(want)), b = Buffer.from(String(got));
  return a.length === b.length && timingSafeEqual(a, b);
};

export const newId = () => randomBytes(9).toString("base64url");
export const hashPw = (pw, salt) => scryptSync(pw, salt, 32).toString("hex");

const OPTS = { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 };

// The CDN can return a weak etag (W/"…") once a file is compressed (over ~1 KB);
// the write API only accepts the strong form, so strip the prefix.
const strong = (e) => (e ? String(e).replace(/^W\//, "") : null);

export async function readJson(path) {
  const r = await get(path, { access: "private", useCache: false });
  if (!r || !r.stream) return { data: null, etag: null };
  const text = await new Response(r.stream).text();
  try { return { data: JSON.parse(text), etag: strong(r.blob.etag) }; }
  catch { return { data: null, etag: strong(r.blob.etag) }; }
}

// Read-modify-write with optimistic locking, so two partners saving at once never overwrite each other.
export async function update(path, empty, fn) {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await readJson(path);
    const cur = data ?? structuredClone(empty);
    const out = await fn(cur);
    if (out === undefined) return cur;          // no change
    const opts = { ...OPTS };
    if (etag) opts.ifMatch = etag;
    else opts.allowOverwrite = false;           // first save: fail if someone else just created the file
    try { await put(path, JSON.stringify(out), opts); return out; }
    catch (e) {
      if (e instanceof BlobPreconditionFailedError || /precondition|already exists/i.test(String(e?.message))) {
        await new Promise(r => setTimeout(r, 120 + Math.random() * 200));
        continue;
      }
      throw e;
    }
  }
  throw new Error("busy");
}

export async function loadItems() {
  const { data } = await readJson(FILE);
  return (data && data.items) || [];
}

export async function mutateItems(fn) {
  const out = await update(FILE, { items: [] }, (d) => {
    const items = fn(d.items || []);
    return items === undefined ? undefined : { items, savedAt: Date.now() };
  });
  return out.items || [];
}

export async function removeBlob(pathname) {
  if (pathname && pathname.startsWith("ledger/receipts/")) {
    try { await del(pathname); } catch (e) { console.error("[ledger] del", e); }
  }
}

/* ---------- sessions ---------- */
const SECRET = () => process.env.SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN || process.env.TEAM_PASSWORD || "forced";
const sign = (s) => createHmac("sha256", SECRET()).update(s).digest("base64url");

export function makeToken(who, user) {
  const body = Buffer.from(JSON.stringify({ u: who, v: (user.hash || "").slice(0, 10), e: Date.now() + 60 * 864e5 })).toString("base64url");
  return body + "." + sign(body);
}

// The signed login on a request, checked without touching storage. Not enough on its own: session() also checks the password hasn't changed.
export function signedToken(request) {
  const h = request.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [body, sig] = tok.split(".");
  if (!body || !sig || !same(sign(body), sig)) return null;
  let p; try { p = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return null; }
  if (!PEOPLE.includes(p.u) || !(p.e > Date.now())) return null;
  return p;
}

// Returns { who, users } for a valid session, else null. Pass `users` if it was already read.
export async function session(request, users) {
  const p = signedToken(request);
  if (!p) return null;
  const data = users === undefined ? (await readJson(USERS)).data : users;
  const u = data && data[p.u];
  if (!u || (u.hash || "").slice(0, 10) !== p.v) return null;   // password changed -> old sessions end
  return { who: p.u, users: data };
}

/* ---------- Twilio Verify (SMS codes) ---------- */
export const smsReady = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SID);

async function twilio(path, params) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN, svc = process.env.TWILIO_VERIFY_SID;
  const r = await fetch(`https://verify.twilio.com/v2/Services/${svc}/${path}`, {
    method: "POST",
    headers: { authorization: "Basic " + Buffer.from(sid + ":" + tok).toString("base64"), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error("SMS service: " + (d.message || r.status));
  return d;
}
export const smsSend = (to) => twilio("Verifications", { To: to, Channel: "sms" });
export const smsCheck = async (to, code) => (await twilio("VerificationCheck", { To: to, Code: code })).status === "approved";

export function normPhone(p) {
  let s = String(p || "").replace(/[^\d+]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  if (/^05\d{8}$/.test(s)) s = "+966" + s.slice(1);      // Saudi local format 05xxxxxxxx
  if (/^5\d{8}$/.test(s)) s = "+966" + s;
  return /^\+\d{8,15}$/.test(s) ? s : null;
}
export const maskPhone = (p) => p ? p.slice(0, 4) + " ••• " + p.slice(-3) : "";
