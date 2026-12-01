// Original sounds, synthesised with WebAudio — no audio files, no network.
// Every effect is a few oscillators or a burst of filtered noise.
export function createAudio() {
  const audio = {
    ctx: null,
    master: null,
    muted: false,
    fireNodes: null,
  };
  return audio;
}

function ensure(audio) {
  if (audio.ctx) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.5;
    audio.master.connect(audio.ctx.destination);
    return true;
  } catch {
    return false;
  }
}

export function unlockAudio(audio) {
  if (ensure(audio) && audio.ctx.state === 'suspended') audio.ctx.resume();
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
  return audio.muted;
}

function tone(audio, freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ensure(audio) || audio.muted) return;
  const t0 = audio.ctx.currentTime + delay;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(audio, dur, filterFreq, vol = 0.2, type = 'lowpass', delay = 0) {
  if (!ensure(audio) || audio.muted) return;
  const t0 = audio.ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(audio.ctx.sampleRate * dur));
  const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audio.ctx.createBufferSource();
  src.buffer = buf;
  const filter = audio.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audio.master);
  src.start(t0);
}

export const sfx = {
  chop(audio) { noiseBurst(audio, 0.08, 900, 0.25); tone(audio, 180, 0.07, 'triangle', 0.12, 90); },
  pickup(audio) { tone(audio, 660, 0.09, 'sine', 0.16); tone(audio, 990, 0.12, 'sine', 0.12, null, 0.06); },
  craft(audio) { tone(audio, 330, 0.1, 'triangle', 0.16); tone(audio, 495, 0.12, 'triangle', 0.16, null, 0.09); tone(audio, 660, 0.16, 'triangle', 0.14, null, 0.18); },
  eat(audio) { tone(audio, 300, 0.08, 'sine', 0.14, 420); tone(audio, 380, 0.1, 'sine', 0.12, 520, 0.09); },
  hurt(audio) { tone(audio, 140, 0.25, 'sawtooth', 0.2, 60); noiseBurst(audio, 0.15, 500, 0.18); },
  swing(audio) { noiseBurst(audio, 0.12, 2400, 0.1, 'bandpass'); },
  wolf(audio) { tone(audio, 110, 0.7, 'sawtooth', 0.1, 70); tone(audio, 165, 0.5, 'sawtooth', 0.06, 90, 0.1); },
  dawn(audio) { tone(audio, 523, 0.4, 'sine', 0.12); tone(audio, 659, 0.4, 'sine', 0.12, null, 0.12); tone(audio, 784, 0.6, 'sine', 0.12, null, 0.24); },
  dusk(audio) { tone(audio, 392, 0.4, 'sine', 0.12); tone(audio, 311, 0.5, 'sine', 0.12, null, 0.14); },
  denied(audio) { tone(audio, 160, 0.12, 'square', 0.08, 120); },
};

/** A soft looping campfire crackle while the player stands near a lit fire. */
export function updateFireSound(audio, nearFire) {
  if (!ensure(audio) || audio.muted) return;
  if (nearFire && !audio.fireNodes) {
    const len = audio.ctx.sampleRate * 2;
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish noise
      data[i] = last * 3;
    }
    const src = audio.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const gain = audio.ctx.createGain();
    gain.gain.value = 0.05;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    src.start();
    audio.fireNodes = { src, gain };
  } else if (!nearFire && audio.fireNodes) {
    try { audio.fireNodes.src.stop(); } catch { /* already stopped */ }
    audio.fireNodes = null;
  }
}
