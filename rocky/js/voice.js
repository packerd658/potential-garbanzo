// Rocky's voice: every word becomes a short musical chord (WebAudio),
// then an optional "translator" reads the English with Android TTS.
import { native, nativeSpeak } from "./native.js";

const PENTA = [0, 2, 4, 7, 9]; // major pentatonic offsets
const MOOD_SHAPE = {
  idle: { base: 57, third: 4, speed: 1 },
  happy: { base: 60, third: 4, speed: 1.15 },
  excited: { base: 64, third: 4, speed: 1.35 },
  curious: { base: 59, third: 5, speed: 1.05 },
  sad: { base: 50, third: 3, speed: 0.8 },
  alarm: { base: 66, third: 6, speed: 1.5 },
  sleepy: { base: 48, third: 3, speed: 0.7 },
  listening: { base: 60, third: 5, speed: 1 },
  hungry: { base: 52, third: 3, speed: 0.85 },
  bored: { base: 50, third: 4, speed: 0.8 },
};

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Voice {
  constructor(settings) {
    this.s = settings;
    this.ctx = null;
    this.onNote = () => {};
    this.busy = Promise.resolve();
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.frequency.value = 2400;
      this.master.connect(this.filter).connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    // iOS/Android TTS also likes a warm-up inside a user gesture
    if (window.speechSynthesis && !this._ttsWarm) {
      this._ttsWarm = true;
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  }

  // Queue an utterance so lines never overlap.
  say(text, mood = "idle") {
    this.busy = this.busy.then(() => this._say(text, mood)).catch(() => {});
    return this.busy;
  }

  async _say(text, mood) {
    // a short chord phrase first (his real voice), then the translation
    await this.chords(text, mood, this.s.translatorVoice ? 6 : Infinity);
    if (this.s.translatorVoice) await (this.ttsOverride ? this.ttsOverride(text) : this.tts(text));
  }

  async chords(text, mood, maxWords = Infinity) {
    if (!this.ctx) return;
    const shape = MOOD_SHAPE[mood] || MOOD_SHAPE.idle;
    const words = text.replace(/[^\w'?!. ]/g, " ").split(/\s+/).filter(Boolean).slice(0, maxWords);
    const isQuestion = /\?\s*$/.test(text) || /question\??$/i.test(text.trim());
    this.master.gain.value = this.s.chordVolume;

    for (let i = 0; i < words.length; i++) {
      const w = words[i].toLowerCase().replace(/[^a-z']/g, "");
      if (!w) continue;
      const h = hash(w);
      let root = shape.base + PENTA[h % 5] + 12 * ((h >> 3) % 2);
      if (isQuestion && i === words.length - 1) root += 5;
      const dur = (0.11 + Math.min(w.length, 8) * 0.025) / shape.speed;
      this._chord([root, root + shape.third, root + 7 + ((h >> 5) % 2) * 5], dur, (h >> 7) % 3);
      this.onNote(root, dur);
      const gap = /[.!?]$/.test(words[i]) ? 0.16 : 0.035;
      await sleep((dur + gap) * 1000);
    }
  }

  _chord(notes, dur, timbre) {
    const t = this.ctx.currentTime;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.22, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    env.connect(this.master);
    const types = ["triangle", "sine", "square"];
    notes.forEach((n, i) => {
      const o = this.ctx.createOscillator();
      o.type = i === 0 ? types[timbre] : "sine";
      o.frequency.setValueAtTime(midiHz(n), t);
      // little "warble" so it sounds organic, not like a doorbell
      o.frequency.linearRampToValueAtTime(midiHz(n) * (1 + 0.012 * (i - 1)), t + dur);
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? (timbre === 2 ? 0.25 : 0.6) : 0.4;
      o.connect(g).connect(env);
      o.start(t);
      o.stop(t + dur + 0.1);
    });
  }

  tts(text) {
    if (native) return nativeSpeak(text, { lang: this.s.language, pitch: this.s.ttsPitch, rate: this.s.ttsRate });
    if (!window.speechSynthesis) return Promise.resolve();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = this.s.ttsPitch;
      u.rate = this.s.ttsRate;
      u.lang = this.s.language || "en";
      const v = speechSynthesis.getVoices().find((v) => v.lang?.startsWith(u.lang));
      if (v) u.voice = v;
      const done = () => { clearTimeout(t); resolve(); };
      const t = setTimeout(done, 4000 + text.length * 120);
      u.onend = done;
      u.onerror = done;
      speechSynthesis.speak(u);
    });
  }

  // A long bored sigh: a chord sliding down
  sigh() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, dur = 1.3;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master);
    this.master.gain.value = this.s.chordVolume;
    [62, 65, 69].forEach((n) => {
      const o = this.ctx.createOscillator(); o.type = "triangle";
      o.frequency.setValueAtTime(midiHz(n), t);
      o.frequency.exponentialRampToValueAtTime(midiHz(n - 7), t + dur);
      o.connect(g); o.start(t); o.stop(t + dur);
    });
    this.onNote(55, dur);
  }

  // Play a little tune: list of [midiRoot, beats]; resolves when finished.
  async melody(seq, beatMs = 230) {
    if (!this.ctx) return;
    this.master.gain.value = this.s.chordVolume;
    for (const [n, beats = 1] of seq) {
      const dur = (beatMs * beats) / 1000;
      if (n) { this._chord([n, n + 4, n + 7], dur * 0.9, 1); this.onNote(n, dur); }
      await sleep(beatMs * beats);
    }
  }

  // Tummy rumble: a low wobbling growl
  growl() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, dur = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.15);
    g.gain.linearRampToValueAtTime(0.2, t + 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 260;
    g.connect(lp).connect(this.master);
    this.master.gain.value = this.s.chordVolume;
    [46, 55].forEach((hz, i) => {
      const o = this.ctx.createOscillator(); o.type = "sawtooth";
      o.frequency.setValueAtTime(hz, t);
      o.frequency.linearRampToValueAtTime(hz * 0.8, t + dur);
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 7 + i * 3;
      const amt = this.ctx.createGain(); amt.gain.value = hz * 0.25;
      lfo.connect(amt).connect(o.frequency);
      o.connect(g); o.start(t); o.stop(t + dur); lfo.start(t); lfo.stop(t + dur);
    });
    this.onNote(40, dur);
  }

  // Short non-verbal noises
  chirp(kind = "happy") {
    if (!this.ctx) return;
    const seqs = {
      happy: [[72, 76, 79], [76, 79, 84]],
      poke: [[67, 71, 74], [74, 79, 83], [71, 74, 79]],
      curious: [[64, 69, 71], [69, 74, 76]],
      sad: [[62, 65, 69], [57, 60, 64]],
      wake: [[55, 59, 62], [60, 64, 67], [67, 71, 74]],
      listen: [[72, 77, 79]],
      fall: [[79, 83, 86], [72, 76, 79], [64, 67, 71], [55, 59, 62]],
      eat: [[67, 71, 74], [64, 67, 71], [69, 72, 76], [64, 67, 71], [71, 74, 79], [67, 71, 74]],
      full: [[60, 64, 67], [64, 67, 72], [67, 72, 76], [72, 76, 79]],
    };
    const seq = seqs[kind] || seqs.happy;
    this.master.gain.value = this.s.chordVolume;
    seq.forEach((n, i) => setTimeout(() => { this._chord(n, 0.1, 0); this.onNote(n[0], 0.1); }, i * 110));
  }
}
