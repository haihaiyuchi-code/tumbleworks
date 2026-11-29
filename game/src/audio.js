// Synthesised sound effects with WebAudio: no audio files, nothing loaded over
// the network. The context starts on the first user gesture; every call before
// that is a silent no-op.

let context = null;
let master = null;
let muted = false;
let noiseBuffer = null;

function ensure() {
  if (context) {
    if (context.state === 'suspended') context.resume().catch(() => {});
    return true;
  }
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return false;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.5;
    master.connect(context.destination);
    const length = context.sampleRate * 0.5;
    noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  } catch {
    return false;
  }
  return true;
}

function noiseBurst(duration, filterFreq, gainValue, type) {
  if (!ensure() || muted) return;
  const now = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = type ?? 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = context.createGain();
  gain.gain.setValueAtTime(gainValue, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  source.start(now);
  source.stop(now + duration);
}

function tone(freq, endFreq, duration, gainValue, type) {
  if (!ensure() || muted) return;
  const now = context.currentTime;
  const osc = context.createOscillator();
  osc.type = type ?? 'sine';
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), now + duration);
  const gain = context.createGain();
  gain.gain.setValueAtTime(gainValue, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(now);
  osc.stop(now + duration);
}

export function unlockAudio() {
  ensure();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = value ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

/** A dull thud, scaled by impact strength 0..1. */
export function playThud(strength) {
  const s = Math.min(1, Math.max(0.08, strength));
  noiseBurst(0.12, 300 + s * 500, 0.25 + s * 0.5);
  tone(90 + s * 60, 45, 0.14, 0.3 + s * 0.4);
}

/** Wood snapping: a sharp crack. */
export function playCrack() {
  noiseBurst(0.09, 2400, 0.5, 'bandpass');
  tone(320, 90, 0.1, 0.25, 'square');
}

/** Explosion: deep boom plus a hiss. */
export function playBoom() {
  noiseBurst(0.7, 900, 0.9);
  tone(120, 28, 0.6, 0.9);
  noiseBurst(0.35, 5200, 0.25, 'highpass');
}

/** A soft pop when a part is placed or removed. */
export function playPop() {
  tone(420, 640, 0.07, 0.2, 'triangle');
}

/** Level complete: a small rising arpeggio. */
export function playSuccess() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    setTimeout(() => tone(freq, freq, 0.22, 0.3, 'triangle'), i * 95);
  });
}

/** Water splash. */
export function playSplash() {
  noiseBurst(0.4, 1400, 0.35, 'bandpass');
}
