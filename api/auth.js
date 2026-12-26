import { json, route, same, hashPw, update, readJson, makeToken, session, PEOPLE, OWNER, USERS,
  smsReady, smsSend, smsCheck, normPhone, maskPhone } from "./_lib.js";
import { randomBytes } from "node:crypto";

const LOCK_AFTER = 5, LOCK_MS = 10 * 60e3;
const pub = (users) => Object.fromEntries(PEOPLE.map(id => [id, { set: !!users?.[id]?.hash, phone: maskPhone(users?.[id]?.phone) }]));
const strong = (pw) => typeof pw === "string" && pw.length >= 6 && pw.length <= 200;
const setPw = (u, pw) => { u.salt = randomBytes(16).toString("hex"); u.hash = hashPw(pw, u.salt); u.fails = 0; u.lockUntil = 0; u.changedAt = Date.now(); };

export const GET = route(async (request) => {
  const { data } = await readJson(USERS);
  const s = await session(request);
  return json({ people: pub(data), sms: smsReady(), me: s?.who || null, myPhone: s ? maskPhone(data?.[s.who]?.phone) : null, owner: OWNER });
});

export const POST = route(async (request) => {
  let b; try { b = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  const who = String(b.who || "").toLowerCase();
  const act = b.action;

  if (act === "login") {
    if (!PEOPLE.includes(who)) return json({ error: "Pick your name." }, 400);
    let result = null;
    await update(USERS, {}, (users) => {
      const u = users[who];
      if (!u?.hash) { result = { error: "No password yet. Set one up first.", code: "setup" }; return; }
      if (u.lockUntil > Date.now()) { result = { error: `Too many wrong tries. Wait ${Math.ceil((u.lockUntil - Date.now()) / 60e3)} min or reset your password.` }; return; }
      if (same(u.hash, hashPw(String(b.password || ""), u.salt))) {
        result = { token: makeToken(who, u), me: who };
        if (u.fails) { u.fails = 0; return users; }
        return;
      }
      u.fails = (u.fails || 0) + 1;
      if (u.fails >= LOCK_AFTER) { u.lockUntil = Date.now() + LOCK_MS; u.fails = 0; }
      result = { error: "Wrong password." };
      return users;
    });
    return json(result, result.token ? 200 : 401);
  }

  if (act === "setup") {   // first time only, needs the team code
    if (!PEOPLE.includes(who)) return json({ error: "Pick your name." }, 400);
    if (!same(process.env.TEAM_PASSWORD, b.invite)) return json({ error: "Wrong team code." }, 401);
    if (!strong(b.password)) return json({ error: "Use at least 6 characters." }, 400);
    let result = null;
    await update(USERS, {}, (users) => {
      if (users[who]?.hash) { result = { error: "This person already has a password." }; return; }
      users[who] = users[who] || {}; setPw(users[who], b.password);
      result = { token: makeToken(who, users[who]), me: who };
      return users;
    });
    return json(result, result.token ? 200 : 400);
  }

  if (act === "forgot-start") {   // send an SMS code to the phone saved on that account
    if (!smsReady()) return json({ error: "SMS reset isn't switched on yet. Ask Mahmoud to reset it for you." }, 400);
    const { data } = await readJson(USERS);
    const phone = data?.[who]?.phone;
    if (!phone) return json({ error: "No phone number saved on this account. Ask Mahmoud to reset it." }, 400);
    await smsSend(phone);
    return json({ sent: true, phone: maskPhone(phone) });
  }

  if (act === "forgot-finish") {
    if (!smsReady()) return json({ error: "SMS reset isn't switched on." }, 400);
    if (!strong(b.password)) return json({ error: "Use at least 6 characters." }, 400);
    const { data } = await readJson(USERS);
    const phone = data?.[who]?.phone;
    if (!phone || !(await smsCheck(phone, String(b.code || "").trim()))) return json({ error: "That code is wrong or expired." }, 401);
    let tok;
    await update(USERS, {}, (users) => { setPw(users[who], b.password); tok = makeToken(who, users[who]); return users; });
    return json({ token: tok, me: who });
  }

  // ----- everything below needs a session -----
  const s = await session(request);
  if (!s) return json({ error: "Please log in again." }, 401);
  const me = s.who;

  if (act === "change-password") {
    const u = s.users[me];
    if (!same(u.hash, hashPw(String(b.current || ""), u.salt))) return json({ error: "Current password is wrong." }, 401);
    if (!strong(b.password)) return json({ error: "Use at least 6 characters." }, 400);
    let tok;
    await update(USERS, {}, (users) => { setPw(users[me], b.password); tok = makeToken(me, users[me]); return users; });
    return json({ token: tok, me });
  }

  if (act === "phone-start") {   // verify a new phone number by SMS before saving it
    const phone = normPhone(b.phone);
    if (!phone) return json({ error: "Enter a full mobile number, e.g. 05xxxxxxxx or +9665xxxxxxxx." }, 400);
    if (!smsReady()) {             // SMS not set up yet: save it so it's ready later
      await update(USERS, {}, (users) => { users[me].phone = phone; users[me].phoneVerified = false; return users; });
      return json({ saved: true, phone: maskPhone(phone), verified: false });
    }
    await smsSend(phone);
    return json({ sent: true, phone: maskPhone(phone) });
  }

  if (act === "phone-finish") {
    const phone = normPhone(b.phone);
    if (!phone || !(await smsCheck(phone, String(b.code || "").trim()))) return json({ error: "That code is wrong or expired." }, 401);
    await update(USERS, {}, (users) => { users[me].phone = phone; users[me].phoneVerified = true; return users; });
    return json({ saved: true, phone: maskPhone(phone), verified: true });
  }

  if (act === "admin-reset") {   // Mahmoud can give a partner a one-time temporary password
    if (me !== OWNER) return json({ error: "Only Mahmoud can do this." }, 403);
    if (!PEOPLE.includes(who) || who === me) return json({ error: "Pick a partner." }, 400);
    const temp = randomBytes(4).toString("hex");
    await update(USERS, {}, (users) => { users[who] = users[who] || {}; setPw(users[who], temp); return users; });
    return json({ temp });
  }

  return json({ error: "Unknown action." }, 400);
});
