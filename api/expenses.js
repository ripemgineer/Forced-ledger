import { json, route, session, signedToken, loadItems, mutateItems, newId, removeBlob, CATS } from "./_lib.js";
import { announce } from "./_push.js";

const str = (v, n) => String(v ?? "").trim().slice(0, n);

export const GET = route(async (request) => {
  if (!signedToken(request)) return json({ error: "Please log in again." }, 401);
  const [s, items] = await Promise.all([session(request), loadItems()]);
  if (!s) return json({ error: "Please log in again." }, 401);
  return json({ items, me: s.who });
});

export const POST = route(async (request) => {
  const s = await session(request);
  if (!s) return json({ error: "Please log in again." }, 401);
  const me = s.who;
  let b; try { b = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  const amount = Math.round(Number(String(b.amount).replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/,/g, "")) * 100) / 100;
  const what = str(b.what, 120);
  if (!what) return json({ error: "Write what it was for." }, 400);
  if (!(amount > 0) || amount > 10_000_000) return json({ error: "Enter an amount above 0." }, 400);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : new Date().toISOString().slice(0, 10);
  let receipt = null;
  if (b.receipt && typeof b.receipt.p === "string" && b.receipt.p.startsWith("ledger/receipts/")) {
    receipt = { p: b.receipt.p, name: str(b.receipt.name, 120), type: str(b.receipt.type, 80), size: Number(b.receipt.size) || 0 };
  }
  const id = typeof b.id === "string" && /^[\w-]{6,30}$/.test(b.id) ? b.id : newId();
  let old = null, denied = false, before = null, after = null;
  const items = await mutateItems(list => {
    const i = list.findIndex(x => x.id === id);
    const prev = i >= 0 ? list[i] : null;
    if (prev && prev.by !== me) { denied = true; return undefined; }
    const rec = {
      id, what, amount, date, by: me,
      cat: CATS.includes(b.cat) ? b.cat : "Other",
      vendor: str(b.vendor, 80), note: str(b.note, 400), receipt,
      createdAt: prev?.createdAt || Number(b.createdAt) || Date.now(), updatedAt: Date.now(),
    };
    old = prev?.receipt?.p && prev.receipt.p !== receipt?.p ? prev.receipt.p : null;
    before = prev; after = rec;
    if (i >= 0) list[i] = rec; else list.push(rec);
    return list;
  });
  if (denied) return json({ error: "You can only edit your own expenses." }, 403);
  if (old) await removeBlob(old);
  const same = before && ["what", "amount", "date", "cat", "vendor", "note"].every(k => before[k] === after[k]) && before.receipt?.p === after.receipt?.p;
  // An undone delete sends the whole old expense back, including updatedAt; the form never does.
  if (!same) announce(me, before ? "edited" : b.updatedAt ? "restored" : "added", after, before);
  return json({ items, me });
});

export const DELETE = route(async (request) => {
  const s = await session(request);
  if (!s) return json({ error: "Please log in again." }, 401);
  const me = s.who;
  const q = new URL(request.url).searchParams;
  const id = q.get("id") || "", keep = q.get("keep") === "1";
  let gone = null, denied = false;
  const items = await mutateItems(list => {
    gone = list.find(x => x.id === id) || null;
    if (!gone) return undefined;
    if (gone.by !== me) { denied = true; gone = null; return undefined; }
    return list.filter(x => x.id !== id);
  });
  if (denied) return json({ error: "You can only delete your own expenses." }, 403);
  if (gone?.receipt?.p && !keep) await removeBlob(gone.receipt.p);
  if (gone) announce(me, "deleted", gone);
  return json({ items, me, deleted: gone });
});
