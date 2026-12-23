'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MistakeCoachLanguage } from '@/lib/daily-tracker';

export type MicDistanceMode = 'normal' | 'far' | 'very_far';

export const MIC_DISTANCE_OPTIONS: readonly {
  id: MicDistanceMode;
  label: string;
  hint: string;
  gain: number;
  makeupGain: number;
  noiseSuppression: boolean;
}[] = [
  {
    id: 'normal',
    label: 'Close',
    hint: 'Near laptop or phone mic',
    gain: 1.0,
    makeupGain: 1.0,
    noiseSuppression: true,
  },
  {
    id: 'far',
    label: 'Far',
    hint: 'Across the desk or sofa (balanced boost)',
    gain: 3.0,
    makeupGain: 1.2,
    noiseSuppression: false,
  },
  {
    id: 'very_far',
    label: 'Very Far',
    hint: 'Across the room (anti-clipping boost)',
    gain: 4.8,
    makeupGain: 1.35,
    noiseSuppression: false,
  },
] as const;

export type DictationStatus = 'idle' | 'recording' | 'transcribing';

interface UseFarFieldDictationParams {
  languageHint: MistakeCoachLanguage;
  distanceMode: MicDistanceMode;
  getAuthToken: () => Promise<string | null>;
  onTranscript: (text: string) => void;
}

const MAX_RECORDING_SECONDS = 240; // 4 minutes max per clip

function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function getLowSpeechHint(languageHint: MistakeCoachLanguage): string {
  if (languageHint === 'ar') {
    return 'الصوت مكانش واضح كفاية. جرّب "Very Far" أو قرّب شوية وتكلّم بصوت أوضح.';
  }
  if (languageHint === 'both') {
    return 'No clear speech was heard. Try "Very Far" or speak a bit louder. / الصوت مكانش واضح، جرّب تعلّي صوتك أو تغيّر وضع الميكروفون.';
  }
  return 'No clear speech was heard. Try switching Mic Range to "Very Far" or speaking a bit louder.';
}

export function useFarFieldDictation({
  languageHint,
  distanceMode,
  getAuthToken,
  onTranscript,
}: UseFarFieldDictationParams) {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [levelPct, setLevelPct] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelFlagRef = useRef(false);
  const activeMimeRef = useRef<string>('audio/webm');
  const lastFailedClipRef = useRef<{ blob: Blob; mime: string } | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  const getAuthTokenRef = useRef(getAuthToken);
  const languageHintRef = useRef(languageHint);
  const distanceModeRef = useRef(distanceMode);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    getAuthTokenRef.current = getAuthToken;
  }, [getAuthToken]);

  useEffect(() => {
    languageHintRef.current = languageHint;
  }, [languageHint]);

  useEffect(() => {
    distanceModeRef.current = distanceMode;
  }, [distanceMode]);

  const cleanupAudio = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      ctx.close().catch(() => {
        // Ignore close errors
      });
    }
    setLevelPct(0);
  }, []);

  const transcribeClip = useCallback(async (blob: Blob, mime: string) => {
    setErrorMessage(null);
    setStatus('transcribing');
    try {
      const audioBase64 = await blobToBase64(blob);
      const token = await getAuthTokenRef.current();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/mistake-coach/transcribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioBase64,
          mimeType: mime,
          languageHint: languageHintRef.current,
          farField: distanceModeRef.current !== 'normal',
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        text?: string;
        error?: string;
      };

      if (!res.ok) {
        lastFailedClipRef.current = { blob, mime };
        setCanRetry(true);
        setErrorMessage(
          data.error || 'Could not turn your voice into text right now. Tap Retry to send it again.'
        );
        return;
      }

      const transcript = (data.text ?? '').trim();
      lastFailedClipRef.current = null;
      setCanRetry(false);
      if (!transcript) {
        setErrorMessage(getLowSpeechHint(languageHintRef.current));
      } else {
        onTranscriptRef.current(transcript);
      }
    } catch {
      lastFailedClipRef.current = { blob, mime };
      setCanRetry(true);
      setErrorMessage('Could not connect for voice dictation. Tap Retry to send your clip again.');
    } finally {
      setStatus('idle');
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelFlagRef.current = true;
      lastFailedClipRef.current = null;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      cleanupAudio();
    };
  }, [cleanupAudio]);

  const stop = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      cancelFlagRef.current = false;
      try {
        recorderRef.current.stop();
      } catch {
        cleanupAudio();
        setStatus('idle');
      }
    }
  }, [cleanupAudio]);

  const cancel = useCallback(() => {
    cancelFlagRef.current = true;
    lastFailedClipRef.current = null;
    setCanRetry(false);
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    cleanupAudio();
    setElapsedSec(0);
    setStatus('idle');
  }, [cleanupAudio]);

  const retry = useCallback(async () => {
    if (status !== 'idle') return;
    const saved = lastFailedClipRef.current;
    if (!saved) return;
    await transcribeClip(saved.blob, saved.mime);
  }, [status, transcribeClip]);

  const start = useCallback(async () => {
    setErrorMessage(null);
    lastFailedClipRef.current = null;
    setCanRetry(false);
    if (status !== 'idle') return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMessage('Voice dictation is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    const spec =
      MIC_DISTANCE_OPTIONS.find((opt) => opt.id === distanceModeRef.current) ??
      MIC_DISTANCE_OPTIONS[1];

    try {
      const rawStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: spec.noiseSuppression,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = rawStream;

      // Route mic through Web Audio API filter + compressor + limiter so quiet voices stay clear
      // without clipping against fan or AC noise.
      let recordStream: MediaStream = rawStream;
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (AudioCtxCtor) {
        try {
          const ctx = new AudioCtxCtor();
          audioCtxRef.current = ctx;
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }

          const source = ctx.createMediaStreamSource(rawStream);

          // Stronger low-cut removes fan / AC hum before amplification.
          const highPass = ctx.createBiquadFilter();
          highPass.type = 'highpass';
          highPass.frequency.value = spec.id === 'very_far' ? 115 : spec.id === 'far' ? 95 : 80;
          highPass.Q.value = 0.7;

          // Subtle vocal clarity presence boost for far-field speech.
          const presence = ctx.createBiquadFilter();
          presence.type = 'peaking';
          presence.frequency.value = 2500;
          presence.gain.value = spec.id === 'normal' ? 0 : spec.id === 'far' ? 2.5 : 4;
          presence.Q.value = 1.0;

          const gainNode = ctx.createGain();
          gainNode.gain.value = spec.gain;

          // Smooth compressor lifts distant syllables cleanly without pumping background noise.
          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = spec.id === 'very_far' ? -34 : spec.id === 'far' ? -28 : -22;
          compressor.knee.value = 28;
          compressor.ratio.value = spec.id === 'very_far' ? 8 : spec.id === 'far' ? 6 : 4;
          compressor.attack.value = 0.005;
          compressor.release.value = 0.2;

          const makeupGain = ctx.createGain();
          makeupGain.gain.value = spec.makeupGain;

          // Soft safety ceiling limiter prevents distortion spikes from loud nearby sounds.
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -2;
          limiter.knee.value = 0;
          limiter.ratio.value = 20;
          limiter.attack.value = 0.002;
          limiter.release.value = 0.06;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          const timeData = new Uint8Array(analyser.fftSize);

          const destination = ctx.createMediaStreamDestination();

          source.connect(highPass);
          highPass.connect(presence);
          presence.connect(gainNode);
          gainNode.connect(compressor);
          compressor.connect(makeupGain);
          makeupGain.connect(limiter);
          limiter.connect(analyser);
          limiter.connect(destination);

          recordStream = destination.stream;

          const updateLevel = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(timeData);
            let sumSq = 0;
            for (let i = 0; i < timeData.length; i++) {
              const v = (timeData[i] - 128) / 128;
              sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / timeData.length);
            const pct = Math.min(100, Math.round(rms * 280));
            setLevelPct(pct);
            rafRef.current = requestAnimationFrame(updateLevel);
          };
          rafRef.current = requestAnimationFrame(updateLevel);
        } catch {
          // Fall back gracefully to raw microphone stream if Web Audio pipeline fails
          recordStream = rawStream;
        }
      }

      const preferredMime = pickSupportedRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(recordStream, { mimeType: preferredMime, audioBitsPerSecond: 64000 })
        : new MediaRecorder(recordStream);

      activeMimeRef.current = recorder.mimeType || preferredMime || 'audio/webm';
      chunksRef.current = [];
      cancelFlagRef.current = false;
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelFlagRef.current;
        const mime = activeMimeRef.current;
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        recorderRef.current = null;
        cleanupAudio();
        setElapsedSec(0);

        if (wasCancelled || blob.size < 256) {
          setStatus('idle');
          return;
        }

        void transcribeClip(blob, mime);
      };

      recorder.start(250);
      setElapsedSec(0);
      setStatus('recording');

      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_RECORDING_SECONDS) {
          stop();
        }
      }, 500);
    } catch (err) {
      cleanupAudio();
      setStatus('idle');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMessage('Microphone permission is blocked. Allow mic access in your browser and try again.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMessage('No microphone was found on this device.');
      } else {
        setErrorMessage('Could not start the microphone. Please check your device settings.');
      }
    }
  }, [cleanupAudio, status, stop, transcribeClip]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    lastFailedClipRef.current = null;
    setCanRetry(false);
  }, []);

  return {
    status,
    levelPct,
    elapsedSec,
    errorMessage,
    canRetry,
    start,
    stop,
    cancel,
    retry,
    clearError,
  };
}
