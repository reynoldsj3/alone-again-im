import { DurableObject } from "cloudflare:workers";
import { ROOMS, HISTORY_DAYS, HISTORY_MAX, RESERVED, MAX_PEOPLE, OFFLINE_DAYS } from "./config.js";
import { BOTS, HELLO } from "./bots.js";

const ICONS = ["🎸","🥁","📼","💾","💀","👽","🔥","💔","🐸","🎧","🍕","🌽"];
const DAY = 86_400_000, MIN = 60_000, STALE = 80_000, MAX_BAD = 8;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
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
function fmt(f) {
  const hex = v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
  return f && typeof f === "object" ? { b: f.b ? 1 : 0, i: f.i ? 1 : 0, u: f.u ? 1 : 0, s: [0, 1, 2].includes(f.s) ? f.s : 0, c: hex(f.c), g: hex(f.g) } : {};
}

const pick = l => l[Math.floor(Math.random() * l.length)];

// A profile is a list of styled pieces of text. Anything unexpected is thrown away.
function profile(p) {
  const out = []; let left = 1000;
  for (const r of Array.isArray(p) ? p.slice(0, 120) : []) {
    const x = String(r?.x ?? "").replace(/[^\P{C}\n]/gu, "").slice(0, left); if (!x) continue;
    left -= x.length; out.push({ x, ...fmt(r) });
  }
  return out.some(r => r.x.trim()) ? out : [];
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, msg TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS seen (k TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL, ts INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS profiles (k TEXT PRIMARY KEY, body TEXT NOT NULL)");
  }
  async fetch(req) {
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
  drop(ws, why, code = 4000) { this.send(ws, { t: "err", why }); try { ws.close(code, "bye"); } catch {} }
  lastSeen(ws) { return Math.max(this.at(ws).since || 0, +(this.ctx.getWebSocketAutoResponseTimestamp(ws) || 0)); }
  // Messages older than the limit, or past the maximum count, are deleted for good.
  prune(now) { this.sql.exec("DELETE FROM log WHERE ts < ? OR id <= (SELECT COALESCE(MAX(id), 0) FROM log) - ?", now - HISTORY_DAYS * DAY, HISTORY_DAYS ? HISTORY_MAX : 0); }
  history(now, after) { this.prune(now); return this.sql.exec("SELECT id, msg FROM log WHERE id > ? ORDER BY id", after).toArray().map(r => ({ ...JSON.parse(r.msg), id: r.id })); }
  // ---- bot friends ----
  botsOn() { return this.ctx.storage.kv.get("bots") !== false; }
  profileOf(name) { const r = this.sql.exec("SELECT body FROM profiles WHERE k = ?", key(name)).toArray()[0]; return r ? JSON.parse(r.body) : []; }
  // Remember who has been here, for the Offline list.
  saw(a) { this.sql.exec("INSERT INTO seen (k, name, icon, ts) VALUES (?, ?, ?, ?) ON CONFLICT (k) DO UPDATE SET name = excluded.name, icon = excluded.icon, ts = excluded.ts", key(a.name), a.name, a.icon, Date.now()); }
  offline() {
    this.sql.exec("DELETE FROM seen WHERE ts < ?", Date.now() - OFFLINE_DAYS * DAY);
    this.sql.exec("DELETE FROM profiles WHERE k NOT IN (SELECT k FROM seen)");
    const here = new Set(this.people().map(w => key(this.at(w).name)));
    return this.sql.exec("SELECT * FROM seen ORDER BY ts DESC LIMIT 50").toArray().filter(r => !here.has(r.k)).map(r => ({ name: r.name, icon: r.icon, away: "", src: "web", on: false, last: r.ts, prof: this.profileOf(r.name) }));
  }
  list() { return [...this.people().map(w => this.buddy(this.at(w))), ...this.offline(), ...(this.botsOn() ? BOTS.map(b => ({ name: b.name, icon: b.icon, away: b.away, src: "bot", on: true, prof: b.profile })) : [])]; }
  // Bot lines are never saved, and bots only ever answer people, never each other.
  botSay(bot, text, name, wait) {
    this.botNext = Date.now() + wait + 1200;
    setTimeout(() => { if (this.botsOn() && this.people().length) this.all({ t: "msg", from: bot.name, icon: bot.icon, src: "bot", text: text.replaceAll("{n}", name), fmt: bot.fmt, ts: Date.now() }); }, wait);
  }
  botHear(text, name) {
    if (!this.botsOn() || Date.now() < (this.botNext || 0)) return;
    // With friends around, a bot has to be called by name. Alone, they keep you company.
    let bot = BOTS.find(b => b.call.test(text));
    if (!bot && this.people().length === 1) bot = Math.random() < 0.7 ? BOTS[0] : pick(BOTS.filter(b => !b.away));
    if (!bot) return;
    const rest = text.replace(bot.call, " "), hit = bot.on.find(([r]) => r.test(rest));
    let o = hit ? hit[1] : bot.say; const fresh = o.filter(l => l !== this.botLast); if (fresh.length) o = fresh;
    this.botSay(bot, this.botLast = pick(o), name, 900 + Math.random() * 1500);
  }
  buddy(a) { return { name: a.name, icon: a.icon, away: a.away || "", src: "web", on: true, owner: !!a.owner, prof: this.profileOf(a.name) }; }
  leave(ws, quiet) {
    const a = this.at(ws); if (!a.name || a.gone) return;
    ws.serializeAttachment({ ...a, gone: true });
    if (!quiet) { this.saw(a); this.all({ t: "leave", name: a.name, last: Date.now() }); }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 16000) return this.drop(ws, "That message was too big.");
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    const a = this.at(ws);
    if (a.gone) return;
    if (!a.name) return m.t === "hello" ? this.hello(ws, a, m) : undefined;

    // Everyone gets about 6 actions every 6 seconds.
    const now = Date.now(), left = Math.min(6, (a.left ?? 6) + (now - (a.last || now)) / 1000);
    if (left < 1) return this.send(ws, { t: "note", text: "Slow down, speed racer. That one didn't send." });
    a.left = left - 1; a.last = now; ws.serializeAttachment(a);

    if (m.t === "msg") {
      const text = String(m.text ?? "").replace(/[^\P{C}\n]/gu, "").trim().slice(0, 600);
      if (!text) return;
      const bye = /^\/forget\s+(.+)$/i.exec(text);
      if (bye && a.owner) {
        const n = this.sql.exec("DELETE FROM seen WHERE k = ?", key(bye[1].trim())).rowsWritten;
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
      const e = { t: "msg", from: a.name, icon: a.icon, src: "web", text, fmt: fmt(m.fmt), ts: now };
      if (HISTORY_DAYS) e.id = this.sql.exec("INSERT INTO log (ts, msg) VALUES (?, ?) RETURNING id", now, JSON.stringify(e)).one().id;
      this.all(e);
      this.botHear(text, a.name);
    } else if (m.t === "away") {
      a.away = clean(m.text, 200); ws.serializeAttachment(a);
      this.all({ t: "away", name: a.name, text: a.away });
    } else if (m.t === "profile") {
      const p = profile(m.prof);
      if (p.length) this.sql.exec("INSERT INTO profiles (k, body) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET body = excluded.body", key(a.name), JSON.stringify(p));
      else this.sql.exec("DELETE FROM profiles WHERE k = ?", key(a.name));
      this.all({ t: "profile", name: a.name, prof: p });
    } else if (m.t === "kick" && a.owner) {
      const w = this.people().find(p => this.at(p).name === m.name); if (!w) return;
      const b = this.at(w); if (b.owner) return this.send(ws, { t: "note", text: "Nice try. You can't kick each other." });
      // Keep them out for 10 minutes, unless they share an owner's internet connection.
      if (!this.people().some(p => this.at(p).owner && this.at(p).ip === b.ip)) await this.ctx.storage.put("ban:" + b.ip, now + 10 * MIN);
      this.leave(w); this.drop(w, "You were kicked out of the room.", 4001);
    } else if (m.t === "bye") { this.leave(ws); ws.close(1000, "bye"); }
  }

  async hello(ws, a, m) {
    const st = this.ctx.storage, now = Date.now(), env = this.env;
    if (!env.ROOM_PASSWORD || !env.JIM_PASSWORD || !env.ADAM_PASSWORD) return this.drop(ws, "Almost there! The passwords haven't been set up in Cloudflare yet.");
    const name = clean(m.name, 24), pw = String(m.pw ?? "").slice(0, 200), sid = clean(m.sid, 64);
    if (!name || !/[\p{L}\p{N}]/u.test(name)) return this.drop(ws, "Pick a screen name with at least one letter or number.");
    if ((await st.get("ban:" + a.ip) || 0) > now) return this.drop(ws, "You were kicked out. Try again later.", 4001);
    const bad = await st.get("bad:" + a.ip);
    if (bad && bad.until > now && bad.n >= MAX_BAD) return this.drop(ws, "Too many wrong passwords. Try again in 10 minutes.");

    const [room, jim, adam] = await Promise.all([same(pw, env.ROOM_PASSWORD), same(pw, env.JIM_PASSWORD), same(pw, env.ADAM_PASSWORD)]);
    const owner = jim ? "jim" : adam ? "adam" : "";
    if (!room && !owner) {
      const b = await st.get("bad:" + a.ip), n = (b && b.until > now ? b.n : 0) + 1;
      await st.put("bad:" + a.ip, { n, until: now + 10 * MIN });
      return this.drop(ws, "Wrong password. Check it and try again.");
    }
    const k = key(name), names = await st.get("names") || {}, who = Object.hasOwn(names, k) ? names[k] : "";
    if (!owner && (RESERVED.includes(k) || BOTS.some(b => key(b.name) === k) || who)) return this.drop(ws, "That name is taken. Pick another one.");
    if (owner && ((who && who !== owner) || (["jim", "jimreynolds"].includes(k) && !jim) || (["adam", "adamfarley"].includes(k) && !adam))) return this.drop(ws, "That name belongs to the other guy.");
    if (owner && !who) { names[k] = owner; await st.put("names", names); }

    // Same name already here? Let the same browser, the same owner, or a dead connection be replaced.
    // (No awaits from here down, so two people can't grab one name at once.)
    if (this.at(ws).name || ws.readyState !== 1) return;
    let back = false;
    for (const w of this.people()) {
      const b = this.at(w); if (key(b.name) !== k) continue;
      if ((sid && b.sid === sid) || (owner && b.owner === owner) || now - this.lastSeen(w) > STALE) {
        back = b.name === name; this.leave(w, back); this.drop(w, "You signed on somewhere else.", 4002);
      } else return this.drop(ws, "Somebody is already using that name. Pick another one.");
    }
    const here = this.people();
    if (here.length >= MAX_PEOPLE) return this.drop(ws, "The room is full. Try again in a bit.");
    if (!here.length && !back || !this.room) this.room = here.length ? st.kv.get("room") : null;
    if (!this.room) { const last = st.kv.get("room"), o = ROOMS.filter(r => r !== last); this.room = back && last || o[Math.floor(Math.random() * o.length)] || last || "The Basement"; st.kv.put("room", this.room); }

    a = { ip: a.ip, since: a.since, sid, name, owner, icon: ICONS.includes(m.icon) ? m.icon : ICONS[0], away: clean(m.away, 200) };
    ws.serializeAttachment(a); this.saw(a);
    this.send(ws, { t: "ok", owner: !!owner, back });
    this.send(ws, { t: "list", buddies: this.list() });
    // First sign on: everything kept. Redialing: only what they missed.
    const seen = Number.isSafeInteger(m.seen) && m.seen > 0 ? m.seen : 0;
    if (HISTORY_DAYS) { const log = this.history(now, seen); if (log.length) this.send(ws, { t: "log", log }); }
    this.send(ws, { t: "room", name: this.room, days: HISTORY_DAYS });
    if (!back) {
      this.all({ t: "join", buddy: this.buddy(a) });
      // SmarterChip says hi, but not to the same person more than once every 10 minutes.
      this.met = this.met || {};
      if (this.botsOn() && !(this.met[k] > now - 10 * MIN)) { this.met[k] = now; this.botSay(BOTS[0], pick(HELLO[owner] || HELLO.any), name, 2200); }
    }
    st.delete("bad:" + a.ip);
  }

  async webSocketClose(ws) { this.leave(ws); }
  async webSocketError(ws) { this.leave(ws); }

  // Once a minute while anyone is connected: clear out dead connections and old records.
  async alarm() {
    const now = Date.now(), st = this.ctx.storage; let open = 0;
    for (const w of this.ctx.getWebSockets()) {
      const a = this.at(w);
      if (a.gone || (!a.name && now - a.since > 20_000) || now - this.lastSeen(w) > STALE) { this.leave(w); try { w.close(4003, "timeout"); } catch {} }
      else open++;
    }
    let left = 0;
    for (const [k, v] of await st.list({ prefix: "ba" })) { if ((v.until || v) < now) await st.delete(k); else left++; }
    this.prune(now);
    const kept = this.sql.exec("SELECT COUNT(*) AS n FROM log").one().n;
    if (open) await st.setAlarm(now + MIN); else if (left) await st.setAlarm(now + 15 * MIN); else if (kept) await st.setAlarm(now + 360 * MIN);
  }
}
