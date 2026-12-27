import { json, route, session } from "./_lib.js";
import { publicKey, subscribe, unsubscribe, sendTest } from "./_push.js";

export const GET = route(async (request) => {
  if (!(await session(request))) return json({ error: "Please log in again." }, 401);
  return json({ key: await publicKey() });
});

export const POST = route(async (request) => {
  const s = await session(request);
  if (!s) return json({ error: "Please log in again." }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: "Bad request." }, 400); }

  if (b.action === "on") {
    if (!(await subscribe(s, b.sub))) return json({ error: "This browser's notifications aren't supported." }, 400);
    if (b.test && !(await sendTest(s.who, b.sub.endpoint))) return json({ error: "Couldn't send a test notification. Try again." }, 502);
    return json({ on: true });
  }
  if (b.action === "off") {
    await unsubscribe(s, String(b.endpoint || ""));
    return json({ on: false });
  }
  return json({ error: "Unknown action." }, 400);
});
