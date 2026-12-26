import { get, put } from "@vercel/blob";
import { json, route, session, newId } from "./_lib.js";

const OK = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif|gif))$/;

export const POST = route(async (request) => {
  if (!(await session(request))) return json({ error: "Please log in again." }, 401);
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!OK.test(type)) return json({ error: "Receipts must be a PDF or a photo (JPG, PNG, HEIC)." }, 400);
  const buf = Buffer.from(await request.arrayBuffer());
  if (!buf.length) return json({ error: "The file is empty." }, 400);
  if (buf.length > 4.4 * 1024 * 1024) return json({ error: "The file is over 4 MB. Use a smaller PDF or a photo." }, 413);
  let name = "receipt";
  try { name = decodeURIComponent(request.headers.get("x-filename") || "receipt"); } catch {}
  name = name.replace(/[^\w.\-]+/g, "_").slice(-80) || "receipt";
  const p = `ledger/receipts/${newId()}-${name}`;
  await put(p, buf, { access: "private", contentType: type, addRandomSuffix: false });
  return json({ p, name, type, size: buf.length });
});

export const GET = route(async (request) => {
  if (!(await session(request))) return json({ error: "Please log in again." }, 401);
  const p = new URL(request.url).searchParams.get("p") || "";
  if (!p.startsWith("ledger/receipts/")) return json({ error: "Not found." }, 404);
  const r = await get(p, { access: "private" });
  if (!r || !r.stream) return json({ error: "Not found." }, 404);
  return new Response(r.stream, { headers: { "content-type": r.blob.contentType || "application/octet-stream", "cache-control": "private, max-age=3600" } });
});
