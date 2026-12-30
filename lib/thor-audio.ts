/**
 * Procedural Web Audio synthesizer for the optional Thor maritime storm soundscape.
 * Zero external audio assets and zero autoplay: strictly OFF by default and only
 * activates when the user explicitly clicks the mute/unmute toggle while Thor is active.
 */

export interface ThorAudioEngine {
  enable: () => boolean;
  disable: () => void;
  isEnabled: () => boolean;
  playThunder: (intensity?: number) => void;
  playSplitSnap: (intensity?: number) => void;
  playClickSpark: () => void;
  setAmbientIntensity: (level: number) => void;
  dispose: () => void;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number, brown = false): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.028 * white) / 1.028;
      data[i] = Math.max(-1, Math.min(1, last * 3.5));
    } else {
      data[i] = white;
    }
  }
  return buffer;
}

export function createThorAudioEngine(): ThorAudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let ambientGain: GainNode | null = null;
  let ambientOscA: OscillatorNode | null = null;
  let ambientOscB: OscillatorNode | null = null;
  let brownNoiseBuf: AudioBuffer | null = null;
  let whiteNoiseBuf: AudioBuffer | null = null;
  let enabled = false;

  const ensureNodes = (): boolean => {
    if (ctx) return true;
    const AudioCtor = getAudioContextConstructor();
    if (!AudioCtor) return false;
    try {
      ctx = new AudioCtor();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.62;
      masterGain.connect(ctx.destination);

      brownNoiseBuf = createNoiseBuffer(ctx, 4.6, true);
      whiteNoiseBuf = createNoiseBuffer(ctx, 1.0, false);

      // Subtle low Nordic horn/forge fifth drone (D1 + A1 — distinct from Doom's E1 + B1)
      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0;

      const ambFilter = ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 108;

      ambientOscA = ctx.createOscillator();
      ambientOscA.type = 'sine';
      ambientOscA.frequency.value = 36.71; // D1

      ambientOscB = ctx.createOscillator();
      ambientOscB.type = 'triangle';
      ambientOscB.frequency.value = 55.0; // A1

      ambientOscA.connect(ambFilter);
      ambientOscB.connect(ambFilter);
      ambFilter.connect(ambientGain);
      ambientGain.connect(masterGain);

      ambientOscA.start();
      ambientOscB.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  };

  const setAmbientIntensity = (level: number) => {
    if (!ctx || !ambientGain || !enabled) return;
    const target = Math.max(0, Math.min(0.052, level * 0.044));
    const now = ctx.currentTime;
    ambientGain.gain.cancelScheduledValues(now);
    ambientGain.gain.setTargetAtTime(target, now, 0.5);
  };

  const enable = (): boolean => {
    if (!ensureNodes() || !ctx) return false;
    enabled = true;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    setAmbientIntensity(0.42);
    return true;
  };

  const disable = () => {
    enabled = false;
    if (ctx && ambientGain) {
      const now = ctx.currentTime;
      ambientGain.gain.cancelScheduledValues(now);
      ambientGain.gain.setTargetAtTime(0, now, 0.18);
    }
  };

  const playThunder = (intensity = 0.72) => {
    if (!enabled || !ctx || !masterGain || !brownNoiseBuf) return;
    if (ctx.state === 'suspended') return;
    const clamped = Math.max(0.15, Math.min(1, intensity));
    const now = ctx.currentTime;

    // Distant rolling atmospheric thunder
    const rumble = ctx.createBufferSource();
    rumble.buffer = brownNoiseBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160 + clamped * 260, now);
    filter.frequency.exponentialRampToValueAtTime(44, now + 3.9);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26 * clamped, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.08 * clamped, now + 0.85);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 4.2);

    rumble.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    rumble.start(now);
    rumble.stop(now + 4.4);

    // Subtle deep chest resonance
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(64, now + 0.02);
    sub.frequency.exponentialRampToValueAtTime(26, now + 1.2);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now + 0.02);
    subGain.gain.linearRampToValueAtTime(0.15 * clamped, now + 0.05);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);

    sub.connect(subGain);
    subGain.connect(masterGain);
    sub.start(now + 0.02);
    sub.stop(now + 1.4);
  };

  const playSplitSnap = (intensity = 0.65) => {
    if (!enabled || !ctx || !masterGain || !whiteNoiseBuf) return;
    if (ctx.state === 'suspended') return;
    const clamped = Math.max(0.1, Math.min(1, intensity));
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2900 + Math.random() * 1600, now);
    bp.Q.value = 1.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095 * clamped, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + 0.22);
  };

  const playClickSpark = () => {
    if (!enabled || !ctx || !masterGain || !whiteNoiseBuf) return;
    if (ctx.state === 'suspended') return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3600;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + 0.048);
  };

  const dispose = () => {
    enabled = false;
    try {
      ambientOscA?.stop();
      ambientOscB?.stop();
      void ctx?.close();
    } catch {
      // Ignore already-closed contexts
    }
    ctx = null;
    masterGain = null;
    ambientGain = null;
    ambientOscA = null;
    ambientOscB = null;
  };

  return {
    enable,
    disable,
    isEnabled: () => enabled,
    playThunder,
    playSplitSnap,
    playClickSpark,
    setAmbientIntensity,
    dispose,
  };
}
