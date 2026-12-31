// Host: the chat room's automatic moderator. Plain rules, no AI. Only the shared chat room goes through here, never IMs.
// verdict(text, recent) says "" if a message is fine, or why it isn't: "language" or "spam".
// Mild words (damn, hell, crap, ass, sucks, wtf) are fine on purpose. When a rule isn't sure, it lets the message through.
export const HOST = { name: "Host", icon: "\ud83d\udee1\ufe0f", out: 10 * 60e3, clean: 24 * 3600e3 };

const rot = s => s.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
const r13 = s => new RegExp(rot(s));
// Whole words, after the disguises come off. The worst ones are scrambled so this file isn't a list of slurs. "+" is written after a letter that people stretch out.
const WORDS = [
  /f+u+c+k+/, /^ph+u+c?k+(s|er|ers|ing|ed)?$/, /^f+u+k+(s|er|ers|in|ing|ed|u|you)?$/, /^f+c+k+(s|er|ing|in|ed|u|you)?$/, /^(motha|mutha|mother)f/,
  /^(bull|horse|dip|dog|bat|chicken|ape|holy|dumb)?s+h+i+t+(s|z|e|es|ty|ter|ters|tier|tiest|ting|ted|head|heads|show|storm|hole|holes|bag|bags|face|load|post|posting|posts|faced|list|less|stain)?$/,
  /^(son of a )?b+i+t+c+h+(es|ez|y|ing|ed|in|ass)?$/, /^b+i+o+t+c+h+$/, /^a+(s|r)*s+h+o+l+e+s?$/, /^c+u+n+t+(s|y|ing)?$/, /^(dick|cock)(head|heads|sucker|suckers|sucking|face|wad)$/,
  /^t+w+a+t+s?$/, /^w+h+o+r+e+(s|ish)?$/, /^s+l+u+t+(s|ty)?$/, /^wank(er|ers|ing)?$/, /^(blow|hand|rim)jobs?$/, /^jizz(ed)?$/, /^douche(bag|bags)$/, /^(stfu|gtfo|kys)$/,
  ...["^a+v+t{2,}(re?|n|u|re?f|n?f|nm|re?m)$", "^a+v+t+re?f$", "^s+n+t{2,}b+g+f?$", "^s+n+t{2,}(l|vg|f)$", "^s+n+t+f?$", "^x+v+x+r+f?$", "^p+u+v+a+x+f?$", "^p+u+v+a+x+l+$", "^t+b{2,}x+f?$", "^f+c+v+p+f?$", "^j+r+g+o+n+p+x+f?$",
    "^(gbjry|ent|enfgns|fnaq)(urnq|avttre?)f?$", "^o+r+n+a+r+e+f?$", "^c+b+e+p+u+z+b+a+x+r+l+f?$", "^g+e+n+a+(al|avr)f?$", "^e+r+g+n+e+q+(f|rq)?$", "^gneqf?$", "^qlxrf$", "^c+n+x+v+f?$", "^p+b+b+a+f?$", "^whatyroha+l+$"].map(r13),
];
// Things said to or about somebody, and phrases that are only bad together. Read with the spaces in.
const YOU = "(you|u|ya|yall|your (family|kids|wife|mom|mother|whole family))", IM = "(i|ill|im|ima|imma|we|well|somebody should|someone should|i will|i am|im gonna|im going to|i will|i am going to|i want to|i wanna|we will|were gonna|were going to)( (will|gonna|going to|finna|swear))?";
const SAID = [
  new RegExp("\\b" + IM + " (fkn |literally |really )?(kill|murder|stab|shoot|strangle|rape|hurt|beat up|beat the hell out of|beat the crap out of) " + YOU + "\\b(?! (at|in|on|with|guys (at|in)|all (at|in)|for (that|this) (joke|pun)|(a|an|the|my|some|that|over|over a|over the) (quick )?(text|email|e mail|message|file|files|note|link|dm|im|line|pic|picture|photo|track|mix|demo|song|copy|invite|list|number|address)|one round|another (game|round|email|pic|picture|song|text|message)))"),
  /\b(go )?(kill|hang|shoot|off) (yourself|urself|yourselves|ur self|your self)\b/, /\b(go|please|just) (and )?die\b(?! (hard|laughing|on|in|from|of|antwoord))/, /\bhope (you|u|ya|your (kids|family|wife|mom)) (die|dies|get cancer|get killed|gets killed)\b/,
  /\b(i know|i found|ill find) (out )?where (you|u) live\b(?! (now|near|haha|lol))/, /\b(nobody|no one) (likes|wants|loves) (you|u)\b/, /\beverybody hates (you|u)\b|\beveryone hates (you|u)\b/, /\b(you|u|youre|your|ur|you are) (are )?(a )?(worthless|waste of (space|life|oxygen))\b/,
  /\b(suck|lick|eat|ride) (my|his|a|this|deez) (dick|cock|balls|pussy|ass)\b/, /\b(dick|cock|pussy|nude) pics?\b/, /\b(youre|you are|ur|such|what|being|you|hes|shes) (a |an )?(total |huge |real |complete |little )?(dick|prick|pussy|cock)\b(?! (clark|van|tracy|dale|cheney|cat|galore|riot|willow|fosbury|smith|grayson))/,
  /\bgrab (her|them|em) by the\b/, /\b(send|show) (me )?(nudes|your (tits|boobs))\b/, /\b(heil hitler|sieg heil|white power|gas the jews|hitler was right)\b/, r13("\\bqver? (wrjf?|snt|zhfyvzf?)\\b"),
  /\b(all|filthy|dirty|stupid|damn) (jews|muslims|blacks|gays|mexicans|immigrants|asians) (should|need to|must|are (trash|animals|vermin|subhuman))\b/, /\bi hate (all )?(the )?(jews|muslims|blacks|gays|mexicans|asians|black people|gay people|trans people|jewish people)\b/,
];
// Real things that only look bad.
const FINE = /\b(maine c(oo|o)n\w*|coon (hound|cat|rapids)s?|c(oo|o)nhounds?|spic (and|n|&) span|chink in (the|his|her|my|your|its|their|our)\b|fire retard\w*|flame retard\w*|(rocky )?raccoon\w*|dick (clark|van dyke|tracy|dale|cheney|grayson)|shiit?ake\w*|matsushita|pussy ?(cat|willow|riot|galore)\w*|cock ?(pit|tail|atoo|roach|er spaniel)\w*|scunthorpe|philip k dick)\b/g;

const SAME = { "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c", "\u0443": "u", "\u0445": "x", "\u0456": "i", "\u043a": "k", "\u043c": "m", "\u0442": "t", "\u0432": "b", "\u043d": "h", "\u0455": "s", "\u03bf": "o", "\u03b1": "a", "\u03b5": "e", "\u03b9": "i", "\u03ba": "k", "\u03bd": "v", "\u03c5": "u" };
const LEET = { "@": "a", "4": "a", "3": "e", "1": "i", "!": "i", "|": "i", "0": "o", "5": "s", "$": "s", "7": "t", "+": "t", "9": "g", "8": "b" };
const STARS = ["fuck", "fucks", "fucking", "fucker", "shit", "shitty", "bitch", "bitches", "asshole", "cunt", "bullshit", ...["avttre", "avttn", "snttbg", "ergneq"].map(rot)];
const LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const plain = s => s.normalize("NFKD").replace(/[\p{M}\u200b-\u200f\u2060\ufeff\u00ad]/gu, "").toLowerCase().replace(/[\u0370-\u04ff]/g, c => SAME[c] || c).replace(/[\u2018\u2019'`]/g, "");
const BAD = w => WORDS.some(r => r.test(w));

function language(raw) {
  // A link's address can have anything in it, so only look for the plainest words there.
  const links = (raw.match(LINK) || []).join(" ").toLowerCase(); if (/fuck|cunt/.test(links) || r13("avttre|snttbg").test(links)) return true;
  let s = plain(raw.replace(LINK, " ").replace(/\[([^\]]{0,120})\]\(\S*\)/g, "$1")).replace(FINE, " ");
  // Bits of a word, with whatever is standing in for letters: sh1t, f**k, a$$hole.
  const bits = s.split(/[\s,;:"()\[\]{}<>~=\/\\\u2026\u2013\u2014]+/).map(t => t.replace(/^[^\p{L}\p{N}@$]+|[^\p{L}\p{N}*$@]+$/gu, "")).filter(Boolean), words = [];
  for (const t of bits) {
    if (/^\p{L}+$/u.test(t)) { words.push(t); continue; }
    if (/[a-z]/.test(t) && /[*#%_]/.test(t.slice(1))) { const x = t.replace(/\*+$/, m => m), h = x.replace(/[#%_]/g, "*"); if (h[0] !== "*" && STARS.some(w => w.length === h.length && [...h].every((c, i) => c === "*" || (LEET[c] || c) === w[i]) && [...h].filter(c => c !== "*").length >= 2)) return true; }
    if (/[a-z]/.test(t)) { const l = [...t].map(c => LEET[c] || c).join("").replace(/[^a-z]/g, ""); if (l.length < 40 && BAD(l)) return true; }
    words.push(...t.split(/[^\p{L}]+/u).filter(Boolean));
  }
  for (let i = 0; i < words.length; i++) {
    if (BAD(words[i])) return true;
    // Spaced out: f u c k. Or split in two: fu ck.
    if (words[i].length === 1) { let j = i; while (j < words.length && words[j].length === 1) j++; const one = words.slice(i, j).join(""); if (j - i >= 4 && (/fuck|shit|cunt|bitch/.test(one) || r13("avttr|snttbg").test(one))) return true; i = Math.max(i, j - 1); continue; }
    if (words[i + 1] && /^(fuck(s|er|ing|ed)?|shit|bitch|cunt)$/.test(words[i] + words[i + 1])) return true;
  }
  const said = words.join(" "); return SAID.some(r => r.test(said));
}

const PROMO = [/\bbuy (it )?now\b/i, /\bclick (here|the link|this link)\b/i, /\bfree (money|gift ?cards?|bitcoin|crypto|robux|v-?bucks)\b/i, /\blimited[- ]time offer\b/i, /\b(promo|discount|coupon) code\b/i, /\b(earn|make) (up to )?\$\s?\d/i, /\bwork from home\b/i, /\b(dm|text|message) me (for|to) (prices|rates|buy|order|invest)/i, /\b(crypto|bitcoin|forex) (giveaway|signals|investment)/i, /\bact now\b/i, /\b100% (free|guaranteed)\b/i, /\bget (more|free) followers\b/i];
const same = s => s.normalize("NFKC").toLowerCase().replace(LINK, m => " " + m.replace(/[^a-z0-9]/g, "") + " ").replace(/[^\p{L}\p{N}]+/gu, "").replace(/(.)\1{2,}/gu, "$1$1");
function near(a, b) {
  if (a === b) return true; if (a.length < 16 || b.length < 16 || Math.abs(a.length - b.length) > a.length * .15) return false;
  const m = new Map(); let hit = 0; for (let i = 1; i < a.length; i++) { const g = a[i - 1] + a[i]; m.set(g, (m.get(g) || 0) + 1); }
  for (let i = 1; i < b.length; i++) { const g = b[i - 1] + b[i], n = m.get(g) || 0; if (n) { hit++; m.set(g, n - 1); } } return 2 * hit / (a.length + b.length - 2) >= .85;
}
// recent: what this person already said in the room in the last 2 minutes, [{ text, ts }]. fresh: their connection just came back, so a few saved-up messages can land together.
function spam(raw, recent, now, fresh) {
  const text = raw.replace(LINK, " "), chars = [...text], solid = chars.filter(c => !/\s/.test(c)), links = (raw.match(LINK) || []).length;
  if (/(\S)\1{39,}/u.test(text) || (raw.match(/\n/g) || []).length > 25) return true;
  if ((text.match(/\p{M}/gu) || []).length > 30 && (text.match(/\p{M}/gu) || []).length > (text.match(/\p{L}/gu) || []).length) return true;
  if ((text.match(/\p{Extended_Pictographic}/gu) || []).length > 40) return true;
  if (solid.length >= 80 && solid.filter(c => /[\p{L}\p{N}\p{M}\p{Extended_Pictographic}\u200d\ufe0f]/u.test(c)).length < solid.length * .2) return true;
  if (solid.length >= 150 && new Set(solid.map(c => c.toLowerCase())).size <= 5) return true;
  if (text.split(/\s+/).some(w => w.length > 90 && /^[\x21-\x7e]+$/.test(w))) return true;
  const ws = text.toLowerCase().split(/\s+/).filter(Boolean); for (let i = 1, n = 1; i < ws.length; i++) { n = ws[i] === ws[i - 1] ? n + 1 : 1; if (n >= 20) return true; }
  if (links > 5 || links && links + recent.reduce((n, r) => n + (r.text.match(LINK) || []).length, 0) > 8) return true;
  const ads = PROMO.filter(r => r.test(raw)).length; if (ads >= 3 || ads >= 2 && links) return true;
  const me = same(raw) || raw.replace(/\s/g, ""), twin = recent.filter(r => near(me, same(r.text) || r.text.replace(/\s/g, "")));
  // Short things like "lol" get said a lot. Five of those in a minute is a lot. Three of anything longer.
  if (me.length < 12 ? twin.filter(r => now - r.ts < 60e3).length >= 5 : twin.length >= 2) return true;
  return recent.filter(r => now - r.ts < 60e3).length >= 29 || !fresh && recent.filter(r => now - r.ts < 12e3).length >= 11;
}
export const verdict = (text, recent = [], now = Date.now(), fresh = false) => language(text) ? "language" : spam(text, recent, now, fresh) ? "spam" : "";
