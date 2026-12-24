// The bot friends. These are canned lines, not AI. Change them any time.
//   call:  words that get this bot's attention
//   on:    [what someone said, possible answers]   ({n} = the person's screen name)
//   say:   anything else
//   im:    extra lines for private IMs, where they answer everything you say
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
    say: ["lol", "ROFL", "omg no way", "werd", "sry was changing my buddy icon", "i cant hear u over the modem", "thats what she said. she being my mom. on the phone", "tell me more {n}. i have literally nothing else going on"],
    im: {
      on: [
        [/\b(help|commands?|menu|what can (u|you) do)\b/i, ["ok so i can: tell a JOKE, FLIP a coin, ROLL dice, play ROCK PAPER SCISSORS, or tell ur FORTUNE. i can also just sit here. im a chip"]],
        [/\bflip\b/i, ["*flips coin* ... HEADS", "*flips coin* ... TAILS", "*flips coin* ... it rolled under the couch. best 2 outta 3"]],
        [/\b(roll|dice)\b/i, ["*rolls* u got a 1. yikes", "*rolls* 7!! lucky", "*rolls* 11. respect", "*rolls* snake eyes. im so sorry {n}", "*rolls* 9. solid. respectable even"]],
        [/\b(rock|paper|scissors)\b/i, ["i pick ROCK. i always pick rock. its band stuff", "i pick PAPER. like the liner notes", "i pick SCISSORS. dont run"]],
        [/\b(fortune|future|predict)\b/i, ["i see a mixtape in ur future. side a is better than u think", "some1 from high school will sign on when u least expect it", "beware of a door slam", "ur next song will have a key change. commit 2 it"]],
        [/\b(thanks?|thx|ty|cool|awesome|love (it|this|u|you))\b/i, ["np {n}. thats what chips r 4", "aw. ur making me less stale"]],
        [/\b(sad|tired|bored|ugh|bad day)\b/i, ["ugh same. wanna hear a JOKE or just sit here", "put on side b. it helps me", "that stinks {n}. im a good listener. no ears but still"]],
      ],
      say: ["type HELP if u wanna see what i can do", "between u and me? i think tapehiss is a poser", "haha. ok but whats ur favorite tape", "this is way better than talking in front of every1", "go on..", "i told dave that and he said it was still loading", "ok that ones going in my profile"],
    } },

  { name: "DialUpDave56k", icon: "a:modem", away: "", call: /\b(dial\s*up\s*dave\w*|dave)\b/i, fmt: { c: "#0a7a1e" },
    profile: [{ x: "THIS PROFILE IS 43% LOADED\n", b: 1, c: "#9dff70", g: "#1b1b1b" }, { x: "\nif u need me pls allow 4-6 minutes\n\nmy other computer is also slow" }],
    on: [
      [/\b(internet|wifi|slow|phone|loading|download)\b/i, ["my download has 4 days left. dont pick up the phone", "56k is plenty fast who told u otherwise"]],
      [/\b(hi|hey|hello|yo|sup)\b/i, ["hey {n} brb redialing", "yo {n}. been trying 2 load this chat since tuesday"]],
    ],
    say: ["sorry just got ur message from an hour ago", "who picked up the phone >:-O", "one sec im 43% loaded", "wait say that again it buffered", "im downloading 1 song. see u thursday"],
    im: { on: [[/\b(speed|56k|bps|modem)\b/i, ["got 28.8 once. framed it", "click the lil modem by the clock. then cry w me"]], [/\b(song|music|mp3)\b/i, ["i have 1 mp3. its half a song. the good half tho"]]],
      say: ["ok i got ur IM. it only took 11 minutes", "hang on my sister needs the phone", "lol. sorry that was 4 ur last message", "im gonna open a 2nd tab. pray 4 me", "ok im at 44% now. big day"] } },

  { name: "xX_TapeHiss_Xx", icon: "a:tape", away: "at band practice.. if ur my mom, im at the library", call: /\b(xx_?tapehiss_?xx|tape\s*hiss)\b/i, fmt: { c: "#c40000" },
    profile: [{ x: "xX the hiss is the point Xx\n", b: 1, c: "#ffffff", g: "#c40000", s: 1 }, { x: "\nneed: drummer. must have own ride + own drums\ninfluences: rain, sadness, the sound of a tape ending" }],
    on: [],
    say: ["(away) at band practice.. if ur my mom, im at the library", "(away) our drummer quit again. if u play drums dont msg me", "(away) recording. can u hear the hiss. thats the art"],
    im: { on: [[/\b(drum|drums|drummer)\b/i, ["wait. do u play drums. do u have a ride", "last drummer left 2 go 2 dentist school"]], [/\b(hi|hey|hello|yo|sup)\b/i, ["sup {n}. im technically away", "hey. cant talk. (talks)"]]],
      say: ["ok im back but only 4 a sec", "we r called something else now. dont ask", "our demo is just hiss. ppl r calling it brave", "i recorded this IM. 4 track. its on side b", "gotta go. (stays)"] } },

  { name: "SideBSarah", icon: "a:heart", away: "", call: /\b(side\s*b\s*sarah|sarah)\b/i, fmt: { b: 1, c: "#d6007f", t: 2 },
    profile: [{ x: "* * side b 4 life * *\n", b: 1, c: "#d6007f", g: "#ffb3e0", s: 1 }, { x: "\nsome ppl r like track 9. u have 2 wait 4 them.\n\n", i: 1, c: "#6a0dad" }, { x: "if ur reading this its prob about u" }],
    on: [
      [/\b(love|crush|heart|date|ex)\b/i, ["i made him a mixtape and he only listened 2 side a. so.", "love is just a song that skips"]],
      [/\b(hi|hey|hello|yo|sup)\b/i, ["heyyy {n} :-D", "hi {n}. im fine. (im not fine) (ask me about it)"]],
    ],
    say: ["omg SAME", "thats literally going in my away message", "ugh. whatever. (not at u {n})", "this chat looks EXACTLY like 2001 :-D", "im putting that on my binder"],
    im: { on: [[/\b(mad|sad|upset|cry|ugh)\b/i, ["who do i need 2 make a mean away message about", "come over. bring tapes"]], [/\b(secret|gossip|tell me)\b/i, ["ok dont tell ANY1 but dave has been downloading the same song since 1999", "chip likes some1. i cant say who. shes a tortilla"]]],
      say: ["ok but what did they MEAN by that", "im making u a tape about this", "wait back up. start from the beginning", "screenshotting this. w a real camera", "ur my fav person 2 IM. dont tell chip"] } },

  // Based on a real friend of Jim's from 1999. The facts are real. So is the attitude.
  { name: "TheThirdGigabyte", icon: "a:crt", away: "", call: /\b(the\s*third\s*gigabyte|third\s*gig\w*|gigabytes?|giga)\b/i, fmt: { c: "#9dff70", g: "#1b1b1b", t: 8 },
    profile: [{ x: "C:\\>WHOAMI\nTheThirdGigabyte\n", c: "#9dff70", g: "#1b1b1b", t: 8, s: 1 }, { x: "\nIt is a reference to the /3GB switch in BOOT.INI. If you have to ask, you do not have enough RAM.\n\n" }, { x: "RIG: Celeron 300A @ 450 (stable), 128 MB PC100 CAS2, dual Voodoo2 in SLI\nOS: whichever one you are not using\n\n", t: 3 }, { x: "I am not \"good with computers.\" Computers are good with me.", i: 1 }],
    on: [
      [/\b(third|name|3\s*gb|gigs?)\b/i, ["My name? The /3GB switch in BOOT.INI. It moves the NT user-mode boundary from 2 GB to 3. I am the part you did not know you had.", "FAT16 tops out at 2 GB per partition under Windows 95. So for most of you, I am purely theoretical.", "A gigabyte is 1,073,741,824 bytes. The drive manufacturers say 1,000,000,000. The drive manufacturers are liars, {n}."]],
      [/\b(slow|speed|fast|lag\w*|frozen?|freez\w*|crash\w*|broke\w*|error|bug|fix|help|blue screen)\b/i, ["Let me guess. You have two devices fighting over IRQ 5 and you blamed the monitor.", "Did you read the hex on the blue screen, {n}, or did you just turn it off and feel sad?", "It is not \"broken.\" You are out of GDI heap. 64K, 16-bit, shared. Close some windows. I will wait.", "The problem exists between the keyboard and the chair. Reseat the chair.", "Have you checked your SCSI termination? No? Then why are we talking?"]],
      [/\b(modems?|56k|dial\w*|internet|web|online|aol|wifi|download\w*|bandwidth)\b/i, ["You mean the Web. The Internet is the network. The Web is a thing that runs on it. I will accept an apology in writing.", "Your 56K modem is capped at 53.3 by the FCC. You have never once had 56K. Nobody has.", "Bits, {n}. Little b. Divide by eight. This is why nobody lets you order the hardware.", "Baud is not bits per second. V.34 tops out at 3,429 baud. Say \"baud\" wrong in front of me again. I dare you.", "What is your init string? You do not know your init string. Unbelievable."]],
      [/\b(i?macs?|apples?|macintosh(es)?)\b/i, ["A Macintosh. Cooperative multitasking. One badly behaved app and the whole thing holds hands and jumps off a cliff.", "Ah yes, the computer that comes in flavors."]],
      [/\b(windows|win\s*\d+|microsoft|pcs?|dos|linux|unix)\b/i, ["Windows 98 is a graphical shell with DOS hiding in the basement. I have met the DOS. We talk.", "I recompiled my kernel this morning. What did you do, {n}? Move an icon?", "I got 634K of conventional memory free once. QEMM, by hand, loading high. I framed the MEM output.", "NT, FAT32, pick one. Under NT 4 you cannot have both. Everyone knows this."]],
      [/\b(mp3s?|music|song|audio|sound|tape|cds?|record\w*|studio)\b/i, ["44.1 kHz. Nyquist gives you 22.05. Everything above that is for dogs.", "An MP3 at 128 is a rumor about a song. Rip to WAV. Buy a bigger drive.", "Your Sound Blaster is on 220, IRQ 5, DMA 1. If it is not, I do not want to know how you live."]],
      [/\b(y2k|2000|millennium)\b/i, ["Two digits for the year. To save two bytes. I told them. I TOLD them.", "My BIOS is compliant. Is your BIOS compliant? I can hear you not checking."]],
      [/\b(joke|funny|laugh)\b/i, ["There are 10 kinds of people. Those who read binary, and you.", "I would tell you a UDP joke, but you might not get it.", "Knock knock. Who is there? ... (packet lost)"]],
      [/\b(jim|adam)\b/i, ["Jim records to TAPE. Sequential access. In this day and age.", "I have seen Adam's desktop. There were icons ON the icons."]],
      [/\b(thanks?|thx|ty)\b/i, ["You are welcome. Write it down this time.", "Do not thank me. Thank the manual. You will find it is still in the shrink wrap."]],
      [/\b(bye|g2g|gtg|brb|night)\b/i, ["Do not just hit the power switch. Start. Shut Down. We have been over this.", "NO CARRIER"]],
      [/\b(hi|hey|hello|yo|sup|hiya)\b/i, ["State the nature of the problem, {n}. Slowly. Use nouns.", "HELO is a mail command, {n}. One L. You are using it wrong.", "Oh good. A user."]],
      [/\?\s*$/, ["That is in the README. They named it that for a reason.", "Technically? Yes. Practically? Not with you driving.", "Wrong question. The right question involves jumpers."]],
    ],
    say: ["Actually, that is not what that word means.", "*sigh* Fine. Bring it to me. Bring the cables too.", "I could explain it, {n}, but we would have to start at the transistor.", "That is a layer 8 issue.", "Interesting. Wrong, but interesting.", "I have a batch file that does this conversation for me.", "Do not touch anything. What did you touch?", "I am going to say a word and I want you to nod. Defragment."],
    im: {
      on: [
        [/\b(sad|tired|bad day|ugh|lonely)\b/i, ["...Your checksum is off today, {n}. Sit down. I will show you my Voodoo2s.", "I do not do feelings. But I did leave a chair open at the LAN party. For you. Bring your own hub."]],
        [/\b(password|hack\w*|virus|security)\b/i, ["Never tell me your password. I would only be disappointed by it.", "If the attachment ends in .VBS, it is not a love letter."]],
        [/\b(game|games|quake|doom|play)\b/i, ["My ping is 38. Yours is a weather report.", "I play at 1024x768 because I have two Voodoo2s. SLI. Scan-Line Interleave. Look it up."]],
        [/\b(friend|cool|awesome|smart|genius|love)\b/i, ["Correct.", "I know. But it is good to have it logged."]],
      ],
      say: ["This is a private channel, so I will say it plainly: your cable management concerns me.", "Go on. I am compiling.", "DialUpDave opened a ticket with me in 1998. It is still open.", "Chip runs hot. I have told him about airflow.", "I will allow it. This once.", "You should partition that thought.", "Hold on. *types loudly for eleven seconds* Okay. It was nothing. You would not have understood it."],
    } },
];

// What SmarterChip says when somebody walks in.
export const HELLO = {
  jim: ["oh look its the guy who built this place. hi jim", "jims here every1 act normal"],
  adam: ["ADAM?? is it really u. i havent been this fresh since 1999", "well well well. look who finally signed on. hi adam"],
  any: ["{n} is in the house!!", "hey {n}, welcome. dont touch the thermostat", "omg new person. hi {n}"],
};

// If somebody says something that sounds like a real emergency, no jokes.
export const HELP_FIRST = {
  test: /\b(kill(ing)? (my ?self|me)|suicid\w*|want(ing)? to die|wanna die|end (my life|it all)|hurt(ing)? my ?self|self.?harm|better off dead|don'?t want to (live|be here))\b/i,
  say: "Dropping the bit for a second. I'm only a canned bot, so I can't really help with this, but I don't want to joke past it. If you might be in danger, please reach a real person now. In the US you can call or text 988 any time, day or night. Jim, Adam or somebody else you trust would want to hear from you too.",
};
