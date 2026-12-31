// The weather for Chip's Weather Desk. Current conditions from the National Weather Service: free, open, no account.
// It only ever hears about a spot on the map, rounded to about half a mile. Never a name, and never from somebody's phone.
import { ZIPS } from "./zips.js";
const UA = "AloneAgainIM/65 (alone-again-im.reynoldsj3.workers.dev)", FRESH = 10 * 60e3, PLACE = 14 * 86400e3, STALE = 2 * 3600e3;

export function zipSpot(zip) {
  if (!/^\d{5}$/.test(zip)) return null; const i = ZIPS.indexOf("\n" + zip + "|"); if (i < 0) return null;
  const [, lat, lon, town, st] = ZIPS.slice(i + 1, ZIPS.indexOf("\n", i + 1)).split("|"); return { lat: +lat, lon: +lon, town, st };
}
// Is the sun up? Close enough to pick a sun or a moon.
export function sunUp(lat, lon, now) {
  const r = Math.PI / 180, d = now / 864e5 + 2440587.5 - 2451545, g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d, l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), ha = ((280.46062 + 360.98564737 * d + lon) * r) - ra;
  return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(ha)) > -.0145;
}
// What kind of sky, from the words the station used. "" when it didn't say.
export function skyKind(text) {
  const t = String(text || "").toLowerCase(); if (!t) return "";
  if (/thunder|tornado|funnel|hurricane|squall/.test(t)) return "storm";
  if (/snow|blizzard|flurr/.test(t)) return "snow";
  if (/rain|drizzle|shower|sleet|ice pellet|freezing|hail/.test(t)) return "rain";
  if (/fog|mist|haze|smoke|dust|sand|ash/.test(t)) return "fog";
  if (/overcast|mostly cloudy|considerable/.test(t) || /^cloudy/.test(t)) return "cloudy";
  if (/partly|few clouds|scattered|mostly clear|mostly sunny/.test(t)) return "partly";
  if (/wind|breez/.test(t)) return "wind";
  return /clear|sunny|fair/.test(t) ? "clear" : "";
}
const val = q => q && typeof q.value === "number" && Number.isFinite(q.value) && q.qualityControl !== "X" ? q.value : null;
const f = c => c === null ? null : Math.round(c * 9 / 5 + 32), DIR = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
// Stations send a quick reading every few minutes that often leaves out the sky, and a full one about once an hour. Use the newest of each.
export function reading(features, now) {
  const L = (Array.isArray(features) ? features : []).map(x => ({ ...x.properties, at: Date.parse(x.properties?.timestamp) })).filter(x => x.at > now - STALE && x.at < now + 10 * 60e3).sort((a, b) => b.at - a.at);
  const o = L.find(x => val(x.temperature) !== null); if (!o) return null;
  const s = L.find(x => skyKind(x.textDescription) && x.at > o.at - 100 * 60e3), c = L.find(x => Array.isArray(x.cloudLayers) && x.cloudLayers.length && x.at > o.at - 100 * 60e3);
  const temp = f(val(o.temperature)), first = k => { for (const x of L) if (x.at > o.at - 70 * 60e3 && val(x[k]) !== null) return val(x[k]); return null; };
  const chill = f(val(o.windChill)), heat = f(val(o.heatIndex)), feels = heat !== null && temp >= 80 ? heat : chill !== null && temp <= 50 ? chill : temp;
  const kmh = first("windSpeed"), dir = val(o.windDirection) ?? first("windDirection"), mph = kmh === null ? null : Math.round(kmh / 1.609344), gust = val(o.windGust), pa = first("barometricPressure") ?? first("seaLevelPressure");
  const old = L.filter(x => val(x.barometricPressure) !== null && x.at <= o.at - 45 * 60e3).at(-1), diff = pa !== null && old ? pa - val(old.barometricPressure) : 0;
  const deck = c ? c.cloudLayers.filter(l => /BKN|OVC|VV/.test(l.amount) && typeof l.base?.value === "number").map(l => l.base.value).sort((a, b) => a - b)[0] : undefined, rh = first("relativeHumidity"), vis = first("visibility");
  let kind = s ? skyKind(s.textDescription) : ""; if (mph >= 25 && ["clear", "partly", "cloudy"].includes(kind)) kind = "wind";
  return { at: o.at, temp, feels, dew: f(first("dewpoint")), rh: rh === null ? null : Math.min(100, Math.round(rh)), wind: mph === null ? null : mph < 1 ? "Calm" : (dir === null ? "" : DIR[Math.round(dir / 22.5) % 16] + " ") + mph + (gust !== null && gust / 1.609344 > mph + 5 ? " G" + Math.round(gust / 1.609344) : ""),
    vis: vis === null ? null : vis / 1609.344 >= 9.8 ? 10 : +(vis / 1609.344).toFixed(vis < 4800 ? 1 : 0), press: pa === null ? null : (pa / 3386.389).toFixed(2), trend: diff > 60 ? "up" : diff < -60 ? "down" : "", ceil: deck !== undefined ? Math.round(deck * 3.28084 / 100) * 100 : c || kind === "clear" ? "Unlimited" : null,
    kind, sky: s ? String(s.textDescription).slice(0, 40) : "", station: String(o.stationName || "").split(",")[0].slice(0, 40) };
}
// sql: the room's own storage. Places are remembered for two weeks and readings for ten minutes, so everybody in the same town shares one look.
export async function weather(sql, env, zip, now = Date.now()) {
  const spot = zipSpot(zip); if (!spot) return null;
  const host = env.WX_TEST_HOST || "https://api.weather.gov", get = async p => { const r = await fetch(host + p, { headers: { "User-Agent": UA, Accept: "application/geo+json" }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error("weather " + r.status); return r.json(); };
  const had = k => { const r = sql.exec("SELECT ts, v FROM wxc WHERE k = ?", k).toArray()[0]; return r ? { ts: r.ts, v: JSON.parse(r.v) } : null; }, keep = (k, v) => sql.exec("INSERT OR REPLACE INTO wxc (k, ts, v) VALUES (?, ?, ?)", k, Date.now(), JSON.stringify(v));
  const wrap = v => ({ ...v, town: spot.town, st: spot.st, day: sunUp(spot.lat, spot.lon, now) }), last = had("w:" + zip); if (last && now - last.ts < FRESH) return wrap(last.v);
  try {
    let pl = had("p:" + zip); if (!pl || now - pl.ts > PLACE) {
      const p = await get("/points/" + spot.lat + "," + spot.lon), path = new URL(p.properties.observationStations).pathname, s = await get(path);
      const ids = (s.features || []).map(x => x.properties?.stationIdentifier).filter(x => /^[A-Z0-9]{3,8}$/.test(x)).slice(0, 5); if (!ids.length) throw new Error("no stations"); keep("p:" + zip, ids); pl = { v: ids };
    }
    let best = null; for (const id of pl.v.slice(0, 4)) { let r = null; try { r = reading((await get("/stations/" + id + "/observations?limit=30")).features, now); } catch {} if (r && r.kind) { best = r; break; } if (r && !best) best = r; }
    if (!best) throw new Error("no reading"); keep("w:" + zip, best); sql.exec("DELETE FROM wxc WHERE ts < ?", now - 30 * 86400e3); return wrap(best);
  } catch (e) { console.log("weather trouble", e.message); return last && now - last.v.at < STALE ? wrap(last.v) : null; }
}
