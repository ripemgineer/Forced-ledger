import { json, setupUser, setupStatus } from "./_lib.js";

export async function GET() {
  return json({ claimed: await setupStatus() });
}

export async function POST(request) {
  let b;
  try { b = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const err = await setupUser(String(b.who || "").toLowerCase(), String(b.invite || ""), String(b.password || ""));
  if (err) return json({ error: err }, 400);
  return json({ ok: true });
}
