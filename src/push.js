// Phone and computer notifications (the Web Push standard, using only built-in crypto).
const te = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// Only the real notification services, so nobody can point us at some other address.
const SERVICES = [/^[\w-]+(\.[\w-]+)*\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[\w-]+(\.[\w-]+)*\.notify\.windows\.com$/];
export function goodSub(s, testHost) {
  try {
    const u = new URL(s.endpoint), test = testHost && u.host === testHost;
    if (s.endpoint.length > 1000 || !(test || (u.protocol === "https:" && !u.port && SERVICES.some(r => r.test(u.hostname))))) return null;
    if (un64(s.keys.p256dh).length !== 65 || un64(s.keys.auth).length !== 16) return null;
    return { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth };
  } catch { return null; }
}

export async function makeKeys() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { pub: b64(await crypto.subtle.exportKey("raw", k.publicKey)), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}

export async function seal(sub, text) {
  const ua = un64(sub.p256dh), kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const peer = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, kp.privateKey, 256));
  const ikm = await hkdf(un64(sub.auth), secret, cat(te.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16), iv = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), as, body);
}

export async function send(sub, data, keys, site) {
  const now = Math.floor(Date.now() / 1000), j = o => b64(te.encode(JSON.stringify(o)));
  const head = j({ typ: "JWT", alg: "ES256" }) + "." + j({ aud: new URL(sub.endpoint).origin, exp: now + 12 * 3600, sub: site });
  const key = await crypto.subtle.importKey("jwk", keys.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(head)));
  const r = await fetch(sub.endpoint, { method: "POST", redirect: "manual", body: await seal(sub, JSON.stringify(data)), headers: {
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "high", Authorization: `vapid t=${head}.${sig}, k=${keys.pub}` } });
  return r.status;
}
