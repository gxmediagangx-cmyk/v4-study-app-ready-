/**
 * Opt-in procedural Web Audio sound synthesizer for the Iron Man realistic watches.
 * Strictly OFF by default — audio context is never created until the user clicks Sound On.
 */

export interface IronManAudioEngine {
  enable: () => boolean;
  disable: () => void;
  isEnabled: () => boolean;
  playPusherClick: (kind: 'start' | 'pause') => void;
  playSplitSnap: () => void;
  playEscapementTick: (accentBeat?: boolean) => void;
  playGoalChime: () => void;
  setHumActive: (active: boolean) => void;
  dispose: () => void;
}

export function createIronManAudioEngine(): IronManAudioEngine {
  let ctx: AudioContext | null = null;
  let enabled = false;
  let humOsc: OscillatorNode | null = null;
  let humGain: GainNode | null = null;

  function ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function stopHum() {
    if (humOsc) {
      try {
        humOsc.stop();
        humOsc.disconnect();
      } catch {
        // Ignore already-stopped oscillator
      }
      humOsc = null;
    }
    if (humGain) {
      try {
        humGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      humGain = null;
    }
  }

  function playMetallicClick(freqHz: number, durationSec: number, gainPeak: number, delaySec = 0) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac) return;
    try {
      const now = ac.currentTime + delaySec;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqHz, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(120, freqHz * 0.42), now + durationSec);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.01);
    } catch {
      // Ignore synthesis errors
    }
  }

  return {
    enable() {
      const ac = ensureContext();
      if (!ac) return false;
      enabled = true;
      return true;
    },
    disable() {
      enabled = false;
      stopHum();
    },
    isEnabled() {
      return enabled;
    },
    playPusherClick(kind) {
      if (kind === 'start') {
        playMetallicClick(1480, 0.045, 0.06);
        playMetallicClick(620, 0.032, 0.035, 0.018);
      } else {
        playMetallicClick(980, 0.04, 0.05);
      }
    },
    playSplitSnap() {
      playMetallicClick(1850, 0.035, 0.055);
      playMetallicClick(2420, 0.028, 0.038, 0.036);
    },
    playEscapementTick(accentBeat = false) {
      playMetallicClick(accentBeat ? 2600 : 2100, 0.016, accentBeat ? 0.018 : 0.012);
    },
    playGoalChime() {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      try {
        const now = ac.currentTime;
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
          const osc = ac.createOscillator();
          const gain = ac.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.09);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
          gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.09 + 0.018);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.42);
          osc.connect(gain);
          gain.connect(ac.destination);
          osc.start(now + idx * 0.09);
          osc.stop(now + idx * 0.09 + 0.45);
        });
      } catch {
        // Ignore chime errors
      }
    },
    setHumActive(active) {
      if (!enabled || !active) {
        stopHum();
        return;
      }
      if (humOsc) return;
      const ac = ensureContext();
      if (!ac) return;
      try {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, ac.currentTime);
        gain.gain.setValueAtTime(0.0001, ac.currentTime);
        gain.gain.linearRampToValueAtTime(0.011, ac.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start();
        humOsc = osc;
        humGain = gain;
      } catch {
        stopHum();
      }
    },
    dispose() {
      enabled = false;
      stopHum();
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
