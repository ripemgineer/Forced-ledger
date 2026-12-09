import { get, put } from "@vercel/blob";
import { json, whoAmI, newId } from "./_lib.js";

const OK = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif|gif))$/;

export async function POST(request) {
  if (!(await whoAmI(request))) return json({ error: "unauthorized" }, 401);
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (!OK.test(type)) return json({ error: "Only PDF or image files." }, 400);
  const buf = Buffer.from(await request.arrayBuffer());
  if (!buf.length) return json({ error: "Empty file." }, 400);
  if (buf.length > 4.4 * 1024 * 1024) return json({ error: "File is over 4 MB." }, 413);
  let name = "receipt";
  try { name = decodeURIComponent(request.headers.get("x-filename") || "receipt"); } catch {}
  name = name.replace(/[^\w.\-]+/g, "_").slice(-80) || "receipt";
  const p = `ledger/receipts/${newId()}-${name}`;
  await put(p, buf, { access: "private", contentType: type, addRandomSuffix: false });
  return json({ p, name, type });
}

export async function GET(request) {
  if (!(await whoAmI(request))) return json({ error: "unauthorized" }, 401);
  const p = new URL(request.url).searchParams.get("p") || "";
  if (!p.startsWith("ledger/receipts/")) return json({ error: "not found" }, 404);
  const r = await get(p, { access: "private" });
  if (!r || !r.stream) return json({ error: "not found" }, 404);
  return new Response(r.stream, {
    headers: { "content-type": r.blob.contentType || "application/octet-stream", "cache-control": "private, no-store" },
  });
}
