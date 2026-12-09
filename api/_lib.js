import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { timingSafeEqual, randomBytes, scryptSync } from "node:crypto";

export const FILE = "ledger/expenses.json";
export const PEOPLE = ["mahmoud", "omar", "muhammed"];

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const same = (want, got) => {
  if (!want) return false;
  const a = Buffer.from(want), b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
};

export const USERS = "ledger/users.json";

async function readJson(path) {
  const r = await get(path, { access: "private", useCache: false });
  if (!r || !r.stream) return { data: null, etag: null };
  try { return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag || null }; }
  catch { return { data: null, etag: r.blob.etag || null }; }
}

const hash = (pw, salt) => scryptSync(pw, salt, 32).toString("hex");

// Each partner sets a personal password the first time (needs the TEAM_PASSWORD invite code).
// After that, the name + personal password decide who you are, so nobody can act as someone else.
export async function whoAmI(request) {
  const who = (request.headers.get("x-who") || "").toLowerCase();
  const pw = request.headers.get("x-team-key") || "";
  if (!PEOPLE.includes(who) || !pw) return null;
  const { data } = await readJson(USERS);
  const u = data && data[who];
  if (!u) return null;
  return same(u.hash, hash(pw, u.salt)) ? who : null;
}

export async function setupUser(who, invite, pw) {
  if (!PEOPLE.includes(who)) return "Pick your name.";
  if (!same(process.env.TEAM_PASSWORD || "", invite || "")) return "Wrong team code.";
  if (!pw || pw.length < 6) return "Choose a password of at least 6 characters.";
  for (let i = 0; i < 5; i++) {
    const { data, etag } = await readJson(USERS);
    const users = data || {};
    if (users[who]) return "This person already has a password. Log in instead.";
    const salt = randomBytes(16).toString("hex");
    users[who] = { salt, hash: hash(pw, salt), createdAt: Date.now() };
    const opts = { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 };
    if (etag) opts.ifMatch = etag;
    try { await put(USERS, JSON.stringify(users), opts); return null; }
    catch (e) { if (e instanceof BlobPreconditionFailedError) continue; throw e; }
  }
  return "Busy, try again.";
}

export async function setupStatus() {
  const { data } = await readJson(USERS);
  return Object.fromEntries(PEOPLE.map(id => [id, !!(data && data[id])]));
}

export function newId() {
  return randomBytes(9).toString("base64url");
}

export async function load() {
  const r = await get(FILE, { access: "private", useCache: false });
  if (!r || !r.stream) return { items: [], etag: null };
  const text = await new Response(r.stream).text();
  let items = [];
  try { items = JSON.parse(text).items || []; } catch {}
  return { items, etag: r.blob.etag || null };
}

// Read-modify-write with optimistic locking so two partners saving at once never overwrite each other.
export async function mutate(fn) {
  for (let i = 0; i < 5; i++) {
    const { items, etag } = await load();
    const next = fn(items.slice());
    const opts = {
      access: "private", contentType: "application/json",
      addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60,
    };
    if (etag) opts.ifMatch = etag;
    try {
      await put(FILE, JSON.stringify({ items: next, savedAt: Date.now() }), opts);
      return next;
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError) continue;
      throw e;
    }
  }
  throw new Error("busy");
}

export async function removeBlob(pathname) {
  if (pathname && pathname.startsWith("ledger/receipts/")) {
    try { await del(pathname); } catch {}
  }
}
