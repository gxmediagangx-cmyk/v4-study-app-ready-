'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MistakeCoachLanguage } from '@/lib/daily-tracker';
import {
  consumeCoachResponse,
  mergeAgentSteps,
  upsertAgentStep,
  type CoachAgentStep,
} from '@/lib/coach-agent-stream';
import {
  applyFinalTranscript,
  applyInterimTranscript,
  applyUserEditToLiveDictation,
  createLiveDictationState,
  downsampleToPcm16,
  flushOnStop,
  freezeOnCancel,
  uint8ToBase64,
  type LiveDictationState,
} from '@/lib/live-dictation-buffer';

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

export type DictationStatus = 'idle' | 'connecting' | 'recording' | 'transcribing';
export type DictationTransportMode = 'live' | 'clip';

export interface LiveDraftSnapshot {
  text: string;
  selectionStart?: number;
  selectionEnd?: number;
}

interface UseFarFieldDictationParams {
  languageHint: MistakeCoachLanguage;
  distanceMode: MicDistanceMode;
  getAuthToken: () => Promise<string | null>;
  onTranscript: (text: string) => void;
  getInitialDraft?: () => LiveDraftSnapshot;
  getSelection?: () => { start: number; end: number } | undefined;
  onLiveDraftChange?: (nextDraft: string, selectionStart?: number, selectionEnd?: number) => void;
  onLiveComplete?: (finalDraft: string, startedFromEmpty: boolean) => void;
}

interface LiveSessionHandle {
  sendRealtimeInput: (params: {
    audio?: { data: string; mimeType: string };
    audioStreamEnd?: boolean;
  }) => void;
  close: () => void;
}

interface LiveTokenResponse {
  token?: string;
  model?: string;
  apiVersion?: string;
  languageCodes?: string[];
  error?: string;
}

const MAX_RECORDING_SECONDS = 240; // 4 minutes max per session
const LIVE_TOKEN_TIMEOUT_MS = 15_000;
const LIVE_CONNECT_TIMEOUT_MS = 10_000;
const LIVE_STOP_FLUSH_MS = 650;
const LIVE_PCM_SAMPLE_RATE = 16_000;
const SCRIPT_PROCESSOR_BUFFER = 4096;
const PCM_WORKLET_MODULE_URL = '/audio/pcm-capture-worklet.js';
const PCM_WORKLET_NAME = 'ruvo-pcm-capture-processor';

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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        window.clearTimeout(id);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(id);
        reject(err);
      }
    );
  });
}

export function useFarFieldDictation({
  languageHint,
  distanceMode,
  getAuthToken,
  onTranscript,
  getInitialDraft,
  getSelection,
  onLiveDraftChange,
  onLiveComplete,
}: UseFarFieldDictationParams) {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [mode, setMode] = useState<DictationTransportMode>('live');
  const [levelPct, setLevelPct] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  // Real, honest step tracking for voice flows (zero simulated/dummy steps)
  const [voiceSteps, setVoiceSteps] = useState<CoachAgentStep[]>([]);
  const [voiceStepStatus, setVoiceStepStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [voiceStepStartedAtMs, setVoiceStepStartedAtMs] = useState<number | null>(null);
  const [voiceStepElapsedMs, setVoiceStepElapsedMs] = useState(0);
  const [voiceStepModelUsed, setVoiceStepModelUsed] = useState<string | undefined>(undefined);
  const [voiceStepErrorSummary, setVoiceStepErrorSummary] = useState<string | null>(null);
  const voiceStepsRef = useRef<CoachAgentStep[]>([]);
  const voiceRunStartRef = useRef<number>(0);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioOutputNodeRef = useRef<AudioNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionSeqRef = useRef(0);
  const cancelFlagRef = useRef(false);
  const stoppingLiveRef = useRef(false);
  const activeMimeRef = useRef<string>('audio/webm');
  const lastFailedClipRef = useRef<{ blob: Blob; mime: string } | null>(null);
  const sessionStartedAtRef = useRef(0);

  // Live streaming refs (always read via ref inside audio/WS callbacks)
  const liveSessionRef = useRef<LiveSessionHandle | null>(null);
  const liveActiveRef = useRef(false);
  const liveStateRef = useRef<LiveDictationState | null>(null);
  const liveReceivedTextRef = useRef(false);
  const liveUserEditedRef = useRef(false);
  const liveStartedFromEmptyRef = useRef(true);
  const liveStopFlushResolveRef = useRef<(() => void) | null>(null);
  const liveStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tokenAbortRef = useRef<AbortController | null>(null);
  const modeRef = useRef<DictationTransportMode>('live');
  const statusRef = useRef<DictationStatus>('idle');

  const onTranscriptRef = useRef(onTranscript);
  const getAuthTokenRef = useRef(getAuthToken);
  const getInitialDraftRef = useRef(getInitialDraft);
  const getSelectionRef = useRef(getSelection);
  const onLiveDraftChangeRef = useRef(onLiveDraftChange);
  const onLiveCompleteRef = useRef(onLiveComplete);
  const languageHintRef = useRef(languageHint);
  const distanceModeRef = useRef(distanceMode);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    getAuthTokenRef.current = getAuthToken;
  }, [getAuthToken]);

  useEffect(() => {
    getInitialDraftRef.current = getInitialDraft;
  }, [getInitialDraft]);

  useEffect(() => {
    getSelectionRef.current = getSelection;
  }, [getSelection]);

  useEffect(() => {
    onLiveDraftChangeRef.current = onLiveDraftChange;
  }, [onLiveDraftChange]);

  useEffect(() => {
    onLiveCompleteRef.current = onLiveComplete;
  }, [onLiveComplete]);

  useEffect(() => {
    languageHintRef.current = languageHint;
  }, [languageHint]);

  useEffect(() => {
    distanceModeRef.current = distanceMode;
  }, [distanceMode]);

  const setTrackedStatus = useCallback((next: DictationStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const setTrackedMode = useCallback((next: DictationTransportMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const resetVoiceRun = useCallback((nextStatus: 'idle' | 'running' = 'running') => {
    const startMs = Date.now();
    voiceRunStartRef.current = nextStatus === 'running' ? startMs : 0;
    voiceStepsRef.current = [];
    setVoiceSteps([]);
    setVoiceStepStatus(nextStatus);
    setVoiceStepStartedAtMs(nextStatus === 'running' ? startMs : null);
    setVoiceStepElapsedMs(0);
    setVoiceStepModelUsed(undefined);
    setVoiceStepErrorSummary(null);
  }, []);

  const pushVoiceStep = useCallback((step: CoachAgentStep) => {
    const next = upsertAgentStep(voiceStepsRef.current, step);
    voiceStepsRef.current = next;
    setVoiceSteps(next);
    if (voiceRunStartRef.current > 0) {
      setVoiceStepElapsedMs(Math.max(0, Date.now() - voiceRunStartRef.current));
    }
  }, []);

  const mergeVoiceSteps = useCallback((incoming: CoachAgentStep[]) => {
    if (incoming.length === 0) return;
    const next = mergeAgentSteps(voiceStepsRef.current, incoming);
    voiceStepsRef.current = next;
    setVoiceSteps(next);
    if (voiceRunStartRef.current > 0) {
      setVoiceStepElapsedMs(Math.max(0, Date.now() - voiceRunStartRef.current));
    }
  }, []);

  const clearStopFlushWait = useCallback(() => {
    if (liveStopTimerRef.current !== null) {
      clearTimeout(liveStopTimerRef.current);
      liveStopTimerRef.current = null;
    }
    const resolve = liveStopFlushResolveRef.current;
    liveStopFlushResolveRef.current = null;
    if (resolve) resolve();
  }, []);

  const closeLiveSession = useCallback(() => {
    liveActiveRef.current = false;
    const session = liveSessionRef.current;
    liveSessionRef.current = null;
    if (session) {
      try {
        session.close();
      } catch {
        // Ignore close errors
      }
    }
  }, []);

  const disconnectProcessor = useCallback(() => {
    if (workletNodeRef.current) {
      const worklet = workletNodeRef.current;
      workletNodeRef.current = null;
      worklet.port.onmessage = null;
      try {
        worklet.port.postMessage({ type: 'stop' });
      } catch {
        // Ignore postMessage errors if context already closed
      }
      try {
        worklet.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    if (processorRef.current) {
      const proc = processorRef.current;
      processorRef.current = null;
      proc.onaudioprocess = null;
      try {
        proc.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    if (silentGainRef.current) {
      const gain = silentGainRef.current;
      silentGainRef.current = null;
      try {
        gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }, []);

  const cleanupAudio = useCallback(() => {
    disconnectProcessor();
    audioOutputNodeRef.current = null;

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
  }, [disconnectProcessor]);

  const finishLiveSession = useCallback(
    (reason: 'stop' | 'cancel' | 'drop' | 'goaway') => {
      clearStopFlushWait();
      stoppingLiveRef.current = false;
      closeLiveSession();

      const currentState = liveStateRef.current;
      const hadText = liveReceivedTextRef.current;
      const hadEdit = liveUserEditedRef.current;
      const startedEmpty = liveStartedFromEmptyRef.current;
      const elapsed = sessionStartedAtRef.current
        ? Math.floor((Date.now() - sessionStartedAtRef.current) / 1000)
        : 0;

      liveStateRef.current = null;
      liveReceivedTextRef.current = false;
      liveUserEditedRef.current = false;

      cleanupAudio();
      setElapsedSec(0);
      setTrackedStatus('idle');

      if (!currentState) return;

      if (reason === 'cancel') {
        const frozen = freezeOnCancel(currentState);
        if (frozen.draft !== currentState.draft) {
          onLiveDraftChangeRef.current?.(frozen.draft);
        }
        pushVoiceStep({
          id: 'live_session_end',
          kind: 'done',
          label: 'Live dictation cancelled',
          status: 'done',
          startedAtMs: Date.now(),
          durationMs: 1,
        });
        setVoiceStepStatus('done');
        return;
      }

      const flushed = flushOnStop(currentState);
      if (flushed.draft !== currentState.draft) {
        onLiveDraftChangeRef.current?.(flushed.draft);
      }

      if (reason === 'drop') {
        const msg = hadText
          ? 'Live voice paused — everything written so far is kept in the box. Tap Talk to continue.'
          : 'Live voice connection ended unexpectedly. Tap Talk to try again.';
        setErrorMessage(msg);
        pushVoiceStep({
          id: 'live_session_end',
          kind: 'error',
          label: 'Live voice connection dropped',
          detail: msg,
          status: 'failed',
          startedAtMs: Date.now(),
        });
        setVoiceStepErrorSummary(msg);
        setVoiceStepStatus('error');
        return;
      }

      if (reason === 'goaway') {
        const msg = 'Live session wrapped up cleanly — tap Talk to keep dictating.';
        setFallbackNotice(msg);
        pushVoiceStep({
          id: 'live_session_end',
          kind: 'retry',
          label: 'Live session limit reached',
          detail: msg,
          status: 'retrying',
          startedAtMs: Date.now(),
        });
        setVoiceStepStatus('done');
        return;
      }

      if (!hadText && !hadEdit && elapsed >= 1) {
        const msg = getLowSpeechHint(languageHintRef.current);
        setErrorMessage(msg);
        pushVoiceStep({
          id: 'live_session_end',
          kind: 'retry',
          label: 'No clear speech heard',
          detail: msg,
          status: 'retrying',
          startedAtMs: Date.now(),
        });
        setVoiceStepErrorSummary(msg);
        setVoiceStepStatus('error');
        return;
      }

      pushVoiceStep({
        id: 'live_session_end',
        kind: 'done',
        label: hadText
          ? `Live dictation finished (${elapsed}s)`
          : 'Live dictation stopped',
        status: 'done',
        startedAtMs: Date.now(),
        durationMs: Math.max(1, elapsed * 1000),
      });
      setVoiceStepStatus('done');

      if (flushed.draft.trim()) {
        onLiveCompleteRef.current?.(flushed.draft, startedEmpty);
      }
    },
    [cleanupAudio, clearStopFlushWait, closeLiveSession, pushVoiceStep, setTrackedStatus]
  );

  const transcribeClip = useCallback(
    async (blob: Blob, mime: string) => {
      setErrorMessage(null);
      setVoiceStepErrorSummary(null);
      if (voiceRunStartRef.current <= 0) {
        resetVoiceRun('running');
      } else {
        setVoiceStepStatus('running');
      }
      setTrackedStatus('transcribing');
      const encodeStart = Date.now();
      const approxKb = Math.max(1, Math.round(blob.size / 1024));
      pushVoiceStep({
        id: 'encode_clip',
        kind: 'prepare',
        label: `Preparing voice clip (${approxKb} KB)`,
        detail: mime,
        status: 'running',
        startedAtMs: encodeStart,
      });
      try {
        const audioBase64 = await blobToBase64(blob);
        pushVoiceStep({
          id: 'encode_clip',
          kind: 'prepare',
          label: `Voice clip encoded (${approxKb} KB)`,
          detail: mime,
          status: 'done',
          startedAtMs: encodeStart,
          durationMs: Math.max(1, Date.now() - encodeStart),
        });
        const token = await getAuthTokenRef.current();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch('/api/mistake-coach/transcribe', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            stream: true,
            audioBase64,
            mimeType: mime,
            languageHint: languageHintRef.current,
            farField: distanceModeRef.current !== 'normal',
          }),
        });

        const outcome = await consumeCoachResponse<{
          text?: string;
          modelUsed?: string;
          error?: string;
        }>(res, {
          onStep: (_step, batchSteps) => {
            mergeVoiceSteps(batchSteps);
          },
          onHeartbeat: () => {
            if (voiceRunStartRef.current > 0) {
              setVoiceStepElapsedMs(Math.max(0, Date.now() - voiceRunStartRef.current));
            }
          },
        });
        mergeVoiceSteps(outcome.steps);
        if (outcome.data?.modelUsed) {
          setVoiceStepModelUsed(outcome.data.modelUsed);
        }

        if (!outcome.ok) {
          const msg =
            outcome.error ||
            outcome.data?.error ||
            'Could not turn your voice into text right now. Tap Retry to send it again.';
          lastFailedClipRef.current = { blob, mime };
          setCanRetry(true);
          setErrorMessage(msg);
          setVoiceStepErrorSummary(msg);
          if (!outcome.steps.some((s) => s.status === 'failed' || s.kind === 'error')) {
            pushVoiceStep({
              id: 'transcribe_client_err',
              kind: 'error',
              label: `Transcription failed (HTTP ${outcome.status})`,
              detail: msg,
              status: 'failed',
              startedAtMs: Date.now(),
              errorCode: outcome.status,
            });
          }
          setVoiceStepStatus('error');
          return;
        }

        const transcript = (outcome.data?.text ?? '').trim();
        lastFailedClipRef.current = null;
        setCanRetry(false);
        if (!transcript) {
          const hint = getLowSpeechHint(languageHintRef.current);
          setErrorMessage(hint);
          setVoiceStepErrorSummary(hint);
          setVoiceStepStatus('error');
        } else {
          setVoiceStepStatus('done');
          onTranscriptRef.current(transcript);
        }
      } catch (err) {
        const msg =
          'Could not connect for voice dictation. Tap Retry to send your clip again.';
        const detail = err instanceof Error && err.message ? err.message : msg;
        lastFailedClipRef.current = { blob, mime };
        setCanRetry(true);
        setErrorMessage(msg);
        setVoiceStepErrorSummary(msg);
        pushVoiceStep({
          id: 'transcribe_network_err',
          kind: 'error',
          label: 'Connection failed while transcribing clip',
          detail,
          status: 'failed',
          startedAtMs: Date.now(),
        });
        setVoiceStepStatus('error');
      } finally {
        if (voiceRunStartRef.current > 0) {
          setVoiceStepElapsedMs(Math.max(0, Date.now() - voiceRunStartRef.current));
        }
        setTrackedStatus('idle');
      }
    },
    [mergeVoiceSteps, pushVoiceStep, resetVoiceRun, setTrackedStatus]
  );

  const startClipRecorder = useCallback(
    (recordStream: MediaStream, seq: number, fallbackReason?: string) => {
      if (seq !== sessionSeqRef.current || cancelFlagRef.current) {
        cleanupAudio();
        setTrackedStatus('idle');
        return;
      }

      if (typeof MediaRecorder === 'undefined') {
        cleanupAudio();
        setTrackedStatus('idle');
        setErrorMessage('Voice dictation is not supported in this browser. Try Chrome or Edge.');
        return;
      }

      setTrackedMode('clip');
      if (fallbackReason) {
        setFallbackNotice(fallbackReason);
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
          pushVoiceStep({
            id: 'clip_record',
            kind: wasCancelled ? 'done' : 'retry',
            label: wasCancelled ? 'Recording cancelled' : 'Clip was too short to transcribe',
            status: wasCancelled ? 'done' : 'retrying',
            startedAtMs: Date.now(),
            durationMs: 1,
          });
          setVoiceStepStatus(wasCancelled ? 'done' : 'error');
          if (!wasCancelled) {
            setVoiceStepErrorSummary('Clip was too short to transcribe. Try holding longer while speaking.');
          }
          setTrackedStatus('idle');
          return;
        }

        pushVoiceStep({
          id: 'clip_record',
          kind: 'prepare',
          label: `Clip recorded (${Math.max(1, Math.round(blob.size / 1024))} KB)`,
          detail: mime,
          status: 'done',
          startedAtMs: sessionStartedAtRef.current || Date.now(),
          durationMs: Math.max(1, Date.now() - (sessionStartedAtRef.current || Date.now())),
        });

        void transcribeClip(blob, mime);
      };

      recorder.start(250);
      sessionStartedAtRef.current = Date.now();
      setElapsedSec(0);
      setTrackedStatus('recording');
      pushVoiceStep({
        id: 'clip_record',
        kind: 'model',
        label: 'Recording audio clip (fallback mode)',
        detail: fallbackReason || 'Tap Stop & Write when finished',
        status: 'running',
        startedAtMs: Date.now(),
      });

      if (timerRef.current !== null) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - sessionStartedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_RECORDING_SECONDS && recorderRef.current?.state === 'recording') {
          try {
            recorderRef.current.stop();
          } catch {
            cleanupAudio();
            setTrackedStatus('idle');
          }
        }
      }, 500);
    },
    [cleanupAudio, pushVoiceStep, setTrackedMode, setTrackedStatus, transcribeClip]
  );

  useEffect(() => {
    return () => {
      sessionSeqRef.current += 1;
      cancelFlagRef.current = true;
      tokenAbortRef.current?.abort();
      clearStopFlushWait();
      closeLiveSession();
      liveStateRef.current = null;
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
  }, [cleanupAudio, clearStopFlushWait, closeLiveSession]);

  /**
   * Must be called from the textarea's onChange on every user edit while live
   * dictation is active. Guarantees edits and deletions ALWAYS win.
   */
  const notifyUserEdit = useCallback(
    (nextDraft: string, selectionStart?: number, selectionEnd?: number) => {
      const state = liveStateRef.current;
      if (!state) return;
      if (nextDraft === state.draft) return;
      liveUserEditedRef.current = true;
      liveStateRef.current = applyUserEditToLiveDictation(
        state,
        nextDraft,
        selectionStart,
        selectionEnd
      );
    },
    []
  );

  const stop = useCallback(() => {
    if (statusRef.current === 'connecting') {
      sessionSeqRef.current += 1;
      cancelFlagRef.current = true;
      tokenAbortRef.current?.abort();
      closeLiveSession();
      liveStateRef.current = null;
      cleanupAudio();
      setElapsedSec(0);
      setTrackedStatus('idle');
      return;
    }

    if (modeRef.current === 'live' && liveActiveRef.current) {
      if (stoppingLiveRef.current) return;
      stoppingLiveRef.current = true;
      cancelFlagRef.current = false;

      // Stop streaming new mic frames while keeping the socket briefly open for final flush.
      disconnectProcessor();
      const session = liveSessionRef.current;
      try {
        session?.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // Ignore flush signal errors
      }

      const waitForFlush = new Promise<void>((resolve) => {
        liveStopFlushResolveRef.current = resolve;
        liveStopTimerRef.current = setTimeout(() => {
          liveStopTimerRef.current = null;
          if (liveStopFlushResolveRef.current === resolve) {
            liveStopFlushResolveRef.current = null;
            resolve();
          }
        }, LIVE_STOP_FLUSH_MS);
      });

      void waitForFlush.then(() => {
        if (liveSessionRef.current === session || liveStateRef.current) {
          finishLiveSession('stop');
        }
      });
      return;
    }

    if (recorderRef.current && recorderRef.current.state === 'recording') {
      cancelFlagRef.current = false;
      try {
        recorderRef.current.stop();
      } catch {
        cleanupAudio();
        setTrackedStatus('idle');
      }
    }
  }, [cleanupAudio, closeLiveSession, disconnectProcessor, finishLiveSession, setTrackedStatus]);

  const cancel = useCallback(() => {
    sessionSeqRef.current += 1;
    cancelFlagRef.current = true;
    tokenAbortRef.current?.abort();
    lastFailedClipRef.current = null;
    setCanRetry(false);
    setFallbackNotice(null);

    if (modeRef.current === 'live' && (liveSessionRef.current || liveStateRef.current)) {
      finishLiveSession('cancel');
      return;
    }

    if (recorderRef.current && recorderRef.current.state === 'recording') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    cleanupAudio();
    setElapsedSec(0);
    setTrackedStatus('idle');
  }, [cleanupAudio, finishLiveSession, setTrackedStatus]);

  const retry = useCallback(async () => {
    if (statusRef.current !== 'idle') return;
    const saved = lastFailedClipRef.current;
    if (!saved) return;
    await transcribeClip(saved.blob, saved.mime);
  }, [transcribeClip]);

  const start = useCallback(async () => {
    if (statusRef.current !== 'idle') return;
    setErrorMessage(null);
    setFallbackNotice(null);
    lastFailedClipRef.current = null;
    setCanRetry(false);
    cancelFlagRef.current = false;
    stoppingLiveRef.current = false;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setErrorMessage('Voice dictation is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    const seq = ++sessionSeqRef.current;
    const spec =
      MIC_DISTANCE_OPTIONS.find((opt) => opt.id === distanceModeRef.current) ??
      MIC_DISTANCE_OPTIONS[1];

    setTrackedStatus('connecting');
    setTrackedMode('live');
    resetVoiceRun('running');

    const micStart = Date.now();
    pushVoiceStep({
      id: 'mic_access',
      kind: 'prepare',
      label: `Requesting microphone (${spec.label} mode)`,
      status: 'running',
      startedAtMs: micStart,
    });

    let rawStream: MediaStream;
    try {
      rawStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: spec.noiseSuppression,
          autoGainControl: true,
        },
      });
      pushVoiceStep({
        id: 'mic_access',
        kind: 'prepare',
        label: `Microphone ready (${spec.label} mode)`,
        status: 'done',
        startedAtMs: micStart,
        durationMs: Math.max(1, Date.now() - micStart),
      });
    } catch (err) {
      if (seq !== sessionSeqRef.current) return;
      cleanupAudio();
      setTrackedStatus('idle');
      const name = err instanceof Error ? err.name : '';
      let msg = 'Could not start the microphone. Please check your device settings.';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        msg = 'Microphone permission is blocked. Allow mic access in your browser and try again.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        msg = 'No microphone was found on this device.';
      }
      setErrorMessage(msg);
      setVoiceStepErrorSummary(msg);
      pushVoiceStep({
        id: 'mic_access',
        kind: 'error',
        label: `Microphone failed (${name || 'blocked'})`,
        detail: msg,
        status: 'failed',
        startedAtMs: micStart,
        durationMs: Math.max(1, Date.now() - micStart),
      });
      setVoiceStepStatus('error');
      return;
    }

    if (seq !== sessionSeqRef.current || cancelFlagRef.current) {
      rawStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore stop errors
        }
      });
      return;
    }

    mediaStreamRef.current = rawStream;

    // Route mic through far-field Web Audio pipeline (high-pass + vocal presence + compressor + limiter)
    // so both Live streaming and clip fallback share clean, anti-clipping audio.
    let recordStream: MediaStream = rawStream;
    let audioCtx: AudioContext | null = null;
    let tapNode: AudioNode | null = null;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (AudioCtxCtor) {
      try {
        const ctx = new AudioCtxCtor();
        audioCtx = ctx;
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }

        const source = ctx.createMediaStreamSource(rawStream);

        const highPass = ctx.createBiquadFilter();
        highPass.type = 'highpass';
        highPass.frequency.value = spec.id === 'very_far' ? 115 : spec.id === 'far' ? 95 : 80;
        highPass.Q.value = 0.7;

        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 2500;
        presence.gain.value = spec.id === 'normal' ? 0 : spec.id === 'far' ? 2.5 : 4;
        presence.Q.value = 1.0;

        const gainNode = ctx.createGain();
        gainNode.gain.value = spec.gain;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = spec.id === 'very_far' ? -34 : spec.id === 'far' ? -28 : -22;
        compressor.knee.value = 28;
        compressor.ratio.value = spec.id === 'very_far' ? 8 : spec.id === 'far' ? 6 : 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.2;

        const makeupGain = ctx.createGain();
        makeupGain.gain.value = spec.makeupGain;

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

        tapNode = limiter;
        audioOutputNodeRef.current = limiter;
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
        audioCtx = null;
        tapNode = null;
        recordStream = rawStream;
      }
    }

    if (seq !== sessionSeqRef.current || cancelFlagRef.current) {
      cleanupAudio();
      setTrackedStatus('idle');
      return;
    }

    // Attempt live streaming transcription via ephemeral token (Vercel-safe, no real key on client).
    const supportsAudioWorklet =
      audioCtx !== null &&
      typeof AudioWorkletNode !== 'undefined' &&
      Boolean(audioCtx.audioWorklet && typeof audioCtx.audioWorklet.addModule === 'function');
    const supportsScriptProcessor =
      audioCtx !== null && typeof audioCtx.createScriptProcessor === 'function';

    if (
      !onLiveDraftChangeRef.current ||
      audioCtx === null ||
      tapNode === null ||
      (!supportsAudioWorklet && !supportsScriptProcessor)
    ) {
      startClipRecorder(
        recordStream,
        seq,
        'Using clip mode in this browser — tap Stop & Write when finished.'
      );
      return;
    }

    const liveAudioCtx = audioCtx;
    const liveTapNode = tapNode;
    const liveConnectStart = Date.now();

    try {
      const tokenController = new AbortController();
      tokenAbortRef.current = tokenController;
      const tokenTimeout = window.setTimeout(() => tokenController.abort(), LIVE_TOKEN_TIMEOUT_MS);

      let tokenData: LiveTokenResponse;
      try {
        const authToken = await getAuthTokenRef.current();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers.Authorization = `Bearer ${authToken}`;

        const res = await fetch('/api/mistake-coach/live-token', {
          method: 'POST',
          headers,
          signal: tokenController.signal,
          body: JSON.stringify({ stream: true, languageHint: languageHintRef.current }),
        });

        const tokenOutcome = await consumeCoachResponse<LiveTokenResponse>(res, {
          onStep: (_step, batchSteps) => {
            mergeVoiceSteps(batchSteps);
          },
          onHeartbeat: () => {
            if (voiceRunStartRef.current > 0) {
              setVoiceStepElapsedMs(Math.max(0, Date.now() - voiceRunStartRef.current));
            }
          },
        });
        mergeVoiceSteps(tokenOutcome.steps);

        tokenData = tokenOutcome.data ?? {};
        if (!tokenOutcome.ok || !tokenData.token) {
          const tokenErrMsg =
            tokenOutcome.error || tokenData.error || `Live token HTTP ${tokenOutcome.status}`;
          if (!tokenOutcome.steps.some((s) => s.status === 'failed' || s.kind === 'error')) {
            pushVoiceStep({
              id: 'live_token_failed',
              kind: 'error',
              label: `Live voice token failed (HTTP ${tokenOutcome.status})`,
              detail: tokenErrMsg,
              status: 'failed',
              startedAtMs: Date.now(),
              errorCode: tokenOutcome.status,
            });
          }
          throw new Error(tokenErrMsg);
        }
        if (tokenData.model) setVoiceStepModelUsed(tokenData.model);
      } finally {
        window.clearTimeout(tokenTimeout);
        if (tokenAbortRef.current === tokenController) tokenAbortRef.current = null;
      }

      if (seq !== sessionSeqRef.current || cancelFlagRef.current) {
        cleanupAudio();
        setTrackedStatus('idle');
        return;
      }

      pushVoiceStep({
        id: 'live_connect',
        kind: 'model',
        label: 'Opening live voice stream',
        detail: tokenData.model || 'gemini-3.5-transcribe-live',
        status: 'running',
        startedAtMs: liveConnectStart,
      });

      const { GoogleGenAI, Modality } = await import('@google/genai');
      const liveAi = new GoogleGenAI({
        apiKey: tokenData.token,
        httpOptions: { apiVersion: tokenData.apiVersion || 'v1alpha' },
      });

      const model = tokenData.model || 'gemini-3.5-transcribe-live';
      const languageCodes = Array.isArray(tokenData.languageCodes) ? tokenData.languageCodes : [];

      // Initialize live reconciliation buffer strictly from the user's current draft & caret
      // BEFORE opening the WebSocket so early packets are never dropped.
      const initial = getInitialDraftRef.current?.() ?? { text: '' };
      liveStateRef.current = createLiveDictationState(initial.text, initial.selectionStart);
      liveStartedFromEmptyRef.current = initial.text.trim().length === 0;
      liveReceivedTextRef.current = false;
      liveUserEditedRef.current = false;

      let opened = false;
      let connectAttemptFailed = false;
      let closedBeforeReady = false;
      let goAwayBeforeReady = false;
      const connectPromise = liveAi.live.connect({
        model,
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes,
          },
        },
        callbacks: {
          onopen: () => {
            opened = true;
          },
          onmessage: (message) => {
            if (seq !== sessionSeqRef.current || connectAttemptFailed) return;
            if (message.goAway) {
              if (liveActiveRef.current) {
                finishLiveSession('goaway');
              } else {
                goAwayBeforeReady = true;
              }
              return;
            }

            const content = message.serverContent;
            if (!content) return;

            const current = liveStateRef.current;
            if (!current) return;

            const caret = getSelectionRef.current?.();
            const interimText = content.interimInputTranscription?.text;
            const inputTx = content.inputTranscription;

            if (typeof interimText === 'string' && interimText.trim()) {
              const prevDraft = current.draft;
              const applied = applyInterimTranscript(
                current,
                interimText,
                caret?.start,
                caret?.end
              );
              liveStateRef.current = applied.state;
              if (applied.state.draft !== prevDraft) {
                liveReceivedTextRef.current = true;
                onLiveDraftChangeRef.current?.(
                  applied.state.draft,
                  applied.selectionStart,
                  applied.selectionEnd
                );
              }
            }

            if (inputTx && typeof inputTx.text === 'string') {
              const latest = liveStateRef.current;
              if (!latest) return;
              const prevDraft = latest.draft;
              const latestCaret = getSelectionRef.current?.();

              if (inputTx.finished === false) {
                const applied = applyInterimTranscript(
                  latest,
                  inputTx.text,
                  latestCaret?.start,
                  latestCaret?.end
                );
                liveStateRef.current = applied.state;
                if (applied.state.draft !== prevDraft) {
                  liveReceivedTextRef.current = true;
                  onLiveDraftChangeRef.current?.(
                    applied.state.draft,
                    applied.selectionStart,
                    applied.selectionEnd
                  );
                }
              } else {
                const applied = applyFinalTranscript(
                  latest,
                  inputTx.text,
                  latestCaret?.start,
                  latestCaret?.end
                );
                liveStateRef.current = applied.state;
                if (applied.state.draft !== prevDraft) {
                  liveReceivedTextRef.current = true;
                  onLiveDraftChangeRef.current?.(
                    applied.state.draft,
                    applied.selectionStart,
                    applied.selectionEnd
                  );
                }
                if (stoppingLiveRef.current && liveStopFlushResolveRef.current) {
                  clearStopFlushWait();
                }
              }
            }
          },
          onerror: () => {
            if (seq !== sessionSeqRef.current || connectAttemptFailed) return;
            if (liveActiveRef.current && !stoppingLiveRef.current) {
              finishLiveSession('drop');
            } else if (!liveActiveRef.current) {
              closedBeforeReady = true;
            }
          },
          onclose: () => {
            if (seq !== sessionSeqRef.current || connectAttemptFailed) return;
            if (stoppingLiveRef.current) {
              clearStopFlushWait();
              return;
            }
            if (liveActiveRef.current) {
              finishLiveSession('drop');
            } else {
              closedBeforeReady = true;
            }
          },
        },
      });

      connectPromise.then(
        (lateSession) => {
          if (connectAttemptFailed || seq !== sessionSeqRef.current || cancelFlagRef.current) {
            try {
              lateSession.close();
            } catch {
              // Ignore close errors
            }
          }
        },
        () => {
          // Rejection handled by withTimeout below
        }
      );

      let session;
      try {
        session = await withTimeout(
          connectPromise,
          LIVE_CONNECT_TIMEOUT_MS,
          'Live voice connection timed out.'
        );
      } catch (connectErr) {
        connectAttemptFailed = true;
        throw connectErr;
      }

      if (seq !== sessionSeqRef.current || cancelFlagRef.current) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        liveStateRef.current = null;
        cleanupAudio();
        setTrackedStatus('idle');
        return;
      }

      if (closedBeforeReady || goAwayBeforeReady) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        throw new Error('Live voice session closed before startup finished.');
      }

      if (!opened) {
        // SDK resolves on open in normal cases; guard just in case
        opened = true;
      }

      liveSessionRef.current = session as unknown as LiveSessionHandle;
      liveActiveRef.current = true;

      // Tap processed far-field audio node into a silent 16kHz PCM stream.
      // Prefer off-main-thread AudioWorklet; fall back to ScriptProcessor only if unavailable.
      const silentGain = liveAudioCtx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      const sampleRate = liveAudioCtx.sampleRate;
      const pushPcmFrame = (input: Float32Array) => {
        if (!liveActiveRef.current || stoppingLiveRef.current) return;
        const activeSession = liveSessionRef.current;
        if (!activeSession) return;
        const pcmBytes = downsampleToPcm16(input, sampleRate, LIVE_PCM_SAMPLE_RATE);
        if (pcmBytes.length === 0) return;
        try {
          activeSession.sendRealtimeInput({
            audio: {
              data: uint8ToBase64(pcmBytes),
              mimeType: `audio/pcm;rate=${LIVE_PCM_SAMPLE_RATE}`,
            },
          });
        } catch {
          // Handled by onclose/onerror
        }
      };

      let workletAttached = false;
      if (supportsAudioWorklet) {
        try {
          await liveAudioCtx.audioWorklet.addModule(PCM_WORKLET_MODULE_URL);
          if (seq !== sessionSeqRef.current || cancelFlagRef.current || closedBeforeReady || goAwayBeforeReady) {
            throw new Error('Live voice session stopped while initializing audio worklet.');
          }
          const workletNode = new AudioWorkletNode(liveAudioCtx, PCM_WORKLET_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });
          workletNodeRef.current = workletNode;
          workletNode.port.onmessage = (event) => {
            if (event.data instanceof ArrayBuffer) {
              pushPcmFrame(new Float32Array(event.data));
            }
          };
          liveTapNode.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(liveAudioCtx.destination);
          workletAttached = true;
        } catch {
          if (seq !== sessionSeqRef.current || cancelFlagRef.current || closedBeforeReady || goAwayBeforeReady) {
            throw new Error('Live voice session stopped before recording started.');
          }
          if (workletNodeRef.current) {
            try {
              workletNodeRef.current.disconnect();
            } catch {
              // Ignore disconnect errors
            }
            workletNodeRef.current = null;
          }
        }
      }

      if (!workletAttached) {
        if (!supportsScriptProcessor) {
          throw new Error('No supported audio capture node available in this browser.');
        }
        const processor = liveAudioCtx.createScriptProcessor(SCRIPT_PROCESSOR_BUFFER, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (event) => {
          pushPcmFrame(event.inputBuffer.getChannelData(0));
        };
        liveTapNode.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(liveAudioCtx.destination);
      }

      sessionStartedAtRef.current = Date.now();
      setElapsedSec(0);
      setTrackedMode('live');
      setTrackedStatus('recording');
      pushVoiceStep({
        id: 'live_connect',
        kind: 'model',
        label: 'Live voice connected · Listening',
        detail: `${model} · ${spec.label} mic`,
        status: 'done',
        startedAtMs: liveConnectStart,
        durationMs: Math.max(1, Date.now() - liveConnectStart),
        modelLabel: model,
      });

      if (timerRef.current !== null) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - sessionStartedAtRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_RECORDING_SECONDS && liveActiveRef.current) {
          stop();
        }
      }, 500);
    } catch (liveErr) {
      if (seq !== sessionSeqRef.current || cancelFlagRef.current) {
        cleanupAudio();
        setTrackedStatus('idle');
        return;
      }
      const liveReason =
        liveErr instanceof Error && liveErr.message
          ? liveErr.message
          : 'Live voice stream could not connect.';
      pushVoiceStep({
        id: 'live_connect',
        kind: 'error',
        label: 'Live voice unavailable — switched to clip recording',
        detail: liveReason,
        status: 'failed',
        startedAtMs: liveConnectStart,
        durationMs: Math.max(1, Date.now() - liveConnectStart),
      });
      // Cleanly fall back to clip mode using the already-acquired microphone stream!
      closeLiveSession();
      liveStateRef.current = null;
      startClipRecorder(
        recordStream,
        seq,
        `Live streaming unavailable (${liveReason}) — recording a clip instead.`
      );
    }
  }, [
    cleanupAudio,
    clearStopFlushWait,
    closeLiveSession,
    finishLiveSession,
    mergeVoiceSteps,
    pushVoiceStep,
    resetVoiceRun,
    setTrackedMode,
    setTrackedStatus,
    startClipRecorder,
    stop,
  ]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setFallbackNotice(null);
    lastFailedClipRef.current = null;
    setCanRetry(false);
    setVoiceStepErrorSummary(null);
    if (statusRef.current === 'idle') {
      resetVoiceRun('idle');
    }
  }, [resetVoiceRun]);

  return {
    status,
    mode,
    levelPct,
    elapsedSec,
    errorMessage,
    fallbackNotice,
    canRetry,
    voiceSteps,
    voiceStepStatus,
    voiceStepStartedAtMs,
    voiceStepElapsedMs,
    voiceStepModelUsed,
    voiceStepErrorSummary,
    start,
    stop,
    cancel,
    retry,
    clearError,
    notifyUserEdit,
  };
}
