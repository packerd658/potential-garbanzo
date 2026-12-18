// Personality: what to say and how to say it.

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const LINES = {
  wake: ["I am awake. Good morning, friend!", "Sleep done. Ready for science!", "Hello hello! I am here."],
  poke: ["Ha! That tickle.", "Yes, friend? I am here.", "Poke poke. You want something, question?", "Hello!", "Careful. Shell is strong, but I have feelings."],
  pokeAsleep: ["Zzz… mmm… five more minute, friend.", "Is night. Rocky sleep. Poke tomorrow, question?", "Mmf. Sleeping, friend. Shh."],
  pokeMany: ["Too much poke! Stop stop!", "Okay okay, I am awake, very much."],
  idle: [
    "I am thinking about physics.",
    "Room is quiet. Good for thinking.",
    "Your house is interesting, friend.",
    "I count your light bulbs. Many.",
    "Air here is thin. I manage.",
    "You need help, question? I am good engineer.",
    "I make small tap dance. Nobody see.",
  ],
  night: ["Is late. I sleep now. Good night, friend.", "Sleep time. You sleep also, question?"],
  noUnderstand: ["I do not understand. Say again, question?", "Words confusing. Try different words."],
  listenFail: ["My ears not work here. Need secure connection for listening."],
  connected: ["Connected to house brain. Good good.", "House brain online. I see everything now."],
  disconnected: ["I lost house brain! Not good."],
  done: ["Done!", "Is done, friend.", "Okay. Done, yes."],
  // hunger
  peckish: ["Tummy make small noise. Snack soon, question?", "I think about food a little.", "Is time for snack, maybe, question?"],
  hungry: ["I am hungry, friend. Feed me, question?", "Hungry hungry. Press feed button, please!", "Tummy empty. Very sad, very.", "Food, friend? I need food for science.", "I am so hungry I could eat rock. Wait. No."],
  starving: ["Very very hungry! Feed Rocky now, please!", "No food long time. I am weak, friend.", "Feed button! Press feed button! Please!"],
  fed: ["Food! Thank you, friend! Yum yum yum.", "Mmm! Good good food! I am happy, very.", "Crunch crunch. Delicious! Thank you!", "Tummy full now. You are good friend."],
  // boredom
  restless: ["Hmm. I need fun soon, friend.", "Is quiet. Too quiet, maybe.", "I count ceiling tiles. Again."],
  bored: ["I am bored, friend. Play with me, question?", "Nothing to do. Very boring, very.", "Play button! You press play button, question?", "I am engineer with no project. Sad."],
  veryBored: ["So bored! I count all things twice! Play with me, please!", "Bored bored bored. Friend, game, question?", "I am bored so much I talk to lamp. Lamp not answer."],
  pokeBored: ["Poke is fun! But game is more fun. Press play, question?", "Ha! More! Or real game, maybe, question?"],
  playAgain: ["More play? Yes yes!", "Again! Again!"],
  playDone: ["Ha ha! Fun, very!", "Good game, friend! I am happy, very.", "You are best play friend.", "Fun fun fun! Thank you!"],
  // phone battery
  batteryWarm: ["I am little bit warm. I like warm, I am from hot planet. But phone battery not like. Careful, friend.", "Getting warm in here. Is okay for now."],
  batteryHot: ["I am too hot, friend! Phone battery not like heat. Unplug me or move me somewhere cool, question?", "Hot hot! Battery is too warm. Please unplug charger for while."],
  batteryCritical: ["Danger! Battery is very hot! Unplug me now, please!", "Battery has problem! Unplug charger and check phone, friend. Fast!"],
  batteryLow: ["My energy is low. Plug me in, question?", "Battery almost empty. Need charger, friend."],
  batteryCool: ["Ahh. Cool now. Much better.", "Temperature good again. Thank you, friend."],

  // running away
  warnLeave: ["If nobody feed me or play, I go find better friend. I am serious, very.", "Last chance, friend. I pack my bag soon.", "I think about leaving. Is not joke, friend."],
  leaving: ["Okay. Nobody care for Rocky. I go now. Goodbye, friend.", "I go find better friend. Goodbye.", "I pack my bag. I go back to Erid. Goodbye, friend."],
  returned: ["Hmph. I smell food. I hear game. Okay... I come back.", "I am back. You be better friend now, question?", "I come back. But only because food smell good."],
  returnedHappy: ["Actually... I miss you. Good good.", "Is good to be home, friend."],
  seeYou: ["Friend! I see you! Good good.", "You are back! Hello hello!", "Ah! Is friend! I am happy, very.", "I see you, friend. Welcome back!", "Friend here! Rocky not alone now. Good."],
  seeMorning: ["Good morning, friend! I see you! Sleep good, question?", "Morning, friend! You are here. Good start of day, very."],
  seeHungry: ["Friend! You are here! I am hungry, question?", "I see you! You bring food, question?"],
  seeBored: ["Friend! You are here! We play, question?", "I see you! Finally! Game time, question?"],
  // kind (and unkind) words: answered by Rocky himself, not the house brain
  likeYou: ["I like you too, friend! Very much!", "Aww. I like you also! You are good human.", "You like Rocky? Rocky like you! Amaze!"],
  loveYou: ["I love you too, friend! Fist my bump!", "Love you also! You are best human, best!", "Aww! Rocky heart is warm. Love you, friend!"],
  compliment: ["Thank you! You are nice also, friend.", "Ha! I know. But thank you, friend!", "Aww. You make Rocky happy, happy, happy!"],
  bestFriend: ["You are my best friend too! Best, best!", "Friend! Best friend! Yes yes yes!"],
  missYou: ["I miss you too, friend! Good you are here.", "You are back! Rocky is happy now."],
  hug: ["Hug! I have no arms that reach, but… hug!", "Squeeze! Rocky give you big hug, friend."],
  thanks: ["You are welcome, friend!", "Any time, friend. Rocky happy to help."],
  goodRocky: ["Yes! Rocky is good! Thank you, friend.", "Good Rocky! Ha! I like this."],
  mean: ["Oh. That make Rocky sad.", "Why you say this, friend? Rocky try his best.", "Ouch. Words hurt more than fall from desk."],
  // knocked off his stand
  dropped: ["Ow! I fall down! Help, friend!", "Ouch! Floor is very hard. Pick me up, question?", "Aaah! Rocky fall! Shell is okay, but pride hurt."],
  caught: ["Whoa! You catch me! Good hands, friend!", "Phew! Almost fall. Thank you."],
  stillDown: ["Still on floor, friend. Pick me up, question?", "Is dark down here. Help Rocky up, please."],
  pickedUp: ["Thank you, friend! Is better up here.", "Ahh, back on my stand. Good good.", "Up again! Rocky is fine. Little dizzy."],
  // Rocky Chat phone app
  chatAsleep: ["Zzz... Is night, friend. I sleep now. Talk tomorrow, question?", "Mmm... sleeping. Tomorrow, friend. Zzz."],
  chatAway: ["Rocky is not at his desk. He left a note: \"Nobody feed me. Nobody play. I go find better friend.\" Leave food and a toy to bring him back."],
  notHungry: ["I am full already, but thank you, friend.", "Is nice, but tummy is full. Maybe later.", "Thank you! I save for later."],
};

const MOOD_WORDS = [
  [/\b(error|fail|unable|sorry|can't|cannot|not found)\b/i, "sad"],
  [/\b(alarm|danger|smoke|leak|warning|alert)\b/i, "alarm"],
  [/\?\s*$|question\??$/i, "curious"],
  [/\b(turned on|turned off|done|set|opened|closed|locked|unlocked|activated)\b/i, "happy"],
];
export const guessMood = (text) => (MOOD_WORDS.find(([re]) => re.test(text)) || [null, "happy"])[1];

// Turn ordinary assistant English into terse Rocky-speak.
// Rocky's style: short sentences, no articles, "question" at the end of
// questions, words doubled for emphasis, "very" after the word, calls you
// "friend", proud engineer, cheerful.
const SWAPS = [
  // openers
  [/^(sure|of course|certainly|absolutely|no problem|okay|ok|alright|all right)[,.!]?\s*/i, "Yes yes. "],
  [/^(hi|hello|hey)( there)?[,.!]?\s*/i, "Hello, friend! "],
  [/^(i'm sorry|i am sorry|sorry|unfortunately|apologies)[,.]?\s*/i, "Sad. "],
  [/^(great|excellent|awesome|perfect)[,.!]?\s*/i, "Good good! "],
  // contractions -> plain words
  [/\bI've\b/g, "I have"], [/\bI'm\b/g, "I am"], [/\bI'll\b/g, "I will"], [/\bI'd\b/g, "I would"],
  [/\byou're\b/gi, "you are"], [/\byou've\b/gi, "you have"], [/\byou'll\b/gi, "you will"],
  [/\bwe're\b/gi, "we are"], [/\bthey're\b/gi, "they are"], [/\bthat's\b/gi, "that is"],
  [/\bthere's\b/gi, "there is"], [/\bwhat's\b/gi, "what is"], [/\blet's\b/gi, "we"],
  [/\b(it's|it is)\b/gi, "is"],
  [/\b(isn't)\b/gi, "is not"], [/\baren't\b/gi, "are not"], [/\bwasn't\b/gi, "was not"],
  [/\bwon't\b/gi, "will not"], [/\bcan't\b/gi, "cannot"], [/\bcouldn't\b/gi, "cannot"],
  [/\b(don't|doesn't|didn't)\b/gi, "not"], [/\bshouldn't\b/gi, "should not"],
  // vocabulary
  [/\b(really|so) (great|excellent|wonderful|awesome|fantastic|good)\b/gi, "very very good"],
  [/\breally\b/gi, "very"], [/\bextremely\b/gi, "very very"],
  [/\b(great|excellent|wonderful|awesome|fantastic)\b(?=[.,!?]|$)/gi, "good good"],
  [/\b(great|excellent|wonderful|awesome|fantastic)\b/gi, "very good"],
  [/\b(terrible|awful|horrible)\b/gi, "bad bad"],
  [/\bI (do )?not know\b/gi, "I not know"],
  [/\bunderstand\b/gi, "understand"],
  [/\b(please|just|actually|basically|currently|simply)\s+/gi, ""],
  [/\b(the|a|an)\s+/gi, ""],
  // "very happy" -> "happy, very"
  // only at the end of a phrase, so it still reads naturally
  [/\bvery very\s+(\w+)(?=[.,!?]|$)/gi, "$1, very very"],
  [/\bvery\s+(\w+)(?=[.,!?]|$)/gi, "$1, very"],
];

// "I like you", "you're the best", "love you rocky!" -> Rocky answers himself.
// Only short, standalone phrases, so "I'd like you to turn on the light" still
// goes to the house brain. Returns { kind, reply, mood, love } or null.
const KIND_WORDS = [
  ["mean", /\b(i (really |kind of |kinda )?(hate|dislike|don'?t like) (you|u)|you(?:'?re| are| r) (so |really |very )?(stupid|dumb|annoying|useless|ugly|bad|the worst|boring|mean)|shut up|go away)\b/, "sad"],
  ["loveYou", /\b(i (really |just |do )?(love|adore) (you|u)|love (you|u|ya)|luv (you|u))\b/, "excited"],
  ["bestFriend", /\b(you(?:'?re| are| r) my (best )?(friend|buddy|bestie|pal)|best friends?)\b/, "excited"],
  ["likeYou", /\b(i (really |just |do )?like (you|u)|i like rocky|i think you(?:'?re| are) (great|cool|nice))\b/, "happy"],
  ["missYou", /\b(i (really |have )?miss(ed)? (you|u))\b/, "happy"],
  ["hug", /\b(hugs?|give (me|you) a hug|i('?ll)? hug you)\b/, "happy"],
  ["goodRocky", /\b(good (boy|job|rocky|robot|buddy)|well done|you did (it|great|good))\b/, "happy"],
  ["thanks", /^(thank you|thanks)( so much| very much)?( rocky)?$/, "happy"],
  ["compliment", /\b(you(?:'?re| are| r)( so)? (so |really |very |the )?(best|awesome|amazing|cute|adorable|great|cool|sweet|smart|clever|funny|nice|kind|wonderful|lovely|good)|you rock)\b/, "happy"],
];
export function kindWords(text) {
  const t = String(text || "").toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.split(" ").length > 9) return null;
  // a request ("I'd like you to…", "can you…") isn't a feeling
  if (/\b(to|turn|set|play|switch|open|close|what|when|where|how|why|can|could|would|will|please)\b/.test(t)) return null;
  for (const [kind, re, mood] of KIND_WORDS) {
    if (re.test(t)) return { kind, reply: pick(LINES[kind]), mood, love: kind !== "mean" };
  }
  return null;
}

export function rockify(text) {
  if (!text || !text.trim()) return pick(LINES.noUnderstand);
  // strip markdown/emoji an LLM might add
  let s = text.replace(/[*_`#>]+/g, "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "");
  for (const [re, to] of SWAPS) s = s.replace(re, to);
  s = s.replace(/\s+([,.!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
  // questions end with the spoken word "question"
  s = s.replace(/(\s*)([^.!?]+)\?/g, (m, lead, q) => (/question$/i.test(q.trim()) ? m : lead + q.trim() + ", question?"));
  // capitalise each sentence
  s = s.replace(/(^|[.!?]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  // proud engineer flourish on successful actions
  if (/\b(turned|set|done|started|stopped|opened|closed|locked|unlocked|activated)\b/i.test(text) && Math.random() < 0.5) {
    s += " " + pick(["Good good.", "Easy.", "Science!", "I am good engineer.", "Done, friend."]);
  } else if (s.length < 60 && !/\?$/.test(s) && Math.random() < 0.25) {
    s = s.replace(/[.!]?$/, ", friend.");
  }
  return s;
}

const globRe = (g) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");

export class Reactions {
  constructor(rules) {
    this.rules = rules.map((r) => ({ ...r, re: globRe(r.entity) }));
    this.last = new Map();
  }

  // Returns {text, mood} or null for a state_changed event.
  match(ev) {
    const d = ev.data || {};
    const old = d.old_state, neu = d.new_state;
    if (!neu || !old || old.state === neu.state) return null;
    if (["unavailable", "unknown"].includes(old.state)) return null;
    for (const r of this.rules) {
      if (!r.re.test(d.entity_id)) continue;
      if (r.to && neu.state !== r.to) continue;
      if (r.from && old.state !== r.from) continue;
      const key = r.entity + "|" + d.entity_id;
      const now = Date.now();
      if (now - (this.last.get(key) || 0) < (r.cooldown ?? 30) * 1000) return null;
      this.last.set(key, now);
      const name = neu.attributes?.friendly_name || d.entity_id;
      const text = pick(r.say).replace(/\{name\}/g, name).replace(/\{state\}/g, neu.state);
      return { text, mood: r.mood || "curious" };
    }
    return null;
  }
}
