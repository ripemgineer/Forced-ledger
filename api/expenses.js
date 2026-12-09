import { json, whoAmI, load, mutate, newId, removeBlob } from "./_lib.js";

const CATS = ["Fabric & materials","Tailor","Printing (DTF / ink)","Packaging","Marketing & ads","Website & apps","Shipping & delivery","Samples","Equipment","Other"];
const str = (v, n) => String(v ?? "").trim().slice(0, n);

export async function GET(request) {
  const me = await whoAmI(request);
  if (!me) return json({ error: "unauthorized" }, 401);
  const { items } = await load();
  return json({ items, me });
}

export async function POST(request) {
  const me = await whoAmI(request);
  if (!me) return json({ error: "unauthorized" }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const amount = Math.round(Number(b.amount) * 100) / 100;
  const what = str(b.what, 120);
  if (!what || !(amount > 0) || amount > 10000000) return json({ error: "Add what it was for and an amount above 0." }, 400);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : new Date().toISOString().slice(0, 10);
  let receipt = null;
  if (b.receipt && typeof b.receipt.p === "string" && b.receipt.p.startsWith("ledger/receipts/")) {
    receipt = { p: b.receipt.p, name: str(b.receipt.name, 120), type: str(b.receipt.type, 80) };
  }
  const id = typeof b.id === "string" && /^[\w-]{6,30}$/.test(b.id) ? b.id : newId();
  let oldReceipt = null, denied = false;
  const items = await mutate(list => {
    const i = list.findIndex(x => x.id === id);
    const prev = i >= 0 ? list[i] : null;
    if (prev && prev.by !== me) { denied = true; return list; }
    const rec = {
      id, what, amount, date, by: me,
      cat: CATS.includes(b.cat) ? b.cat : "Other",
      note: str(b.note, 300), receipt,
      createdAt: prev?.createdAt || Date.now(), updatedAt: Date.now(),
      addedBy: prev?.addedBy || me,
    };
    oldReceipt = prev?.receipt?.p && prev.receipt.p !== receipt?.p ? prev.receipt.p : null;
    if (i >= 0) list[i] = rec; else list.push(rec);
    return list;
  });
  if (denied) return json({ error: "You can only edit your own expenses." }, 403);
  if (oldReceipt) await removeBlob(oldReceipt);
  return json({ items, me });
}

export async function DELETE(request) {
  const me = await whoAmI(request);
  if (!me) return json({ error: "unauthorized" }, 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  const keepFile = new URL(request.url).searchParams.get("keep") === "1";
  let gone = null, denied = false;
  const items = await mutate(list => {
    gone = list.find(x => x.id === id) || null;
    if (gone && gone.by !== me) { denied = true; gone = null; return list; }
    return list.filter(x => x.id !== id);
  });
  if (denied) return json({ error: "You can only delete your own expenses." }, 403);
  if (gone?.receipt?.p && !keepFile) await removeBlob(gone.receipt.p);
  return json({ items, me, deleted: gone });
}
