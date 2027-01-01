import { DurableObject } from "cloudflare:workers";
import { HOST, verdict } from "./host.js";
import { weather, zipSpot } from "./weather.js";
import { ROOMS, HISTORY_DAYS, HISTORY_MAX, RESERVED, MAX_PEOPLE, OFFLINE_DAYS, RENAME_DAYS, DEVICE_NAMES, INVITE_DAYS, INVITES_A_WEEK, INVITE_WORDS } from "./config.js";
import { BOTS, HELLO, HELP_FIRST } from "./bots.js";
import { STILL, MOVING, picture } from "./icons.js";
import { goodSub, makeKeys, send as sendPush } from "./push.js";

const DAY = 86_400_000, MIN = 60_000, STALE = 80_000, MAX_BAD = 8, TEMP_DAYS = 3;
// Leaving the app is not signing off. "Stay signed on" people keep their seat for a week, anyone else for 10 minutes.
const ASK_KEEP = DAY, ASK_AGAIN = 10 * MIN; // room invitations: how long one waits, and how soon the same person can be asked again
const SEAT = 7 * DAY, SEAT_SHORT = 10 * MIN, QUIET = 5 * MIN, TOKEN_DAYS = 30;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (/^\/icon\/[0-9a-f]{32}$/.test(url.pathname) && req.method === "GET") return env.ROOM.get(env.ROOM.idFromName("main")).fetch(req);
    if (url.pathname !== "/ws") return new Response("Not found", { status: 404 });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected a chat connection", { status: 426 });
    // Only our own page may open a chat connection.
    let origin = ""; try { origin = new URL(req.headers.get("Origin")).host; } catch {}
    if (origin !== url.host) return new Response("Forbidden", { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName("main")).fetch(req);
  },
};

const clean = (s, n) => String(s ?? "").normalize("NFKC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);
// "J1m", "JIM" and "j.i.m" all count as the same name.
const key = s => s.toLowerCase().normalize("NFKD").replace(/1|!|\|/g, "i").replace(/0/g, "o").replace(/3/g, "e").replace(/4|@/g, "a").replace(/[^\p{L}\p{N}]/gu, "") || s;
async function same(a, b) {
  const h = x => crypto.subtle.digest("SHA-256", new TextEncoder().encode(x));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return crypto.subtle.timingSafeEqual(x, y);
}
const hash = async x => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))].map(b => b.toString(16).padStart(2, "0")).join("");
function fmt(f) {
  const hex = v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
  return f && typeof f === "object" ? { b: f.b ? 1 : 0, i: f.i ? 1 : 0, u: f.u ? 1 : 0, s: [0, 1, 2].includes(f.s) ? f.s : 0, t: Number.isInteger(f.t) && f.t > 0 && f.t < 20 ? f.t : undefined, c: hex(f.c), g: hex(f.g) } : {};
}

// [words](https://address) reads as just the words in an alert.
const plain = t => t.replace(/\[([^\][\n]{1,80})\]\(https?:\/\/[^\s<>()]+\)/g, "$1");
// An away message: 200 letters, plus whatever its links need. Too much of that, and just the words are kept.
const awayText = v => { const t = clean(v, 1000), w = plain(t); return w.length > 200 || String(v ?? "").length > 1000 || new TextEncoder().encode(t).length > 1000 ? clean(w, 200) : t; };
const web = v => { try { return typeof v === "string" && v.length <= 420 && /^https?:\/\/[^\s<>()"]+$/i.test(v) && new URL(v).hostname.includes(".") ? v : undefined; } catch { return undefined; } };
const peek = t => { const p = [...plain(t)]; return p.length > 180 ? p.slice(0, 180).join("") + "..." : p.join(""); };
const botId = b => "bot:" + b.name.toLowerCase();
const MAX_AWAYS = 20, IM_DAYS = 7;
const pick = l => l[Math.floor(Math.random() * l.length)];

// A profile is a list of styled pieces of text. Anything unexpected is thrown away.
function profile(p) {
  const out = []; let left = 1000, links = 0;
  for (const r of Array.isArray(p) ? p.slice(0, 120) : []) {
    const x = String(r?.x ?? "").replace(/[^\P{C}\n]/gu, "").slice(0, left); if (!x) continue;
    left -= x.length; const h = links < 30 ? web(r.h) : undefined; if (h) links++;
    out.push({ x, ...fmt(r), h });
  }
  return out.some(r => r.x.trim()) ? out : [];
}

// Somebody's own Buddy List groups, who is in them, and which old IMs they've put away. Rebuilt piece by piece, never trusted.
// How somebody left their app: only numbers and yes or no get through, nothing else is kept.
const asObj = o => o && typeof o === "object" && !Array.isArray(o) ? o : {};
function view(k, v) {
  if (k === "fold") return Object.fromEntries(Object.entries(asObj(v)).filter(([x, on]) => on === true && /^(web|bot|off|g:[a-z0-9]{1,12})$/.test(x)).slice(0, 20));
  const num = (from, to, l) => { for (const [x, lo, hi] of l) if (typeof from[x] === "number" && Number.isFinite(from[x])) to[x] = Math.max(lo, Math.min(hi, Math.round(from[x]))); return to; };
  const S = [["w", 100, 12000], ["h", 80, 12000], ["x", -12000, 12000], ["y", -12000, 12000], ["vw", 200, 16000], ["vh", 200, 16000]], o = { w: {} }; v = asObj(v);
  for (const [id, q] of Object.entries(asObj(v.w)).slice(0, 40)) if (/^w[a-z]{2,10}$/.test(id)) { const a = num(asObj(q), {}, S); if (q?.s) a.s = num(asObj(q.s), {}, S); o.w[id] = a; }
  num(v, o, [["bud", 100, 12000], ["room", 130, 12000], ["z", 0, 5], ["zb", 0, 5], ["zr", 0, 5], ["zm", 0, 5]]); for (const x of ["side", "nobud", "big"]) if (typeof v[x] === "boolean") o[x] = v[x];
  return o;
}
function prefs(p) {
  const g = [], of = {}, shut = {}, ids = new Set(), ent = o => Object.entries(o && typeof o === "object" && !Array.isArray(o) ? o : {}).slice(0, 300).filter(([k]) => k.length <= 60 && k !== "__proto__");
  for (const x of Array.isArray(p?.g) ? p.g.slice(0, 12) : []) {
    const id = String(x?.id ?? "").replace(/[^a-z0-9]/g, "").slice(0, 12), n = clean(x?.n, 24); if (!id || !n || ids.has(id)) continue;
    ids.add(id); g.push({ id, n });
  }
  for (const [k, v] of ent(p?.of)) if (ids.has(v) || v === "web" || v === "bot") of[k] = v;
  for (const [k, v] of ent(p?.shut)) if (Number.isSafeInteger(v) && v > 0) shut[k] = v;
  // The built-in sections (web = Online, bot = Imaginary Friends, off = Offline) can be renamed or put away too.
  const names = {}, hide = [];
  for (const k of ["web", "bot", "off"]) { const n = clean(p?.names?.[k], 24); if (n) names[k] = n; if (Array.isArray(p?.hide) && p.hide.includes(k)) hide.push(k); }
  // The order they want everything in: their own groups are "g:" and the id.
  const ok = new Set(["web", "bot", "off", ...g.map(x => "g:" + x.id)]), order = [...new Set(Array.isArray(p?.order) ? p.order.slice(0, 40) : [])].filter(k => ok.has(k));
  // People and bots they took off their list. Nobody else is told, and Find a Buddy puts them back.
  const rm = [...new Set(Array.isArray(p?.rm) ? p.rm.slice(0, 300) : [])].filter(x => typeof x === "string" && x && x.length <= 60);
  return { g, of, shut, names, hide, order, rm };
}
const inRoom = a => a.room !== false && a.room !== 0;

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, msg TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS seen (k TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, ts INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS profiles (k TEXT PRIMARY KEY, body TEXT NOT NULL)");
    // aways: each person's own saved away messages. Only ever sent to that person.
    this.sql.exec("CREATE TABLE IF NOT EXISTS aways (k TEXT PRIMARY KEY, body TEXT NOT NULL)");
    // guests: screen names that guests have locked with their own password (scrambled).
    this.sql.exec("CREATE TABLE IF NOT EXISTS guests (k TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, ts INTEGER NOT NULL)");
    // ims: private messages between two people. frm and dst are the two sides (see pid). imread: how far each side has read.
    this.sql.exec("CREATE TABLE IF NOT EXISTS ims (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, frm TEXT NOT NULL, dst TEXT NOT NULL, text TEXT NOT NULL, fmt TEXT NOT NULL, auto INTEGER NOT NULL DEFAULT 0, cid TEXT NOT NULL DEFAULT '')");
    this.sql.exec("CREATE INDEX IF NOT EXISTS ims_frm ON ims (frm, dst)"); this.sql.exec("CREATE INDEX IF NOT EXISTS ims_dst ON ims (dst, frm)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS imread (me TEXT NOT NULL, peer TEXT NOT NULL, id INTEGER NOT NULL, PRIMARY KEY (me, peer))");
    try { this.sql.exec("ALTER TABLE profiles ADD COLUMN bg TEXT NOT NULL DEFAULT ''"); } catch {}
    // temp: when a webmaster's temporary password runs out. 0 means it's one they picked themselves.
    try { this.sql.exec("ALTER TABLE guests ADD COLUMN temp INTEGER NOT NULL DEFAULT 0"); } catch {}
    // fails: which connections just typed a wrong password for a name, so a webmaster can lift the 10-minute lockout. Gone within the hour.
    this.sql.exec("CREATE TABLE IF NOT EXISTS fails (k TEXT NOT NULL, ip TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (k, ip))");
    // acts: which webmaster helped which account, and when. Never the password.
    this.sql.exec("CREATE TABLE IF NOT EXISTS acts (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, who TEXT NOT NULL, act TEXT NOT NULL, name TEXT NOT NULL)");
    // strikes: Host's warnings in the chat room, by account. n: strikes so far. until: when they can come back in. scid: messages already dealt with, so a resend never counts twice.
    this.sql.exec("CREATE TABLE IF NOT EXISTS strikes (k TEXT PRIMARY KEY, n INTEGER NOT NULL, ts INTEGER NOT NULL, until INTEGER NOT NULL DEFAULT 0, sid TEXT NOT NULL DEFAULT '')");
    this.sql.exec("CREATE TABLE IF NOT EXISTS scid (cid TEXT NOT NULL, k TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (cid, k))");
    // tours: how far everybody got in the tour, by account. st: part, skip or done. at: the step they're on. done: parts they finished.
    this.sql.exec("CREATE TABLE IF NOT EXISTS tours (me TEXT PRIMARY KEY, st TEXT NOT NULL, at TEXT NOT NULL, done TEXT NOT NULL)");
    // skies: a zip code for the weather and a month and day for the horoscope, if they gave them. Only ever sent back to that account. wxc: weather readings, by zip code, nobody's name.
    this.sql.exec("CREATE TABLE IF NOT EXISTS skies (me TEXT PRIMARY KEY, zip TEXT NOT NULL, bd TEXT NOT NULL)"); this.sql.exec("CREATE TABLE IF NOT EXISTS wxc (k TEXT PRIMARY KEY, ts INTEGER NOT NULL, v TEXT NOT NULL)");
    // blocks: me doesn't want to hear from peer. Only me is ever told.
    // views: how somebody left things. fold: the Buddy List groups they closed up. desk: where their windows and dividers are on a computer. Only ever sent back to that account.
    this.sql.exec("CREATE TABLE IF NOT EXISTS views (me TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (me, k))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS blocks (me TEXT NOT NULL, peer TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (me, peer))");
    // prefs: a person's own buddy groups. Only ever sent to that person. rev goes up with every save; by is which save it was.
    this.sql.exec("CREATE TABLE IF NOT EXISTS prefs (me TEXT PRIMARY KEY, body TEXT NOT NULL)");
    try { this.sql.exec("ALTER TABLE prefs ADD COLUMN rev INTEGER NOT NULL DEFAULT 0"); } catch {}
    try { this.sql.exec("ALTER TABLE prefs ADD COLUMN by TEXT NOT NULL DEFAULT ''"); } catch {}
    // ids: a permanent id for everybody with their own password, however often they change their name. p is who they are now (see pid).
    this.sql.exec("CREATE TABLE IF NOT EXISTS ids (uid TEXT PRIMARY KEY, p TEXT NOT NULL UNIQUE)");
    // outs: taken out of the chat room while their app was closed (r:), so they can be told when they open it. Beta 65.4 kept a 10 minute limit here (p: and d:).
    this.sql.exec("CREATE TABLE IF NOT EXISTS outs (who TEXT PRIMARY KEY, until INTEGER NOT NULL)");
    this.sql.exec("DELETE FROM outs WHERE who NOT LIKE 'r:%'");
    // welcomes: names that signed on for the first time, and whether they've closed the welcome. Everybody already here has seen enough.
    this.sql.exec("CREATE TABLE IF NOT EXISTS welcomes (k TEXT PRIMARY KEY, done INTEGER NOT NULL)");
    this.sql.exec("INSERT OR IGNORE INTO welcomes (k, done) SELECT k, 1 FROM seen");
    // inst: the "put AAIM on your device" window. 0 not seen yet, 1 seen, 2 installed. Everybody from before it existed counts as seen.
    try { this.sql.exec("ALTER TABLE welcomes ADD COLUMN inst INTEGER NOT NULL DEFAULT 1"); } catch {}
    // invites: only the hash of each password is kept. k is the screen name it let in, once somebody has used it.
    this.sql.exec("CREATE TABLE IF NOT EXISTS invites (h TEXT PRIMARY KEY, who TEXT NOT NULL, name TEXT NOT NULL, ts INTEGER NOT NULL, until INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0, k TEXT NOT NULL DEFAULT '')");
    // devs: which devices a name has used lately, so a ban still covers somebody whose app is closed.
    this.sql.exec("CREATE TABLE IF NOT EXISTS devs (k TEXT NOT NULL, sid TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (k, sid))");
    // bans: until 0 means for life. sid is the device, ip the connection (only blocked until ipuntil, since people share those).
    this.sql.exec("CREATE TABLE IF NOT EXISTS bans (id TEXT PRIMARY KEY, uid TEXT NOT NULL, k TEXT NOT NULL, name TEXT NOT NULL, sid TEXT NOT NULL, ip TEXT NOT NULL, ipuntil INTEGER NOT NULL, until INTEGER NOT NULL, who TEXT NOT NULL, ts INTEGER NOT NULL)");
    // here: who is signed on, including people whose app is minimized. subs: where to send alerts. tokens: "stay signed on".
    this.sql.exec("CREATE TABLE IF NOT EXISTS here (k TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, owner TEXT NOT NULL, away TEXT NOT NULL, live INTEGER NOT NULL, ts INTEGER NOT NULL)");
    // since: when they signed on, for "Online for...". Added later, so older rooms need the column.
    try { this.sql.exec("ALTER TABLE here ADD COLUMN since INTEGER NOT NULL DEFAULT 0"); } catch {}
    // room: are they in the chat room, or just signed on? Everybody signed on before this existed was in it.
    try { this.sql.exec("ALTER TABLE here ADD COLUMN room INTEGER NOT NULL DEFAULT 1"); } catch {}
    // awayat: when they went away, so they can be shown what they missed.
    try { this.sql.exec("ALTER TABLE here ADD COLUMN awayat INTEGER NOT NULL DEFAULT 0"); } catch {}
    // renames: the last time a person (u:), a name (n:) or a device (d:) changed screen names.
    // "Come join the chat room." One row per pair, so nobody can pile them up. They wait a day. done: turned down.
    this.sql.exec("CREATE TABLE IF NOT EXISTS asks (frm TEXT NOT NULL, dst TEXT NOT NULL, ts INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (frm, dst))");
    // Name colors in the chat room. c is a number from 0 to 7; the page knows what each one looks like.
    this.sql.exec("CREATE TABLE IF NOT EXISTS tints (k TEXT PRIMARY KEY, c INTEGER NOT NULL, ts INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS renames (who TEXT PRIMARY KEY, ts INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, k TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL)");
    // io: does this device want to hear about friends signing on and off?
    try { this.sql.exec("ALTER TABLE subs ADD COLUMN io INTEGER NOT NULL DEFAULT 1"); } catch {}
    // rd: the last chat room message read on that device, so an alert can carry the real number for the icon. -1: hasn't said.
    try { this.sql.exec("ALTER TABLE subs ADD COLUMN rd INTEGER NOT NULL DEFAULT -1"); } catch {}
    // deadsubs: alert addresses the phone's own service said are finished. A device still holding one gets told to make a new one.
    this.sql.exec("CREATE TABLE IF NOT EXISTS deadsubs (endpoint TEXT PRIMARY KEY, ts INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS tokens (h TEXT PRIMARY KEY, k TEXT NOT NULL, owner TEXT NOT NULL, fp TEXT NOT NULL, ts INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS icons (id TEXT PRIMARY KEY, type TEXT NOT NULL, body BLOB NOT NULL, ts INTEGER NOT NULL)");
    for (const g of this.sql.exec("SELECT k FROM guests WHERE k NOT IN (SELECT p FROM ids)").toArray()) this.uid(g.k);
  }
  async fetch(req) {
    const pic = /^\/icon\/([0-9a-f]{32})$/.exec(new URL(req.url).pathname);
    if (pic) {
      const r = this.sql.exec("SELECT type, body FROM icons WHERE id = ?", pic[1]).toArray()[0];
      return r ? new Response(r.body, { headers: { "Content-Type": r.type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin" } }) : new Response("Not found", { status: 404 });
    }
    const kv = this.ctx.storage.kv;
    if (!kv.get("vapid")) { const v = await makeKeys(); if (!kv.get("vapid")) kv.put("vapid", v); }
    const site = "https://" + new URL(req.url).host; if (kv.get("site") !== site) kv.put("site", site);
    const all = this.ctx.getWebSockets();
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ip, since: Date.now() });
    if (all.length > MAX_PEOPLE * 2 || all.filter(w => this.at(w).ip === ip).length > 12) this.drop(server, "The room is full. Try again in a bit.");
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + MIN);
    return new Response(null, { status: 101, webSocket: client });
  }

  at(ws) { return ws.deserializeAttachment() || {}; }
  people() { return this.ctx.getWebSockets().filter(w => w.readyState === 1 && this.at(w).name && !this.at(w).gone); }
  send(ws, e) { try { ws.send(JSON.stringify(e)); } catch {} }
  all(e) { const s = JSON.stringify(e); for (const w of this.people()) try { w.send(s); } catch {} }
  // Only the people in the chat room.
  cast(e, not) { const s = JSON.stringify(e); for (const w of this.people()) if (w !== not && inRoom(this.at(w))) try { w.send(s); } catch {} }
  drop(ws, why, code = 4000) { this.send(ws, { t: "err", why }); try { ws.close(code, "bye"); } catch {} }
  lastSeen(ws) { return Math.max(this.at(ws).since || 0, +(this.ctx.getWebSocketAutoResponseTimestamp(ws) || 0)); }
  // Messages older than the limit, or past the maximum count, are deleted for good.
  prune(now) { this.sql.exec("DELETE FROM ims WHERE ts < ?", now - IM_DAYS * DAY); this.sql.exec("DELETE FROM log WHERE ts < ? OR id <= (SELECT COALESCE(MAX(id), 0) FROM log) - ?", now - HISTORY_DAYS * DAY, HISTORY_DAYS ? HISTORY_MAX : 0); }
  history(now, after) { this.prune(now); return this.sql.exec("SELECT id, msg FROM log WHERE id > ? ORDER BY id", after).toArray().map(r => ({ ...JSON.parse(r.msg), id: r.id })); }
  // ---- bot friends ----
  botsOn() { return this.ctx.storage.kv.get("bots") !== false; }
  profileOf(name) { const r = this.sql.exec("SELECT body FROM profiles WHERE k = ?", key(name)).toArray()[0]; return r ? JSON.parse(r.body) : []; }
  bgOf(name) { return this.sql.exec("SELECT bg FROM profiles WHERE k = ?", key(name)).toArray()[0]?.bg || ""; }
  awaysOf(name) { const r = this.sql.exec("SELECT body FROM aways WHERE k = ?", key(name)).toArray()[0]; return r ? JSON.parse(r.body) : []; }
  // Remember who has been here, for the Offline list.
  saw(a, ts = Date.now()) { this.sql.exec("INSERT INTO seen (k, name, icon, ts) VALUES (?, ?, ?, ?) ON CONFLICT (k) DO UPDATE SET name = excluded.name, icon = excluded.icon, ts = excluded.ts", key(a.name), a.name, a.icon, ts); }
  offline() {
    this.sql.exec("DELETE FROM seen WHERE ts < ?", Date.now() - OFFLINE_DAYS * DAY);
    this.sql.exec("DELETE FROM profiles WHERE k NOT IN (SELECT k FROM seen)");
    this.sql.exec("DELETE FROM aways WHERE k NOT IN (SELECT k FROM seen)");
    const here = new Set([...this.people().map(w => key(this.at(w).name)), ...this.parked().map(p => p.k)]);
    return this.sql.exec("SELECT * FROM seen ORDER BY ts DESC LIMIT 50").toArray().filter(r => !here.has(r.k)).map(r => ({ name: r.name, icon: r.icon, away: "", src: "web", on: false, last: r.ts, pid: this.pid(r.name), bg: this.bgOf(r.name), prof: this.profileOf(r.name) }));
  }
  // On the list and in IMs, but quiet in the chat room. Separate from sending the bots home.
  botsTalk() { return this.botsOn() && this.ctx.storage.kv.get("botchat") !== false; }
  list() { return [...this.people().map(w => this.buddy(this.at(w))), ...this.parked().map(p => ({ ...this.buddy(p), idle: Math.max(0, Date.now() - p.ts) })), ...this.offline(), ...(this.botsOn() ? BOTS.map(b => ({ name: b.name, icon: b.icon, away: b.away, src: "bot", on: true, pid: botId(b), prof: b.profile })) : [])]; }
  // Bot lines are never saved, and bots only ever answer people, never each other.
  botSay(bot, text, name, wait) {
    this.botNext = Date.now() + wait + 1200;
    setTimeout(() => { if (this.botsTalk()) this.cast({ t: "typing", name: bot.name, on: true }); }, Math.max(0, wait - 1400));
    setTimeout(() => { if (this.botsTalk() && this.people().length) this.cast({ t: "msg", from: bot.name, icon: bot.icon, src: "bot", text: text.replaceAll("{n}", name), fmt: bot.fmt, ts: Date.now() }); }, wait);
  }
  botHear(text, name) {
    if (!this.botsTalk() || Date.now() < (this.botNext || 0)) return;
    // With friends around, a bot has to be called by name. Alone, they keep you company.
    let bot = BOTS.find(b => b.call.test(text));
    if (!bot && this.people().filter(w => !this.at(w).hidden && inRoom(this.at(w))).length + this.parked().filter(p => inRoom(p) && Date.now() - p.ts < QUIET).length === 1) bot = Math.random() < 0.7 ? BOTS[0] : pick(BOTS.filter(b => !b.away));
    if (!bot) return;
    this.botSay(bot, this.botLast = this.botLine(bot, text, this.botLast ? [this.botLast] : []), name, 900 + Math.random() * 1500);
  }
  // What a bot says back. In an IM it has a few more lines. recent: lines to skip, so it doesn't repeat itself.
  botLine(bot, text, recent, im) {
    // Somebody having a truly bad time gets a straight answer, not a joke.
    if (HELP_FIRST.test.test(text)) return HELP_FIRST.say;
    const rest = im ? text : text.replace(bot.call, " "), hit = [...(im && bot.im?.on || []), ...bot.on].find(([r]) => r.test(rest));
    const all = hit ? hit[1] : [...(im && bot.im?.say || []), ...(im ? bot.say.filter(l => !l.startsWith("(away)")) : bot.say)];
    const fresh = all.filter(l => !recent.includes(l)); return pick(fresh.length ? fresh : all);
  }
  // A bot answers an IM. Each bot finishes one thought at a time per person.
  botIM(bot, me, text, name) {
    const id = botId(bot), wait = 1100 + Math.random() * 1600, slot = id + ">" + me; this.busy = this.busy || {};
    if (this.busy[slot] > Date.now()) return; this.busy[slot] = Date.now() + wait;
    const said = this.sql.exec("SELECT text FROM ims WHERE frm = ? AND dst = ? ORDER BY id DESC LIMIT 4", id, me).toArray().map(x => x.text);
    const raw = this.botLine(bot, text, (this.saidRaw ||= {})[slot] || [], true); this.saidRaw[slot] = [raw, ...(this.saidRaw[slot] || [])].slice(0, 5);
    let say = raw.replaceAll("{n}", name); if (said[0] === say) say = pick(bot.im?.say || bot.say).replaceAll("{n}", name);
    setTimeout(() => { for (const w of this.people()) if (this.mine(this.at(w)) === me) this.send(w, { t: "typing", name: bot.name, on: true, im: id }); }, Math.max(0, wait - 1300));
    setTimeout(() => { if (!this.botsOn()) return; this.imAdd(id, me, say, HELP_FIRST.say === raw ? {} : bot.fmt, 0, ""); this.alert(this.asleep(id).filter(p => this.mine(p) === me).map(p => key(p.name)), { title: bot.name + " (IM)", body: peek(say), tag: "im-" + id + "-" + Date.now(), im: id, n: 1 }); }, wait);
  }
  // a.on is on open connections; saved seats (they have a k) keep it in since.
  buddy(a) { const from = a.on || (a.k && a.since) || 0; return { up: from ? Math.max(0, Date.now() - from) : -1, pid: this.mine(a), bg: this.bgOf(a.name), name: a.name, icon: a.icon, away: a.away || "", src: "web", on: true, room: inRoom(a), owner: !!a.owner, idle: a.idle ? Math.max(0, Date.now() - a.idle) : -1, prof: this.profileOf(a.name) }; }
  // ---- buddy icons: a picture from the list, "a:name" for a moving one, "u:id" for an uploaded one ----
  goodIcon(i) { return typeof i === "string" && (STILL.includes(i) || (i.startsWith("a:") && MOVING.includes(i.slice(2))) || (/^u:[0-9a-f]{32}$/.test(i) && this.sql.exec("SELECT 1 FROM icons WHERE id = ?", i.slice(2)).toArray().length > 0)); }
  setIcon(name, icon) {
    const k = key(name);
    for (const w of this.people()) { const b = this.at(w); if (key(b.name) === k) w.serializeAttachment({ ...b, icon }); }
    this.sql.exec("UPDATE here SET icon = ? WHERE k = ?", icon, k); this.sql.exec("UPDATE seen SET icon = ? WHERE k = ?", icon, k);
    this.all({ t: "icon", name, icon });
  }
  async upload(ws, a, raw) {
    const now = Date.now(), b = new Uint8Array(raw), type = picture(b);
    if (now - (a.pic || 0) < 4000) return this.send(ws, { t: "note", text: "Give it a few seconds between pictures." });
    a.pic = now; ws.serializeAttachment(a);
    if (!type) return this.send(ws, { t: "note", text: "That picture won't work. Try a smaller GIF, under 500 KB." });
    const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].slice(0, 16).map(x => x.toString(16).padStart(2, "0")).join("");
    this.sql.exec("INSERT INTO icons (id, type, body, ts) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET ts = excluded.ts", id, type, raw, now);
    // Drop old uploads nobody uses any more, once the messages that showed them are gone too.
    this.sql.exec("DELETE FROM icons WHERE ts < ? AND ('u:' || id) NOT IN (SELECT icon FROM seen)", now - (HISTORY_DAYS + 1) * DAY);
    this.setIcon(this.at(ws).name, "u:" + id);
  }
  // ---- who is signed on ----
  row(k) { return this.sql.exec("SELECT * FROM here WHERE k = ?", k).toArray()[0]; }
  // Signed on, but the app is minimized or the line dropped.
  parked() { const on = new Set(this.people().map(w => key(this.at(w).name))); return this.sql.exec("SELECT * FROM here ORDER BY ts").toArray().filter(r => !on.has(r.k)); }
  mark(a, live, ts = Date.now()) { this.sql.exec("INSERT OR REPLACE INTO here (k, name, icon, owner, away, live, ts, since, room, awayat) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", key(a.name), a.name, a.icon, a.owner || "", a.away || "", live, ts, a.on || this.row(key(a.name))?.since || Date.now(), inRoom(a) ? 1 : 0, a.away ? a.awayAt || 0 : 0); }
  // Really gone: signed off, kicked out, or away too long.
  leave(ws) {
    const a = this.at(ws); if (!a.name || a.gone) return;
    ws.serializeAttachment({ ...a, gone: true }); this.gone(a, Date.now());
  }
  gone(a, ts, quiet) { this.sql.exec("DELETE FROM here WHERE k = ?", key(a.name)); this.saw(a, ts); this.all({ t: "leave", name: a.name, last: ts, quiet }); if (!quiet) this.comeGo(a, false); }
  // The connection went quiet without signing off. Keep their seat.
  park(ws) {
    const a = this.at(ws); if (!a.name || a.gone) return;
    const heard = this.lastSeen(ws); ws.serializeAttachment({ ...a, gone: true }); this.mark(a, 0, a.idle || Date.now()); this.late(a, heard); this.all({ t: "idle", name: a.name, on: true, for: a.idle ? Date.now() - a.idle : 0 });
    this.ctx.storage.setAlarm(Date.now() + MIN);
  }
  sweep(now) {
    let n = 0;
    for (const p of this.parked()) {
      // An update can cut every line at once. Start their clock from when we noticed.
      if (p.live) { this.sql.exec("UPDATE here SET live = 0, ts = ? WHERE k = ?", now, p.k); this.all({ t: "idle", name: p.name, on: true, for: 0 }); n++; continue; }
      const stays = this.sql.exec("SELECT (SELECT COUNT(*) FROM subs WHERE k = ?) + (SELECT COUNT(*) FROM tokens WHERE k = ?) AS n", p.k, p.k).one().n;
      if (now - p.ts > (stays ? SEAT : SEAT_SHORT)) this.gone(p, p.ts, true); else n++;
    }
    return n;
  }
  // ---- alerts ----
  alert(keys, data, io) {
    const v = this.ctx.storage.kv.get("vapid"), site = this.ctx.storage.kv.get("site"); if (!v) return;
    for (const k of new Set(keys)) if (!this.row(k)?.away) for (const s of this.sql.exec("SELECT * FROM subs WHERE k = ?", k).toArray().filter(s => !io || s.io))
      this.ctx.waitUntil(this.ring(s, data.n ? { ...data, u: this.waiting(k, s.rd), at: Date.now() } : data, v, site));
  }
  // One alert to one device. A hiccup on their end gets one more try.
  async ring(s, data, v, site) {
    for (let i = 0; i < 2; i++) {
      let code = 0; try { code = await sendPush(s, data, v, site); } catch (e) { console.log("alert failed", e.message); }
      if (code === 404 || code === 410) { this.sql.exec("DELETE FROM subs WHERE endpoint = ?", s.endpoint); this.sql.exec("INSERT OR REPLACE INTO deadsubs (endpoint, ts) VALUES (?, ?)", s.endpoint, Date.now()); return; }
      if (code >= 200 && code < 300) return;
      if (code) console.log("alert refused", new URL(s.endpoint).host, code);
      if (code && code !== 429 && code < 500) return;
      if (!i) await new Promise(r => setTimeout(r, 2500));
    }
  }
  // How many messages are waiting for somebody: every unread IM, and the chat room if they're in it. The same count the app makes.
  waiting(k, rd) {
    const a = this.people().map(w => this.at(w)).find(b => key(b.name) === k) || this.row(k); if (!a) return undefined;
    const me = this.mine(a), room = inRoom(a); if (room && rd < 0) return undefined;
    const n = this.canIM(me) ? this.sql.exec("SELECT COUNT(*) AS n FROM ims WHERE dst = ? AND auto = 0 AND id > COALESCE((SELECT id FROM imread WHERE me = ims.dst AND peer = ims.frm), 0) AND frm NOT IN (SELECT peer FROM blocks WHERE me = ims.dst)", me).one().n : 0;
    return n + (room ? this.roomNew(me, rd).length : 0);
  }
  roomNew(me, rd) { return this.sql.exec("SELECT ts, msg FROM log WHERE id > ? ORDER BY id", rd).toArray().map(r => ({ ...JSON.parse(r.msg), ts: r.ts })).filter(e => e.pid !== me && !(e.pid && this.blocked(me, e.pid))); }
  // The phone locked or lost its signal before it could say so. Anything that came in since we last heard from it still gets an alert.
  late(a, since) {
    const v = this.ctx.storage.kv.get("vapid"), site = this.ctx.storage.kv.get("site"), k = key(a.name), me = this.mine(a); if (!v || a.away || a.hidden) return;
    const im = this.canIM(me) ? this.sql.exec("SELECT * FROM ims WHERE dst = ? AND auto = 0 AND ts > ? AND id > COALESCE((SELECT id FROM imread WHERE me = ims.dst AND peer = ims.frm), 0) ORDER BY id DESC", me, since).toArray().find(x => !this.blocked(me, x.frm)) : null;
    for (const s of this.sql.exec("SELECT * FROM subs WHERE k = ?", k).toArray()) {
      const r = inRoom(a) && s.rd >= 0 ? this.roomNew(me, s.rd).filter(e => e.ts > since).at(-1) : null; if (!im && !r) continue;
      const d = im && !(r && r.ts > im.ts) ? { title: (this.face(im.frm)?.name || "Somebody") + " (IM)", body: peek(im.text), tag: "im-" + im.frm + "-" + im.ts, im: im.frm } : { title: r.from + " (Chat Room)", body: peek(r.text), tag: "msg-late-" + r.ts };
      this.ctx.waitUntil(this.ring(s, { ...d, n: 1, u: this.waiting(k, s.rd), at: Date.now() }, v, site));
    }
  }
  // ---- passwords ----
  // They start as Cloudflare secrets. If Jim or Adam change one in the app, only a scrambled version is stored here.
  // Changing the secret in Cloudflare always wins, so a forgotten password can be reset there.
  envPw(role) { return role === "jim" ? this.env.JIM_PASSWORD : role === "adam" ? this.env.ADAM_PASSWORD : this.env.ROOM_PASSWORD; }
  async scramble(pw, salt) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
    return [...new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", iterations: 10000, salt: new TextEncoder().encode(salt) }, k, 256))].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  async changed(role) { const c = this.ctx.storage.kv.get("pw:" + (role || "room")); return c && c.env === await hash("env:" + this.envPw(role)) ? c : null; }
  async check(role, pw) { const c = await this.changed(role); return c ? same(await this.scramble(pw, c.salt), c.hash) : same(pw, this.envPw(role)); }
  // Ties a "stay signed on" pass to the password it was made with.
  async stamp(role) { const c = await this.changed(role); return hash("fp:" + (c ? c.hash : this.envPw(role))); }
  // Remember who was being signed on as. A few names per connection is plenty.
  tried(ip, name) {
    const k = key(name), now = Date.now(); if (!k) return;
    this.sql.exec("DELETE FROM fails WHERE ts < ?", now - 60 * MIN);
    this.sql.exec("INSERT OR REPLACE INTO fails (k, ip, ts) VALUES (?, ?, ?)", k, ip, now);
    this.sql.exec("DELETE FROM fails WHERE ip = ? AND k NOT IN (SELECT k FROM fails WHERE ip = ? ORDER BY ts DESC LIMIT 6)", ip, ip);
  }
  // The connections locked out right now after trying this name.
  async lockouts(k) {
    const out = []; for (const f of this.sql.exec("SELECT ip FROM fails WHERE k = ?", k).toArray()) if (await this.locked(f.ip)) out.push({ ip: f.ip, until: (await this.ctx.storage.get("bad:" + f.ip))?.until || 0 });
    return out;
  }
  // ---- helping somebody who can't sign on. Jim and Adam only: the caller checks, and so does this. ----
  async helpOut(ws, a, m) {
    if (!a.owner || !this.at(ws).owner) return;
    const typed = clean(m.name, 24), k = key(typed); if (!k) return this.send(ws, { t: "acct", why: "Type their whole screen name." });
    const log = act => { this.sql.exec("INSERT INTO acts (ts, who, act, name) VALUES (?, ?, ?, ?)", Date.now(), a.owner === "jim" ? "Jim" : "Adam", act, name); this.sql.exec("DELETE FROM acts WHERE ts < ?", Date.now() - 365 * DAY); };
    const name = this.row(k)?.name || this.sql.exec("SELECT name FROM seen WHERE k = ?", k).toArray()[0]?.name || typed;
    const g = this.guest(k), boss = this.pid(name)[0] === "@"; let pw, did;
    if (m.do === "temp") {
      if (boss) return this.send(ws, { t: "acct", why: "Jim and Adam's passwords can't be reset from here." });
      if (!g) return this.send(ws, { t: "acct", why: name + " doesn't have their own password." });
      const [x, y, z] = crypto.getRandomValues(new Uint32Array(3)), W = INVITE_WORDS; pw = W[x % W.length] + "-" + W[y % W.length] + "-" + String(z % 10000).padStart(4, "0");
      const salt = crypto.randomUUID(), h = await this.scramble(pw, salt);
      // No awaits from here down. Only the password changes: same account, same everything else.
      if (this.at(ws).gone || this.guest(k)?.hash !== g.hash) return this.send(ws, { t: "acct", why: "That didn't go through. Try again." });
      this.sql.exec("UPDATE guests SET salt = ?, hash = ?, temp = ? WHERE k = ?", salt, h, Date.now() + TEMP_DAYS * DAY, k);
      this.sql.exec("DELETE FROM tokens WHERE k = ? AND owner = ''", k);
      for (const w of this.people()) { const b = this.at(w); if (b.owner || key(b.name) !== k) continue; this.park(w); this.drop(w, "Your password was reset. Sign on with the temporary one a webmaster gave you."); }
      log("gave a temporary password to"); did = "temp";
    } else if (m.do === "lift") {
      const L = await this.lockouts(k); if (!L.length) return this.send(ws, { t: "acct", why: name + " isn't locked out right now." });
      for (const x of L) await this.ctx.storage.delete("bad:" + x.ip);
      this.sql.exec("DELETE FROM fails WHERE k = ?", k); log("lifted the lockout for"); did = "lift";
    }
    const L = await this.lockouts(k), g2 = this.guest(k), known = !!g2 || boss || !!this.row(k) || this.sql.exec("SELECT 1 FROM seen WHERE k = ?", k).toArray().length > 0;
    if (!known && !L.length && !did) return this.send(ws, { t: "acct", why: "Nobody by that name. Check the spelling: it has to be the whole screen name." });
    this.send(ws, { t: "acct", name, known, boss, has: !!g2, temp: g2?.temp || 0, until: Math.max(0, ...L.map(x => x.until)), did, pw, days: TEMP_DAYS });
  }
  actsMsg() { return { t: "acts", list: this.sql.exec("SELECT ts, who, act, name FROM acts ORDER BY id DESC LIMIT 60").toArray() }; }
  async wrong(ip, name) {
    if (name) this.tried(ip, name);
    const st = this.ctx.storage, now = Date.now(), b = await st.get("bad:" + ip), n = (b && b.until > now ? b.n : 0) + 1;
    await st.put("bad:" + ip, { n, until: now + 10 * MIN });
  }
  async locked(ip) { const b = await this.ctx.storage.get("bad:" + ip); return !!b && b.until > Date.now() && b.n >= MAX_BAD; }
  // ---- private messages ----
  // Who a conversation belongs to. Jim and Adam are always themselves, whatever name they use. A guest is their locked name.
  pid(name) { const k = key(name), n = this.ctx.storage.kv.get("names") || {}; return Object.hasOwn(n, k) ? "@" + n[k] : k; }
  mine(a) { return a.owner ? "@" + a.owner : key(a.name); }
  uid(p) {
    if (p[0] === "@") return p;
    const r = this.sql.exec("SELECT uid FROM ids WHERE p = ?", p).toArray()[0]; if (r) return r.uid; if (!this.guest(p)) return "";
    const uid = crypto.randomUUID(); this.sql.exec("INSERT INTO ids (uid, p) VALUES (?, ?)", uid, p); return uid;
  }
  // ---- Host: keeps the chat room friendly. The rules are in host.js. Never IMs, and never Jim or Adam. ----
  // How much longer somebody has to stay out, in ms. By account, and by the device they were on, so a second screen name isn't a way around it.
  held(a) {
    if (a.owner) return 0; const now = Date.now(), sid = a.sid && !this.ourDev(a.sid) ? a.sid : "";
    const r = this.sql.exec("SELECT MAX(until) AS u FROM strikes WHERE until > ? AND (k = ? OR (sid != '' AND sid = ?))", now, this.mine(a), sid).one(); return r.u ? r.u - now : 0;
  }
  holdNote(ws, ms) { this.send(ws, { t: "note", hold: ms, text: "Host removed you from the chat room for repeated violations. You can come back in " + Math.max(1, Math.ceil(ms / MIN)) + " minute" + (ms > MIN ? "s" : "") + "." }); }
  hostSay(text) { this.cast({ t: "msg", from: HOST.name, icon: HOST.icon, src: "host", text, fmt: {}, ts: Date.now() }); }
  // True if Host stopped this message. It never gets saved, sent to anybody, or heard by the bots.
  host(ws, a, text, cid, now, flood) {
    if (a.owner) return false; const k = this.mine(a), no = why => { this.send(ws, { t: "note", cid, text: why }); return true; };
    if (cid && this.sql.exec("SELECT 1 FROM scid WHERE cid = ? AND k = ?", cid, k).toArray().length) return no("That message wasn't posted.");
    const recent = flood ? [] : this.sql.exec("SELECT ts, msg FROM log WHERE ts > ? ORDER BY id DESC LIMIT 400", now - 2 * MIN).toArray().map(r => ({ ...JSON.parse(r.msg), ts: r.ts })).filter(e => e.pid === k);
    const why = flood ? "spam" : verdict(text, recent, now, now - (a.conn || 0) < 30e3); if (!why) return false;
    if (cid) { this.sql.exec("DELETE FROM scid WHERE ts < ?", now - DAY); this.sql.exec("INSERT OR IGNORE INTO scid (cid, k, ts) VALUES (?, ?, ?)", cid, k, now); }
    const s = this.sql.exec("SELECT * FROM strikes WHERE k = ?", k).toArray()[0], old = s && !s.until && now - s.ts < HOST.clean ? s : null;
    // Already on its way when the warning went out? They hadn't seen it yet, so it's stopped but it doesn't count.
    if (old && now - old.ts < (why === "spam" ? 6e3 : 2e3)) return no("That message wasn't posted either. Take a breath and check the warning from Host.");
    this.sql.exec("DELETE FROM strikes WHERE until < ? AND ts < ?", now, now - HOST.clean);
    const log = act => { this.sql.exec("INSERT INTO acts (ts, who, act, name) VALUES (?, ?, ?, ?)", now, HOST.name, act, a.name); this.sql.exec("DELETE FROM acts WHERE ts < ?", now - 365 * DAY); };
    if (!old) {
      this.sql.exec("INSERT OR REPLACE INTO strikes (k, n, ts, until, sid) VALUES (?, 1, ?, 0, '')", k, now); log(why === "spam" ? "gave a spam warning to" : "gave a language warning to");
      no("That message wasn't posted.");
      this.hostSay(a.name + (why === "spam" ? ", please avoid spamming the room." : ", please keep the conversation appropriate.") + " That message broke the room rules, so it wasn't posted. This is your first warning from Host.");
      return true;
    }
    this.sql.exec("INSERT OR REPLACE INTO strikes (k, n, ts, until, sid) VALUES (?, 2, ?, ?, ?)", k, now, now + HOST.out, a.sid && !this.ourDev(a.sid) ? a.sid : ""); log("removed for 10 minutes, for " + (why === "spam" ? "spam:" : "language:"));
    this.hostSay(a.name + " has been removed from the Chat Room for repeated violations. They may rejoin in 10 minutes.");
    this.exit(ws, a); this.send(ws, { t: "out", hold: HOST.out, cid }); return true;
  }
  // ---- the chat room has a door ----
  enter(ws, a, seen) {
    const now = Date.now(), was = inRoom(a), held = was ? 0 : this.held(a); if (held) return this.holdNote(ws, held);
    if (!was && this.people().filter(w => inRoom(this.at(w))).length >= MAX_PEOPLE) return this.send(ws, { t: "note", text: "The room is full. Try again in a bit." });
    a.room = true; ws.serializeAttachment(a); this.mark(a, 1, now); this.sql.exec("DELETE FROM asks WHERE dst = ?", this.mine(a));
    this.tints(ws, a);
    this.send(ws, { t: "log", enter: true, log: HISTORY_DAYS ? this.history(now, seen) : [] });
    if (was) return; this.all({ t: "enter", name: a.name });
    // SmarterChip says hi, but not to the same person more than once every 10 minutes.
    const k = key(a.name); this.met = this.met || {};
    if (this.botsTalk() && !(this.met[k] > now - 10 * MIN)) { this.met[k] = now; setTimeout(() => { if (this.people().some(w => key(this.at(w).name) === k && inRoom(this.at(w)))) this.botSay(BOTS[0], pick(HELLO[a.owner] || HELLO.any), a.name, 900); }, 1300); }
  }
  // ---- inviting somebody who already has a screen name into the room ----
  ask(ws, a, raw) {
    const now = Date.now(), me = this.mine(a), name = clean(raw, 24), k = key(name), say = (why, ok) => this.send(ws, { t: "asked", ok: !!ok, why });
    if (!name) return say("Type somebody's screen name first.");
    if (!this.canIM(me)) return say("Pick your own password first, under My AAIM, My Account, Profile. Then you can invite people.");
    if (!inRoom(a)) return say("Enter the chat room first, then invite them in.");
    const bot = BOTS.find(b => key(b.name) === k); if (bot) return say(bot.name + " is a bot. The bots are always welcome in here.");
    const on = [...this.people().map(w => this.at(w)), ...this.parked()], hit = on.find(x => key(x.name) === k);
    let to = hit ? this.mine(hit) : this.pid(name);
    if (!hit && to[0] !== "@" && (k === "jim" || k === "adam") && !this.guest(k)) to = "@" + k;
    const b = on.find(x => this.mine(x) === to), who = this.face(to)?.name || (this.guest(to) ? name : "");
    if (to === me) return say("That's you. You're already in here.");
    if (!who || (!b && to[0] !== "@" && this.banned(to, this.uid(to)))) return say("We couldn't find anybody called " + name + ". Check the spelling, or look them up under My AAIM, Buddies, Find a Buddy.");
    if (this.blocked(me, to)) return say("You blocked " + who + ". Unblock them first, under Info.");
    if (this.blocked(to, me)) return say("That invitation couldn't be delivered.");
    if (b && inRoom(b)) return say(who + " is already in the chat room.");
    const had = this.sql.exec("SELECT ts FROM asks WHERE frm = ? AND dst = ?", me, to).toArray()[0];
    if (had && now - had.ts < ASK_AGAIN) return say(who + " already has your invitation. Give them a few minutes.");
    if (!b && !this.canIM(to)) return say(who + " is signed off, and they haven't picked their own password yet, so an invitation can't wait for them. Try again when they're on.");
    if (this.sql.exec("SELECT COUNT(*) n FROM asks WHERE frm = ? AND ts > ?", me, now - ASK_AGAIN).one().n >= 10) return say("That's a lot of invitations. Give it a few minutes.");
    this.sql.exec("INSERT OR REPLACE INTO asks (frm, dst, ts, done) VALUES (?, ?, ?, 0)", me, to, now);
    const live = this.people().filter(w => this.mine(this.at(w)) === to); for (const w of live) this.asksFor(w, this.at(w));
    this.alert(this.asleep(me).filter(p => this.mine(p) === to).map(p => key(p.name)), { title: "Alone Again IM", body: a.name + " invited you to join the chat room.", tag: "ask-" + me });
    say(!b ? who + " is signed off. They'll see your invitation if they sign on in the next 24 hours." : b.away ? "Sent! " + who + " is away right now, so give them some time." : !live.length || b.hidden ? "Sent! " + who + " doesn't have AAIM open right now. They'll see it when they come back." : "Sent! " + who + " has your invitation.", true);
  }
  asksFor(ws, a) {
    if (inRoom(a)) return; const me = this.mine(a);
    const list = this.sql.exec("SELECT frm, ts FROM asks WHERE dst = ? AND done = 0 AND ts > ? ORDER BY ts", me, Date.now() - ASK_KEEP).toArray().filter(x => !this.blocked(me, x.frm)).map(x => ({ pid: x.frm, name: this.face(x.frm)?.name, ts: x.ts })).filter(x => x.name);
    if (list.length) this.send(ws, { t: "ask", list });
  }
  // ---- name colors: everybody keeps theirs. Somebody only gets a different one if a person already in the room has the same one and another is free. ----
  tint(p, now = Date.now()) {
    const TINTS = 8, rows = this.sql.exec("SELECT k, c FROM tints WHERE ts > ?", now - 30 * DAY).toArray(), of = new Map(rows.map(r => [r.k, r.c]));
    const mine = this.sql.exec("SELECT c FROM tints WHERE k = ?", p).toArray()[0]?.c, here = Array(TINTS).fill(0), all = Array(TINTS).fill(0);
    for (const o of new Set([...this.people().map(w => this.at(w)), ...this.parked()].filter(inRoom).map(x => this.mine(x)))) if (o !== p && of.has(o)) here[of.get(o)]++;
    for (const r of rows) if (r.k !== p) all[r.c]++;
    const best = here.map((_, i) => i).sort((x, y) => here[x] - here[y] || all[x] - all[y] || x - y)[0], c = mine === undefined || here[mine] > here[best] ? best : mine;
    this.sql.exec("INSERT OR REPLACE INTO tints (k, c, ts) VALUES (?, ?, ?)", p, c, now); return c !== mine;
  }
  // The first time only: people whose messages are already in the room get theirs, busiest talkers first.
  tintAll(now) {
    if (this.ctx.storage.kv.get("tints")) return; this.ctx.storage.kv.put("tints", 1); const n = new Map();
    for (const { msg } of this.sql.exec("SELECT msg FROM log").toArray()) { const m = JSON.parse(msg); if (m.src === "web" && m.pid) n.set(m.pid, (n.get(m.pid) || 0) + 1); }
    for (const [p] of [...n].sort((x, y) => y[1] - x[1])) this.tint(p, now);
  }
  tints(ws, a) {
    const now = Date.now(); this.tintAll(now); const changed = this.tint(this.mine(a), now), m = {};
    for (const r of this.sql.exec("SELECT k, c FROM tints WHERE ts > ?", now - 30 * DAY).toArray()) m[r.k] = r.c;
    BOTS.forEach((b, i) => { m[botId(b)] = 8 + i % 5; });
    for (const w of this.people()) if (w === ws || changed && inRoom(this.at(w))) this.send(w, { t: "tints", m });
  }
  exit(ws, a) { if (!inRoom(a)) return; a.room = false; ws.serializeAttachment(a); this.mark(a, 1); this.all({ t: "exit", name: a.name }); }
  // ---- taken out of the room: still signed on, IMs still work, and they can walk back in when they like ----
  roomOut(ws, name) {
    const now = Date.now(), w = this.people().find(x => this.at(x).name === name), b = w ? this.at(w) : this.parked().find(p => p.name === name);
    if (!b) return this.send(ws, { t: "note", text: "They aren't signed on." });
    if (b.owner) return this.send(ws, { t: "note", text: "Nice try. You can't remove each other." });
    if (!inRoom(b)) return this.send(ws, { t: "note", text: name + " isn't in the chat room." });
    if (w) { this.exit(w, b); this.send(w, { t: "out" }); }
    else { this.sql.exec("DELETE FROM outs WHERE until < ?", now); this.sql.exec("INSERT OR REPLACE INTO outs (who, until) VALUES (?, ?)", "r:" + b.k, now + 7 * DAY); this.sql.exec("UPDATE here SET room = 0 WHERE k = ?", b.k); this.all({ t: "exit", name }); }
    this.send(ws, { t: "note", text: name + " is out of the chat room. They're still signed on, and they can come back in." });
  }
  // ---- while you were away: IMs to them, and what was said in the room if they were in it ----
  // saw: what they already looked at while they were away. That isn't missed, so it's left out.
  missed(ws, a, at, saw) {
    const me = this.mine(a), by = new Map(), num = x => Number.isSafeInteger(x) ? x : 0, had = saw?.i && typeof saw.i === "object" ? saw.i : {};
    if (this.canIM(me)) for (const x of this.sql.exec("SELECT * FROM ims WHERE dst = ? AND ts >= ? AND auto = 0 ORDER BY id", me, at).toArray()) {
      if (this.bot(x.frm) || this.blocked(me, x.frm) || (Object.hasOwn(had, x.frm) && x.id <= num(had[x.frm]))) continue;
      const g = by.get(x.frm) || { peer: x.frm, n: 0, last: [], ...(f => ({ name: f?.name, icon: f?.icon }))(this.face(x.frm)) }; g.n++; g.last = [...g.last, { ts: x.ts, text: peek(x.text) }].slice(-3); by.set(x.frm, g);
    }
    const room = inRoom(a) ? this.sql.exec("SELECT msg FROM log WHERE ts >= ? AND id > ? ORDER BY id", at, num(saw?.r)).toArray().map(r => JSON.parse(r.msg)).filter(e => e.pid !== me && !(e.pid && this.blocked(me, e.pid))) : [];
    this.send(ws, { t: "missed", at, ims: [...by.values()].reverse(), n: room.length, room: room.slice(-40).map(e => ({ from: e.from, ts: e.ts, text: peek(e.text) })) });
  }
  // How far they've read the chat room on this device.
  readTo(a, m) { if (Number.isSafeInteger(m.rd) && m.rd >= 0 && m.ep) this.sql.exec("UPDATE subs SET rd = MAX(rd, ?) WHERE k = ? AND endpoint = ?", m.rd, key(a.name), String(m.ep)); }
  // ---- one name change every 30 days ----
  ourDev(sid) { return !!sid && this.sql.exec("SELECT 1 FROM devs WHERE sid = ? AND k LIKE '@%'", sid).toArray().length > 0; }
  nameNext(a) {
    if (a.owner) return 0;
    const k = key(a.name), who = ["n:" + k, this.guest(k) ? "u:" + this.uid(k) : a.sid && !this.ourDev(a.sid) ? "d:" + a.sid : ""];
    const t = Math.max(0, ...who.map(w => this.sql.exec("SELECT ts FROM renames WHERE who = ?", w).toArray()[0]?.ts || 0)) + RENAME_DAYS * DAY;
    return t > Date.now() ? t : 0;
  }
  // ---- Invite a Friend ----
  async invite(ws, a) {
    const now = Date.now(), who = this.mine(a); if (!this.canIM(who)) return this.send(ws, { t: "invite", why: "Pick your own password first. It's under My AAIM, My Account, Profile." });
    if (this.sql.exec("SELECT COUNT(*) n FROM invites WHERE who = ? AND sent = 1 AND ts > ?", who, now - 7 * DAY).one().n >= INVITES_A_WEEK * (a.owner ? 10 : 1)) return this.send(ws, { t: "invite", why: "That's all your invites for now. You get " + INVITES_A_WEEK + " a week." });
    const [x, y, z] = crypto.getRandomValues(new Uint32Array(3)), W = INVITE_WORDS, pw = W[x % W.length] + "-" + W[y % W.length] + "-" + String(z % 10000).padStart(4, "0"), h = await hash("invite:" + pw.replace(/-/g, ""));
    this.sql.exec("DELETE FROM invites WHERE who = ? AND sent = 0 AND k = '' AND h NOT IN (SELECT h FROM invites WHERE who = ? AND sent = 0 ORDER BY ts DESC LIMIT 4)", who, who);
    this.sql.exec("INSERT OR IGNORE INTO invites (h, who, name, ts, until) VALUES (?, ?, ?, ?, ?)", h, who, a.name, now, now + INVITE_DAYS * DAY);
    this.send(ws, { t: "invite", pw, days: INVITE_DAYS });
  }
  async inviteHash(pw) { const c = pw.toLowerCase().replace(/[^a-z0-9]/g, ""); return /^[a-z]{6,30}\d{4}$/.test(c) ? hash("invite:" + c) : ""; }
  inviteFor(h, k) { return h ? this.sql.exec("SELECT * FROM invites WHERE h = ? AND until > ? AND (k = '' OR k = ?)", h, Date.now(), k).toArray()[0] : undefined; }
  // ---- bans ----
  banned(k, uid, sid, ip) {
    const now = Date.now();
    return this.sql.exec("SELECT * FROM bans WHERE (until = 0 OR until > ?) ORDER BY until = 0 DESC, until DESC", now).toArray().find(b => b.k === k || (uid && b.uid === uid) || (sid && b.sid === sid) || (ip && b.ip === ip && b.ipuntil > now));
  }
  banList() { return this.sql.exec("SELECT id, name, until, who, ts FROM bans WHERE until = 0 OR until > ? ORDER BY ts DESC", Date.now()).toArray(); }
  banTell() { const list = this.banList(); for (const w of this.people()) if (this.at(w).owner) this.send(w, { t: "bans", list }); }
  ban(ws, a, m) {
    const now = Date.now(), k = key(String(m.name ?? "")), p = this.pid(String(m.name ?? "")), life = !m.days;
    if (!k || p[0] === "@" || this.badName(String(m.name), "")) return this.send(ws, { t: "note", text: "You can't ban that one." });
    const w = this.people().find(x => key(this.at(x).name) === k), b = w && this.at(w), row = this.row(k), seen = this.sql.exec("SELECT name FROM seen WHERE k = ?", k).toArray()[0];
    if (b?.owner || row?.owner) return this.send(ws, { t: "note", text: "Nice try. You can't ban each other." });
    const name = b?.name || row?.name || seen?.name; if (!name) return this.send(ws, { t: "note", text: "Nobody by that name is on the list." });
    // Jim and Adam's own devices and connections are never part of a ban.
    const ours = this.people().map(x => this.at(x)).filter(x => x.owner), had = b?.sid || this.sql.exec("SELECT sid FROM devs WHERE k = ? ORDER BY ts DESC", k).toArray()[0]?.sid, sid = had && !ours.some(o => o.sid === had) && !this.sql.exec("SELECT 1 FROM devs WHERE sid = ? AND k LIKE '@%'", had).toArray().length ? had : "", ip = b?.ip && !ours.some(o => o.ip === b.ip) ? b.ip : "";
    this.sql.exec("DELETE FROM bans WHERE k = ?", k);
    this.sql.exec("INSERT INTO bans (id, uid, k, name, sid, ip, ipuntil, until, who, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", crypto.randomUUID(), this.uid(p), k, name, sid, ip, now + 7 * DAY, life ? 0 : now + 30 * DAY, a.name, now);
    this.sql.exec("DELETE FROM invites WHERE k = ? OR (who = ? AND k = '')", k, k);
    this.sql.exec("DELETE FROM asks WHERE frm = ?1 OR dst = ?1", p);
    this.sql.exec("DELETE FROM subs WHERE k = ?", k); this.sql.exec("DELETE FROM tokens WHERE k = ?", k);
    if (w) { this.leave(w); this.drop(w, life ? "You've been banned." : "You've been banned for 30 days.", 4001); } else if (row) this.gone(row, now);
    this.send(ws, { t: "note", text: name + (life ? " is banned for life." : " is banned for 30 days.") + " You can undo it under My AAIM, Chat Room, Ban List." }); this.banTell();
  }
  bot(p) { return BOTS.find(b => botId(b) === p); }
  blocked(me, peer) { return this.sql.exec("SELECT 1 FROM blocks WHERE me = ? AND peer = ?", me, peer).toArray().length > 0; }
  prefsOf(me) { const r = this.sql.exec("SELECT body FROM prefs WHERE me = ?", me).toArray()[0]; return prefs(r ? JSON.parse(r.body) : {}); }
  viewsOf(me) { const o = { now: Date.now() }; for (const r of this.sql.exec("SELECT k, v, ts FROM views WHERE me = ?", me)) o[r.k] = { v: JSON.parse(r.v), ts: r.ts }; return o; }
  // Their other devices hear about it too, so the next thing they change there is added to this instead of undoing it.
  viewSave(ws, a, m) {
    if (m.k !== "fold" && m.k !== "desk") return; const me = this.mine(a), v = view(m.k, m.v), ts = Date.now();
    this.sql.exec("INSERT OR REPLACE INTO views (me, k, v, ts) VALUES (?, ?, ?, ?)", me, m.k, JSON.stringify(v), ts);
    for (const w of this.people()) if (w !== ws && this.mine(this.at(w)) === me) this.send(w, { t: "view", k: m.k, v, ts });
    this.send(ws, { t: "view", k: m.k, at: Number(m.at) || 0, ts });
  }
  skyOf(me) { return this.sql.exec("SELECT zip, bd FROM skies WHERE me = ?", me).toArray()[0] || null; }
  tourOf(me) { const r = this.sql.exec("SELECT st, at, done FROM tours WHERE me = ?", me).toArray()[0]; return r ? { st: r.st, at: r.at, done: JSON.parse(r.done) } : null; }
  prefsMsg(me) { const r = this.sql.exec("SELECT rev, by FROM prefs WHERE me = ?", me).toArray()[0]; return { t: "prefs", p: this.prefsOf(me), rev: r?.rev || 0, by: r?.by || "" }; }
  // base: the save this change was made on top of. If somebody's other device has saved since, nothing is written and they get the newer one.
  prefsSave(ws, a, m) {
    const me = this.mine(a); if (!this.canIM(me)) return this.send(ws, { t: "note", text: "Pick your own password first, under My AAIM, My Account, Profile. Then you can make groups." });
    const r = this.sql.exec("SELECT rev, by FROM prefs WHERE me = ?", me).toArray()[0], now = r?.rev || 0, id = String(m.id ?? "").replace(/[^a-z0-9]/g, "").slice(0, 12);
    if (id && m.base !== now && !(r?.by && Array.isArray(m.after) && m.after.includes(r.by))) return this.send(ws, this.prefsMsg(me));
    this.sql.exec("INSERT OR REPLACE INTO prefs (me, body, rev, by) VALUES (?, ?, ?, ?)", me, JSON.stringify(prefs(m.p)), now + 1, id);
    if (id) this.send(ws, { t: "prefsok", id, rev: now + 1 });
    for (const w of this.people()) if (w !== ws && this.mine(this.at(w)) === me) this.send(w, this.prefsMsg(me));
  }
  // A friend changed their screen name: keep them in the groups they were in.
  prefsMove(old, k) {
    this.sql.exec("DELETE FROM prefs WHERE me = ?", k); this.sql.exec("UPDATE prefs SET me = ? WHERE me = ?", k, old); this.sql.exec("UPDATE OR REPLACE tours SET me = ? WHERE me = ?", k, old); this.sql.exec("UPDATE OR REPLACE skies SET me = ? WHERE me = ?", k, old); this.sql.exec("UPDATE OR REPLACE views SET me = ? WHERE me = ?", k, old);
    for (const r of this.sql.exec("SELECT me, body FROM prefs").toArray()) {
      const p = prefs(JSON.parse(r.body)); let hit = false;
      for (const o of [p.of, p.shut]) { if (k in o) { delete o[k]; hit = true; } if (old in o) { o[k] = o[old]; delete o[old]; hit = true; } }
      if (p.rm.includes(old) || p.rm.includes(k)) { const had = p.rm.includes(old); p.rm = p.rm.filter(x => x !== old && x !== k); if (had) p.rm.push(k); hit = true; }
      if (hit) this.sql.exec("UPDATE prefs SET body = ? WHERE me = ?", JSON.stringify(p), r.me);
    }
  }
  blocks(ws, a) { this.send(ws, { t: "blocks", list: this.sql.exec("SELECT peer, name FROM blocks WHERE me = ?", this.mine(a)).toArray() }); }
  // Everybody whose app is minimized or closed, minus this person and anyone who blocked them.
  asleep(from, room) { return [...this.parked(), ...this.people().map(w => this.at(w)).filter(p => p.hidden)].filter(p => { const id = this.mine(p); return (!room || inRoom(p)) && id !== from && !this.blocked(id, from); }); }
  // "BigSis just signed on." Not more than once every couple of minutes for the same person.
  comeGo(a, on) {
    const from = this.mine(a), k = from + on, now = Date.now(); this.told = this.told || {};
    if (this.told[k] > now - 2 * MIN) return; this.told[k] = now;
    this.alert(this.asleep(from).filter(p => !this.prefsOf(this.mine(p)).rm.includes(from)).map(p => key(p.name)), { title: "Alone Again IM", body: a.name + (on ? " just signed on." : " just signed off."), tag: "io-" + from }, true);
  }
  // Find a Buddy: by screen name only, at least 2 characters, 20 at most.
  // Screen names, for Find a Buddy and for Invite. Only names, icons and who's on: the same people everybody can already look up.
  find(ws, a, m) {
    const q = clean(m.q, 24), ask = m.for === "ask", low = q.toLowerCase(), k = key(q), me = this.mine(a), done = new Set();
    const send = list => this.send(ws, { t: "found", q, id: m.id, list });
    if (q.length < 2) return send([]);
    const on = this.list().filter(b => b.on), off = this.sql.exec("SELECT name, icon FROM seen ORDER BY ts DESC").toArray().map(x => ({ name: x.name, icon: x.icon, src: "web", on: false, pid: this.pid(x.name) }));
    // Jim and Adam also turn up by first name, whatever screen names they're using.
    const hit = b => (/^@/.test(b.pid || "") && b.pid.slice(1).startsWith(low)) || b.name.toLowerCase().includes(low) || (k.length > 1 && key(b.name).includes(k));
    // One row per person. For invitations, leave out you, the bots, people you blocked, and anybody who's banned.
    const ok = b => { if (done.has(b.pid) || !hit(b)) return false; done.add(b.pid); return !ask || b.src !== "bot" && b.pid !== me && !this.blocked(me, b.pid) && (b.pid[0] === "@" || !this.banned(b.pid, this.uid(b.pid))); };
    const first = b => b.name.toLowerCase().startsWith(low) || (b.pid[0] === "@" && b.pid.slice(1).startsWith(low)) ? 0 : 1;
    const inside = ask ? new Set([...this.people().map(w => this.at(w)), ...this.parked()].filter(inRoom).map(x => this.mine(x))) : 0;
    send([...on, ...off].filter(ok).sort((x, y) => first(x) - first(y)).slice(0, 20).map(b => ({ name: b.name, icon: b.icon, src: b.src, on: b.on, away: b.away ? 1 : 0, pid: b.pid, in: inside && inside.has(b.pid) ? 1 : undefined })));
  }
  canIM(p) { return !!this.bot(p) || p === "@jim" || p === "@adam" || !!this.guest(p); }
  // The name and icon to show for one side: signed on first, then whoever was here last.
  face(p) {
    const bot = this.bot(p); if (bot) return { name: bot.name, icon: bot.icon, away: bot.away };
    const on = this.people().map(w => this.at(w)).find(a => this.mine(a) === p) || this.parked().find(a => this.mine(a) === p);
    if (on) return { name: on.name, icon: on.icon, away: on.away || "" };
    const was = this.sql.exec("SELECT name, icon FROM seen ORDER BY ts DESC").toArray().find(x => this.pid(x.name) === p);
    return was ? { name: was.name, icon: was.icon, away: "" } : null;
  }
  imLine(x, me) { return { id: x.id, ts: x.ts, me: x.frm === me, text: x.text, fmt: JSON.parse(x.fmt), auto: x.auto ? 1 : undefined, cid: x.frm === me && x.cid || undefined }; }
  imAdd(frm, dst, text, f, auto, cid) {
    const x = this.sql.exec("INSERT INTO ims (ts, frm, dst, text, fmt, auto, cid) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *", Date.now(), frm, dst, text, JSON.stringify(f), auto ? 1 : 0, cid || "").one();
    // Only the two of them ever get it.
    for (const w of this.people()) { const p = this.mine(this.at(w)); if (p === frm || p === dst) { const peer = p === frm ? dst : frm, who = this.face(peer); this.send(w, { t: "im", peer, name: who?.name, icon: who?.icon, m: this.imLine(x, p) }); } }
    return x;
  }
  im(ws, a, m, now) {
    const me = this.mine(a), to = String(m.to ?? "").slice(0, 60), text = String(m.text ?? "").replace(/[^\P{C}\n]/gu, "").trim().slice(0, 1100);
    const cid = /^[\w-]{8,40}$/.test(m.cid) ? m.cid : "", no = why => this.send(ws, { t: "imno", to, why, cid: m.cid });
    if (!text) return;
    if (!this.canIM(me)) return no("You need your own password before you can send IMs. Pick one under My AAIM, My Account, Profile.");
    if (to === me) return no("That's you.");
    const who = this.face(to);
    if (!this.canIM(to)) return no(who ? who.name + " can't get IMs yet. They have to pick their own password first." : "That person isn't around anymore.");
    const bot = this.bot(to);
    if (bot && !this.botsOn()) return no(bot.name + " went home. Jim or Adam can bring the bots back.");
    if (this.blocked(me, to)) return no("You blocked " + who.name + ". Unblock them first, under Info.");
    // Being blocked isn't announced, but nobody is left thinking it went through either.
    if (this.blocked(to, me)) return no("That IM couldn't be delivered.");
    if (cid) { const dup = this.sql.exec("SELECT * FROM ims WHERE frm = ? AND dst = ? AND cid = ?", me, to, cid).toArray()[0]; if (dup) return this.send(ws, { t: "im", peer: to, name: who?.name, icon: who?.icon, m: this.imLine(dup, me) }); }
    this.imAdd(me, to, text, fmt(m.fmt), 0, cid);
    if (bot) { if (!bot.away || this.sql.exec("SELECT 1 FROM ims WHERE frm = ? AND dst = ? AND auto = 1 AND ts > ?", to, me, now - 30 * MIN).toArray().length) return this.botIM(bot, me, text, a.name); }
    // Away? Their message answers for them, but not over and over.
    if (who?.away && !this.sql.exec("SELECT 1 FROM ims WHERE frm = ? AND dst = ? AND auto = 1 AND text = ? AND ts > ?", to, me, who.away, now - 30 * MIN).toArray().length) this.imAdd(to, me, who.away, {}, 1, "");
    // The alert shows who and what. Phones can hide the words on the lock screen in their own settings.
    this.alert(this.asleep(me).filter(p => this.mine(p) === to).map(p => key(p.name)), { title: a.name + " (IM)", body: peek(text), tag: "im-" + me + "-" + now, im: me, n: 1 });
  }
  imList(ws, a, after) {
    const me = this.mine(a), by = new Map(), id = Number.isSafeInteger(after) && after > 0 ? after : 0;
    if (this.canIM(me)) for (const x of this.sql.exec("SELECT * FROM (SELECT * FROM ims WHERE (frm = ?1 OR dst = ?1) AND id > ?2 ORDER BY id DESC LIMIT 1500) ORDER BY id", me, id).toArray()) {
      const p = x.frm === me ? x.dst : x.frm; if (!by.has(p)) by.set(p, []); by.get(p).push(this.imLine(x, me));
    }
    const read = Object.fromEntries(this.sql.exec("SELECT peer, id FROM imread WHERE me = ?", me).toArray().map(x => [x.peer, x.id]));
    this.send(ws, { t: "ims", read, list: [...by].map(([peer, msgs]) => ({ peer, msgs, ...(f => ({ name: f?.name, icon: f?.icon }))(this.face(peer)) })) });
  }
  // A name that isn't locked anymore could be picked up by somebody else, so its private messages go too.
  imWipe(k, locking) {
    // Locking a name for the first time doesn't get anybody out of being blocked.
    if (!locking) { this.sql.exec("DELETE FROM ids WHERE p = ?", k); this.sql.exec("DELETE FROM asks WHERE frm = ?1 OR dst = ?1", k); }
    this.sql.exec("DELETE FROM prefs WHERE me = ?", k); this.sql.exec("DELETE FROM blocks WHERE me = ?", k); if (!locking) { this.sql.exec("DELETE FROM blocks WHERE peer = ?", k); this.sql.exec("DELETE FROM tours WHERE me = ?", k); this.sql.exec("DELETE FROM skies WHERE me = ?", k); this.sql.exec("DELETE FROM views WHERE me = ?", k); }
    this.sql.exec("DELETE FROM ims WHERE frm = ? OR dst = ?", k, k); this.sql.exec("DELETE FROM imread WHERE me = ? OR peer = ?", k, k);
    for (const w of this.people()) this.send(w, this.mine(this.at(w)) === k ? { t: "lock", on: false } : { t: "imgone", peer: k });
  }
  // A guest's own password locks their screen name. The room password doesn't open a locked name.
  guest(k) { return this.sql.exec("SELECT * FROM guests WHERE k = ?", k).toArray()[0]; }
  async guestPw(ws, a, m) {
    const no = why => this.send(ws, { t: "passwd", ok: false, why }), next = String(m.next ?? ""), k = key(a.name);
    if (m.which === "room") return no("Only Jim and Adam can do that.");
    if (await this.locked(a.ip)) return no("Too many wrong passwords. Try again in 10 minutes.");
    const g = this.guest(k);
    // On a temporary password they just typed it to get in, so don't ask for it again.
    if (g && !g.temp && !await same(await this.scramble(String(m.now ?? "").slice(0, 200), g.salt), g.hash)) { await this.wrong(a.ip, a.name); return no("That's not your current password."); }
    if (next.length < 8 || next.length > 200) return no("Use at least 8 characters.");
    if (g?.temp && await same(await this.scramble(next, g.salt), g.hash) || this.sql.exec("SELECT 1 FROM invites WHERE h = ?", await this.inviteHash(next)).toArray().length) return no("That's the temporary one. Pick a new password only you know.");
    if (next !== next.trim()) return no("No spaces at the beginning or end.");
    if (await this.check("", next)) return no("That's the room password. Everybody has that one, so pick your own.");
    const salt = crypto.randomUUID(), h = await this.scramble(next, salt), mine = m.tok ? await hash(String(m.tok)) : "";
    // No awaits from here down. Make sure nothing changed while we were scrambling.
    const b = this.at(ws), g2 = this.guest(k);
    if (b.gone || key(b.name) !== k || g2?.hash !== g?.hash) return no("That didn't go through. Try again.");
    if (!g) this.imWipe(k, true);
    this.sql.exec("INSERT OR REPLACE INTO guests (k, salt, hash, ts) VALUES (?, ?, ?, ?)", k, salt, h, Date.now()); this.uid(k); this.sql.exec("DELETE FROM invites WHERE k = ?", k);
    this.sql.exec("DELETE FROM tokens WHERE k = ? AND h <> ?", k, mine);
    this.send(ws, { t: "passwd", ok: true, which: "mine" });
  }
  async passwd(ws, a, m) {
    const no = why => this.send(ws, { t: "passwd", ok: false, why }), role = m.which === "room" ? "" : a.owner, next = String(m.next ?? "");
    if (!a.owner) return this.guestPw(ws, a, m);
    if (await this.locked(a.ip)) return no("Too many wrong passwords. Try again in 10 minutes.");
    if (!await this.check(a.owner, String(m.now ?? "").slice(0, 200))) { await this.wrong(a.ip, a.name); return no("That's not your current password."); }
    if (next.length < 8 || next.length > 200) return no("Use at least 8 characters.");
    if (next !== next.trim()) return no("No spaces at the beginning or end.");
    for (const r of ["", "jim", "adam"]) if (await this.check(r, next)) return no("Pick a different password. That one can't be used.");
    const salt = crypto.randomUUID(), done = { salt, hash: await this.scramble(next, salt), env: await hash("env:" + this.envPw(role)) };
    this.ctx.storage.kv.put("pw:" + (role || "room"), done);
    if (!role && m.guests) {
      // Every guest starts over: locks, passes and alerts go, and anyone here gets signed off.
      for (const g of this.sql.exec("SELECT k FROM guests").toArray()) this.imWipe(g.k);
      this.sql.exec("DELETE FROM guests"); this.sql.exec("DELETE FROM tokens WHERE owner = ''");
      for (const p of this.parked()) if (!p.owner) { this.sql.exec("DELETE FROM subs WHERE k = ?", p.k); this.gone(p, p.ts, true); }
      for (const w of this.people()) { const b = this.at(w); if (b.owner) continue; this.sql.exec("DELETE FROM subs WHERE k = ?", key(b.name)); this.leave(w); this.drop(w, "The room password changed. Ask Jim or Adam for the new one."); }
    }
    // Every other device has to sign on again. This one stays signed on.
    const mine = role && m.tok ? await hash(String(m.tok)) : "";
    this.sql.exec("DELETE FROM tokens WHERE owner = ? AND h <> ?", role, mine);
    if (mine) this.sql.exec("UPDATE tokens SET fp = ? WHERE h = ? AND owner = ?", await this.stamp(role), mine, role);
    this.send(ws, { t: "passwd", ok: true, which: role ? "mine" : "room" });
  }
  // Why a name can't be used, or "" if it's fine.
  badName(name, owner) {
    if (!name || !/[\p{L}\p{N}]/u.test(name)) return "Pick a screen name with at least one letter or number.";
    const k = key(name), names = this.ctx.storage.kv.get("names") || {}, who = Object.hasOwn(names, k) ? names[k] : "";
    if (BOTS.some(b => key(b.name) === k)) return "That name is taken. Pick another one.";
    if (!owner) return RESERVED.includes(k) || who ? "That name is taken. Pick another one." : "";
    if ((who && who !== owner) || (["jim", "jimreynolds"].includes(k) && owner !== "jim") || (["adam", "adamfarley"].includes(k) && owner !== "adam")) return "That name belongs to the other guy.";
    if (!who) { names[k] = owner; this.ctx.storage.kv.put("names", names); }
    return "";
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string") {
      const a = this.at(ws);
      return a.name && !a.gone && raw.byteLength <= 600 * 1024 ? this.upload(ws, a, raw) : this.drop(ws, "That was too big.");
    }
    if (raw.length > 16000) return this.drop(ws, "That message was too big.");
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    const a = this.at(ws);
    if (a.gone) return;
    if (!a.name) return m.t === "hello" ? this.hello(ws, a, m) : undefined;

    // hide: the app was minimized or brought back. quiet: nobody has touched it for 5 minutes.
    if (m.t === "hide" || m.t === "quiet") {
      if (m.t === "hide") { a.hidden = !!m.on; this.readTo(a, m); }
      const was = a.idle; a.idle = m.on ? a.idle || Date.now() - (m.t === "quiet" ? QUIET : 0) : 0; ws.serializeAttachment(a);
      if (!was !== !a.idle) this.all({ t: "idle", name: a.name, on: !!a.idle, for: a.idle ? Date.now() - a.idle : 0 });
      return;
    }

    if (m.t === "rd") return this.readTo(a, m);
    if (m.t === "imread") {
      const me = this.mine(a), peer = String(m.to ?? "").slice(0, 60);
      if (Number.isSafeInteger(m.id) && this.sql.exec("SELECT 1 FROM ims WHERE id = ? AND dst = ? AND frm = ?", m.id, me, peer).toArray().length)
        this.sql.exec("INSERT INTO imread (me, peer, id) VALUES (?, ?, ?) ON CONFLICT (me, peer) DO UPDATE SET id = MAX(id, excluded.id)", me, peer, m.id);
      return;
    }
    if (m.t === "typing") {
      // Each one belongs to one place: "#" is the chat room, anything else is that one IM. Starting somewhere new ends the old one.
      const now = Date.now(), to = m.room ? "" : String(m.to ?? "").slice(0, 60), at = to || "#", me = this.mine(a), was = a.tin || "";
      if (m.on && was === at && now - (a.typed || 0) < 700) return;
      if (m.on || was === at) { a.typed = m.on ? now : 0; a.tin = m.on ? at : ""; ws.serializeAttachment(a); }
      const tell = (p, on) => {
        const im = p !== "#"; if (im && (!this.canIM(me) || !this.canIM(p) || this.blocked(p, me))) return;
        const s = JSON.stringify({ t: "typing", name: a.name, on, im: im ? me : undefined });
        for (const w of this.people()) if (w !== ws && (im ? this.mine(this.at(w)) === p : inRoom(a) && inRoom(this.at(w)))) try { w.send(s); } catch {}
      };
      if (m.on && was && was !== at) tell(was, false);
      tell(at, !!m.on);
      return;
    }

    // Looking somebody up as you type has its own allowance, so it can't use up your messages: 12 at once, then 3 a second.
    if (m.t === "find") {
      const now = Date.now(), left = Math.min(12, (a.looks ?? 12) + (now - (a.looked || now)) / 333);
      a.looked = now; a.looks = Math.max(0, left - 1); ws.serializeAttachment(a);
      if (left >= 1) this.find(ws, a, m); return;
    }

    // Buddy List saves have their own allowance too, so a few quick changes aren't thrown away. One that's skipped is sent again by the app.
    if (m.t === "prefs" && m.id) {
      const now = Date.now(), left = Math.min(10, (a.saves ?? 10) + (now - (a.savedAt || now)) / 400);
      a.savedAt = now; a.saves = Math.max(0, left - 1); ws.serializeAttachment(a);
      if (left >= 1) this.prefsSave(ws, a, m); return;
    }

    // So does remembering how they left things: dragging windows around never uses up their messages.
    if (m.t === "view") {
      const now = Date.now(), left = Math.min(8, (a.views ?? 8) + (now - (a.viewAt || now)) / 500);
      a.viewAt = now; a.views = Math.max(0, left - 1); ws.serializeAttachment(a);
      if (left >= 1) this.viewSave(ws, a, m); return;
    }

    // Everyone gets about 6 actions every 6 seconds.
    const now = Date.now(), left = Math.min(6, (a.left ?? 6) + (now - (a.last || now)) / 1000);
    if (left < 1) {
      // Somebody leaning on it: ten messages over the limit in half a minute is flooding the room, not typing fast.
      if (m.t === "msg" && inRoom(a) && !a.owner) {
        a.over = now - (a.overAt || 0) < 30e3 ? (a.over || 0) + 1 : 1; if (a.over === 1) a.overAt = now; const flood = a.over >= 10; if (flood) a.over = 0; ws.serializeAttachment(a);
        if (flood && this.host(ws, a, "", /^[\w-]{8,40}$/.test(m.cid) ? m.cid : "", now, true)) return;
      }
      return this.send(ws, { t: "note", text: "Slow down, speed racer. That one didn't send.", cid: m.cid });
    }
    a.left = left - 1; a.last = now; ws.serializeAttachment(a);

    if (m.t === "im") return this.im(ws, a, m, now);
    if (m.t === "room") return m.on ? this.enter(ws, a, Number.isSafeInteger(m.seen) && m.seen > 0 ? m.seen : 0) : this.exit(ws, a);
    if (m.t === "invite") return this.invite(ws, a);
    if (m.t === "ask") return this.ask(ws, a, m.name);
    if (m.t === "askno") return void this.sql.exec("UPDATE asks SET done = 1 WHERE dst = ?", this.mine(a));
    if (m.t === "invited") { const h = await this.inviteHash(String(m.pw ?? "").slice(0, 60)); if (h) this.sql.exec("UPDATE invites SET sent = 1 WHERE h = ? AND who = ?", h, this.mine(this.at(ws))); return; }
    if (m.t === "inst") return void this.sql.exec("UPDATE welcomes SET inst = MAX(inst, ?) WHERE k = ?", m.v === 2 ? 2 : 1, key(a.name));
    if (m.t === "sky") {
      const zip = String(m.zip ?? "").trim(), bd = String(m.bd ?? ""), d = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(bd), me = this.mine(a), no = why => this.send(ws, { t: "sky", why });
      if (zip && !zipSpot(zip)) return no("I can't find that zip code. U.S. zip codes only for now."); if (bd && (!d || +d[2] > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][d[1] - 1])) return no("That's not a day on the calendar.");
      if (!zip && !bd) this.sql.exec("DELETE FROM skies WHERE me = ?", me); else this.sql.exec("INSERT OR REPLACE INTO skies (me, zip, bd) VALUES (?, ?, ?)", me, zip, bd);
      return this.send(ws, { t: "sky", zip, bd, saved: true });
    }
    if (m.t === "wx") {
      const zip = this.skyOf(this.mine(a))?.zip; if (!zip) return; this.wxBusy ||= new Map();
      let p = this.wxBusy.get(zip); if (!p) { p = weather(this.sql, this.env, zip).catch(() => null).finally(() => this.wxBusy.delete(zip)); this.wxBusy.set(zip, p); }
      const w = await p; if (this.skyOf(this.mine(this.at(ws)))?.zip === zip) this.send(ws, { t: "wx", w }); return;
    }
    if (m.t === "tour") {
      const word = x => typeof x === "string" && /^[a-z]{1,12}$/.test(x); if (!["part", "skip", "done"].includes(m.st)) return;
      return void this.sql.exec("INSERT OR REPLACE INTO tours (me, st, at, done) VALUES (?, ?, ?, ?)", this.mine(a), m.st, word(m.at) ? m.at : "", JSON.stringify([...new Set((Array.isArray(m.done) ? m.done.slice(0, 20) : []).filter(word))]));
    }
    if (m.t === "welcomed") return void this.sql.exec("UPDATE welcomes SET done = 1 WHERE k = ?", key(a.name));
    if (a.owner && m.t === "roomout") return this.roomOut(ws, String(m.name ?? ""));
    if (m.t === "acct") return a.owner ? m.do === "log" ? this.send(ws, this.actsMsg()) : this.helpOut(ws, a, m) : undefined;
    if (a.owner && m.t === "botroom") {
      const on = !!m.on; this.ctx.storage.kv.put("botchat", on); this.all({ t: "botroom", on });
      return this.send(ws, { t: "note", text: (on ? "The bots can talk in the chat room again." : "The bots are quiet in the chat room now. They're still online, and they still answer IMs.") + (this.botsOn() ? "" : " They're all sent home right now, though. Type /bots on in the chat room to bring them back.") });
    }
    if (a.owner && m.t === "ban") return this.ban(ws, a, m);
    if (a.owner && m.t === "unban") { const b = this.sql.exec("DELETE FROM bans WHERE id = ? RETURNING name", String(m.id)).toArray()[0]; if (b) this.send(ws, { t: "note", text: b.name + " is allowed back in." }); return this.banTell(); }
    if (m.t === "msg") {
      const text = String(m.text ?? "").replace(/[^\P{C}\n]/gu, "").trim().slice(0, 1100);
      if (!text) return;
      // Each message has its own id, so one resent after a dropped line never shows up twice.
      const cid = /^[\w-]{8,40}$/.test(m.cid) ? m.cid : "";
      if (cid && HISTORY_DAYS) {
        const dup = this.sql.exec("SELECT id, msg FROM log WHERE id > (SELECT MAX(id) FROM log) - 200 AND instr(msg, ?) > 0", '"cid":"' + cid + '"').toArray()[0];
        if (dup) return this.send(ws, { ...JSON.parse(dup.msg), id: dup.id });
      }
      // Only from inside. A message left over from before they stepped out, or were taken out, doesn't walk them back in.
      if (!inRoom(a)) return this.send(ws, { t: "note", cid, text: "That one didn't send. You're not in the chat room." });
      const bye = /^\/forget\s+(.+)$/i.exec(text);
      if (bye && a.owner) {
        const n = this.sql.exec("DELETE FROM seen WHERE k = ?", key(bye[1].trim())).rowsWritten; this.sql.exec("DELETE FROM welcomes WHERE k = ?", key(bye[1].trim()));
        this.all({ t: "list", buddies: this.list() });
        return this.send(ws, { t: "note", text: n ? bye[1].trim() + " is off the list." : "Nobody by that name is on the list." });
      }
      const cmd = /^\/bots\s+(on|off)$/i.exec(text);
      if (cmd && a.owner) {
        const on = cmd[1].toLowerCase() === "on"; if (on === this.botsOn()) return this.send(ws, { t: "note", text: "The bots are already " + (on ? "here." : "gone.") });
        this.ctx.storage.kv.put("bots", on);
        this.all({ t: "list", buddies: this.list() });
        return this.all({ t: "note", text: a.name + (on ? " let the bots back in." : " sent the bots home.") });
      }
      if (a.owner && /^\/[a-z]/i.test(text)) return this.send(ws, { t: "note", text: "That's not a command I know, so it wasn't sent. Click Help for the list." });
      if (this.host(ws, a, text, cid, now)) return;
      const e = { t: "msg", from: a.name, pid: this.mine(a), icon: a.icon, src: "web", text, fmt: fmt(m.fmt), ts: now, cid: cid || undefined };
      if (HISTORY_DAYS) e.id = this.sql.exec("INSERT INTO log (ts, msg) VALUES (?, ?) RETURNING id", now, JSON.stringify(e)).one().id;
      this.cast(e);
      this.botHear(text, a.name);
      // The bots answer this one when they can. When they're quiet, only the person who wrote it gets the number to call.
      if (!this.botsTalk() && HELP_FIRST.test.test(text)) this.send(ws, { t: "note", text: HELP_FIRST.say.slice(HELP_FIRST.say.indexOf("If you might")) });
      this.alert(this.asleep(this.mine(a), true).map(p => key(p.name)), { title: a.name + " (Chat Room)", body: peek(text), tag: "msg-" + e.id, n: 1 });
    } else if (m.t === "away") {
      const was = a.away && a.awayAt;
      a.away = awayText(m.text); a.awayAt = a.away ? was || now : 0; ws.serializeAttachment(a); this.mark(a, 1);
      this.all({ t: "away", name: a.name, text: a.away });
      if (was && !a.away) this.missed(ws, a, was, m.saw);
    } else if (m.t === "prefs") {
      this.prefsSave(ws, a, m);
    } else if (m.t === "block") {
      const me = this.mine(a), peer = String(m.to ?? "").slice(0, 60), who = this.face(peer);
      if (!m.on) this.sql.exec("DELETE FROM blocks WHERE me = ? AND peer = ?", me, peer);
      else if (!this.canIM(me)) return this.send(ws, { t: "note", text: "Pick your own password first, under My AAIM, My Account, Profile. Then you can block people." });
      else if (who && peer !== me && !this.bot(peer) && this.sql.exec("SELECT COUNT(*) AS n FROM blocks WHERE me = ?", me).one().n < 200) this.sql.exec("INSERT OR REPLACE INTO blocks (me, peer, name) VALUES (?, ?, ?)", me, peer, who.name);
      this.blocks(ws, a);
    } else if (m.t === "awaysave" || m.t === "awaydel") {
      const text = awayText(m.text), list = this.awaysOf(a.name).filter(x => x !== text);
      if (!text) return;
      if (m.t === "awaysave") {
        if (list.length >= MAX_AWAYS) return this.send(ws, { t: "aways", list: this.awaysOf(a.name), why: "You have " + MAX_AWAYS + " saved. Delete one first." });
        list.unshift(text);
      }
      if (list.length) this.sql.exec("INSERT INTO aways (k, body) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET body = excluded.body", key(a.name), JSON.stringify(list));
      else this.sql.exec("DELETE FROM aways WHERE k = ?", key(a.name));
      this.send(ws, { t: "aways", list });
    } else if (m.t === "rename") {
      const name = clean(m.name, 24), k = key(name), old = key(a.name), from = a.name;
      if (name === from) return;
      const next = this.nameNext(a); if (next) return this.send(ws, { t: "note", text: "You can only change your screen name once every " + RENAME_DAYS + " days. You can change it again on " + new Date(next).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" }) + "." });
      const why = this.badName(name, a.owner) || (k !== old && (this.row(k) || this.people().some(w => w !== ws && key(this.at(w).name) === k)) ? "Somebody is already using that name. Pick another one." : "") || (k !== old && this.guest(k) ? "That name is taken. Pick another one." : "") || (!a.owner && this.banned(k) ? "That name is banned. Pick another one." : "");
      if (why) return this.send(ws, { t: "note", text: why });
      a.name = name; ws.serializeAttachment(a);
      if (k !== old) {
        this.sql.exec("UPDATE invites SET k = ? WHERE k = ?", k, old); if (!a.owner) this.sql.exec("UPDATE invites SET who = ? WHERE who = ?", k, old);
        this.sql.exec("UPDATE OR REPLACE welcomes SET k = ? WHERE k = ?", k, old);
        this.sql.exec("DELETE FROM here WHERE k = ?", old); this.sql.exec("DELETE FROM seen WHERE k = ?", old);
        this.sql.exec("UPDATE subs SET k = ? WHERE k = ?", k, old); this.sql.exec("UPDATE tokens SET k = ? WHERE k = ?", k, old);
        if (this.profileOf(from).length || this.bgOf(from)) this.sql.exec("UPDATE OR REPLACE profiles SET k = ? WHERE k = ?", k, old);
        if (!a.owner) { this.sql.exec("DELETE FROM asks WHERE frm = ?1 OR dst = ?1", k); this.sql.exec("UPDATE asks SET frm = ? WHERE frm = ?", k, old); this.sql.exec("UPDATE asks SET dst = ? WHERE dst = ?", k, old); this.prefsMove(old, k); this.sql.exec("DELETE FROM blocks WHERE me = ?1 OR peer = ?1", k); this.sql.exec("UPDATE blocks SET me = ? WHERE me = ?", k, old); this.sql.exec("UPDATE blocks SET peer = ? WHERE peer = ?", k, old); }
        if (!a.owner && this.guest(old)) {
          this.sql.exec("DELETE FROM ims WHERE frm = ?1 OR dst = ?1", k); this.sql.exec("DELETE FROM imread WHERE me = ?1 OR peer = ?1", k);
          this.sql.exec("UPDATE ims SET frm = ? WHERE frm = ?", k, old); this.sql.exec("UPDATE ims SET dst = ? WHERE dst = ?", k, old);
          this.sql.exec("UPDATE imread SET me = ? WHERE me = ?", k, old); this.sql.exec("UPDATE imread SET peer = ? WHERE peer = ?", k, old);
        }
        this.sql.exec("UPDATE guests SET k = ? WHERE k = ?", k, old); if (!a.owner) this.sql.exec("UPDATE OR REPLACE strikes SET k = ? WHERE k = ?", k, old);
        if (!a.owner) { this.sql.exec("DELETE FROM ids WHERE p = ?", k); this.sql.exec("UPDATE ids SET p = ? WHERE p = ?", k, old); }
        if (this.awaysOf(from).length) this.sql.exec("UPDATE OR REPLACE aways SET k = ? WHERE k = ?", k, old);
      }
      if (!a.owner) {
        this.sql.exec("UPDATE OR REPLACE devs SET k = ? WHERE k = ?", k, old); this.sql.exec("DELETE FROM renames WHERE who = ?", "n:" + old);
        for (const w of ["n:" + k, this.guest(k) ? "u:" + this.uid(k) : a.sid && !this.ourDev(a.sid) ? "d:" + a.sid : ""]) if (w) this.sql.exec("INSERT OR REPLACE INTO renames (who, ts) VALUES (?, ?)", w, now);
      }
      if (k !== old && !a.owner) this.sql.exec("INSERT OR REPLACE INTO tints (k, c, ts) SELECT ?, c, ts FROM tints WHERE k = ?", k, old);
      this.mark(a, 1); this.saw(a);
      if (inRoom(a)) for (const w of this.people()) if (inRoom(this.at(w))) this.tints(w, this.at(w));
      this.send(ws, { t: "you", name, next: this.nameNext(a) });
      this.all({ t: "rename", from, was: a.owner ? undefined : old, buddy: this.buddy(a) });
    } else if (m.t === "icon") {
      if (this.goodIcon(m.icon)) this.setIcon(a.name, m.icon);
    } else if (m.t === "iconreset" && a.owner) {
      const r = this.sql.exec("SELECT name, icon FROM seen WHERE k = ?", key(String(m.name))).toArray()[0];
      if (r && r.icon.startsWith("u:")) {
        const id = r.icon.slice(2);
        for (const x of this.sql.exec("SELECT name FROM seen WHERE icon = ?", r.icon).toArray()) this.setIcon(x.name, STILL[0]);
        this.sql.exec("DELETE FROM icons WHERE id = ?", id);
      }
    } else if (m.t === "guestreset" && a.owner) {
      const k = key(String(m.name)), had = !!this.guest(k);
      if (had) this.imWipe(k);
      this.sql.exec("DELETE FROM guests WHERE k = ?", k); this.sql.exec("DELETE FROM tokens WHERE k = ? AND owner = ''", k);
      this.send(ws, { t: "note", text: had ? m.name + "'s password is gone. They can sign on with the room password and pick a new one." : m.name + " doesn't have their own password." });
    } else if (m.t === "passwd") {
      await this.passwd(ws, a, m);
    } else if (m.t === "push") {
      const sub = goodSub(m.sub, this.env.PUSH_TEST_HOST), k = key(a.name);
      if (!sub) return this.send(ws, { t: "note", text: "Alerts didn't work on this device." });
      if (!m.again && this.sql.exec("SELECT 1 FROM deadsubs WHERE endpoint = ?", sub.endpoint).toArray().length) return this.send(ws, { t: "subdead" });
      this.sql.exec("DELETE FROM deadsubs WHERE endpoint = ?", sub.endpoint);
      this.sql.exec("INSERT OR REPLACE INTO subs (endpoint, k, p256dh, auth, io, rd) VALUES (?, ?, ?, ?, ?, ?)", sub.endpoint, k, sub.p256dh, sub.auth, m.io === false ? 0 : 1, Number.isSafeInteger(m.rd) && m.rd >= 0 ? m.rd : -1);
      this.sql.exec("DELETE FROM subs WHERE k = ? AND rowid NOT IN (SELECT rowid FROM subs WHERE k = ? ORDER BY rowid DESC LIMIT 4)", k, k);
      if (m.test) this.alert([k], { title: "Alone Again IM", body: "Alerts are on. You are never alone... again, baby.", tag: "test" });
    } else if (m.t === "nopush") {
      this.sql.exec("DELETE FROM subs WHERE k = ? AND endpoint = ?", key(a.name), String(m.endpoint));
    } else if (m.t === "profile") {
      const p = profile(m.prof), bg = typeof m.bg === "string" && /^#[0-9a-f]{6}$/i.test(m.bg) ? m.bg : "";
      if (p.length || bg) this.sql.exec("INSERT INTO profiles (k, body, bg) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET body = excluded.body, bg = excluded.bg", key(a.name), JSON.stringify(p), bg);
      else this.sql.exec("DELETE FROM profiles WHERE k = ?", key(a.name));
      this.all({ t: "profile", name: a.name, prof: p, bg });
    } else if (m.t === "kick" && a.owner) {
      const w = this.people().find(p => this.at(p).name === m.name), out = k => { this.sql.exec("DELETE FROM subs WHERE k = ?", k); this.sql.exec("DELETE FROM tokens WHERE k = ?", k); };
      if (!w) { const p = this.parked().find(p => p.name === m.name); if (p && !p.owner) { out(p.k); this.gone(p, now); } return; }
      const b = this.at(w); if (b.owner) return this.send(ws, { t: "note", text: "Nice try. You can't kick each other." });
      // Keep them out for 10 minutes, unless they share an owner's internet connection.
      if (!this.people().some(p => this.at(p).owner && this.at(p).ip === b.ip)) await this.ctx.storage.put("ban:" + b.ip, now + 10 * MIN);
      out(key(b.name)); this.leave(w); this.drop(w, "You were kicked out of the room.", 4001);
    } else if (m.t === "bye") {
      if (m.tok) { const h = await hash(String(m.tok)); this.sql.exec("DELETE FROM tokens WHERE h = ?", h); }
      this.leave(ws); ws.close(1000, "bye"); }
  }

  async hello(ws, a, m) {
    const st = this.ctx.storage, now = Date.now(), env = this.env;
    if (!env.ROOM_PASSWORD || !env.JIM_PASSWORD || !env.ADAM_PASSWORD) return this.drop(ws, "Almost there! The passwords haven't been set up in Cloudflare yet.");
    let name = clean(m.name, 24); const pw = String(m.pw ?? "").slice(0, 200), sid = clean(m.sid, 64);
    if ((await st.get("ban:" + a.ip) || 0) > now) return this.drop(ws, "You were kicked out. Try again later.", 4001);
    if (await this.locked(a.ip)) { if (!m.tok) this.tried(a.ip, name); return this.drop(ws, "Too many wrong passwords. Try again in 10 minutes, or ask Jim or Adam."); }

    let owner = "", tok = "", h = "", mine = "", inv = "";
    if (m.tok) {
      // "Stay signed on": a random pass for this one device. Changing a password cancels its passes.
      h = await hash(String(m.tok).slice(0, 100));
      const t = this.sql.exec("SELECT * FROM tokens WHERE h = ? AND ts > ?", h, now - TOKEN_DAYS * DAY).toArray()[0];
      if (!t || t.fp !== await this.stamp(t.owner)) { this.send(ws, { t: "err", why: "Time to sign on again.", tok: true }); return ws.close(4000, "bye"); }
      owner = t.owner; mine = t.k;
      // Their name may have been changed on another device.
      const seat = this.row(t.k); if (seat) name = seat.name;
    } else {
      const [room, jim, adam] = await Promise.all([this.check("", pw), this.check("jim", pw), this.check("adam", pw)]);
      const g = this.guest(key(name));
      if (g) {
        // A locked name: only its own password works, even for Jim and Adam.
        if (!await same(await this.scramble(pw, g.salt), g.hash)) { await this.wrong(a.ip, name); return this.drop(ws, g.temp ? "That's not the temporary password. Type it just how it was given to you." : "That name has its own password. If it's yours, type the one you picked, not the one you were given. If not, pick another name."); }
        if (g.temp && g.temp < now) return this.drop(ws, "That temporary password ran out. Ask Jim or Adam for a new one.");
        mine = key(name);
      } else owner = jim ? "jim" : adam ? "adam" : "";
      // An invite works for one new screen name, until they pick their own password.
      if (!g && !room && !owner) { const x = await this.inviteHash(pw); if (this.inviteFor(x, key(name))) inv = x; }
      if (!g && !room && !owner && !inv) {
        await this.wrong(a.ip, name);
        return this.drop(ws, "Wrong password. Check it and try again.");
      }
      if (m.keep) { tok = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, "0")).join(""); h = await hash(tok); }
    }
    const fp = h && await this.stamp(owner), k = key(name), why = this.badName(name, owner);
    if (why) return this.drop(ws, why);
    const ban = !owner && this.banned(k, this.uid(mine || k), sid, a.ip);
    if (ban) return this.drop(ws, ban.until ? "You're banned until " + new Date(ban.until).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" }) + "." : "You're banned.", 4001);

    // Signing off and back on under a new name is a name change too. Names with their own password don't count.
    if (!owner && !mine && sid && !this.ourDev(sid)) {
      const used = this.sql.exec("SELECT k FROM devs WHERE sid = ? AND ts > ? AND k NOT IN (SELECT k FROM guests)", sid, now - RENAME_DAYS * DAY).toArray().map(x => x.k);
      if (!used.includes(k) && used.length >= DEVICE_NAMES) return this.drop(ws, "This device has already used " + DEVICE_NAMES + " screen names in the last " + RENAME_DAYS + " days. Sign on with one of those.");
    }

    // Same name already here? Let the same browser, the same owner, or a dead connection be replaced.
    // (No awaits from here down, so two people can't grab one name at once.)
    if (this.at(ws).name || ws.readyState !== 1) return;
    if (this.guest(k) && mine !== k) return this.drop(ws, "That name is taken. Pick another one.");
    for (const w of this.people()) {
      const b = this.at(w); if (key(b.name) !== k) continue;
      if ((sid && b.sid === sid) || (owner && b.owner === owner) || mine === k || b.hidden || now - this.lastSeen(w) > STALE) {
        w.serializeAttachment({ ...b, gone: true }); this.send(w, { t: "moved" }); try { w.close(4002, "moved"); } catch {}
      } else return this.drop(ws, "Somebody is already using that name. Pick another one.");
    }
    const old = this.row(k), back = !!old && old.name === name;
    if (old && !back) this.gone(old, now);
    const here = this.people(), empty = !here.length && !(m.tok && back) && now - (st.kv.get("roomTs") || 0) > 30 * MIN;
    if (here.length >= MAX_PEOPLE) return this.drop(ws, "The room is full. Try again in a bit.");
    if (inv) {
      const x = this.inviteFor(inv, k); if (!x) return this.drop(ws, "That invite has already been used. Ask your friend for a new one.");
      if (!x.k) {
        if (this.sql.exec("SELECT 1 FROM seen WHERE k = ?", k).toArray().length) return this.drop(ws, "Somebody already uses that name. Pick another one.");
        this.sql.exec("UPDATE invites SET k = ?, sent = 1, until = ? WHERE h = ?", k, now + 30 * DAY, inv);
        for (const w of here) { const b = this.at(w), me = this.mine(b) === x.who; if (me || b.owner) this.send(w, { t: "note", text: me ? name + " just signed on with your invite!" : name + " just signed on for the first time. " + x.name + " invited them." }); }
      }
    }
    this.room = empty ? null : st.kv.get("room");
    if (!this.room) { const last = st.kv.get("room"), o = ROOMS.filter(r => r !== last); this.room = o[Math.floor(Math.random() * o.length)] || last || "The Basement"; st.kv.put("room", this.room); }
    st.kv.put("roomTs", now);

    a = { ip: a.ip, since: a.since, on: (back && old.since) || now, sid, name, owner, conn: now, room: back ? inRoom(old) : !m.v, icon: [m.icon, old?.icon, this.sql.exec("SELECT icon FROM seen WHERE k = ?", k).toArray()[0]?.icon].find(i => this.goodIcon(i)) || STILL[0], away: m.away === undefined ? old?.away || "" : awayText(m.away) };
    const held = this.held(a); if (held) a.room = false;
    const wasAt = back && old.away ? old.awayat : 0; if (a.away) a.awayAt = wasAt || now;
    // Never seen this name before, and it isn't somebody with their own password: say welcome until they close it.
    if (!owner && !mine && !this.sql.exec("SELECT 1 FROM seen WHERE k = ?", k).toArray().length) this.sql.exec("INSERT OR IGNORE INTO welcomes (k, done, inst) VALUES (?, 0, 0)", k);
    const wel = owner ? undefined : this.sql.exec("SELECT done, inst FROM welcomes WHERE k = ?", k).toArray()[0], hi = wel?.done === 0;
    ws.serializeAttachment(a); this.saw(a); this.mark(a, 1);
    if (h) this.sql.exec("INSERT OR REPLACE INTO tokens (h, k, owner, fp, ts) VALUES (?, ?, ?, ?, ?)", h, k, owner, fp, now);
    this.sql.exec("UPDATE guests SET ts = ? WHERE k = ?", now, k); for (const g of this.sql.exec("DELETE FROM guests WHERE ts < ? RETURNING k", now - 365 * DAY).toArray()) this.imWipe(g.k);
    this.send(ws, { t: "ok", owner: !!owner, pid: this.mine(a), locked: !!owner || !!this.guest(k), temp: (!owner && this.guest(k)?.temp > 0) || undefined, fresh: !m.tok, back, room: a.room, hi, inst: wel?.inst, tour: this.tourOf(this.mine(a)), sky: this.skyOf(this.mine(a)), views: this.viewsOf(this.mine(a)), botroom: this.ctx.storage.kv.get("botchat") !== false, name, next: this.nameNext(a), away: a.away, aways: this.awaysOf(name), icon: a.icon, tok, vapid: st.kv.get("vapid")?.pub });
    // Their own layout and blocks go first, so the list is drawn right the first time.
    this.send(ws, this.prefsMsg(this.mine(a))); this.blocks(ws, a);
    this.send(ws, { t: "list", buddies: this.list() });
    if (inRoom(a)) this.tints(ws, a);
    // First sign on: everything kept. Redialing: only what they missed.
    const seen = Number.isSafeInteger(m.seen) && m.seen > 0 ? m.seen : 0;
    this.imList(ws, a, m.im);
    if (sid) this.sql.exec("INSERT OR REPLACE INTO devs (k, sid, ts) VALUES (?, ?, ?)", owner ? "@" + owner : k, sid, now);
    if (this.sql.exec("DELETE FROM outs WHERE who = ? RETURNING until", "r:" + k).toArray()[0]?.until > now && !a.room) this.send(ws, { t: "out" });
    if (held) this.holdNote(ws, held);
    if (owner) this.send(ws, { t: "bans", list: this.banList() });
    if (HISTORY_DAYS && a.room) { const log = this.history(now, seen); if (log.length) this.send(ws, { t: "log", log }); }
    this.send(ws, { t: "room", name: this.room, days: HISTORY_DAYS });
    if (back) this.all({ t: "idle", name, on: false, away: a.away, icon: a.icon });
    else {
      this.comeGo(a, true);
      this.all({ t: "join", buddy: this.buddy(a) });
    }
    if (wasAt && !a.away) this.missed(ws, a, wasAt, m.saw);
    this.asksFor(ws, a);
    st.delete("bad:" + a.ip);
  }

  async webSocketClose(ws) { this.park(ws); try { ws.close(1000, "bye"); } catch {} }
  async webSocketError(ws) { this.park(ws); }

  // Once a minute while anyone is connected: clear out dead connections and old records.
  async alarm() {
    const now = Date.now(), st = this.ctx.storage; let open = 0;
    for (const w of this.ctx.getWebSockets()) {
      const a = this.at(w);
      if (a.gone || (!a.name && now - a.since > 20_000) || now - this.lastSeen(w) > STALE) { this.park(w); try { w.close(4003, "timeout"); } catch {} }
      else open++;
    }
    const idle = this.sweep(now);
    this.sql.exec("DELETE FROM tokens WHERE ts < ?", now - TOKEN_DAYS * DAY); this.sql.exec("DELETE FROM deadsubs WHERE ts < ?", now - 365 * DAY);
    let left = 0;
    for (const [k, v] of await st.list({ prefix: "ba" })) { if ((v.until || v) < now) await st.delete(k); else left++; }
    this.prune(now); this.sql.exec("DELETE FROM asks WHERE ts < ?", now - ASK_KEEP); this.sql.exec("DELETE FROM tints WHERE ts < ?", now - 90 * DAY); this.sql.exec("DELETE FROM invites WHERE until < ?", now); this.sql.exec("DELETE FROM bans WHERE until > 0 AND until < ?", now); this.sql.exec("DELETE FROM renames WHERE ts < ?", now - RENAME_DAYS * DAY); this.sql.exec("DELETE FROM devs WHERE ts < ?", now - OFFLINE_DAYS * DAY);
    const kept = this.sql.exec("SELECT (SELECT COUNT(*) FROM log) + (SELECT COUNT(*) FROM ims) AS n").one().n;
    if (open || idle) await st.setAlarm(now + MIN); else if (left) await st.setAlarm(now + 15 * MIN); else if (kept) await st.setAlarm(now + 360 * MIN);
  }
}
