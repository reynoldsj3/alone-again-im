// The bot friends. These are canned lines, not AI. Change them any time.
//   call:  words that get this bot's attention
//   on:    [what someone said, possible answers]   ({n} = the person's screen name)
//   say:   anything else
//   profile: what shows in Buddy Info. b = bold, i = italic, c = text color, g = highlight, s = size (0-2)
// Jim or Adam can type "/bots off" or "/bots on" in the chat room.

export const BOTS = [
  { name: "SmarterChip", icon: "a:chip", away: "", call: /\b(smarter\s*chip|chip|smarterchild)\b/i, fmt: { c: "#7a5c00" },
    profile: [{ x: "~*~ sTaLe BuT nEvEr BrOkEn ~*~\n", b: 1, c: "#ffef5c", g: "#0a2a9c", s: 1 }, { x: "\nage: 27 (in chip years)\nloc: the bottom of the bag\n\n" }, { x: "shoutouts 2 adam + jim, u know what u did", i: 1, c: "#e8590c" }],
    on: [
      [/\b(joke|funny)\b/i, ["what do u call a chip in a recording studio? stale. im describing myself", "knock knock. whos there. not ur friends lol jk", "why did the mixtape break up w the cd? 2 many skips"]],
      [/\b(song|music|band|guitar|drums?|bass|winamp|mixtape|record|tape)\b/i, ["i only listen 2 stuff recorded in a basement", "side b is always better. dont @ me", "i was on a boy band album once. they never credited me"]],
      [/\b(fritos?|hungry|food|eat|snack|dinner)\b/i, ["please do not talk about eating chips in front of me :-(", "i have seen things in that bag u would not believe"]],
      [/\b(adam|jim)\b/i, ["those two still owe me royalties from 1999", "i was there 4 the lunchroom beatboxing. i still hear it sometimes"]],
      [/\b(bot|robot|real|human|ai)\b/i, ["im a corn chip w headphones. ask me something i can answer", "i am 100% bot and 100% corn"]],
      [/\b(alone|lonely|nobody|anyone)\b/i, ["im here. that counts 4 something right", "u r not alone. u r with chip. ...again, baby"]],
      [/\b(bye|g2g|gtg|brb|night)\b/i, ["ttyl!! dont forget 2 put up an away message", "leaving?? everybody leaves"]],
      [/\b(hi|hey|hello|yo|sup|hiya)\b/i, ["hey {n}!! a/s/l?? jk i am a corn chip", "omg {n} hiiiii", "sup {n}. just sittin here. gettin staler"]],
      [/\?\s*$/, ["ask again after my mom gets off the phone", "signs point 2 maybe", "idk did u try asking jeeves"]],
    ],
    say: ["lol", "ROFL", "omg no way", "werd", "sry was changing my buddy icon", "i cant hear u over the modem", "thats what she said. she being my mom. on the phone", "tell me more {n}. i have literally nothing else going on"] },

  { name: "DialUpDave56k", icon: "a:modem", away: "", call: /\b(dial\s*up\s*dave\w*|dave)\b/i, fmt: { c: "#0a7a1e" },
    profile: [{ x: "THIS PROFILE IS 43% LOADED\n", b: 1, c: "#9dff70", g: "#1b1b1b" }, { x: "\nif u need me pls allow 4-6 minutes\n\nmy other computer is also slow" }],
    on: [
      [/\b(internet|wifi|slow|phone|loading|download)\b/i, ["my download has 4 days left. dont pick up the phone", "56k is plenty fast who told u otherwise"]],
      [/\b(hi|hey|hello|yo|sup)\b/i, ["hey {n} brb redialing", "yo {n}. been trying 2 load this chat since tuesday"]],
    ],
    say: ["sorry just got ur message from an hour ago", "who picked up the phone >:-O", "one sec im 43% loaded", "wait say that again it buffered", "im downloading 1 song. see u thursday"] },

  { name: "xX_TapeHiss_Xx", icon: "a:tape", away: "at band practice.. if ur my mom, im at the library", call: /\b(xx_?tapehiss_?xx|tape\s*hiss)\b/i, fmt: { c: "#c40000" },
    profile: [{ x: "xX the hiss is the point Xx\n", b: 1, c: "#ffffff", g: "#c40000", s: 1 }, { x: "\nneed: drummer. must have own ride + own drums\ninfluences: rain, sadness, the sound of a tape ending" }],
    on: [],
    say: ["(away) at band practice.. if ur my mom, im at the library", "(away) our drummer quit again. if u play drums dont msg me", "(away) recording. can u hear the hiss. thats the art"] },

  { name: "SideBSarah", icon: "a:heart", away: "", call: /\b(side\s*b\s*sarah|sarah)\b/i, fmt: { b: 1, c: "#d6007f" },
    profile: [{ x: "* * side b 4 life * *\n", b: 1, c: "#d6007f", g: "#ffb3e0", s: 1 }, { x: "\nsome ppl r like track 9. u have 2 wait 4 them.\n\n", i: 1, c: "#6a0dad" }, { x: "if ur reading this its prob about u" }],
    on: [
      [/\b(love|crush|heart|date|ex)\b/i, ["i made him a mixtape and he only listened 2 side a. so.", "love is just a song that skips"]],
      [/\b(hi|hey|hello|yo|sup)\b/i, ["heyyy {n} :-D", "hi {n}. im fine. (im not fine) (ask me about it)"]],
    ],
    say: ["omg SAME", "thats literally going in my away message", "ugh. whatever. (not at u {n})", "this chat looks EXACTLY like 2001 :-D", "im putting that on my binder"] },
];

// What SmarterChip says when somebody walks in.
export const HELLO = {
  jim: ["oh look its the guy who built this place. hi jim", "jims here every1 act normal"],
  adam: ["ADAM?? is it really u. i havent been this fresh since 1999", "well well well. look who finally signed on. hi adam"],
  any: ["{n} is in the house!!", "hey {n}, welcome. dont touch the thermostat", "omg new person. hi {n}"],
};
