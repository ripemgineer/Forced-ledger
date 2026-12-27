import * as webpush from "web-push";
import { waitUntil } from "@vercel/functions";
import { readJson, update, USERS, PEOPLE } from "./_lib.js";

const FILE = "ledger/push.json";   // { keys, subs: [{ who, v, sub }] }
const EMPTY = { keys: null, subs: [] };
const MAX_PER_PERSON = 10;
const NAMES = { mahmoud: "Mahmoud", omar: "Omar", muhammed: "Muhammed" };
const CONTACT = "https://forced-ledger.vercel.app";

// Only the browsers' own notification services. The address comes from the client, so never call anything else.
const HOSTS = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/;

// The part of the password hash a login is tied to: changing a password also ends that person's old alerts.
const version = (u) => (u?.hash || "").slice(0, 10);

function clean(sub) {
  try {
    const u = new URL(sub.endpoint);
    if (u.protocol !== "https:" || u.port || !HOSTS.test(u.hostname) || sub.endpoint.length > 1000) return null;
    const { p256dh, auth } = sub.keys;
    if (!/^[\w-]{80,100}=*$/.test(p256dh) || !/^[\w-]{20,30}=*$/.test(auth)) return null;
    return { endpoint: sub.endpoint, keys: { p256dh, auth } };
  } catch { return null; }
}

// The key pair that identifies this app to the notification services. Made once, then kept in storage.
export async function publicKey() {
  const d = await update(FILE, EMPTY, (d) => {
    if (d.keys) return undefined;
    d.keys = webpush.generateVAPIDKeys();
    return d;
  });
  return d.keys.publicKey;
}

export async function subscribe(s, raw) {
  const sub = clean(raw);
  if (!sub) return false;
  const v = version(s.users[s.who]);
  await update(FILE, EMPTY, (d) => {
    const old = d.subs.find(x => x.sub.endpoint === sub.endpoint);
    if (old && old.who === s.who && old.v === v && old.sub.keys.p256dh === sub.keys.p256dh && old.sub.keys.auth === sub.keys.auth) return undefined;
    const rest = d.subs.filter(x => x.sub.endpoint !== sub.endpoint);
    const mine = rest.filter(x => x.who === s.who).slice(-(MAX_PER_PERSON - 1));
    d.subs = [...rest.filter(x => x.who !== s.who), ...mine, { who: s.who, v, sub }];
    return d;
  });
  return true;
}

export async function unsubscribe(s, endpoint) {
  await update(FILE, EMPTY, (d) => {
    const subs = d.subs.filter(x => !(x.who === s.who && x.sub.endpoint === endpoint));
    return subs.length === d.subs.length ? undefined : { ...d, subs };
  });
}

async function send(pick, message) {
  const [{ data }, { data: users }] = await Promise.all([readJson(FILE), readJson(USERS)]);
  if (!data?.keys) return 0;
  const to = data.subs.filter(x => pick(x) && x.v === version(users?.[x.who]));
  const gone = [];
  let sent = 0;
  await Promise.all(to.map(async (x) => {
    try {
      await webpush.sendNotification(x.sub, JSON.stringify(message), {
        vapidDetails: { subject: CONTACT, ...data.keys }, TTL: 3 * 86400, urgency: "high", timeout: 8000,
      });
      sent++;
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) gone.push(x.sub.endpoint);   // turned off or app removed
      else console.error("[ledger] push", x.who, e?.statusCode || "", e?.body || e?.message);
    }
  }));
  if (gone.length) await update(FILE, EMPTY, (d) => ({ ...d, subs: d.subs.filter(x => !gone.includes(x.sub.endpoint)) }));
  return sent;
}

export const sendTest = (who, endpoint) =>
  send(x => x.who === who && x.sub.endpoint === endpoint, { title: "Notifications are on", body: "You'll hear when a partner adds, edits or deletes an expense.", tag: "test" });

const money = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " SAR";

// Tell the other partners. Runs after the reply is sent, so saving is never slower and never fails because of an alert.
export function announce(by, verb, item, before) {
  if (!PEOPLE.includes(by)) return;
  const amount = before && before.amount !== item.amount ? `${money(before.amount)} → ${money(item.amount)}` : money(item.amount);
  waitUntil(send(x => x.who !== by, { title: `${NAMES[by]} ${verb} an expense`, body: `${item.what} · ${amount}`, tag: item.id })
    .catch(e => console.error("[ledger] push", e)));
}
