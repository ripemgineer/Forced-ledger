import { get, put, del } from "@vercel/blob";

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
  await step("del", async () => { await del(["ledger/health/ping.bin"]); return true; });
  return new Response(JSON.stringify({ ok: steps.every(s => s.ok), steps }, null, 2), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
