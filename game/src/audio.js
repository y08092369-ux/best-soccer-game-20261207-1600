// All sound is synthesised with WebAudio: no audio files, no network. A kick is a
// low thump, a whistle is two tones, a goal is a rising cheer of filtered noise, and
// the crowd murmurs under play. The context is created on the first user gesture.
export function createAudio() {
  let context = null;
  let murmur = null;
  let murmurGain = null;

  function ensure() {
    if (context) return context;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      // The crowd murmur: looped noise through a low-pass filter, kept very quiet.
      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      murmur = context.createBufferSource();
      murmur.buffer = buffer;
      murmur.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      murmurGain = context.createGain();
      murmurGain.gain.value = 0.0;
      murmur.connect(filter);
      filter.connect(murmurGain);
      murmurGain.connect(context.destination);
      murmur.start();
    } catch {
      context = null;
    }
    return context;
  }

  function tone(freq, dur, type, gainValue, slideTo) {
    const ctx = ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noiseBurst(dur, gainValue, freq) {
    const ctx = ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
  }

  return {
    unlock() {
      ensure();
    },
    kick(power) {
      tone(120, 0.12, 'sine', 0.25 * (power || 1), 55);
      noiseBurst(0.06, 0.12, 900);
    },
    post() {
      tone(880, 0.25, 'triangle', 0.18, 620);
    },
    whistle(blasts) {
      const ctx = ensure();
      if (!ctx) return;
      for (let i = 0; i < blasts; i += 1) {
        setTimeout(() => tone(2350, 0.32, 'square', 0.08), i * 380);
      }
    },
    cheer() {
      noiseBurst(2.4, 0.5, 1100);
      tone(392, 0.5, 'sine', 0.1, 523);
      tone(523, 0.6, 'sine', 0.1, 659);
      if (murmurGain) murmurGain.gain.linearRampToValueAtTime(0.05, context.currentTime + 0.4);
    },
    setCrowd(level) {
      if (murmurGain && context) {
        murmurGain.gain.setTargetAtTime(0.008 + level * 0.02, context.currentTime, 0.4);
      }
    },
  };
}
