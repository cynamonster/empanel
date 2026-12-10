import React, { useState, useRef, useEffect } from 'react';
import { useCase } from '../../context/CaseContext';
import {
  X,
  Gavel,
  ShieldAlert,
  RotateCcw,
  Plus,
  Minus,
  Trash2,
  FileEdit,
  MessageSquare,
  MessageSquarePlus,
  UserMinus,
} from 'lucide-react';
import { isJurorEliminated, type Juror } from '../../types';
import { calculateAgeFromBirthYear, parseJurorAgeAndBirthYear } from '../../utils/csvParser';

function getOrderedJurors(jurors: Juror[], activeCase: any): Juror[] {
  if (!activeCase || jurors.length === 0) return [];

  const unstruck = jurors.filter(j => !isJurorEliminated(j.status));

  return unstruck.sort((a, b) => {
    if (activeCase.galleryOrder && activeCase.galleryOrder.length > 0) {
      const idxA = activeCase.galleryOrder.indexOf(a.id);
      const idxB = activeCase.galleryOrder.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
    }
    const numA = parseInt(a.jurorNumber, 10);
    const numB = parseInt(b.jurorNumber, 10);
    if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
    return a.jurorNumber.localeCompare(b.jurorNumber, undefined, { numeric: true });
  });
}

export const JurorDetailDrawer: React.FC = () => {
  const {
    jurors,
    selectedJurorId,
    setSelectedJurorId,
    updateJuror,
    deleteJuror,
    recordPeremptoryStrike,
    recordCauseChallenge,
    dismissJuror,
    revertStrike,
    questions,
    toggleJurorResponse,
    activeCase,
    assignSeat,
    unseatJuror,
    activeQuestionId,
    setActiveQuestionId,
    toggleQuestionLogger,
  } = useCase();

  const [showCauseModal, setShowCauseModal] = useState(false);
  const [causeGrounds, setCauseGrounds] = useState('');
  const [causeRuling, setCauseRuling] = useState<'pending' | 'granted' | 'denied'>('granted');
  const [causeRaisedBy, setCauseRaisedBy] = useState<'our_side' | 'opponent'>('our_side');
  const [causeJudgeComment, setCauseJudgeComment] = useState('');

  const [showHardshipModal, setShowHardshipModal] = useState(false);
  const [hardshipReason, setHardshipReason] = useState('');

  const notesRef = useRef<HTMLTextAreaElement>(null);
  const strikeNoteRef = useRef<HTMLTextAreaElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const pendingFocusFieldRef = useRef<'notes' | 'strikeIntentNote' | null>(null);
  const justCycledRef = useRef<boolean>(false);

  const currentJuror = jurors.find(j => j.id === selectedJurorId);
  const lastJurorRef = useRef<Juror | null>(null);
  if (currentJuror) {
    lastJurorRef.current = currentJuror;
  }
  const juror = currentJuror || lastJurorRef.current;
  const isOpen = Boolean(selectedJurorId && juror);

  const [localNotes, setLocalNotes] = useState(juror?.notes || '');
  const [localStrikeNote, setLocalStrikeNote] = useState(juror?.strikeIntentNote || '');

  const [demographics, setDemographics] = useState({
    fullName: juror?.fullName || '',
    birthYear:
      juror?.birthYear !== undefined
        ? String(juror.birthYear)
        : juror?.age !== undefined
        ? String(new Date().getFullYear() - Number(juror.age))
        : '',
    gender: juror?.gender || '',
    raceEthnicity: juror?.raceEthnicity || '',
    areaOfCounty: juror?.areaOfCounty || juror?.cityState || juror?.cityOrZip || '',
    occupation: juror?.occupation || '',
  });

  const [editingCommentQId, setEditingCommentQId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  // Keyed per-juror debounce map so edits NEVER bleed across sequential juror switches
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingByJurorRef = useRef<Map<string, Partial<Juror>>>(new Map());

  const flushUpdates = () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingByJurorRef.current.size === 0) return;
    const entries = Array.from(pendingByJurorRef.current.entries());
    pendingByJurorRef.current.clear();
    for (const [idToUpdate, updates] of entries) {
      if (idToUpdate && Object.keys(updates).length > 0) {
        updateJuror(idToUpdate, updates);
      }
    }
  };

  const scheduleUpdate = (targetJurorId: string, updates: Partial<Juror>) => {
    if (!targetJurorId) return;
    const existing = pendingByJurorRef.current.get(targetJurorId) || {};
    pendingByJurorRef.current.set(targetJurorId, { ...existing, ...updates });
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      flushUpdates();
    }, 250);
  };

  const handleDemographicChange = (field: keyof typeof demographics, value: string) => {
    if (!juror) return;
    const targetId = juror.id;
    setDemographics(prev => ({ ...prev, [field]: value }));
    const updates: Partial<Juror> = {};
    if (field === 'areaOfCounty') {
      updates.areaOfCounty = value;
      updates.cityState = value;
    } else if (field === 'birthYear') {
      const parsed = parseJurorAgeAndBirthYear(value);
      updates.birthYear = parsed.birthYear || value;
      updates.age = parsed.age;
    } else {
      updates[field] = value;
    }
    scheduleUpdate(targetId, updates);
  };

  useEffect(() => {
    flushUpdates();
    if (juror) {
      setLocalNotes(juror.notes || '');
      setLocalStrikeNote(juror.strikeIntentNote || '');
      setDemographics({
        fullName: juror.fullName || '',
        birthYear:
          juror.birthYear !== undefined
            ? String(juror.birthYear)
            : juror.age !== undefined
            ? String(new Date().getFullYear() - Number(juror.age))
            : '',
        gender: juror.gender || '',
        raceEthnicity: juror.raceEthnicity || '',
        areaOfCounty: juror.areaOfCounty || juror.cityState || juror.cityOrZip || '',
        occupation: juror.occupation || '',
      });
      setEditingCommentQId(null);
      setShowCauseModal(false);
      setShowHardshipModal(false);
    }

    requestAnimationFrame(() => {
      justCycledRef.current = false;
      if (notesRef.current) {
        notesRef.current.style.height = 'auto';
        notesRef.current.style.height = `${Math.max(72, notesRef.current.scrollHeight)}px`;
      }
      if (strikeNoteRef.current) {
        strikeNoteRef.current.style.height = 'auto';
        strikeNoteRef.current.style.height = `${Math.max(52, strikeNoteRef.current.scrollHeight)}px`;
      }

      if (pendingFocusFieldRef.current === 'notes' && notesRef.current) {
        notesRef.current.focus();
        const len = notesRef.current.value.length;
        notesRef.current.setSelectionRange(len, len);
      } else if (pendingFocusFieldRef.current === 'strikeIntentNote' && strikeNoteRef.current) {
        strikeNoteRef.current.focus();
        const len = strikeNoteRef.current.value.length;
        strikeNoteRef.current.setSelectionRange(len, len);
      }
    });
  }, [juror?.id]);

  // Sync external demographic updates when field is not focused
  useEffect(() => {
    if (!juror) return;
    const activeDataField = document.activeElement?.getAttribute('data-field');
    setDemographics(prev => ({
      fullName: activeDataField === 'fullName' ? prev.fullName : juror.fullName || '',
      birthYear:
        activeDataField === 'birthYear'
          ? prev.birthYear
          : juror.birthYear !== undefined
          ? String(juror.birthYear)
          : juror.age !== undefined
          ? String(new Date().getFullYear() - Number(juror.age))
          : '',
      gender: activeDataField === 'gender' ? prev.gender : juror.gender || '',
      raceEthnicity: activeDataField === 'raceEthnicity' ? prev.raceEthnicity : juror.raceEthnicity || '',
      areaOfCounty:
        activeDataField === 'areaOfCounty'
          ? prev.areaOfCounty
          : juror.areaOfCounty || juror.cityState || juror.cityOrZip || '',
      occupation: activeDataField === 'occupation' ? prev.occupation : juror.occupation || '',
    }));
  }, [
    juror?.fullName,
    juror?.birthYear,
    juror?.age,
    juror?.gender,
    juror?.raceEthnicity,
    juror?.areaOfCounty,
    juror?.cityState,
    juror?.cityOrZip,
    juror?.occupation,
  ]);

  useEffect(() => {
    if (notesRef.current) {
      notesRef.current.style.height = 'auto';
      notesRef.current.style.height = `${Math.max(72, notesRef.current.scrollHeight)}px`;
    }
  }, [localNotes]);

  useEffect(() => {
    if (strikeNoteRef.current) {
      strikeNoteRef.current.style.height = 'auto';
      strikeNoteRef.current.style.height = `${Math.max(52, strikeNoteRef.current.scrollHeight)}px`;
    }
  }, [localStrikeNote]);

  // Real-time synchronization of notes across sessions
  useEffect(() => {
    if (!juror) return;
    if (pendingByJurorRef.current.has(juror.id)) return;

    if (juror.notes !== undefined && juror.notes !== localNotes) {
      const isFocused = document.activeElement === notesRef.current;
      const el = notesRef.current;
      const start = el ? el.selectionStart : null;
      const end = el ? el.selectionEnd : null;
      const oldLen = el ? el.value.length : 0;

      setLocalNotes(juror.notes || '');

      if (isFocused && el && start !== null && end !== null) {
        requestAnimationFrame(() => {
          if (document.activeElement === el) {
            const newLen = (juror.notes || '').length;
            const delta = newLen - oldLen;
            const newStart = Math.min(newLen, Math.max(0, start + (start >= oldLen ? delta : 0)));
            const newEnd = Math.min(newLen, Math.max(0, end + (end >= oldLen ? delta : 0)));
            el.setSelectionRange(newStart, newEnd);
          }
        });
      }
    }

    if (juror.strikeIntentNote !== undefined && juror.strikeIntentNote !== localStrikeNote) {
      const isFocused = document.activeElement === strikeNoteRef.current;
      const el = strikeNoteRef.current;
      const start = el ? el.selectionStart : null;
      const end = el ? el.selectionEnd : null;
      const oldLen = el ? el.value.length : 0;

      setLocalStrikeNote(juror.strikeIntentNote || '');

      if (isFocused && el && start !== null && end !== null) {
        requestAnimationFrame(() => {
          if (document.activeElement === el) {
            const newLen = (juror.strikeIntentNote || '').length;
            const delta = newLen - oldLen;
            const newStart = Math.min(newLen, Math.max(0, start + (start >= oldLen ? delta : 0)));
            const newEnd = Math.min(newLen, Math.max(0, end + (end >= oldLen ? delta : 0)));
            el.setSelectionRange(newStart, newEnd);
          }
        });
      }
    }
  }, [juror?.notes, juror?.strikeIntentNote]);

  useEffect(() => {
    return () => {
      flushUpdates();
    };
  }, []);

  // Keyboard Shortcuts: Sequential Juror Cycling (` / ~ or Alt+Arrow), Ratings (1-3, Shift+1-3, 0), and Question Logger (q)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const isInput =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        (activeEl as HTMLElement)?.isContentEditable;
      const isModalOpen = Boolean(document.querySelector('.fixed.inset-0.z-50'));

      // 1. ESCAPE KEY: Close drawer (if no modal is open)
      if (e.key === 'Escape') {
        if (!isModalOpen && selectedJurorId) {
          flushUpdates();
          setSelectedJurorId(null);
          pendingFocusFieldRef.current = null;
        }
        return;
      }

      if (isModalOpen) return;

      // 2. BACKTICK (`) / TILDE (~) or Alt+ArrowRight / Alt+ArrowLeft: Sequential Juror Cycling
      const isBackquoteCycle =
        (e.code === 'Backquote' || e.key === '`' || e.key === '~') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey;
      const isAltArrowCycle =
        e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft');

      if (isBackquoteCycle || isAltArrowCycle) {
        e.preventDefault();
        e.stopPropagation();
        justCycledRef.current = true;

        if (activeEl?.getAttribute('data-field') === 'notes') {
          pendingFocusFieldRef.current = 'notes';
        } else if (activeEl?.getAttribute('data-field') === 'strikeIntentNote') {
          pendingFocusFieldRef.current = 'strikeIntentNote';
        } else {
          pendingFocusFieldRef.current = null;
        }

        flushUpdates();

        const ordered = getOrderedJurors(jurors, activeCase);
        if (ordered.length === 0) return;

        const goPrev = isAltArrowCycle ? e.key === 'ArrowLeft' : e.shiftKey || e.key === '~';
        let nextIdx = 0;
        if (selectedJurorId) {
          const currIdx = ordered.findIndex(j => j.id === selectedJurorId);
          if (currIdx !== -1) {
            nextIdx = goPrev
              ? (currIdx - 1 + ordered.length) % ordered.length
              : (currIdx + 1) % ordered.length;
          }
        }

        const nextJuror = ordered[nextIdx];
        if (nextJuror) {
          setSelectedJurorId(nextJuror.id);
        }
        return;
      }

      if (isInput) return;

      // 3. TACTILE RATINGS: 1, 2, 3 (Favorable) and Shift+1, 2, 3 (Negative), 0 (Neutral)
      if (selectedJurorId && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '1' && !e.shiftKey) {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: 1 });
          return;
        }
        if (e.key === '2' && !e.shiftKey) {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: 2 });
          return;
        }
        if (e.key === '3' && !e.shiftKey) {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: 3 });
          return;
        }
        if (e.key === '!' || (e.key === '1' && e.shiftKey)) {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: -1 });
          return;
        }
        if (e.key === '@' || (e.key === '2' && e.shiftKey)) {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: -2 });
          return;
        }
        if (e.key === '#' || (e.key === '3' && e.shiftKey)) {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: -3 });
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          updateJuror(selectedJurorId, { rating: 0 });
          return;
        }
      }

      // 4. QUESTION LOGGER TOGGLE: 'q' / 'Q'
      if ((e.key === 'q' || e.key === 'Q') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleQuestionLogger();
        return;
      }
    };

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (!selectedJurorId) return;
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (
          target.closest('[data-panel-card-id]') ||
          target.closest('[data-juror-card]') ||
          target.closest('[data-strike-action]') ||
          target.closest('button') ||
          target.closest('.modal-container') ||
          target.closest('[role="dialog"]') ||
          target.closest('.fixed.inset-0') ||
          target.closest('header') ||
          target.closest('nav') ||
          target.closest('[data-navbar]') ||
          target.closest('[data-question-logger]')
        ) {
          return;
        }
        flushUpdates();
        setSelectedJurorId(null);
        pendingFocusFieldRef.current = null;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [selectedJurorId, setSelectedJurorId, jurors, activeCase, currentJuror, updateJuror, activeQuestionId, setActiveQuestionId, questions]);

  if (!juror) {
    return (
      <>
        {null}
        <aside
          data-tour="juror-drawer"
          ref={drawerRef}
          className="no-print fixed inset-y-0 right-0 z-40 lg:static lg:z-20 transition-all duration-200 ease-in-out flex-shrink-0 h-full bg-slate-900 border-l border-slate-800 flex flex-col shadow-2xl overflow-hidden w-0 translate-x-full opacity-0 pointer-events-none border-l-0"
        />
      </>
    );
  }

  const boxSize = activeCase?.boxSize || 6;
  const alternateCount = activeCase?.alternateCount ?? 1;
  const plaintiffLabel = activeCase?.caseType === 'criminal' ? 'Prosecution' : 'Plaintiff';
  const plaintiffShort = activeCase?.caseType === 'criminal' ? 'Pros' : 'Plf';

  // Build seat map for touch-friendly direct seat / swap assignment
  const panelOccupants = new Map<number, Juror>();
  const altOccupants = new Map<number, Juror>();
  jurors.forEach(j => {
    if (j.seatNumber !== undefined && !isJurorEliminated(j.status)) {
      if (j.isAlternate) {
        altOccupants.set(j.seatNumber, j);
      } else {
        panelOccupants.set(j.seatNumber, j);
      }
    }
  });

  const openSeats: { seatNum: number; isAlt: boolean }[] = [];
  for (let s = 1; s <= boxSize; s++) {
    if (!panelOccupants.has(s)) {
      openSeats.push({ seatNum: s, isAlt: false });
    }
  }
  for (let a = 1; a <= alternateCount; a++) {
    if (!altOccupants.has(a)) {
      openSeats.push({ seatNum: a, isAlt: true });
    }
  }

  const ratings = [-3, -2, -1, 0, 1, 2, 3];
  const isEliminated = isJurorEliminated(juror.status);

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (justCycledRef.current) {
      justCycledRef.current = false;
      return;
    }
    const targetId = juror.id;
    const val = e.target.value;
    const start = e.target.selectionStart;
    const end = e.target.selectionEnd;
    setLocalNotes(val);
    scheduleUpdate(targetId, { notes: val });

    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.max(72, el.scrollHeight)}px`;
    if (start !== null && end !== null) {
      requestAnimationFrame(() => {
        if (document.activeElement === el) {
          el.setSelectionRange(start, end);
        }
      });
    }
  };

  const handleStrikeNoteChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (justCycledRef.current) {
      justCycledRef.current = false;
      return;
    }
    const targetId = juror.id;
    const val = e.target.value;
    const start = e.target.selectionStart;
    const end = e.target.selectionEnd;
    setLocalStrikeNote(val);
    scheduleUpdate(targetId, { strikeIntentNote: val });

    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.max(52, el.scrollHeight)}px`;
    if (start !== null && end !== null) {
      requestAnimationFrame(() => {
        if (document.activeElement === el) {
          el.setSelectionRange(start, end);
        }
      });
    }
  };

  const handleSaveComment = (questionId: string, text: string) => {
    const current = juror.responses?.[questionId];
    const newResponses = {
      ...(juror.responses || {}),
      [questionId]: {
        answeredYes: current ? current.answeredYes : false,
        note: text.trim() || undefined,
      },
    };
    updateJuror(juror.id, { responses: newResponses });
  };

  const currentSeatValue =
    juror.seatNumber !== undefined
      ? juror.isAlternate
        ? `alt-${juror.seatNumber}`
        : `seat-${juror.seatNumber}`
      : '';

  return (
    <>
      {/* Mobile / Tablet Slide-Over Backdrop (<1024px) so seating canvas never crushes */}
      {isOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
          onClick={() => {
            flushUpdates();
            setSelectedJurorId(null);
          }}
        />
      )}

      <aside
        data-tour="juror-drawer"
        ref={drawerRef}
        className={`no-print fixed inset-y-0 right-0 z-40 lg:static lg:z-20 transition-all duration-200 ease-in-out flex-shrink-0 h-full bg-slate-900 border-l border-slate-800 flex flex-col shadow-2xl overflow-hidden ${
          isOpen
            ? 'w-[min(24rem,92vw)] lg:w-96 translate-x-0 opacity-100'
            : 'w-0 translate-x-full opacity-0 pointer-events-none border-l-0'
        }`}
      >
        <div className="w-[min(24rem,92vw)] lg:w-96 h-full flex flex-col flex-shrink-0">
          {/* Drawer Header */}
          <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
            <div className="flex items-center space-x-2 min-w-0">
              <span className="font-mono text-xl font-black text-indigo-400 bg-indigo-950/80 px-2 py-0.5 rounded border border-indigo-800/50 flex-shrink-0">
                #{juror.jurorNumber}
              </span>
              <div className="overflow-hidden">
                <h3 className="font-bold text-sm text-slate-100 truncate">
                  {juror.fullName}
                </h3>
                <div className="text-[11px] text-slate-400 truncate">
                  {juror.occupation || 'No occupation recorded'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                flushUpdates();
                setSelectedJurorId(null);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors flex-shrink-0"
              title="Close Drawer (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs text-slate-300">
            {/* SECTION: SEATING POSITION (with touch-friendly direct seat/swap selector) */}
            <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-slate-200">
                  {juror.seatNumber !== undefined
                    ? juror.isAlternate
                      ? `Alternate #${juror.seatNumber}`
                      : `Prospective Juror #${juror.seatNumber}`
                    : 'Not in Jury Panel'}
                </div>

                {!isEliminated && (
                  <div>
                    {juror.seatNumber === undefined ? (
                      openSeats.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => assignSeat(juror.id, openSeats[0].seatNum, openSeats[0].isAlt)}
                          className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow transition-colors flex items-center space-x-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add to Panel</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500 italic">Panel Full</span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => unseatJuror(juror.id)}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-750 text-rose-300 border border-slate-700 hover:border-rose-800/80 rounded-lg text-xs font-medium transition-colors flex items-center space-x-1"
                      >
                        <Minus className="w-3.5 h-3.5 text-rose-400" />
                        <span>Unseat</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {!isEliminated && (
                <div>
                  <label className="text-[10px] text-slate-500 uppercase font-semibold block mb-1">
                    Assign or Swap Seat (Touch Friendly):
                  </label>
                  <select
                    value={currentSeatValue}
                    onChange={e => {
                      const val = e.target.value;
                      if (!val) {
                        if (juror.seatNumber !== undefined) unseatJuror(juror.id);
                        return;
                      }
                      const [kind, rawNum] = val.split('-');
                      const num = parseInt(rawNum, 10);
                      if (!isNaN(num)) {
                        assignSeat(juror.id, num, kind === 'alt');
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500"
                  >
                    <option value="">Unseated (Jury Pool)</option>
                    <optgroup label={`Prospective Jury Box (1–${boxSize})`}>
                      {Array.from({ length: boxSize }, (_, i) => i + 1).map(s => {
                        const occ = panelOccupants.get(s);
                        return (
                          <option key={`seat-${s}`} value={`seat-${s}`}>
                            Panel Seat {s}
                            {occ
                              ? occ.id === juror.id
                                ? ' (Current)'
                                : ` — Swap #${occ.jurorNumber} ${occ.fullName}`
                              : ' (Open)'}
                          </option>
                        );
                      })}
                    </optgroup>
                    {alternateCount > 0 && (
                      <optgroup label={`Alternate Bench (1–${alternateCount})`}>
                        {Array.from({ length: alternateCount }, (_, i) => i + 1).map(a => {
                          const occ = altOccupants.get(a);
                          return (
                            <option key={`alt-${a}`} value={`alt-${a}`}>
                              Alternate {a}
                              {occ
                                ? occ.id === juror.id
                                  ? ' (Current)'
                                  : ` — Swap #${occ.jurorNumber} ${occ.fullName}`
                                : ' (Open)'}
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                  </select>
                </div>
              )}
            </div>

            {/* SECTION: OFFICIAL STATUS BANNER OR COURTROOM RULINGS & STRIKES */}
            {isEliminated ? (
              <div className="bg-rose-950/40 p-3 rounded-xl border border-rose-800/60 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] text-rose-400 uppercase font-bold tracking-wider block">
                    Official Courtroom Status
                  </span>
                  <span className="text-xs text-rose-200 font-semibold break-words">
                    {juror.statusNotes ||
                      (juror.status === 'dismissed' ? 'Excused by Court (Hardship)' : 'Struck from Venire')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => revertStrike(juror.id)}
                  className="flex items-center space-x-1 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-indigo-300 rounded-lg text-xs font-semibold transition-colors shadow-sm flex-shrink-0"
                  title="Undo this ruling/strike and restore juror to active status"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore</span>
                </button>
              </div>
            ) : (
              <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-1.5">
                    <Gavel className="w-3.5 h-3.5 text-amber-400" />
                    <span>Execute Courtroom Strike / Ruling</span>
                  </span>
                  {juror.status === 'cause_denied' && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700">
                      Cause Denied
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-strike-action="true"
                    onClick={() => {
                      flushUpdates();
                      recordPeremptoryStrike(
                        juror.id,
                        'plaintiff_prosecution',
                        localStrikeNote.trim() || localNotes.trim() || undefined
                      );
                    }}
                    className="px-2.5 py-2 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-700/80 text-rose-200 font-semibold text-xs flex items-center justify-center space-x-1.5 transition-colors"
                  >
                    <Gavel className="w-3.5 h-3.5 text-rose-300" />
                    <span>Strike ({plaintiffShort})</span>
                  </button>

                  <button
                    type="button"
                    data-strike-action="true"
                    onClick={() => {
                      flushUpdates();
                      recordPeremptoryStrike(
                        juror.id,
                        'defense',
                        localStrikeNote.trim() || localNotes.trim() || undefined
                      );
                    }}
                    className="px-2.5 py-2 rounded-lg bg-blue-950/80 hover:bg-blue-900 border border-blue-700/80 text-blue-200 font-semibold text-xs flex items-center justify-center space-x-1.5 transition-colors"
                  >
                    <Gavel className="w-3.5 h-3.5 text-blue-300" />
                    <span>Strike (Def)</span>
                  </button>

                  <button
                    type="button"
                    data-strike-action="true"
                    onClick={() => {
                      flushUpdates();
                      if (!causeGrounds.trim() && localStrikeNote.trim()) {
                        setCauseGrounds(localStrikeNote.trim());
                      }
                      setCauseRuling('granted');
                      setCauseRaisedBy('our_side');
                      setShowCauseModal(true);
                    }}
                    className="px-2.5 py-2 rounded-lg bg-amber-950/70 hover:bg-amber-900/80 border border-amber-700/70 text-amber-200 font-semibold text-xs flex items-center justify-center space-x-1.5 transition-colors"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    <span>Cause Ruling...</span>
                  </button>

                  <button
                    type="button"
                    data-strike-action="true"
                    onClick={() => {
                      flushUpdates();
                      setHardshipReason('');
                      setShowHardshipModal(true);
                    }}
                    className="px-2.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold text-xs flex items-center justify-center space-x-1.5 transition-colors"
                  >
                    <UserMinus className="w-3.5 h-3.5 text-slate-400" />
                    <span>Excuse (Hardship)</span>
                  </button>
                </div>
              </div>
            )}

            {/* SECTION: TACTICAL RATING */}
            <div data-tour="rating-section">
              <div className="flex items-center justify-between mb-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Favorability Rating
                </label>
                <span className="text-[10px] text-slate-500 font-mono">
                  Keys: 1–3, Shift+1–3, 0
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                {ratings.map(val => {
                  const isSelected = juror.rating === val;
                  let bg = 'text-slate-400 hover:bg-slate-800';
                  if (isSelected) {
                    if (val > 0) bg = 'bg-emerald-600 text-white font-bold shadow-md';
                    else if (val < 0) bg = 'bg-rose-600 text-white font-bold shadow-md';
                    else bg = 'bg-slate-700 text-white font-bold shadow-md';
                  }
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateJuror(juror.id, { rating: val })}
                      className={`py-1.5 rounded-lg text-center font-mono text-xs transition-colors ${bg}`}
                      title={val > 0 ? `+${val} Favors Us` : val < 0 ? `${val} Favors Them` : '0 Neutral'}
                    >
                      {val > 0 ? `+${val}` : val}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] text-slate-500 mt-1 px-1">
                <span>Favors Them</span>
                <span>Neutral</span>
                <span>Favors Us</span>
              </div>
            </div>

            {/* SECTION: STRIKE ASSESSMENT (NOTES TO SELF) */}
            <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center space-x-1.5">
                  <FileEdit className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Plan to Strike?</span>
                </label>
                {juror.strikeIntent && juror.strikeIntent !== 'none' && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                      juror.strikeIntent === 'strike_peremptory'
                        ? 'bg-blue-950/70 border-blue-700/80 text-blue-300'
                        : 'bg-amber-950/70 border-amber-700/80 text-amber-300'
                    }`}
                  >
                    {juror.strikeIntent === 'strike_peremptory' ? 'Peremptory' : 'For Cause'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => updateJuror(juror.id, { strikeIntent: 'none' })}
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all text-center ${
                    !juror.strikeIntent || juror.strikeIntent === 'none'
                      ? 'bg-slate-800 border-slate-600 text-slate-200 shadow'
                      : 'bg-slate-900/60 border-slate-800 text-slate-500 hover:text-slate-300 hover:bg-slate-850'
                  }`}
                >
                  Undecided
                </button>
                <button
                  type="button"
                  onClick={() => updateJuror(juror.id, { strikeIntent: 'strike_peremptory' })}
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center space-x-1 ${
                    juror.strikeIntent === 'strike_peremptory'
                      ? 'bg-blue-950 border-blue-500 text-blue-200 ring-2 ring-blue-500/30 shadow'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-blue-300 hover:bg-blue-950/30'
                  }`}
                >
                  <Gavel className="w-3 h-3 text-blue-400" />
                  <span>Peremptory</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateJuror(juror.id, { strikeIntent: 'strike_cause' })}
                  className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center justify-center space-x-1 ${
                    juror.strikeIntent === 'strike_cause'
                      ? 'bg-amber-950 border-amber-500 text-amber-200 ring-2 ring-amber-500/30 shadow'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-amber-300 hover:bg-amber-950/30'
                  }`}
                >
                  <ShieldAlert className="w-3 h-3 text-amber-400" />
                  <span>For Cause</span>
                </button>
              </div>

              <div className="space-y-1 pt-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Reason / Strike Notes:
                </span>
                <textarea
                  ref={strikeNoteRef}
                  data-field="strikeIntentNote"
                  rows={2}
                  value={localStrikeNote}
                  onChange={handleStrikeNoteChange}
                  onBlur={() => flushUpdates()}
                  placeholder="e.g. Hostile demeanor, relative in arresting agency, admitted inability to consider full damages..."
                  className="w-full bg-slate-900 border border-slate-700/80 focus:border-indigo-500 rounded-lg p-2 text-xs text-slate-200 placeholder-slate-600 outline-none resize-none leading-relaxed overflow-hidden"
                />
              </div>
            </div>

            {/* SECTION: DEMOGRAPHICS & PROFILE */}
            <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800 space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Juror Profile & Demographics
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="col-span-2">
                  <span className="text-slate-500 block text-[10px]">Juror Name</span>
                  <input
                    type="text"
                    data-field="fullName"
                    value={demographics.fullName}
                    onChange={e => handleDemographicChange('fullName', e.target.value)}
                    onBlur={() => flushUpdates()}
                    placeholder="e.g. Jane Doe"
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:border-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 block text-[10px]">Birth Year</span>
                    {(() => {
                      const calc =
                        calculateAgeFromBirthYear(demographics.birthYear) ||
                        (juror.age ? Number(juror.age) : undefined);
                      return calc ? (
                        <span className="text-[10px] text-emerald-400 font-mono font-bold">{calc}y</span>
                      ) : null;
                    })()}
                  </div>
                  <input
                    type="text"
                    data-field="birthYear"
                    value={demographics.birthYear}
                    onChange={e => handleDemographicChange('birthYear', e.target.value)}
                    onBlur={() => flushUpdates()}
                    placeholder="e.g. 1975"
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:border-indigo-500 outline-none font-mono"
                  />
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Gender</span>
                  <input
                    type="text"
                    data-field="gender"
                    value={demographics.gender}
                    onChange={e => handleDemographicChange('gender', e.target.value)}
                    onBlur={() => flushUpdates()}
                    placeholder="e.g. F / M"
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:border-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Race / Ethnicity</span>
                  <input
                    type="text"
                    data-field="raceEthnicity"
                    value={demographics.raceEthnicity}
                    onChange={e => handleDemographicChange('raceEthnicity', e.target.value)}
                    onBlur={() => flushUpdates()}
                    placeholder="e.g. Caucasian / Hispanic"
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:border-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Area of County</span>
                  <input
                    type="text"
                    data-field="areaOfCounty"
                    value={demographics.areaOfCounty}
                    onChange={e => handleDemographicChange('areaOfCounty', e.target.value)}
                    onBlur={() => flushUpdates()}
                    placeholder="e.g. North County"
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:border-indigo-500 outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block text-[10px]">Occupation</span>
                  <input
                    type="text"
                    data-field="occupation"
                    value={demographics.occupation}
                    onChange={e => handleDemographicChange('occupation', e.target.value)}
                    onBlur={() => flushUpdates()}
                    placeholder="e.g. Mechanical Engineer"
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:border-indigo-500 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* SECTION: GROUP QUESTION RESPONSES */}
            {questions.length > 0 && (
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                  Group Question Hand-Raises
                </label>
                <div className="space-y-1.5">
                  {questions.map(q => {
                    const resp = juror.responses?.[q.id];
                    const raised = resp?.answeredYes;
                    const note = resp?.note;
                    const isEditingThisComment = editingCommentQId === q.id;

                    return (
                      <div
                        key={q.id}
                        className={`p-2.5 rounded-lg border text-xs flex flex-col transition-colors ${
                          raised
                            ? 'bg-amber-950/40 border-amber-500/50 text-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        <div
                          onClick={() => toggleJurorResponse(juror.id, q.id)}
                          className="flex items-center justify-between gap-2 cursor-pointer w-full select-none"
                        >
                          <div className="flex items-center space-x-2 leading-snug break-words flex-1 min-w-0">
                            <span className="flex-1">{q.text}</span>
                            {note && (
                              <div
                                className="relative group/note flex-shrink-0"
                                onClick={e => {
                                  e.stopPropagation();
                                  if (isEditingThisComment) {
                                    setEditingCommentQId(null);
                                  } else {
                                    setEditingCommentQId(q.id);
                                    setCommentDraft(note || '');
                                  }
                                }}
                              >
                                <div className="p-1 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 hover:text-white hover:bg-amber-500/40 transition-colors flex items-center space-x-1">
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </div>
                                <div className="absolute bottom-full right-0 mb-1.5 hidden group-hover/note:flex flex-col items-end z-50 pointer-events-none">
                                  <div className="bg-slate-900 text-slate-100 border border-amber-500/60 text-xs font-normal py-2 px-3 rounded-xl shadow-2xl w-[280px] max-w-[calc(100vw-3rem)] whitespace-normal break-words text-left leading-relaxed">
                                    <div className="text-[10px] uppercase font-bold text-amber-400 mb-0.5 tracking-wider">
                                      Comment:
                                    </div>
                                    {note}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center space-x-1 flex-shrink-0">
                            {!note && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  if (isEditingThisComment) {
                                    setEditingCommentQId(null);
                                  } else {
                                    setEditingCommentQId(q.id);
                                    setCommentDraft('');
                                  }
                                }}
                                className="p-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-amber-300 transition-colors"
                                title="Add comment"
                              >
                                <MessageSquarePlus className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                raised ? 'bg-amber-500 text-slate-950 font-black shadow-sm' : 'bg-slate-800 text-slate-500'
                              }`}
                            >
                              {raised ? 'YES' : 'NO'}
                            </span>
                          </div>
                        </div>

                        {isEditingThisComment && (
                          <div
                            className="mt-2.5 pt-2 border-t border-slate-800 flex flex-col space-y-1.5 w-full"
                            onClick={e => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-between text-[10px] text-slate-400">
                              <span className="font-semibold text-amber-300">Response Comment</span>
                              {note && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSaveComment(q.id, '');
                                    setEditingCommentQId(null);
                                  }}
                                  className="text-rose-400 hover:text-rose-300 underline"
                                >
                                  Delete Comment
                                </button>
                              )}
                            </div>
                            <textarea
                              rows={2}
                              value={commentDraft}
                              onChange={e => setCommentDraft(e.target.value)}
                              placeholder="Type comment regarding hand-raise answer..."
                              autoFocus
                              className="w-full bg-slate-900 border border-slate-700 focus:border-amber-500 rounded-lg p-2 text-xs text-slate-100 placeholder-slate-500 outline-none resize-none leading-relaxed"
                            />
                            <div className="flex justify-end space-x-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setEditingCommentQId(null)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded text-[11px]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleSaveComment(q.id, commentDraft);
                                  setEditingCommentQId(null);
                                }}
                                className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded text-[11px]"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SECTION: RAPID NOTES */}
            <div data-tour="juror-notes">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  General Notes
                </label>
                <span className="text-[10px] text-slate-500 font-mono">
                  ` / Alt+→ next
                </span>
              </div>
              <textarea
                ref={notesRef}
                data-field="notes"
                rows={3}
                placeholder="Type notes during questioning, demeanor observations, quotes..."
                value={localNotes}
                onChange={handleNotesChange}
                onBlur={() => flushUpdates()}
                className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-xl p-2.5 text-xs text-slate-200 placeholder-slate-600 outline-none resize-none leading-relaxed overflow-hidden"
              />
            </div>

            {/* Delete Juror */}
            <div className="pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Permanently delete Juror #${juror.jurorNumber} (${juror.fullName}) from roster? (Use "Excuse (Hardship)" instead to keep clerk numbering intact.)`)) {
                    if (saveTimerRef.current) {
                      clearTimeout(saveTimerRef.current);
                      saveTimerRef.current = null;
                    }
                    pendingByJurorRef.current.delete(juror.id);
                    deleteJuror(juror.id);
                    setSelectedJurorId(null);
                  }
                }}
                className="w-full py-2 bg-slate-950 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-800 text-rose-400 rounded-lg text-xs font-medium flex items-center justify-center space-x-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Juror Record</span>
              </button>
            </div>
          </div>

          {/* Cause Challenge Modal */}
          {showCauseModal && (
            <div
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
              onClick={() => setShowCauseModal(false)}
            >
              <div
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4"
                onClick={e => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h3 className="font-bold text-slate-100 flex items-center space-x-2 text-sm">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <span>Challenge Juror #{juror.jurorNumber} for Cause</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowCauseModal(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    ✕
                  </button>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Challenge Raised By:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCauseRaisedBy('our_side')}
                      className={`py-1.5 rounded-lg text-xs font-semibold border ${
                        causeRaisedBy === 'our_side'
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      Our Side
                    </button>
                    <button
                      type="button"
                      onClick={() => setCauseRaisedBy('opponent')}
                      className={`py-1.5 rounded-lg text-xs font-semibold border ${
                        causeRaisedBy === 'opponent'
                          ? 'bg-slate-700 border-slate-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      Opposing Counsel
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Legal Grounds for Cause Challenge:
                  </label>
                  <textarea
                    rows={3}
                    placeholder="e.g. Juror stated inability to remain impartial or follow burden of proof..."
                    value={causeGrounds}
                    onChange={e => setCauseGrounds(e.target.value)}
                    autoFocus
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-slate-200 outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Judge's Ruling:
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setCauseRuling('granted')}
                      className={`py-1.5 rounded-lg text-xs font-semibold border ${
                        causeRuling === 'granted'
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      Granted (Excused)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCauseRuling('denied')}
                      className={`py-1.5 rounded-lg text-xs font-semibold border ${
                        causeRuling === 'denied'
                          ? 'bg-amber-600 border-amber-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      Denied (Preserved)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCauseRuling('pending')}
                      className={`py-1.5 rounded-lg text-xs font-semibold border ${
                        causeRuling === 'pending'
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      Pending
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Judge's Comment / Record Note (Optional):
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Rehabilitated at bench; objection preserved on record"
                    value={causeJudgeComment}
                    onChange={e => setCauseJudgeComment(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCauseModal(false)}
                    className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const grounds = causeGrounds.trim() || `${plaintiffLabel}/Defense challenge for bias`;
                      recordCauseChallenge(
                        juror.id,
                        grounds,
                        causeRuling,
                        causeJudgeComment.trim() || undefined,
                        causeRaisedBy
                      );
                      setShowCauseModal(false);
                      setCauseGrounds('');
                      setCauseJudgeComment('');
                    }}
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs"
                  >
                    Record Cause Ruling
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Hardship Dismissal Modal */}
          {showHardshipModal && (
            <div
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
              onClick={() => setShowHardshipModal(false)}
            >
              <div
                className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4"
                onClick={e => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h3 className="font-bold text-slate-100 flex items-center space-x-2 text-sm">
                    <UserMinus className="w-4 h-4 text-slate-300" />
                    <span>Excuse Juror #{juror.jurorNumber} (Hardship / Court)</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowHardshipModal(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-300 block">
                    Quick Reason (or enter custom below):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['Medical / Health', 'Financial Hardship', 'Childcare / Caregiving', 'Prepaid Travel / Work', 'Statutory Exemption'].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setHardshipReason(preset)}
                        className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                          hardshipReason === preset
                            ? 'bg-indigo-600 border-indigo-500 text-white font-semibold'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder="Reason for court excusal (optional)..."
                    value={hardshipReason}
                    onChange={e => setHardshipReason(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowHardshipModal(false)}
                    className="px-3 py-1.5 bg-slate-800 text-slate-300 rounded-lg text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dismissJuror(juror.id, hardshipReason.trim() || undefined);
                      setShowHardshipModal(false);
                      setHardshipReason('');
                    }}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs"
                  >
                    Excuse Juror
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
