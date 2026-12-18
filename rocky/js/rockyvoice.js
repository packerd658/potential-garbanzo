// Rocky's "translator" voice: takes speech audio from Home Assistant's TTS
// (Piper, Wyoming Android TTS, …) and plays it through an effect chain so it
// sounds like it is being sung out of a rocky alien:
//
//   speech ─► lower pitch ─┬─► dry ────────────────┐
//                          ├─► ring modulator ─────┤
//                          └─► chorus (doubler) ───┼─► EQ ─► compressor ─► out
//   chord pad (follows the speech loudness) ───────┘
//
// It also reports the loudness so the mouth/vent moves with the real audio.

const PENTA = [0, 2, 4, 7, 9];
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export const VOICE_PRESETS = {
  // rate: playback speed (also lowers pitch); ring: alien buzz amount; pad: chord bed level
  rocky:   { rate: 0.9,  ring: 0.32, ringHz: 38, chorus: 0.35, pad: 0.12, root: 50 },
  deep:    { rate: 0.82, ring: 0.2,  ringHz: 30, chorus: 0.3,  pad: 0.1,  root: 45 },
  squeaky: { rate: 1.12, ring: 0.28, ringHz: 55, chorus: 0.3,  pad: 0.1,  root: 62 },
  clean:   { rate: 1.0,  ring: 0,    ringHz: 40, chorus: 0,    pad: 0,    root: 55 },
};

export async function playRockyVoice(ctx, url, { preset = "rocky", volume = 1, onLevel } = {}) {
  const p = VOICE_PRESETS[preset] || VOICE_PRESETS.rocky;
  const res = await fetch(url);
  if (!res.ok) throw new Error("audio " + res.status);
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());

  // loudness envelope (20 ms frames) for the mouth and the chord pad
  const data = buf.getChannelData(0);
  const frame = Math.floor(buf.sampleRate * 0.02);
  const env = new Float32Array(Math.ceil(data.length / frame));
  let peak = 1e-6;
  for (let i = 0; i < env.length; i++) {
    let s = 0;
    const end = Math.min(data.length, (i + 1) * frame);
    for (let j = i * frame; j < end; j++) s += data[j] * data[j];
    env[i] = Math.sqrt(s / Math.max(1, end - i * frame));
    if (env[i] > peak) peak = env[i];
  }
  for (let i = 0; i < env.length; i++) env[i] = Math.min(1, env[i] / peak);

  const t0 = ctx.currentTime + 0.05;
  const dur = buf.duration / p.rate;
  const nodes = [];
  const keep = (n) => (nodes.push(n), n);

  const out = keep(ctx.createGain());
  out.gain.value = volume * 0.75; // headroom: the layers add up
  const comp = keep(ctx.createDynamicsCompressor());
  comp.threshold.value = -18; comp.ratio.value = 4;
  const hp = keep(ctx.createBiquadFilter()); hp.type = "highpass"; hp.frequency.value = 110;
  const body = keep(ctx.createBiquadFilter()); body.type = "peaking"; body.frequency.value = 900; body.Q.value = 0.8; body.gain.value = 4;
  hp.connect(body).connect(comp).connect(out).connect(ctx.destination);

  const src = keep(ctx.createBufferSource());
  src.buffer = buf;
  src.playbackRate.value = p.rate;

  // dry
  const dry = keep(ctx.createGain()); dry.gain.value = 1 - p.ring * 0.6;
  src.connect(dry).connect(hp);

  // ring modulator: speech × sine
  if (p.ring) {
    const ring = keep(ctx.createGain()); ring.gain.value = 0;
    const ringOsc = keep(ctx.createOscillator()); ringOsc.frequency.value = p.ringHz;
    const ringDepth = keep(ctx.createGain()); ringDepth.gain.value = 1;
    ringOsc.connect(ringDepth).connect(ring.gain);
    const ringOut = keep(ctx.createGain()); ringOut.gain.value = p.ring;
    src.connect(ring).connect(ringOut).connect(hp);
    ringOsc.start(t0); ringOsc.stop(t0 + dur + 0.2);
  }

  // chorus: a slightly delayed, wobbling copy
  if (p.chorus) {
    const delay = keep(ctx.createDelay(0.05)); delay.delayTime.value = 0.014;
    const lfo = keep(ctx.createOscillator()); lfo.frequency.value = 3.2;
    const lfoAmt = keep(ctx.createGain()); lfoAmt.gain.value = 0.004;
    lfo.connect(lfoAmt).connect(delay.delayTime);
    const wet = keep(ctx.createGain()); wet.gain.value = p.chorus;
    src.connect(delay).connect(wet).connect(hp);
    lfo.start(t0); lfo.stop(t0 + dur + 0.2);
  }

  // chord pad that swells with the speech and changes chord every ~quarter second
  if (p.pad) {
    const padGain = keep(ctx.createGain()); padGain.gain.value = 0;
    const padLp = keep(ctx.createBiquadFilter()); padLp.type = "lowpass"; padLp.frequency.value = 1800;
    padGain.connect(padLp).connect(comp);
    const curve = new Float32Array(Math.max(2, env.length));
    for (let i = 0; i < env.length; i++) curve[i] = env[i] * p.pad;
    padGain.gain.setValueCurveAtTime(curve, t0, dur);
    const step = 0.24;
    [0, 4, 7].forEach((iv, k) => {
      const o = keep(ctx.createOscillator());
      o.type = k ? "sine" : "triangle";
      for (let t = 0, n = 0; t < dur; t += step, n++) {
        const root = p.root + PENTA[(n * 3 + Math.floor(env[Math.floor(t / 0.02 * p.rate)] * 7)) % 5];
        o.frequency.setValueAtTime(midiHz(root + iv + (k === 2 && n % 3 === 0 ? 5 : 0)), t0 + t);
      }
      o.connect(padGain);
      o.start(t0); o.stop(t0 + dur + 0.2);
    });
  }

  // drive the mouth from the envelope
  let timer;
  if (onLevel) {
    timer = setInterval(() => {
      const i = Math.floor(((ctx.currentTime - t0) * p.rate) / 0.02);
      if (i >= 0 && i < env.length) onLevel(env[i]);
    }, 60);
  }

  src.start(t0);
  await new Promise((resolve) => {
    src.onended = resolve;
    setTimeout(resolve, (dur + 1) * 1000);
  });
  clearInterval(timer);
  setTimeout(() => nodes.forEach((n) => { try { n.disconnect(); } catch {} }), 300);
}
