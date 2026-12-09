import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { timingSafeEqual, randomBytes } from "node:crypto";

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

// Each partner has a personal password (PASS_MAHMOUD, PASS_OMAR, PASS_MUHAMMED).
// The password decides who you are, so nobody can add or edit as someone else.
export function whoAmI(request) {
  const got = request.headers.get("x-team-key") || "";
  if (!got) return null;
  return PEOPLE.find(id => same(process.env["PASS_" + id.toUpperCase()] || "", got)) || null;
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
