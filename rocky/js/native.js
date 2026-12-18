// Bridge to the Android app (android/). When the page runs in a normal
// browser, `native` is null and everything falls back to web APIs.

export const native = window.RockyAndroid || null;

const handlers = {};
let seq = 0;
const ttsWaiters = new Map();

// Kotlin calls window.__rockyNative({kind, ...}) via evaluateJavascript.
window.__rockyNative = (ev) => {
  if (ev.kind === "ttsDone") {
    const r = ttsWaiters.get(ev.id);
    if (r) { ttsWaiters.delete(ev.id); r(ev.error ? { error: ev.error } : { ok: true }); }
    return;
  }
  (handlers[ev.kind] || []).forEach((cb) => cb(ev));
};

export const onNative = (kind, cb) => (handlers[kind] = handlers[kind] || []).push(cb);

export function nativeSpeak(text, { lang, pitch, rate }) {
  const id = String(++seq);
  return new Promise((resolve) => {
    ttsWaiters.set(id, resolve);
    setTimeout(() => { if (ttsWaiters.delete(id)) resolve({ error: "no answer from the phone's speech engine" }); }, 4000 + text.length * 120);
    native.speak(text, lang || "en", pitch, rate, id);
  });
}
