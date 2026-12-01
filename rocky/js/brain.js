// Personality: what to say and how to say it.

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const LINES = {
  wake: ["I am awake. Good morning, friend!", "Sleep done. Ready for science!", "Hello hello! I am here."],
  poke: ["Ha! That tickle.", "Yes, friend? I am here.", "Poke poke. You want something, question?", "Hello!", "Careful. Shell is strong, but I have feelings."],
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
};

const MOOD_WORDS = [
  [/\b(error|fail|unable|sorry|can't|cannot|not found)\b/i, "sad"],
  [/\b(alarm|danger|smoke|leak|warning|alert)\b/i, "alarm"],
  [/\?\s*$|question\??$/i, "curious"],
  [/\b(turned on|turned off|done|set|opened|closed|locked|unlocked|activated)\b/i, "happy"],
];
export const guessMood = (text) => (MOOD_WORDS.find(([re]) => re.test(text)) || [null, "happy"])[1];

// Turn ordinary assistant English into terse Rocky-speak.
export function rockify(text) {
  if (!text) return pick(LINES.noUnderstand);
  let s = text
    .replace(/\b(the|a|an)\s+/gi, "")
    .replace(/\bI've\b/g, "I have")
    .replace(/\bI'm\b/g, "I am")
    .replace(/\b(it's|it is)\b/gi, "is")
    .replace(/\b(you're)\b/gi, "you are")
    .replace(/\bdon't\b/gi, "not")
    .replace(/\bcan't\b/gi, "cannot")
    .replace(/\bvery\s+(\w+)/gi, "$1, very")
    .replace(/\bplease\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  // questions end with the spoken word "question"
  s = s.replace(/\?(\s|$)/g, ", question?$1");
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (/^(turned|set|done|ok|okay)/i.test(text) && Math.random() < 0.6) s += " " + pick(["Good good.", "Easy.", "Science!"]);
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
