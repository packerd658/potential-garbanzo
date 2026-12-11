import defaults from "./config.js";
import { HomeAssistant, normalizeUrl, testConnection, cleanToken } from "./ha.js";
import { Voice } from "./voice.js";
import { Body } from "./body.js";
import { Face } from "./face.js";
import { LINES, pick, rockify, guessMood, Reactions, kindWords } from "./brain.js";
import { native, onNative } from "./native.js";
import { WakeWord } from "./wakeword.js";
import { playRockyVoice } from "./rockyvoice.js";
import { Need } from "./needs.js";
import { BatteryMonitor } from "./battery.js";
import { Vision } from "./vision.js";
import { DropWatch } from "./drop.js";

// ---------- settings ----------
const STORE = "rocky.settings";
const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch {} };
const local = load();
const S = { ...defaults, ...local };

const $ = (id) => document.getElementById(id);
document.documentElement.dataset.style = S.style === "rocky" ? "rocky" : "eyes";
const body = S.style === "rocky" ? new Body($("stage")) : new Face($("stage"));
// real screen brightness (Android app): dim while asleep or in the screensaver
let saverActive = false;
let lastBrightness = null;
function applyBrightness() {
  if (!native) return;
  const want = saverActive ? (isNight() ? 0.02 : 0.12) : body.mood === "sleepy" ? 0.03 : -1;
  if (want !== lastBrightness) { lastBrightness = want; native.setBrightness(want); }
}
{
  const setMoodRaw = body.setMood.bind(body);
  body.setMood = (m) => { setMoodRaw(m); applyBrightness(); };
}
const voice = new Voice(S);
voice.onNote = (m, d) => body.note(m, d);
const ha = new HomeAssistant();
const reactions = new Reactions(S.reactions || []);
const params = new URLSearchParams(location.search);
const demo = params.has("demo") || !S.token || (native && !S.haUrl);

let awake = false;
let lastActivity = Date.now();
let moodTimer;
let conversationId;

// ---------- speech + mood ----------
function setMood(m, holdSec = 0) {
  clearTimeout(moodTimer);
  body.setMood(m);
  const script = S.moodScripts?.[m];
  if (script && ha.connected) ha.callService("script", "turn_on", { entity_id: script }).catch(() => {});
  if (holdSec) moodTimer = setTimeout(() => body.setMood(baseMood()), holdSec * 1000);
}

const subtitle = $("subtitle");
let subTimer;
let sayQueue = Promise.resolve();
function say(text, mood = "happy", opts = {}) {
  lastActivity = Date.now();
  if (!opts.idle) wakeFromSaver(); // show his face when he has something to say
  sayQueue = sayQueue.then(async () => {
    ears?.pause(true); // don't let the mic hear Rocky talking
    try { await sayNow(text, mood, opts); } finally { ears?.pause(false); }
  }).catch(() => {});
  return sayQueue;
}

// ---------- Rocky's voice (HA TTS + effects) ----------
let ttsEngine = null;
let lastMouth = 0;
const mouth = (lvl) => {
  const now = Date.now();
  if (lvl > 0.22 && now - lastMouth > 140) { lastMouth = now; body.note(55 + lvl * 20, 0.1); }
};
// URL the page can fetch: in the Android app HA is proxied through /ha/ (no CORS)
function fetchable(pathOrUrl) {
  let path = pathOrUrl;
  if (/^https?:/.test(path) && ha.baseUrl && path.startsWith(ha.baseUrl)) path = path.slice(ha.baseUrl.length);
  if (/^https?:/.test(path)) return path;
  return native ? "/ha" + path : ha.url(path);
}
let ttsEngines = [];
let voiceStatus = "Rocky hasn't spoken yet.";
async function findTtsEngine() {
  try {
    ttsEngines = (await ha.getStates()).map((s) => s.entity_id).filter((id) => id.startsWith("tts."));
  } catch {}
  ttsEngine = S.ttsEngine || ttsEngines.find((id) => /piper|wyoming|android/i.test(id)) || ttsEngines[0] || null;
}
async function phoneVoice(text, why) {
  const r = await voice.tts(text);
  voiceStatus = (why ? why + " → " : "") + (r && r.error ? "phone voice failed: " + r.error : "spoke with the phone's voice.");
}
async function rockyVoice(text) {
  if (!ha.connected) return phoneVoice(text, "Not connected to HA");
  if (!ttsEngine) return phoneVoice(text, "HA has no text-to-speech engine (tts.*)");
  const t0 = Date.now();
  try {
    voice.unlock();
    let url;
    try { url = await ha.ttsUrl(ttsEngine, text, S.ttsLanguage || undefined); }
    catch (e) { throw new Error(`${ttsEngine} refused: ${e.message}`); }
    await playRockyVoice(voice.ctx, fetchable(url), { preset: S.voice, volume: 1, onLevel: mouth });
    voiceStatus = `Spoke with ${ttsEngine} + Rocky effects (${((Date.now() - t0) / 1000).toFixed(1)} s).`;
  } catch (e) {
    console.warn("Rocky voice failed, using phone TTS", e);
    await phoneVoice(text, "HA voice failed: " + e.message);
  }
}
async function playReplyAudio(url) {
  if (S.voice === "phone" || !voice.ctx) return playAudio(ha.url(url));
  try { await playRockyVoice(voice.ctx, fetchable(url), { preset: S.voice, onLevel: mouth }); }
  catch { await playAudio(ha.url(url)); }
}

// play a reply recorded by HA's text-to-speech, moving the mouth meanwhile
function playAudio(url) {
  return new Promise((resolve) => {
    const a = new Audio(url);
    const talk = setInterval(() => body.note(60 + Math.random() * 12, 0.1), 150);
    const done = () => { clearInterval(talk); clearTimeout(t); resolve(); };
    const t = setTimeout(done, 90000);
    a.onended = done;
    a.onerror = done;
    a.play().catch(done);
  });
}

async function sayNow(text, mood, opts = {}) {
  setMood(mood);
  subtitle.textContent = "";
  subtitle.classList.add("show");
  clearTimeout(subTimer);
  // typewriter in step with the chords
  let i = 0;
  const type = setInterval(() => {
    subtitle.textContent = text.slice(0, ++i);
    if (i >= text.length) clearInterval(type);
  }, 28);
  if (opts.audioUrl) {
    await voice.chords(text, mood, 6);
    await playReplyAudio(opts.audioUrl);
  } else {
    await voice.say(text, mood);
  }
  clearInterval(type);
  subtitle.textContent = text;
  subTimer = setTimeout(() => subtitle.classList.remove("show"), 5000);
  setMood(mood, mood === "alarm" ? 20 : 4);
}

// small explanatory note under the subtitle (e.g. connection problems)
function subtitleNote(text) {
  const n = $("note");
  n.textContent = text;
  n.classList.add("show");
  setTimeout(() => n.classList.remove("show"), 20000);
}

// ---------- time of day ----------
// minutes since midnight from "20:30", "8:00" or a number of hours (23)
function toMinutes(t) {
  if (t == null || t === "") return null;
  if (typeof t === "number") return t * 60;
  const m = String(t).match(/^(\d{1,2})(?::(\d{2}))?$/);
  return m ? Number(m[1]) * 60 + Number(m[2] || 0) : null;
}
// the mood Rocky settles back into when nothing is happening
function baseMood() {
  if (isNight()) return "sleepy";
  try {
    if (hunger.isNeedy()) return "hungry"; // hunger beats boredom
    if (boredom.isNeedy()) return "bored";
  } catch {} // before the needs exist
  return "idle";
}

function isNight(d = new Date()) {
  const now = d.getHours() * 60 + d.getMinutes();
  const start = toMinutes(S.sleep?.start), end = toMinutes(S.sleep?.end);
  if (start == null || end == null || start === end) return false;
  return start > end ? now >= start || now < end : now >= start && now < end;
}

function tickClock() {
  const d = new Date();
  $("clock").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
setInterval(tickClock, 10000);
tickClock();

let wasNight = isNight();
setInterval(() => {
  const n = isNight();
  if (n && !wasNight) say(pick(LINES.night), "sleepy");
  if (!n && wasNight) say(pick(LINES.wake), "happy");
  wasNight = n;
  updateVision();
  if (["idle", "hungry", "bored", "sleepy"].includes(body.mood) && body.mood !== baseMood()) body.setMood(baseMood());

  // hunger: re-check, and nag while hungry (never at night)
  hunger.tick();
  boredom.tick();
  checkNeglect(n);
  if (away) {
    // nobody home: no nagging
  } else if (hunger.isNeedy() && !n && awake) {
    const every = (hunger.status === "starving" ? 20 : 35) * 60000;
    if (Date.now() - lastHungerNag > every) {
      lastHungerNag = Date.now();
      voice.growl();
      setTimeout(() => say(pick(LINES[hunger.status]), "hungry"), 1300);
    }
  } else if (boredom.isNeedy() && !n && awake) {
    // boredom: play with a button in HA (only nags when he isn't hungry)
    const every = (boredom.status === "very bored" ? 25 : 45) * 60000;
    if (Date.now() - lastBoredNag > every) {
      lastBoredNag = Date.now();
      voice.sigh();
      setTimeout(() => say(pick(boredom.status === "very bored" ? LINES.veryBored : LINES.bored), "bored"), 1200);
    }
  }

  // idle behaviour every so often
  const quiet = (Date.now() - lastActivity) / 1000;
  const nobodyHere = vision?.on && !vision.present;
  if (!n && awake && !away && !saverActive && !nobodyHere && quiet > 90 && Math.random() < 0.25) {
    lastActivity = Date.now();
    if (S.idleChatter && Math.random() < 0.5) say(pick(LINES.idle), pick(["idle", "curious", "happy"]), { idle: true });
    else { body.wave(2); voice.chirp("curious"); }
  }
}, 15000);

// ---------- hunger (fed with a button in Home Assistant) ----------
let lastHungerNag = Date.now();
const hunger = new Need({
  type: "hunger", ha, settings: S,
  isNightAt: (d) => isNight(d),
  onChange(status) {
    if (status === "full") return setMood(baseMood());
    if (isNight()) return;
    lastHungerNag = Date.now();
    if (status === "peckish") say(pick(LINES.peckish), "curious");
    else { voice.growl(); setTimeout(() => say(pick(LINES[status]), "hungry"), 1300); }
  },
  onSatisfied(was) { if (away) placeForAway("food"); else eat(was); },
});

// ---------- boredom (played with using a button in Home Assistant) ----------
let lastBoredNag = Date.now();
const boredom = new Need({
  type: "boredom", ha, settings: S,
  isNightAt: (d) => isNight(d),
  onChange(status) {
    if (status === "happy") return setMood(baseMood());
    if (isNight() || hunger.isNeedy()) return; // hunger talks first
    lastBoredNag = Date.now();
    if (status === "restless") say(pick(LINES.restless), "curious");
    else { voice.sigh(); setTimeout(() => say(pick(status === "very bored" ? LINES.veryBored : LINES.bored), "bored"), 1200); }
  },
  onSatisfied(was) { if (away) placeForAway("toy"); else play(was); },
});

// a random little game when you press Play
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
const GAMES = [
  async function song() {
    await say("Game time! I sing chord song for you!", "excited");
    setMood("excited");
    await voice.melody([[60], [64], [67], [72, 2], [69], [67], [64], [65], [67, 3], [0], [72], [76], [79, 2], [84, 3]], 210);
  },
  async function dance() {
    await say("Dance time! Watch my moves!", "excited");
    setMood("excited", 6);
    body.wave(5);
    for (let i = 0; i < 4; i++) { voice.chirp(i % 2 ? "poke" : "happy"); body.poke(); await sleepMs(650); }
  },
  async function counting() {
    await say("I teach you Eridian. I count to five. Listen!", "curious");
    const nums = [[55, 2], [0], [59, 2], [0], [62, 2], [0], [66, 2], [0], [71, 3]];
    await voice.melody(nums, 260);
    await say("Now you speak Eridian. Good student!", "happy");
  },
  async function guess() {
    await say("Guess game! I think of number. Is seven. Ha! You win!", "excited");
    await voice.melody([[67], [71], [74], [79, 2]], 180);
  },
];
async function play(wasStatus) {
  wakeFromSaver();
  wakeQuietly();
  noteActivity();
  if (wasStatus === "happy") await say(pick(LINES.playAgain), "excited");
  else voice.chirp("happy");
  try { await pick(GAMES)(); } catch {}
  await say(pick(LINES.playDone), "happy");
  body.wave(2);
}

// ---------- phone battery watch ----------
const batteryNag = {};
const battery = new BatteryMonitor({
  ha, settings: S,
  onStatus(status, prev, r) {
    if (status !== prev) updateVision();
    const now = Date.now();
    const due = (kind, minutes) => {
      if (status !== prev || now - (batteryNag[kind] || 0) > minutes * 60000) { batteryNag[kind] = now; return true; }
      return false;
    };
    const detail = `Phone battery ${r.level ?? "?"}%` + (r.temperature != null ? `, ${r.temperature.toFixed(1)} °C` : "") +
      (r.health && !["good", "unknown"].includes(r.health) ? `, health: ${r.health}` : "") + ".";
    if (status === "critical") {
      // safety first: always, even at night or while he's away
      if (due("critical", 10)) {
        say(pick(LINES.batteryCritical), "alarm");
        subtitleNote(detail + " Unplug the charger and let the phone cool down. If the back or screen looks swollen, stop using it.");
      }
    } else if (status === "hot") {
      if (due("hot", 30)) { say(pick(LINES.batteryHot), "sad"); subtitleNote(detail + " Unplug the charger or move the phone somewhere cooler."); }
    } else if (status === "low") {
      if (!isNight() && !away && due("low", 30)) say(pick(LINES.batteryLow), "sad");
    } else if (status === "warm") {
      if (prev === "ok" && !isNight() && !away && due("warm", 120)) say(pick(LINES.batteryWarm), "curious");
    } else if (["hot", "critical"].includes(prev)) {
      say(pick(LINES.batteryCool), "happy");
    }
  },
});
setTimeout(() => battery.check(), 3000);
setInterval(() => battery.check(), 60000);

// ---------- running away (neglect) ----------
const HOME_ENTITY = "input_boolean.rocky_is_home";
let away = false, awayItems = { food: false, toy: false }, warnedLeave = false, returnTimer = null;
try {
  const a = JSON.parse(localStorage.getItem("rocky.away") || "null");
  if (a) { away = !!a.away; awayItems = a.items || awayItems; warnedLeave = !!a.warned; }
} catch {}
const saveAway = () => { try { localStorage.setItem("rocky.away", JSON.stringify({ away, items: awayItems, warned: warnedLeave })); } catch {} };

// hours past "starving" / "very bored" (awake time only)
function neglectHours() {
  return {
    hunger: hunger.enabled ? hunger.awakeHoursSince() - (S.starvingAfterHours || 14) : -1,
    boredom: boredom.enabled ? boredom.awakeHoursSince() - (S.veryBoredAfterHours || 6) : -1,
  };
}
function checkNeglect(night) {
  if (!S.canLeave || away || night || !hunger.last || !boredom.last) return;
  const n = neglectHours();
  const lh = S.leaveAfterStarvingHours ?? 6, lb = S.leaveAfterVeryBoredHours ?? 10;
  if (n.hunger >= lh || n.boredom >= lb) return leave();
  const soon = n.hunger >= lh - 1.5 || n.boredom >= lb - 1.5;
  if (soon && !warnedLeave) {
    warnedLeave = true; saveAway();
    if (ha.connected) ha.fireEvent("rocky_leaving_soon", { reason: n.hunger >= lh - 1.5 ? "hunger" : "boredom" }).catch(() => {});
    say(pick(LINES.warnLeave), "sad");
  }
  if (!soon && warnedLeave) { warnedLeave = false; saveAway(); }
}

async function setHomeEntity(on) {
  if (!ha.connected) return;
  try { await ha.callService("input_boolean", on ? "turn_on" : "turn_off", { entity_id: HOME_ENTITY }); } catch {}
}
// on connect: make sure the "Rocky is home" switch exists and matches
async function syncHome() {
  let st;
  try { st = (await ha.getStates()).find((s) => s.entity_id === HOME_ENTITY); } catch {}
  if (!st && S.canLeave !== false) {
    try { await ha.send({ type: "input_boolean/create", name: "Rocky is home", icon: "mdi:home-heart" }); } catch {}
  }
  setHomeEntity(!away);
  updateAwayScene();
}

async function leave() {
  if (away) return;
  away = true; awayItems = { food: false, toy: false }; warnedLeave = false; saveAway();
  const reason = neglectHours().hunger >= (S.leaveAfterStarvingHours ?? 6) ? "hunger" : "boredom";
  if (ha.connected) ha.fireEvent("rocky_left", { reason }).catch(() => {});
  setHomeEntity(false);
  updateVision();
  wakeFromSaver(); wakeQuietly();
  await say(pick(LINES.leaving), "sad");
  // walk off the screen with little footsteps
  const stage = $("stage");
  stage.classList.add("leaving");
  voice.melody([[50], [0], [52], [0], [50], [0], [52], [0], [48, 2]], 260);
  await sleepMs(3600);
  stage.classList.add("gone");
  updateAwayScene();
}

function placeForAway(kind) {
  if (!away) return;
  awayItems[kind] = true; saveAway();
  voice.chirp(kind === "food" ? "eat" : "happy");
  updateAwayScene();
  if (awayItems.food && awayItems.toy && !returnTimer) {
    $("awayStatus").textContent = "Something is coming…";
    returnTimer = setTimeout(comeBack, (S.returnDelaySeconds ?? 20) * 1000);
  }
}

async function comeBack() {
  clearTimeout(returnTimer); returnTimer = null;
  if (!away) return;
  away = false; awayItems = { food: false, toy: false }; warnedLeave = false; saveAway();
  if (ha.connected) ha.fireEvent("rocky_returned", {}).catch(() => {});
  setHomeEntity(true);
  updateVision();
  // you left food and a toy: count it as fed and played with
  if (hunger.isNeedy() || hunger.status === "peckish") hunger._set(Date.now());
  if (boredom.isNeedy() || boredom.status === "restless") boredom._set(Date.now());
  hunger.tick(true); boredom.tick(true);
  updateAwayScene();
  const stage = $("stage");
  stage.classList.remove("gone");
  stage.classList.add("arriving");
  voice.melody([[48], [0], [50], [0], [48], [0], [52, 2]], 260);
  await sleepMs(60);
  stage.classList.remove("leaving");
  stage.classList.remove("arriving");
  await sleepMs(3200);
  wakeFromSaver(); wakeQuietly();
  await say(pick(LINES.returned), "sad");
  await say(pick(LINES.returnedHappy), "happy");
  body.wave(2);
}

function updateAwayScene() {
  const scene = $("awayScene");
  scene.hidden = !away;
  $("stage").classList.toggle("gone", away);
  $("awayFood").classList.toggle("placed", !!awayItems.food);
  $("awayToy").classList.toggle("placed", !!awayItems.toy);
  if (away && !returnTimer) {
    $("awayStatus").textContent = awayItems.food && awayItems.toy ? "Something is coming…"
      : awayItems.food ? "Food is out. Leave a toy too (press Play)."
      : awayItems.toy ? "A toy is out. Leave some food too (press Feed)."
      : "Leave food and a toy out (press Feed and Play in Home Assistant) and he might come back.";
  }
  if (away && awayItems.food && awayItems.toy && !returnTimer) {
    returnTimer = setTimeout(comeBack, (S.returnDelaySeconds ?? 20) * 1000);
  }
}
function flashAwayHint() {
  const s = $("awayStatus");
  s.classList.remove("pulse"); void s.offsetWidth; s.classList.add("pulse");
}
updateAwayScene();

// munch munch
function eat(wasStatus) {
  wakeFromSaver();
  wakeQuietly();
  if (wasStatus === "full") { voice.chirp("happy"); say(pick(LINES.notHungry), "happy"); return; }
  setMood("excited");
  voice.chirp("eat");
  let n = 0;
  const chomp = setInterval(() => {
    body.note(64 + (n % 3) * 3, 0.1);
    if (++n >= 10) clearInterval(chomp);
  }, 170);
  setTimeout(() => {
    say(pick(LINES.fed), "excited");
    body.wave(2.5);
    setTimeout(() => voice.chirp("full"), 400);
  }, 1800);
}

// ---------- screensaver ----------
// After a few quiet minutes: a dim clock, date and weather with small blinking
// eyes, drifting around the screen so nothing burns into the OLED panel.
let lastUserActivity = Date.now();
let weather = null;
const saver = $("saver");
function noteActivity() { lastUserActivity = Date.now(); }

// The weather entity from Settings, or (if that doesn't exist, e.g. HA named it
// weather.forecast_home) the first weather.* entity Home Assistant has.
let weatherId = null;
function findWeather(states) {
  const w = states.find((s) => s.entity_id === S.weatherEntity) ||
    states.find((s) => s.entity_id.startsWith("weather.") && s.state !== "unavailable") || null;
  weatherId = w ? w.entity_id : null;
  return w;
}
async function refreshWeather(force) {
  if (!ha.connected) return;
  if (weather && !force && Date.now() - weather.at < 10 * 60000) return;
  try {
    const w = findWeather(await ha.getStates());
    if (w) weather = { at: Date.now(), state: w.state, temp: w.attributes.temperature, unit: w.attributes.temperature_unit || "" };
  } catch {}
}
const WEATHER_ICON = { sunny: "☀", "clear-night": "☾", cloudy: "☁", partlycloudy: "⛅", rainy: "☂", pouring: "☂", snowy: "❄", "snowy-rainy": "❄", fog: "≋", windy: "≈", "windy-variant": "≈", lightning: "ϟ", "lightning-rainy": "ϟ", hail: "❄", exceptional: "!" };

function drawSaver() {
  const d = new Date();
  $("sTime").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  $("sDate").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  $("sWeather").textContent = weather
    ? `${WEATHER_ICON[weather.state] || ""} ${Math.round(weather.temp)}${weather.unit}  ${weather.state.replace(/-/g, " ").replace("partlycloudy", "partly cloudy")}`
    : "";
  // his little saver eyes show the bored look while he's bored
  saver.dataset.mood = !away && !isNight() && boredom.isNeedy() ? "bored" : "";
  const needs = away ? ["gone away"] : [hunger.isNeedy() && "hungry", boredom.isNeedy() && "bored"].filter(Boolean);
  if (["hot", "critical"].includes(battery.status)) needs.push("too hot (check the phone)");
  if (needs.length) $("sWeather").textContent += `${weather ? "   ·   " : ""}${S.name} is ${needs.join(" and ")}`;
}
function driftSaver() {
  const box = $("saverBox");
  const maxX = Math.max(0, innerWidth - box.offsetWidth - 24);
  const maxY = Math.max(0, innerHeight - box.offsetHeight - 24);
  box.style.transform = `translate(${12 + Math.random() * maxX}px, ${12 + Math.random() * maxY}px)`;
}
let saverTimers = [];
function startSaver() {
  if (saverActive) return;
  saverActive = true;
  saver.hidden = false;
  saver.dataset.night = isNight() ? "yes" : "";
  refreshWeather().then(drawSaver);
  drawSaver();
  requestAnimationFrame(driftSaver);
  saverTimers = [setInterval(drawSaver, 10000), setInterval(driftSaver, 60000), setInterval(refreshWeather, 10 * 60000)];
  requestAnimationFrame(() => saver.classList.add("on"));
  applyBrightness();
}
function wakeFromSaver() {
  noteActivity();
  if (!saverActive) return;
  saverActive = false;
  saverTimers.forEach(clearInterval);
  saver.classList.remove("on");
  setTimeout(() => { if (!saverActive) saver.hidden = true; }, 600);
  applyBrightness();
}
saver.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); wakeFromSaver(); voice.chirp("wake"); });
setInterval(() => {
  const mins = Number(S.screensaverMinutes) || 0;
  if (!mins || saverActive || panel?.open) return;
  const quiet = Date.now() - lastUserActivity;
  // the camera sees nobody at the desk: no need to keep his face lit
  const soon = Math.min(mins, S.cameraSaverMinutes ?? 1) * 60000;
  const nobody = vision?.on && vision.stats.started && !vision.present && vision.absentMs() > soon;
  if ((quiet > mins * 60000 || (nobody && quiet > soon)) && !$("subtitle").classList.contains("show")) startSaver();
}, 5000);

// ---------- touch ----------
const stage = $("stage");
let pressTimer, pressed = false, longPressed = false, lastTap = 0, pokeCount = 0;

stage.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  noteActivity();
  wake();
  if (body.lookAt) body.lookAt((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  pressed = true; longPressed = false;
  pressTimer = setTimeout(() => { longPressed = true; listen(); }, 550);
});
const release = () => {
  if (!pressed) return;
  pressed = false;
  clearTimeout(pressTimer);
  if (longPressed) return; // recognition ends on its own
  const now = Date.now();
  if (now - lastTap < 350) { lastTap = 0; report(); return; }
  lastTap = now;
  setTimeout(() => { if (lastTap === now) poke(); }, 360);
};
stage.addEventListener("pointerup", release);
stage.addEventListener("pointerleave", release);
stage.addEventListener("contextmenu", (e) => e.preventDefault());

function poke() {
  if (away) { flashAwayHint(); return; }
  body.poke();
  voice.chirp("poke");
  pokeCount++;
  setTimeout(() => pokeCount--, 8000);
  if (ha.connected) ha.fireEvent("rocky_poked", { count: pokeCount }).catch(() => {});
  let line = null;
  if (pokeCount >= 5) line = [pick(LINES.pokeMany), "excited"];
  else if (hunger.isNeedy() && Math.random() < 0.6) { voice.growl(); line = [pick(LINES.hungry), "hungry"]; }
  else if (boredom.isNeedy() && Math.random() < 0.5) line = [pick(LINES.pokeBored), "curious"];
  else if (Math.random() < 0.45) line = [pick(LINES.poke), "happy"];
  if (line) say(line[0], line[1]);
  else { setMood("happy", 2); body.wave(1.5); }
  return { text: line ? line[0] : "", mood: line ? line[1] : "happy" };
}

// double tap: time + weather
async function report() {
  const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  let text = `Time is ${time}.`;
  if (ha.connected) {
    try {
      const w = findWeather(await ha.getStates());
      if (w) {
        const temp = w.attributes.temperature, unit = w.attributes.temperature_unit || "";
        text += ` Outside is ${w.state.replace(/-/g, " ")}, ${temp} ${unit.replace("°", "degrees ")}.`;
        if (w.state.includes("rain")) text += " Take umbrella, question?";
      }
    } catch {}
  }
  say(text, "curious");
}

// ---------- listening (hold to talk) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let nativeHeard = "";
onNative("listen", (ev) => {
  if (ev.type === "partial" || ev.type === "final") $("heard").textContent = ev.text;
  if (ev.type === "final") nativeHeard = ev.text;
  if (ev.type === "error" && ev.text === "no recognizer") say("No ears on this phone. Say wake word to satellite, friend.", "sad");
  if (ev.type === "denied") say("I need permission for microphone. Ask again, question?", "sad");
  if (ev.type === "end") {
    setTimeout(() => $("heard").classList.remove("show"), 1500);
    if (nativeHeard) handleUtterance(nativeHeard);
    else setMood("idle");
  }
});

function listen() {
  if (ears?.running && ha.connected) {
    voice.stopAll?.();
    setMood("listening");
    ears.talkNow();
    return;
  }
  if (satellite && ha.connected) {
    // let the Wyoming satellite do the listening; HA answers through it
    setMood("listening");
    ha.callService("assist_satellite", "start_conversation", {
      entity_id: satellite, start_message: pick(["Yes, question?", "I listen, friend."]), preannounce: false,
    }).catch(() => say("Say wake word, friend. I am listening.", "curious"));
    return;
  }
  if (native) {
    nativeHeard = "";
    voice.chirp("listen");
    setMood("listening");
    $("heard").classList.add("show");
    $("heard").textContent = "…";
    native.listen(S.language || "en");
    return;
  }
  if (!SR || !window.isSecureContext) { say(pick(LINES.listenFail), "sad"); return; }
  const rec = new SR();
  rec.lang = S.language || "en";
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  voice.chirp("listen");
  setMood("listening");
  $("heard").classList.add("show");
  $("heard").textContent = "…";
  let finalText = "";
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1];
    $("heard").textContent = r[0].transcript;
    if (r.isFinal) finalText = r[0].transcript;
  };
  rec.onerror = () => {};
  rec.onend = () => {
    setTimeout(() => $("heard").classList.remove("show"), 1500);
    if (!finalText) { setMood("idle"); return; }
    handleUtterance(finalText);
  };
  try { rec.start(); } catch { setMood("idle"); }
}

// Ask HA's conversation agent; returns Rocky's reply and mood.
// floating hearts when someone says something kind
function hearts(n = 6) {
  for (let i = 0; i < n; i++) {
    const h = document.createElement("div");
    h.className = "heart";
    h.textContent = pick(["💛", "💖", "💗", "🧡"]);
    h.style.left = 20 + Math.random() * 60 + "%";
    h.style.animationDelay = i * 0.18 + "s";
    h.style.fontSize = 28 + Math.random() * 30 + "px";
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 3500 + i * 180);
  }
}
function feelKind(k) {
  if (k.love) { hearts(k.kind === "loveYou" || k.kind === "bestFriend" ? 9 : 6); body.wave(2.5); }
}

async function askBrain(text) {
  // "I like you" and friends: Rocky answers these himself
  const k = kindWords(text);
  if (k) { feelKind(k); return { reply: k.reply, mood: k.mood, love: k.love }; }
  if (!ha.connected) return { reply: "House brain not connected. I cannot do that.", mood: "sad" };
  try {
    const res = await ha.converse(text, { language: S.language, agent_id: S.conversationAgent || undefined, conversation_id: conversationId });
    conversationId = res.conversation_id;
    const reply = res.speech ? (S.rockifyReplies ? rockify(res.speech) : res.speech) : pick(LINES.noUnderstand);
    return { reply, mood: res.type === "error" ? "sad" : guessMood(reply) };
  } catch (e) {
    return { reply: "House brain not answer. Problem, question?", mood: "sad" };
  }
}

async function handleUtterance(text) {
  setMood("curious");
  const { reply, mood } = await askBrain(text);
  say(reply, mood);
  if (/excited|amaz|great|awesome/i.test(reply)) body.wave(2);
}

// ---------- Home Assistant ----------
function setStatus(s) {
  $("status").dataset.state = s;
  $("status").title = s;
}

// ---------- Wyoming / Assist satellite ----------
let satellite = null;
let satTalk = null;
async function findSatellite() {
  satellite = S.satelliteEntity || null;
  if (!satellite) {
    try {
      const sats = (await ha.getStates()).filter((s) => s.entity_id.startsWith("assist_satellite."));
      const named = sats.find((s) => /s8|rocky|desk/i.test(s.entity_id));
      satellite = named ? named.entity_id : sats.length === 1 ? sats[0].entity_id : null;
    } catch {}
  }
  $("status").title = satellite ? "connected · " + satellite : "connected";
}

async function announce(text) {
  const data = { entity_id: satellite, message: text };
  const timeout = new Promise((r) => setTimeout(r, 30000));
  try {
    await Promise.race([ha.callService("assist_satellite", "announce", { ...data, preannounce: false }), timeout]);
  } catch {
    // older HA versions don't know "preannounce"
    try { await Promise.race([ha.callService("assist_satellite", "announce", data), timeout]); }
    catch { await voice.tts(text); }
  }
}
voice.ttsOverride = (text) => {
  if (satellite && S.speakViaSatellite && ha.connected) return announce(text);
  if (S.voice !== "phone") return rockyVoice(text);
  return voice.tts(text);
};

function onSatelliteState(st) {
  clearInterval(satTalk);
  satTalk = null;
  if (st === "listening") { wakeFromSaver(); wakeQuietly(); lastActivity = Date.now(); setMood("listening"); }
  else if (st === "processing") setMood("curious");
  else if (st === "responding") {
    if (["listening", "curious", "idle", "sleepy"].includes(body.mood)) setMood("happy");
    // move the mouth / vent while the satellite is speaking
    satTalk = setInterval(() => body.note(60 + Math.random() * 12, 0.1), 150);
  } else if (["listening", "curious"].includes(body.mood)) setMood(baseMood());
}

// ---------- wake word (Android app: phone mic -> HA Assist pipeline) ----------
let lastHeard = "";
const ears = native && native.startMic && S.wakeWord && !demo ? new WakeWord(ha, S, {
  onWake() {
    // Room noise can sound like his wake word. If his camera hasn't seen anyone
    // for a while, nobody is talking to him.
    if (S.wakeNeedsSomeone !== false && vision?.on && vision.stats.started && !vision.present && vision.absentMs() > 30000) return false;
    wakeFromSaver();
    wakeQuietly();
    lastActivity = Date.now();
    voice.chirp("listen");
    setMood("listening");
    $("heard").classList.add("show");
    $("heard").textContent = "…";
  },
  onQuiet() {
    // woke up but heard nothing: settle back down
    $("heard").classList.remove("show");
    if (body.mood === "listening") setMood(baseMood());
  },
  onHeard(text) {
    lastHeard = text || "";
    $("heard").textContent = text || "…";
    setTimeout(() => $("heard").classList.remove("show"), 2500);
    setMood(text ? "curious" : "idle");
  },
  onReply({ text, audioUrl, error }) {
    const k = kindWords(lastHeard);
    lastHeard = "";
    if (k) { feelKind(k); return say(k.reply, k.mood); }
    const mood = error ? "sad" : guessMood(text || "");
    if (audioUrl && !S.rockifyReplies) say(text || "…", mood, { audioUrl });
    else say(S.rockifyReplies ? rockify(text) : text || pick(LINES.noUnderstand), mood);
    if (!error && /excited|amaz|great|awesome/i.test(text)) body.wave(2);
  },
  onError(code, message) {
    // [what Rocky says, what the on-screen note explains]
    const known = {
      "wake-engine-missing": ["House brain has no wake word engine. Install openWakeWord, question?", "Install the openWakeWord add-on and add a streaming wake word to your voice assistant."],
      "wake-provider-missing": ["House brain has no wake word engine. Install openWakeWord, question?", "Install the openWakeWord add-on and add a streaming wake word to your voice assistant."],
      "pipeline-not-found": ["I cannot find voice pipeline. Check settings.", "The voice assistant set in Rocky doesn't exist. Clear wakePipeline or pick another assistant."],
      "stt-provider-missing": ["House brain has no ears. Set speech to text in voice assistant.", "Set a speech-to-text engine (Whisper / Speech-to-Phrase) in your voice assistant."],
      "stt-stream-failed": ["I heard you, but house brain ears failed.", "Speech-to-text failed. Check the Whisper / Speech-to-Phrase add-on is running."],
      "intent-failed": ["I heard you, but house brain thinking part broke. Check logs, question?",
        "Home Assistant's conversation agent crashed. In HA open Settings → System → Logs and search for \"intent recognition\" to see why (often an AI agent's API key, credit or model problem). Test it by typing a question in HA's Assist chat."],
      "intent-not-supported": ["House brain cannot do that.", "The conversation agent doesn't support this request or language."],
      "intent-busy": ["House brain is busy. Try again soon.", "The conversation agent is still answering a previous question."],
      "intent-unauthorized": ["House brain says I am not allowed.", "Rocky's token isn't allowed to continue that conversation. Try again; he'll start a new one."],
      "tts-failed": ["I know answer, but my voice broke.", "Text-to-speech failed. Check the TTS engine (e.g. Wyoming Android TTS) in your voice assistant."],
      "tts-not-supported": ["My voice not support this language.", "The text-to-speech engine doesn't support the assistant's language or voice."],
    }[code];
    say(known ? known[0] : "Problem with listening: " + String(code).replace(/-/g, " ") + ".", "sad");
    subtitleNote((known ? known[1] : "Voice pipeline error.") + ` [${code}${message ? ": " + message : ""}]`);
  },
  onState(st) { $("mic").dataset.state = st; },
}) : null;
onNative("mic", (ev) => {
  if (ev.type === "denied") say("I need microphone permission to hear wake word.", "sad");
  if (ev.type === "error") say("My ears not work. Microphone busy, question?", "sad");
});

// ---------- camera: Rocky sees you (Android app) ----------
const clamp1 = (v) => Math.max(-1, Math.min(1, v));
const vision = native?.startCamera ? new Vision(S, {
  onFace(x, y) {
    // follow you with his eyes (a little exaggerated so it's easy to notice)
    // keep looking at your last spot for a while if the camera briefly loses you
    if (body.lookAt && !saverActive && !away) body.lookAt(clamp1(x * 1.6), clamp1(y * 1.4), (S.cameraHoldSeconds ?? 8) * 1000);
  },
  onArrive({ firstToday }) {
    if (away || isNight()) return;
    wakeFromSaver();
    wakeQuietly();
    lastActivity = Date.now();
    if (hunger.isNeedy()) { voice.growl(); setTimeout(() => say(pick(LINES.seeHungry), "hungry"), 1200); return; }
    if (boredom.isNeedy()) { say(pick(LINES.seeBored), "excited"); return; }
    say(pick(firstToday ? LINES.seeMorning : LINES.seeYou), "excited");
    body.wave(2);
  },
  onGaze() {
    // you looked at him while the screensaver was on
    if (saverActive && !away && !isNight()) { wakeFromSaver(); voice.chirp("wake"); }
  },
  onLeave() {
    // you've gone: he looks around for you for a moment
    if (away || isNight() || saverActive) return;
    setMood("curious", 3);
    body.lookAt?.(Math.random() < 0.5 ? -0.9 : 0.9, -0.2);
  },
  onDenied() {
    say("I need camera permission to see you, friend.", "sad");
    subtitleNote("To let Rocky see you: Android Settings → Apps → Rocky → Permissions → Camera → Allow, then restart Rocky. Or untick \"Look for faces\" in Rocky's Settings.");
  },
}) : null;
function updateVision() {
  if (!vision) return;
  if (!S.camera) return vision.want(false, "turned off in Settings");
  if (isNight()) return vision.want(false, "night mode");
  if (away) return vision.want(false, `${S.name} is away`);
  if (["hot", "critical"].includes(battery.status)) return vision.want(false, "phone is too hot, cooling down");
  vision.want(true);
}
setTimeout(updateVision, 1500);

// ---------- his status for other screens: input_text.rocky_status ----------
// e.g. "happy, sees you" / "hungry, bored, nobody at desk" / "asleep" / "gone away".
// Plain ASCII so small displays (ESPHome fonts) can draw every character.
const STATUS_ENTITY = "input_text.rocky_status";
let statusReady = false, lastStatus = null;
function rockyStatus() {
  if (away) return "gone away";
  if (isNight()) return "asleep";
  const parts = [];
  if (hunger.enabled && hunger.last && hunger.status !== "full") parts.push(hunger.status);
  if (boredom.enabled && boredom.last && boredom.status !== "happy") parts.push(boredom.status);
  if (!parts.length) parts.push("happy");
  if (["hot", "critical"].includes(battery.status)) parts.push("too hot");
  if (vision?.on && vision.stats.started) parts.push(vision.present ? "sees you" : "nobody at desk");
  return parts.join(", ");
}
async function syncStatus() {
  if (!ha.connected) { statusReady = false; return; }
  if (!statusReady) {
    let states;
    try { states = await ha.getStates(); } catch { return; }
    if (!states.some((s) => s.entity_id === STATUS_ENTITY)) {
      try { await ha.send({ type: "input_text/create", name: "Rocky status", icon: "mdi:robot-happy", max: 100 }); } catch { return; }
    }
    statusReady = true;
    lastStatus = null;
  }
  const s = rockyStatus();
  if (s === lastStatus) return;
  try { await ha.callService("input_text", "set_value", { entity_id: STATUS_ENTITY, value: s }); lastStatus = s; } catch {}
}
setInterval(syncStatus, 5000);

ha.on("status", (s) => {
  setStatus(s);
  if (s === "connected") { findSatellite(); findTtsEngine(); hunger.connect().then(() => boredom.connect()).then(syncHome).then(() => battery.connect()); }
  if (s === "connected" && native?.setHaBase) native.setHaBase(ha.baseUrl);
  if (ears) {
    if (s === "connected") { ears._finishRun(); ears.running ? ears._next() : ears.start(); }
    else ears._finishRun();
  }
  if (s === "connected") { if (awake) say(pick(LINES.connected), "happy"); }
  else if (s === "disconnected") say(pick(LINES.disconnected), "sad");
  else if (s === "auth_invalid") { say("House brain say my token is bad. Check settings.", "sad"); }
});

// Automations can make Rocky talk:
//   event: rocky_say   data: { message: "...", mood: "happy", wave: true, raw: false }
ha.subscribe("rocky_say", (ev) => {
  const d = ev.data || {};
  if (!d.message) return;
  wakeQuietly();
  const text = d.raw || !S.rockifyReplies ? d.message : rockify(d.message);
  say(text, d.mood || guessMood(text));
  if (d.wave) body.wave(3);
});
//   event: rocky_mood  data: { mood: "excited", seconds: 10 }
ha.subscribe("rocky_mood", (ev) => setMood(ev.data?.mood || "idle", ev.data?.seconds || 6));

// The Rocky Chat phone app talks to him:
//   event: rocky_chat        data: { id, text }
// and he answers (on the phone, and out loud at the desk):
//   event: rocky_chat_reply  data: { id, text, mood, state: "ok" | "asleep" | "away" }
const chatSeen = new Set();
ha.subscribe("rocky_chat", async (ev) => {
  const d = ev.data || {};
  const text = String(d.text || "").trim().slice(0, 500);
  if (!text || !d.id || chatSeen.has(d.id)) return;
  chatSeen.add(d.id);
  const answer = (t, mood, state = "ok", love = false) =>
    ha.fireEvent("rocky_chat_reply", { id: d.id, text: t, mood, state, love }).catch(() => {});
  if (away) return answer(pick(LINES.chatAway), "sad", "away");
  if (isNight()) return answer(pick(LINES.chatAsleep), "sleepy", "asleep");
  wakeFromSaver(); wakeQuietly(); lastActivity = Date.now();
  const heard = $("heard");
  heard.textContent = "📱 " + text;
  heard.classList.add("show");
  setTimeout(() => heard.classList.remove("show"), 4000);
  setMood("curious");
  const { reply, mood, love } = await askBrain(text);
  answer(reply, mood, "ok", !!love);
  say(reply, mood);
  if (/excited|amaz|great|awesome/i.test(reply)) body.wave(2);
});

// Poking his face in Rocky Chat: he reacts here and tells the phone what he said.
//   event: rocky_chat_poke        data: { id }
//   event: rocky_chat_poke_reply  data: { id, text, mood, state: "ok" | "asleep" | "away" }
ha.subscribe("rocky_chat_poke", (ev) => {
  const d = ev.data || {};
  if (!d.id || chatSeen.has(d.id)) return;
  chatSeen.add(d.id);
  const answer = (text, mood, state = "ok") =>
    ha.fireEvent("rocky_chat_poke_reply", { id: d.id, text, mood, state }).catch(() => {});
  if (away) return answer("", "sad", "away");
  if (isNight()) return answer(pick(LINES.pokeAsleep), "sleepy", "asleep");
  wakeFromSaver(); wakeQuietly(); lastActivity = Date.now();
  const heard = $("heard");
  heard.textContent = "📱 poke!";
  heard.classList.add("show");
  setTimeout(() => heard.classList.remove("show"), 2000);
  const r = poke();
  answer(r.text, r.mood);
});

ha.subscribe("state_changed", (ev) => {
  // flipping "Rocky is home" in HA: on = call him back, off = send him away
  if (ev.data?.entity_id === HOME_ENTITY && ev.data.new_state) {
    const on = ev.data.new_state.state === "on";
    if (on && away) comeBack();
    else if (!on && !away && ev.data.old_state?.state === "on" && S.canLeave !== false) leave();
    return;
  }
  if (hunger.onStateChanged(ev) || boredom.onStateChanged(ev)) return;
  if (weatherId && ev.data?.entity_id === weatherId && ev.data.new_state) {
    const w = ev.data.new_state;
    weather = { at: Date.now(), state: w.state, temp: w.attributes?.temperature, unit: w.attributes?.temperature_unit || "" };
  }
  if (satellite && ev.data?.entity_id === satellite) { onSatelliteState(ev.data.new_state?.state); return; }
  const r = reactions.match(ev);
  if (!r) return;
  if (isNight() && r.mood !== "alarm") return; // only alarms wake him at night
  if (away && r.mood !== "alarm") return;       // he's gone; alarms still sound
  wakeQuietly();
  say(r.text, r.mood);
  if (r.mood === "excited") body.wave(3);
});

if (!demo) {
  ha.connect(S.haUrl, S.token);
  // still not connected after a while: say why, in plain words
  setTimeout(async () => {
    if (ha.connected) return;
    const r = await testConnection(S.haUrl || (native ? "" : location.origin), S.token, 6000);
    if (r.ok) return;
    say("I cannot find house brain. Press back button and test connection.", "sad");
    subtitleNote(r.msg);
  }, 15000);
}
else setStatus("demo");

// ---------- wake / overlay ----------
function wakeQuietly() { awake = true; $("tapToWake").classList.add("hidden"); }
function wake() {
  voice.unlock();
  requestWakeLock();
  if (awake) return;
  wakeQuietly();
  if (away) return; // nobody home to say hello
  voice.chirp("wake");
  setTimeout(() => {
    if (demo) say("Hello! I am " + S.name + ". No house brain yet. Open settings, top corner.", "excited");
    else say(ha.connected ? pick(LINES.wake) : "Hello! Looking for house brain…", "happy");
  }, 450);
  if (!away) body.wave(2.5);
}
$("tapToWake").addEventListener("pointerdown", (e) => { e.stopPropagation(); wake(); });
body.setMood(baseMood());
// the Android app allows audio without a tap, so wake up straight away
if (native || params.has("autowake")) setTimeout(wake, 600);

let wakeLock;
async function requestWakeLock() {
  try { if ("wakeLock" in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request("screen"); wakeLock?.addEventListener("release", () => (wakeLock = null)); } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && awake) requestWakeLock(); });

// ---------- settings panel ----------
const panel = $("settings");
function openSettings() {
  $("sUrl").value = local.haUrl ?? S.haUrl ?? "";
  $("sUrl").placeholder = native || !location.protocol.startsWith("http") ? "http://192.168.1.50:8123" : location.origin;
  $("bootRow").hidden = !native;
  $("wakeRow").hidden = !(native && native.startMic);
  $("sWake").checked = !!S.wakeWord;
  showWakeDiag();
  $("camRow").hidden = $("camOpts").hidden = !vision;
  $("wakeSomeoneRow").hidden = !vision || !ears;
  $("dropRow").hidden = !native?.startMotion;
  $("sDrop").checked = S.dropReactions !== false;
  $("sWakeSomeone").checked = S.wakeNeedsSomeone !== false;
  $("sCam").checked = !!S.camera;
  $("sCamFinder").value = S.cameraFinder || "auto";
  $("sCamFlip").value = S.cameraFlip || "none";
  showCamDiag();
  if (native) $("sBoot").checked = native.getLaunchOnBoot();
  $("sToken").value = local.token || "";
  $("sAgent").value = S.conversationAgent || "";
  $("sSat").value = local.satelliteEntity || "";
  $("sSatSpeak").checked = !!S.speakViaSatellite;
  $("sWeatherEntity").value = S.weatherEntity || "";
  $("sTts").checked = !!S.translatorVoice;
  $("sRockify").checked = !!S.rockifyReplies;
  $("sVol").value = S.chordVolume;
  $("sStyle").value = S.style === "rocky" ? "rocky" : "eyes";
  $("sVoice").value = S.voice || "rocky";
  $("sSaver").value = String(S.screensaverMinutes ?? 5);
  $("hungerInfo").textContent = "Hunger: " + hunger.describe();
  $("boredInfo").textContent = "Boredom: " + boredom.describe();
  $("batteryInfo").textContent = "Phone battery: " + battery.describe();
  const hhmm = (t) => { const m = toMinutes(t); return m == null ? "" : String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
  $("sNightStart").value = hhmm(S.sleep?.start);
  $("sNightEnd").value = hhmm(S.sleep?.end);
  const eng = $("sTtsEngine");
  eng.innerHTML = "";
  eng.append(new Option(`Automatic${ttsEngine && !S.ttsEngine ? " (" + ttsEngine + ")" : ""}`, ""));
  ttsEngines.forEach((id) => eng.append(new Option(id, id)));
  eng.value = S.ttsEngine || "";
  clearInterval(openSettings.vt);
  const showVoice = () => {
    let info = "Voice: " + voiceStatus;
    if (native?.ttsInfo) {
      try {
        const n = JSON.parse(native.ttsInfo());
        info += `\nPhone speech engine: ${n.ready ? (n.engine || "ready") : "none / not ready"}` + (n.engines && n.engines.length ? ` (installed: ${n.engines.join(", ")})` : "");
      } catch {}
    }
    $("voiceDiag").innerText = info;
  };
  showVoice();
  openSettings.vt = setInterval(() => (panel.open ? showVoice() : clearInterval(openSettings.vt)), 500);
  panel.showModal();
}
$("gear").addEventListener("click", (e) => { e.stopPropagation(); openSettings(); });
$("sSave").addEventListener("click", () => {
  Object.assign(local, {
    haUrl: normalizeUrl($("sUrl").value),
    token: cleanToken($("sToken").value),
    conversationAgent: $("sAgent").value.trim(),
    satelliteEntity: $("sSat").value.trim(),
    speakViaSatellite: $("sSatSpeak").checked,
    weatherEntity: $("sWeatherEntity").value.trim(),
    translatorVoice: $("sTts").checked,
    rockifyReplies: $("sRockify").checked,
    chordVolume: parseFloat($("sVol").value),
    style: $("sStyle").value,
    voice: $("sVoice").value,
    screensaverMinutes: Number($("sSaver").value),
    sleep: { start: $("sNightStart").value, end: $("sNightEnd").value },
    ttsEngine: $("sTtsEngine").value,
    wakeWord: $("sWake").checked,
    camera: $("sCam").checked,
    wakeNeedsSomeone: $("sWakeSomeone").checked,
    dropReactions: $("sDrop").checked,
    cameraFinder: $("sCamFinder").value,
    cameraFlip: $("sCamFlip").value,
  });
  save(local);
  if (native) native.setLaunchOnBoot($("sBoot").checked);
  location.reload();
});
$("sConn").addEventListener("click", async () => {
  const out = $("sResult");
  out.hidden = false;
  out.dataset.ok = "";
  out.textContent = "Testing…";
  const r = await testConnection($("sUrl").value || (native ? "" : location.origin), $("sToken").value.trim());
  out.dataset.ok = r.ok ? "yes" : "no";
  out.textContent = (r.ok ? "✓ " : "✗ ") + r.msg + (r.ok ? " Press Save." : "");
  if (r.ok) $("sUrl").value = normalizeUrl($("sUrl").value);
});
$("sTest").addEventListener("click", () => { voice.unlock(); voice.say("Test test. I am " + S.name + ". Sound good, question?", "happy"); });
$("sClose").addEventListener("click", () => panel.close());
$("sPlay").addEventListener("click", () => {
  boredom.pressFromApp()
    .then(() => { $("boredInfo").textContent = "Playing! (pressed " + boredom.entity + ")"; })
    .catch((e) => { $("boredInfo").textContent = "Couldn't press " + boredom.entity + ": " + e.message; });
});
$("sFeed").addEventListener("click", () => {
  hunger.pressFromApp()
    .then(() => { $("hungerInfo").textContent = "Fed! (pressed " + hunger.entity + ")"; })
    .catch((e) => { $("hungerInfo").textContent = "Couldn't press " + hunger.entity + ": " + e.message; });
});
// live wake word diagnostics while Settings is open
function showWakeDiag() {
  const box = $("wakeDiag");
  box.hidden = !(native && native.startMic);
  if (box.hidden) return;
  clearInterval(showWakeDiag.t);
  showWakeDiag.t = setInterval(() => {
    if (!panel.open) return clearInterval(showWakeDiag.t);
    if (!ears) { $("wakeInfo").textContent = S.wakeWord ? "Wake word is off until Rocky is connected to Home Assistant." : "Wake word listening is turned off."; return; }
    const st = ears.stats;
    $("micLevel").style.width = Math.round(st.level * 100) + "%";
    const state = !ears.running ? "not started" : ears.paused ? "paused while Rocky talks" : st.phase;
    $("wakeInfo").innerText =
      `Status: ${state}\n` +
      `Microphone: ${st.level > 0.02 ? "hearing sound" : "quiet / no sound"} · HA connected: ${ha.connected ? "yes" : "no"}\n` +
      `Audio sent to HA: ${st.chunks} chunks · Requests: ${st.runs} · Wake words detected: ${st.wakes}${st.ignored ? ` (+${st.ignored} ignored, nobody in view)` : ""}\n` +
      (st.error ? `Last error: ${st.error}\n` : "") +
      (st.log.length ? "Recent: " + st.log.join(" → ") : "");
  }, 250);
}

// "Show what Rocky sees": small grey live pictures for aiming the phone.
// They come from the Android app to this page only, while Settings is open.
let camPreview = false;
function setCamPreview(on) {
  if (!vision || !native?.cameraPreview) return;
  camPreview = on;
  native.cameraPreview(on);
  $("camDiag").classList.toggle("preview", on);
  $("camImg").hidden = !on;
  if (!on) $("camImg").removeAttribute("src");
  $("sCamPreview").textContent = on ? "Hide picture" : "Show what Rocky sees";
}
// ---------- knocked off his stand (accelerometer) ----------
// HA events: rocky_dropped { hard, flat } and rocky_picked_up {}
let fellHard = false;
const drops = new DropWatch({
  fall() {
    if (away || S.dropReactions === false) return;
    wakeFromSaver(); wakeQuietly(); lastActivity = Date.now();
    setMood("alarm");
    voice.chirp("fall");
  },
  land({ hard, flat }) {
    if (away || S.dropReactions === false) return;
    fellHard = hard || flat;
    if (fellHard) {
      say(pick(LINES.dropped), "sad");
      if (ha.connected) ha.fireEvent("rocky_dropped", { hard, flat }).catch(() => {});
    } else { say(pick(LINES.caught), "excited"); body.wave(1.5); }
  },
  stillDown() {
    if (away || S.dropReactions === false) return;
    say(pick(LINES.stillDown), "sad");
  },
  up() {
    if (away || S.dropReactions === false || !fellHard) return;
    fellHard = false;
    wakeFromSaver(); lastActivity = Date.now();
    say(pick(LINES.pickedUp), "happy");
    body.wave(2);
    if (ha.connected) ha.fireEvent("rocky_picked_up", {}).catch(() => {});
  },
});
onNative("motion", (ev) => {
  const s = ev.s || [];
  for (let i = 0; i + 3 < s.length; i += 4) drops.feed(s[i], s[i + 1], s[i + 2], s[i + 3]);
});
if (native?.startMotion) native.startMotion();
else if (window.isSecureContext && "DeviceMotionEvent" in window) {
  addEventListener("devicemotion", (e) => {
    const a = e.accelerationIncludingGravity;
    if (a && a.x != null) drops.feed(performance.now(), a.x, a.y, a.z);
  });
}

onNative("preview", (ev) => { if (camPreview && panel.open) $("camImg").src = ev.data; });
$("sCamPreview").addEventListener("click", () => setCamPreview(!camPreview));
panel.addEventListener("close", () => setCamPreview(false));

// live camera diagnostics while Settings is open
function showCamDiag() {
  const box = $("camDiag");
  box.hidden = !vision;
  if (!vision) return;
  $("sCamPreview").hidden = !native?.cameraPreview || !vision.on;
  clearInterval(showCamDiag.t);
  const tick = () => {
    if (!panel.open) return clearInterval(showCamDiag.t);
    $("camInfo").innerText = vision.describe();
    const f = vision.on ? vision.stats.face : null;
    const dot = $("camDot");
    dot.hidden = !f;
    if (f) {
      const d = Math.max(8, Math.min(60, f.size * 100));
      Object.assign(dot.style, { left: f.x * 100 + "%", top: f.y * 100 + "%", width: d + "px", height: d + "px" });
    }
  };
  tick();
  showCamDiag.t = setInterval(tick, 250);
}

// Android back button toggles settings
window.rockyBack = () => (panel.open ? panel.close() : openSettings());

// ---------- demo mode: fake house events ----------
if (demo) {
  const fake = [
    ["Kitchen door open. Who is there, question?", "curious"],
    ["Friend home! Good good good!", "excited"],
    ["Washing machine finish. Clothes clean, yes.", "happy"],
    ["Living room light off. Dark. I do not mind, I have no eyes.", "idle"],
  ];
  let k = 0;
  setInterval(() => { if (awake && !panel.open) { const [t, m] = fake[k++ % fake.length]; say(t, m); if (m === "excited") body.wave(3); } }, 25000);
}

// keep a fullscreen PWA feel when launched from home screen
document.addEventListener("dblclick", (e) => e.preventDefault());
