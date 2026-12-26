import { get, put, del, head } from "@vercel/blob";
import { update } from "./_lib.js";

// Self-test of the storage path (no user data touched). Open /api/health to see each step.
export async function GET() {
  const steps = [];
  const p = "ledger/health/ping.json";
  const step = async (name, fn) => {
    try { const v = await fn(); steps.push({ name, ok: true, v }); return v; }
    catch (e) { steps.push({ name, ok: false, error: String(e?.message || e), type: e?.constructor?.name }); return null; }
  };
  steps.push({ name: "env", ok: true, v: {
    blobToken: !!process.env.BLOB_READ_WRITE_TOKEN, storeId: !!process.env.BLOB_STORE_ID,
    oidc: !!process.env.VERCEL_OIDC_TOKEN, teamCode: !!process.env.TEAM_PASSWORD,
    twilio: !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SID),
    node: process.version } });
  await step("put", async () => (await put(p, JSON.stringify({ t: Date.now() }), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true })).pathname);
  const etag = await step("get", async () => { const r = await get(p, { access: "private", useCache: false }); await new Response(r.stream).text(); return r.blob.etag; });
  await step("put-ifMatch", async () => (await put(p, JSON.stringify({ t: Date.now() }), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, ifMatch: etag || undefined })).pathname);
  await step("put-binary", async () => (await put("ledger/health/ping.bin", Buffer.from([1, 2, 3]), { access: "private", contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true })).pathname);
  await step("expenses-file", async () => { const r = await get("ledger/expenses.json", { access: "private", useCache: false }); if (!r) return "missing"; const t = await new Response(r.stream).text(); return { bytes: t.length, count: (JSON.parse(t).items || []).length }; });
  // locking diagnostics on a file written like expenses.json
  const L = "ledger/health/lock.json";
  const LO = { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 };
  await step("lock-put1", async () => (await put(L, JSON.stringify({ n: 1 }), LO)).etag || "no-etag-returned");
  const g1 = await step("lock-get", async () => { const r = await get(L, { access: "private", useCache: false }); const t = await new Response(r.stream).text(); return { etag: r.blob.etag, body: t, cc: r.blob.cacheControl }; });
  await step("lock-head", async () => { const h = await head(L); return { etag: h.etag, cc: h.cacheControl }; });
  await step("lock-put-ifMatch-get-etag", async () => (await put(L, JSON.stringify({ n: 2 }), { ...LO, ifMatch: g1?.etag })).etag || "ok");
  await step("lock-get2", async () => { const r = await get(L, { access: "private", useCache: false }); const t = await new Response(r.stream).text(); return { etag: r.blob.etag, body: t }; });
  await step("lock-head2", async () => (await head(L)).etag);
  await step("exp-get-etag", async () => (await get("ledger/expenses.json", { access: "private", useCache: false })).blob.etag);
  await step("exp-head-etag", async () => (await head("ledger/expenses.json")).etag);
  await step("big-file-locked-save", async () => {   // same path a real expense save takes, on a >1 KB file
    const B = "ledger/health/big.json";
    await put(B, JSON.stringify({ pad: "x".repeat(3000), n: 0 }), LO);
    const out = await update(B, {}, (d) => ({ ...d, n: (d.n || 0) + 1 }));
    return out.n;
  });
  await step("del", async () => { await del(["ledger/health/ping.bin"]); return true; });
  return new Response(JSON.stringify({ ok: steps.every(s => s.ok), steps }, null, 2), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
