// Buddy icons people can pick from. The same lists are in public/index.html.
export const STILL = [..."🎸🥁📼💾💀👽🔥💔🐸🎧🍕🌽🎹🎤🎷🎺📻💿📟📞🎮🕹️👾🤖😎😈🤡🤠🥸🤓😴🙃👻🎃🐱🐶🐺🦄🐢🦖🦈🐝🍔🌮🍩🍪🥤☕🍌🏀⚾🏈🛹🚗🚀🛸⭐🌈⚡❄️🌙🌵🌹🖤💖💋👑💎🎄☠️☯️🎱🎲✌️🤘".matchAll(/\p{Extended_Pictographic}\uFE0F?/gu)].map(m => m[0]);
export const MOVING = ["chip", "tape", "eq", "disco", "dig", "globe", "moon", "banana", "heart", "ufo", "skull", "modem", "lol", "brb", "mail", "flame", "crt"];

// An uploaded picture has to really be a GIF or PNG, and not huge.
export function picture(b) {
  if (b.length < 30 || b.length > 512 * 1024) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.length), tag = String.fromCharCode(...b.slice(0, 6));
  let type, w, h;
  if (tag === "GIF87a" || tag === "GIF89a") { type = "image/gif"; w = v.getUint16(6, true); h = v.getUint16(8, true); }
  else if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) { type = "image/png"; w = v.getUint32(16); h = v.getUint32(20); }
  return type && w && h && w <= 800 && h <= 800 ? type : null;
}
