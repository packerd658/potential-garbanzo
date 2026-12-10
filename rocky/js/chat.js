// Rocky Chat: talk to Rocky from your phone.
//
// Messages go to Rocky through Home Assistant events:
//   phone  -> event rocky_chat        { id, text }
//   Rocky  -> event rocky_chat_reply  { id, text, mood, state }
// Rocky (the desk app) asks HA's conversation agent, answers here, and says
// it out loud at his desk. His mood comes from input_text.rocky_status.

import { HomeAssistant, normalizeUrl, cleanToken, testConnection } from "./ha.js";
import { Face } from "./face.js";
import { Voice } from "./voice.js";
import { onNative } from "./native.js";

const $ = (id) => document.getElementById(id);
const bridge = window.RockyChat || null; // Android app: speech recognition

// ---------- settings + history ----------
const STORE = "rockychat.settings", HISTORY = "rockychat.history";
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const S = { haUrl: "", haUrlAway: "", token: "", sound: true, ...load(STORE, {}) };
const saveSettings = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} };
let history = load(HISTORY, []);
const saveHistory = () => { try { localStorage.setItem(HISTORY, JSON.stringify(history.slice(-80))); } catch {} };

// ---------- face + voice ----------
const face = new Face($("face"));
const voice = new Voice({ chordVolume: 0.45, translatorVoice: false });
voice.onNote = () => face.note();
let baseMood = "idle";
const pending = new Map(); // message id -> "no answer" timeout
let moodTimer;
function setMood(m, holdSec = 0) {
  clearTimeout(moodTimer);
  face.setMood(m);
  moodTimer = holdSec ? setTimeout(() => { moodTimer = null; face.setMood(baseMood); }, holdSec * 1000) : null;
}
document.addEventListener("pointerdown", () => voice.unlock(), { capture: true });
// Poking his face: he squeaks and wiggles here, and Rocky at the desk reacts and
// may say something back (rocky_chat_poke / rocky_chat_poke_reply).
const pokes = new Set();
let sayTimer, lastPokeSent = 0;
function showSay(text, sec = 4) {
  clearTimeout(sayTimer);
  $("say").textContent = text;
  $("say").classList.toggle("show", !!text);
  if (text) sayTimer = setTimeout(() => $("say").classList.remove("show"), sec * 1000);
}
$("face").addEventListener("pointerdown", (e) => {
  if (rockyStatus === "gone away") {
    setMood("sad", 3);
    showSay("Rocky isn't home. Press Feed and Play in Home Assistant.");
    return;
  }
  const r = $("face").getBoundingClientRect();
  face.lookAt(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  face.poke();
  if (rockyStatus === "asleep") setMood("sleepy", 3);
  else { face.wave(0.8); setMood("happy", 2.5); if (S.sound) { voice.unlock(); voice.chirp("poke"); } }
  // don't flood Home Assistant when tapping fast
  if (!ha.connected || Date.now() - lastPokeSent < 400) return;
  lastPokeSent = Date.now();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  pokes.add(id);
  setTimeout(() => pokes.delete(id), 15000);
  ha.fireEvent("rocky_chat_poke", { id }).catch(() => {});
});

// ---------- Rocky's status (input_text.rocky_status) ----------
const STATUS_ENTITY = "input_text.rocky_status";
let rockyStatus = "";
function showStatus() {
  const st = $("dot").dataset.state;
  let text;
  if (st === "auth_invalid") text = "Home Assistant rejected the token. Tap ⚙ to fix.";
  else if (st !== "connected") text = S.haUrl ? "Connecting to Home Assistant…" : "Not set up. Tap ⚙.";
  else if (!rockyStatus || rockyStatus === "unknown" || rockyStatus === "unavailable") text = "Rocky";
  else if (rockyStatus === "gone away") text = "Rocky has gone away";
  else {
    // "hungry, bored, sees you" -> "Rocky is hungry and bored · someone at his desk"
    const parts = rockyStatus.split(", ");
    const where = { "sees you": "someone at his desk", "nobody at desk": "nobody at his desk" }[parts.at(-1)];
    if (where) parts.pop();
    const feel = parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1) : parts[0] || "";
    text = (feel ? "Rocky is " + feel : "Rocky") + (where ? " · " + where : "");
  }
  if (st === "connected" && ha.urls?.length > 1 && ha.urlIndex > 0) text += " · via away address";
  $("statusText").textContent = text;
  document.documentElement.dataset.away = rockyStatus === "gone away" ? "yes" : "";
  baseMood = rockyStatus === "asleep" ? "sleepy"
    : rockyStatus === "gone away" ? "sad"
    : /hungry|starving/.test(rockyStatus) ? "hungry"
    : /bored/.test(rockyStatus) ? "bored"
    : /^happy/.test(rockyStatus) ? "happy" : "idle";
  if (!pending.size && !moodTimer) face.setMood(baseMood);
}

// ---------- chat log ----------
const log = $("log");
const timeText = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function bubble(m, animate = false) {
  const div = document.createElement("div");
  div.className = `msg ${m.who}` + (m.away ? " away" : "");
  const body = document.createElement("span");
  div.appendChild(body);
  if (m.who !== "note") {
    const t = document.createElement("span");
    t.className = "time";
    t.textContent = timeText(m.at);
    div.appendChild(t);
  }
  log.appendChild(div);
  if (animate) {
    let i = 0;
    const tick = setInterval(() => {
      body.textContent = m.text.slice(0, ++i);
      log.scrollTop = log.scrollHeight;
      if (i >= m.text.length) clearInterval(tick);
    }, 28);
  } else body.textContent = m.text;
  log.scrollTop = log.scrollHeight;
  return div;
}
function add(who, text, extra = {}, animate = false) {
  const m = { who, text, at: Date.now(), ...extra };
  if (who !== "note" || extra.keep) { history.push(m); saveHistory(); }
  return bubble(m, animate);
}
history.forEach((m) => bubble(m));
if (!history.length) add("note", "Say hello to Rocky! He answers here and out loud at his desk.");

let typingEl = null;
function typing(on) {
  if (on && !typingEl) {
    typingEl = document.createElement("div");
    typingEl.className = "typing";
    typingEl.innerHTML = "<span></span><span></span><span></span>";
    log.appendChild(typingEl);
    log.scrollTop = log.scrollHeight;
  } else if (!on && typingEl) { typingEl.remove(); typingEl = null; }
}

// ---------- Home Assistant ----------
const ha = new HomeAssistant();
ha.on("status", (s) => { $("dot").dataset.state = s; showStatus(); });

// only this one entity, so the phone doesn't receive every state change in the house
ha.subscribeMessage({ type: "subscribe_entities", entity_ids: [STATUS_ENTITY] }, (ev) => {
  const a = ev.a?.[STATUS_ENTITY], c = ev.c?.[STATUS_ENTITY];
  if (a) rockyStatus = a.s;
  else if (c?.["+"]?.s != null) rockyStatus = c["+"].s;
  else if (ev.r?.includes(STATUS_ENTITY)) rockyStatus = "";
  showStatus();
});

// floating hearts over his face when you say something kind
function hearts(n = 7) {
  const marks = ["💛", "💖", "💗", "🧡"];
  for (let i = 0; i < n; i++) {
    const h = document.createElement("div");
    h.className = "heart";
    h.textContent = marks[Math.floor(Math.random() * marks.length)];
    h.style.left = 15 + Math.random() * 70 + "%";
    h.style.animationDelay = i * 0.15 + "s";
    h.style.fontSize = 20 + Math.random() * 18 + "px";
    $("top").appendChild(h);
    setTimeout(() => h.remove(), 3000 + i * 150);
  }
}

ha.subscribe("rocky_chat_poke_reply", (ev) => {
  const d = ev.data || {};
  if (!pokes.delete(d.id)) return;
  if (d.state === "away") { setMood("sad", 3); showSay("Rocky isn't home. Press Feed and Play in Home Assistant."); return; }
  if (!d.text) return;
  showSay(String(d.text), 4.5);
  setMood(d.mood || "happy", 4);
  if (d.mood === "excited") face.wave(2);
  if (S.sound && d.state !== "asleep") voice.chords(String(d.text), d.mood || "happy");
});

ha.subscribe("rocky_chat_reply", (ev) => {
  const d = ev.data || {};
  if (!pending.has(d.id)) return; // someone else's message, or already answered
  clearTimeout(pending.get(d.id));
  pending.delete(d.id);
  if (!pending.size) typing(false);
  const text = String(d.text || "…");
  const away = d.state === "away";
  add(away ? "note" : "rocky", text, away ? { away: true, keep: true } : {}, !away);
  setMood(d.mood || "happy", 5);
  if (d.love) { hearts(); face.wave(2.5); }
  else if (/excited|amaz|great|awesome/i.test(text)) face.wave(2);
  if (S.sound && !away) voice.chords(text, d.mood || "happy");
});

function send(text) {
  text = text.trim();
  if (!text) return;
  add("me", text);
  if (!ha.connected) {
    add("note", S.haUrl ? "Not connected to Home Assistant yet. Try again in a moment." : "Tap ⚙ to connect to Home Assistant first.");
    return;
  }
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  pending.set(id, setTimeout(() => {
    pending.delete(id);
    if (!pending.size) typing(false);
    setMood(baseMood);
    add("note", "Rocky didn't answer. Is his phone on, with the Rocky app open?");
  }, (S.replySeconds || 30) * 1000));
  typing(true);
  setMood("curious");
  ha.fireEvent("rocky_chat", { id, text }).catch((e) => {
    clearTimeout(pending.get(id));
    pending.delete(id);
    typing(false);
    add("note", "Couldn't send: " + e.message);
  });
}

$("bar").addEventListener("submit", (e) => {
  e.preventDefault();
  send($("msg").value);
  $("msg").value = "";
});

// ---------- talking (microphone) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let listening = false;
// his wake sound (the chord he plays at the desk when the wake word wakes him);
// returns how long to wait so the phone doesn't hear it as speech
function wakeSound() {
  if (!S.sound) return 0;
  voice.unlock();
  voice.chirp("listen");
  return 250;
}
function micOn(on) {
  listening = on;
  $("mic").classList.toggle("on", on);
  if (on) setMood("listening");
  else if (!pending.size) setMood(baseMood);
}
if (bridge) {
  onNative("listen", (ev) => {
    if (ev.type === "partial") $("msg").value = ev.text;
    else if (ev.type === "final") { $("msg").value = ""; send(ev.text); }
    else if (ev.type === "denied") add("note", "Rocky Chat needs the microphone permission to hear you. You can still type.");
    else if (ev.type === "error" && ev.code !== 7) add("note", "Didn't catch that. Tap the microphone and try again.");
    if (ev.type === "end") micOn(false);
  });
  $("mic").addEventListener("click", () => {
    if (listening) { bridge.stopListening(); return; }
    micOn(true);
    $("msg").value = "";
    setTimeout(() => bridge.listen(navigator.language || "en-US"), wakeSound());
  });
} else if (SR) {
  $("mic").addEventListener("click", () => {
    if (listening) return;
    const rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    let final = "";
    rec.onresult = (e) => {
      const r = e.results[e.results.length - 1];
      $("msg").value = r[0].transcript;
      if (r.isFinal) final = r[0].transcript;
    };
    rec.onend = () => { micOn(false); if (final) { $("msg").value = ""; send(final); } };
    micOn(true);
    setTimeout(() => { try { rec.start(); } catch { micOn(false); } }, wakeSound());
  });
} else $("mic").hidden = true;

// ---------- setup ----------
const dlg = $("setup");
function openSetup() {
  $("sUrl").value = S.haUrl;
  $("sUrlAway").value = S.haUrlAway || "";
  $("sToken").value = S.token;
  $("sSound").checked = S.sound;
  $("sResult").hidden = true;
  dlg.showModal();
}
$("gear").addEventListener("click", openSetup);
$("sCancel").addEventListener("click", () => dlg.close());
$("sClear").addEventListener("click", () => {
  history = []; saveHistory();
  log.innerHTML = "";
  dlg.close();
});
$("sSave").addEventListener("click", async () => {
  const url = normalizeUrl($("sUrl").value), token = cleanToken($("sToken").value);
  const away = normalizeUrl($("sUrlAway").value);
  const res = $("sResult");
  res.hidden = false; res.className = ""; res.textContent = "Testing…";
  const [r, ra] = await Promise.all([testConnection(url, token), away ? testConnection(away, token) : null]);
  S.sound = $("sSound").checked;
  const ok = r.ok || (ra && ra.ok);
  res.className = ok ? "ok" : "bad";
  res.textContent = ra ? `Home: ${r.msg}
Away: ${ra.msg}` : r.msg;
  if (!ok) { saveSettings(); return; }
  const changed = url !== S.haUrl || away !== (S.haUrlAway || "") || token !== S.token;
  Object.assign(S, { haUrl: url, haUrlAway: away, token });
  saveSettings();
  setTimeout(() => dlg.close(), r.ok && (!ra || ra.ok) ? 900 : 4000);
  if (changed) location.reload();
});

// Android back button: close the setup dialog
window.rockyBack = () => { if (dlg.open) { dlg.close(); return true; } return false; };

showStatus();
if (S.haUrl && S.token) ha.connect([S.haUrl, S.haUrlAway], S.token);
else setTimeout(openSetup, 300);
// Switching between Wi-Fi and mobile data: try again straight away.
addEventListener("online", () => ha.reconnectNow());
document.addEventListener("visibilitychange", () => { if (!document.hidden) ha.reconnectNow(); });
