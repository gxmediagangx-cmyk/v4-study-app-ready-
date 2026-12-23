'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BookMarked,
  Calendar,
  Check,
  Cloud,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  COACH_MEMORY_LIMITS,
  getExamCountdownLabel,
  type CoachMemory,
} from '@/lib/coach-memory';

interface CoachMemoryPanelProps {
  memory: CoachMemory;
  todayDateKey: string;
  cloudSyncEnabled?: boolean;
  onChangeMemory: (next: CoachMemory) => void;
  onClose: () => void;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function CoachMemoryPanel({
  memory,
  todayDateKey,
  cloudSyncEnabled = false,
  onChangeMemory,
  onClose,
}: CoachMemoryPanelProps) {
  const [examSubject, setExamSubject] = useState('');
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState(todayDateKey);
  const [examError, setExamError] = useState<string | null>(null);

  const [toughDraft, setToughDraft] = useState('');
  const [toughError, setToughError] = useState<string | null>(null);

  const [ruleDraft, setRuleDraft] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const [promiseDraft, setPromiseDraft] = useState('');
  const [promiseDate, setPromiseDate] = useState('');
  const [promiseError, setPromiseError] = useState<string | null>(null);

  // Keep Personal Note draft locally and save on blur or after a short pause to avoid write spam.
  const [notesDraft, setNotesDraft] = useState(memory.notes);
  const [syncedNotesProp, setSyncedNotesProp] = useState(memory.notes);
  const noteDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestMemoryRef = useRef(memory);
  const onChangeMemoryRef = useRef(onChangeMemory);
  const dirtyNotesRef = useRef<string | null>(null);

  if (memory.notes !== syncedNotesProp) {
    setSyncedNotesProp(memory.notes);
    if (dirtyNotesRef.current === null) {
      setNotesDraft(memory.notes);
    }
  }

  useEffect(() => {
    latestMemoryRef.current = memory;
  }, [memory]);

  useEffect(() => {
    onChangeMemoryRef.current = onChangeMemory;
  }, [onChangeMemory]);

  const flushNotesSave = () => {
    if (noteDebounceRef.current) {
      clearTimeout(noteDebounceRef.current);
      noteDebounceRef.current = null;
    }
    const pending = dirtyNotesRef.current;
    if (pending === null) return;
    dirtyNotesRef.current = null;
    const trimmed = pending.slice(0, COACH_MEMORY_LIMITS.MAX_NOTES_LEN);
    if (trimmed !== latestMemoryRef.current.notes) {
      onChangeMemoryRef.current({
        ...latestMemoryRef.current,
        notes: trimmed,
        updatedAtMs: Date.now(),
      });
    }
  };

  useEffect(() => {
    return () => {
      flushNotesSave();
    };
  }, []);

  const handleNotesChange = (value: string) => {
    const capped = value.slice(0, COACH_MEMORY_LIMITS.MAX_NOTES_LEN);
    setNotesDraft(capped);
    dirtyNotesRef.current = capped;
    if (noteDebounceRef.current) {
      clearTimeout(noteDebounceRef.current);
    }
    noteDebounceRef.current = setTimeout(() => {
      flushNotesSave();
    }, 800);
  };

  const addExam = () => {
    const title = examTitle.trim();
    const subject = examSubject.trim() || 'General';
    if (memory.examDates.length >= COACH_MEMORY_LIMITS.MAX_EXAMS) {
      setExamError(`You can save up to ${COACH_MEMORY_LIMITS.MAX_EXAMS} exams. Remove an old one first.`);
      return;
    }
    if (!title) {
      setExamError('Enter an exam or quiz name first.');
      return;
    }
    if (!DATE_KEY_RE.test(examDate)) {
      setExamError('Pick a valid exam date.');
      return;
    }
    setExamError(null);
    onChangeMemory({
      ...memory,
      examDates: [
        ...memory.examDates,
        { id: makeId('exam'), subject, title, dateKey: examDate },
      ].sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
      updatedAtMs: Date.now(),
    });
    setExamTitle('');
    setExamSubject('');
  };

  const addToughSubject = () => {
    const clean = toughDraft.trim();
    if (!clean) {
      setToughError('Type a subject name first.');
      return;
    }
    if (memory.toughSubjects.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setToughError(`"${clean}" is already in your list.`);
      return;
    }
    if (memory.toughSubjects.length >= COACH_MEMORY_LIMITS.MAX_TOUGH_SUBJECTS) {
      setToughError(`Maximum ${COACH_MEMORY_LIMITS.MAX_TOUGH_SUBJECTS} subjects reached.`);
      return;
    }
    setToughError(null);
    onChangeMemory({
      ...memory,
      toughSubjects: [...memory.toughSubjects, clean],
      updatedAtMs: Date.now(),
    });
    setToughDraft('');
  };

  const addRule = () => {
    const clean = ruleDraft.trim();
    if (!clean) {
      setRuleError('Write a short rule that helped you focus.');
      return;
    }
    if (memory.rulesThatWorked.length >= COACH_MEMORY_LIMITS.MAX_RULES) {
      setRuleError(`Maximum ${COACH_MEMORY_LIMITS.MAX_RULES} rules reached. Remove an old one first.`);
      return;
    }
    setRuleError(null);
    onChangeMemory({
      ...memory,
      rulesThatWorked: [
        ...memory.rulesThatWorked,
        { id: makeId('rule'), text: clean, createdAtMs: Date.now() },
      ],
      updatedAtMs: Date.now(),
    });
    setRuleDraft('');
  };

  const addPromise = () => {
    const clean = promiseDraft.trim();
    if (!clean) {
      setPromiseError('Write a promise to yourself first.');
      return;
    }
    if (memory.activePromises.length >= COACH_MEMORY_LIMITS.MAX_PROMISES) {
      setPromiseError(`Maximum ${COACH_MEMORY_LIMITS.MAX_PROMISES} promises reached. Remove a done one first.`);
      return;
    }
    setPromiseError(null);
    onChangeMemory({
      ...memory,
      activePromises: [
        ...memory.activePromises,
        {
          id: makeId('prom'),
          text: clean,
          ...(promiseDate && DATE_KEY_RE.test(promiseDate) ? { targetDateKey: promiseDate } : {}),
          done: false,
          createdAtMs: Date.now(),
        },
      ],
      updatedAtMs: Date.now(),
    });
    setPromiseDraft('');
    setPromiseDate('');
  };

  return (
    <div className="border-b border-slate-200 dark:border-[#1E243B] bg-slate-50/90 dark:bg-[#090D18] p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <BookMarked className="w-4 h-4 text-violet-500" aria-hidden="true" />
            <span>Coach Memory</span>
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
              <Cloud className="w-3 h-3" aria-hidden="true" />
              <span>{cloudSyncEnabled ? 'Synced to your account' : 'Saved on this device'}</span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Used in both Plan &amp; Summary and Chat &amp; Voice so you don&apos;t have to repeat yourself.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            flushNotesSave();
            onClose();
          }}
          aria-label="Close memory panel"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#171E34] transition-colors"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
        {/* Exam dates */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <Calendar className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              <span>Upcoming Exams</span>
            </div>
            <span className="text-[10px] tabular-nums text-slate-400">
              {memory.examDates.length}/{COACH_MEMORY_LIMITS.MAX_EXAMS}
            </span>
          </div>
          <div className="grid grid-cols-[1fr_1fr] gap-1.5">
            <input
              type="text"
              value={examSubject}
              onChange={(e) => {
                setExamSubject(e.target.value);
                if (examError) setExamError(null);
              }}
              placeholder="Subject (e.g. Physics)"
              dir="auto"
              className="rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            <input
              type="date"
              value={examDate}
              onChange={(e) => {
                setExamDate(e.target.value);
                if (examError) setExamError(null);
              }}
              className="rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={examTitle}
              onChange={(e) => {
                setExamTitle(e.target.value);
                if (examError) setExamError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && addExam()}
              placeholder="Exam name (e.g. Chapter 3 Quiz)"
              dir="auto"
              className="flex-1 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            <button
              type="button"
              onClick={addExam}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
          {examError && (
            <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400">
              {examError}
            </p>
          )}
          {memory.examDates.length > 0 && (
            <ul className="space-y-1 pt-1">
              {memory.examDates.map((exam) => {
                const countdown = getExamCountdownLabel(exam.dateKey, todayDateKey);
                const countdownTone =
                  countdown?.urgency === 'today'
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : countdown?.urgency === 'soon'
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400';
                return (
                  <li
                    key={exam.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#111729] px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="truncate text-slate-700 dark:text-slate-200" dir="auto">
                        <span className="font-semibold">{exam.subject}:</span> {exam.title}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {exam.dateKey}
                      </span>
                      {countdown && (
                        <span className={`text-[10px] tabular-nums shrink-0 ${countdownTone}`}>
                          · {countdown.label}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeMemory({
                          ...memory,
                          examDates: memory.examDates.filter((e) => e.id !== exam.id),
                          updatedAtMs: Date.now(),
                        })
                      }
                      aria-label={`Remove ${exam.title}`}
                      className="text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Active promises */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <Target className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              <span>Active Promises</span>
            </div>
            <span className="text-[10px] tabular-nums text-slate-400">
              {memory.activePromises.length}/{COACH_MEMORY_LIMITS.MAX_PROMISES}
            </span>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={promiseDraft}
              onChange={(e) => {
                setPromiseDraft(e.target.value);
                if (promiseError) setPromiseError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && addPromise()}
              placeholder="e.g. Start Physics before 5 PM"
              dir="auto"
              className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            <button
              type="button"
              onClick={addPromise}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <label htmlFor="coach-promise-target-date" className="shrink-0">
              Optional target date:
            </label>
            <input
              id="coach-promise-target-date"
              type="date"
              value={promiseDate}
              onChange={(e) => setPromiseDate(e.target.value)}
              className="rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[10px] text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            {promiseDate && (
              <button
                type="button"
                onClick={() => setPromiseDate('')}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>
          {promiseError && (
            <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400">
              {promiseError}
            </p>
          )}
          {memory.activePromises.length > 0 && (
            <ul className="space-y-1 pt-1">
              {memory.activePromises.map((p) => {
                const dueInfo = p.targetDateKey
                  ? getExamCountdownLabel(p.targetDateKey, todayDateKey)
                  : null;
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#111729] px-2.5 py-1.5 text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onChangeMemory({
                          ...memory,
                          activePromises: memory.activePromises.map((item) =>
                            item.id === p.id ? { ...item, done: !item.done } : item
                          ),
                          updatedAtMs: Date.now(),
                        })
                      }
                      className="flex items-center gap-2 min-w-0 text-left flex-1"
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          p.done
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {p.done && <Check className="w-3 h-3" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span
                          dir="auto"
                          className={`truncate ${
                            p.done
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {p.text}
                        </span>
                        {!p.done && dueInfo && (
                          <span
                            className={`text-[10px] tabular-nums shrink-0 ${
                              dueInfo.urgency === 'today' || dueInfo.urgency === 'past'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : 'text-slate-400'
                            }`}
                          >
                            · {dueInfo.label}
                          </span>
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeMemory({
                          ...memory,
                          activePromises: memory.activePromises.filter((item) => item.id !== p.id),
                          updatedAtMs: Date.now(),
                        })
                      }
                      aria-label="Delete promise"
                      className="text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Rules that worked */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-slate-800 dark:text-slate-100">
              Rules That Worked
            </div>
            <span className="text-[10px] tabular-nums text-slate-400">
              {memory.rulesThatWorked.length}/{COACH_MEMORY_LIMITS.MAX_RULES}
            </span>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={ruleDraft}
              onChange={(e) => {
                setRuleDraft(e.target.value);
                if (ruleError) setRuleError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && addRule()}
              placeholder="e.g. Put phone in another room"
              dir="auto"
              className="flex-1 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            <button
              type="button"
              onClick={addRule}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
          {ruleError && (
            <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400">
              {ruleError}
            </p>
          )}
          {memory.rulesThatWorked.length > 0 && (
            <ul className="space-y-1 pt-1">
              {memory.rulesThatWorked.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#111729] px-2.5 py-1.5 text-[11px]"
                >
                  <span className="truncate text-slate-700 dark:text-slate-200" dir="auto">
                    {r.text}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeMemory({
                        ...memory,
                        rulesThatWorked: memory.rulesThatWorked.filter((item) => item.id !== r.id),
                        updatedAtMs: Date.now(),
                      })
                    }
                    aria-label="Delete rule"
                    className="text-slate-400 hover:text-rose-500 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Tough subjects + personal note */}
        <section className="rounded-xl border border-slate-200 dark:border-[#1E243B] bg-white dark:bg-[#0D111E] p-3 space-y-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                Tough Subjects
              </div>
              <span className="text-[10px] tabular-nums text-slate-400">
                {memory.toughSubjects.length}/{COACH_MEMORY_LIMITS.MAX_TOUGH_SUBJECTS}
              </span>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={toughDraft}
                onChange={(e) => {
                  setToughDraft(e.target.value);
                  if (toughError) setToughError(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && addToughSubject()}
                placeholder="e.g. Organic Chemistry"
                dir="auto"
                className="flex-1 rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
              />
              <button
                type="button"
                onClick={addToughSubject}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add
              </button>
            </div>
            {toughError && (
              <p role="alert" className="text-[11px] text-rose-600 dark:text-rose-400">
                {toughError}
              </p>
            )}
            {memory.toughSubjects.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {memory.toughSubjects.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#111729] px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
                  >
                    <span dir="auto">{s}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeMemory({
                          ...memory,
                          toughSubjects: memory.toughSubjects.filter((item) => item !== s),
                          updatedAtMs: Date.now(),
                        })
                      }
                      aria-label={`Remove ${s}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="coach-memory-bedtime"
                className="font-semibold text-slate-800 dark:text-slate-100"
              >
                Target Bedtime (optional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="coach-memory-bedtime"
                  type="time"
                  value={memory.targetBedtime ?? ''}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    const next: CoachMemory = { ...memory, updatedAtMs: Date.now() };
                    if (val) {
                      next.targetBedtime = val;
                    } else {
                      delete next.targetBedtime;
                    }
                    onChangeMemory(next);
                  }}
                  className="rounded-md border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
                {memory.targetBedtime && (
                  <button
                    type="button"
                    onClick={() => {
                      const next: CoachMemory = { ...memory, updatedAtMs: Date.now() };
                      delete next.targetBedtime;
                      onChangeMemory(next);
                    }}
                    className="text-[10px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Your coach counts hours left until your real bedtime instead of midnight.
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="coach-memory-notes"
                className="block font-semibold text-slate-800 dark:text-slate-100"
              >
                Personal Note (how you study best)
              </label>
              <span className="text-[10px] tabular-nums text-slate-400">
                {notesDraft.length}/{COACH_MEMORY_LIMITS.MAX_NOTES_LEN}
              </span>
            </div>
            <textarea
              id="coach-memory-notes"
              rows={2}
              value={notesDraft}
              onChange={(e) => handleNotesChange(e.target.value)}
              onBlur={flushNotesSave}
              placeholder="e.g. I focus best after Maghrib, and keep study blocks under 45 min."
              dir="auto"
              className="w-full rounded-lg border border-slate-200 dark:border-[#242B45] bg-slate-50 dark:bg-[#090D18] px-2.5 py-1.5 text-[11px] text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500 resize-none"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
