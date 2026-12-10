import React, { useState, useRef, useLayoutEffect, useEffect } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { useCase } from '../../context/CaseContext';
import { JurorCard } from './JurorCard';
import { Tooltip } from '../common/Tooltip';
import {
  Users,
  Search,
  PlusCircle,
  ShieldCheck,
  ShieldAlert,
  Zap,
  Sparkles,
  Gavel,
  Grid,
  Trash2,
  Plus,
  Minus,
  X,
  Move,
  RotateCcw,
} from 'lucide-react';
import { isJurorEliminated, type Juror } from '../../types';

const TouchDraggableJuror: React.FC<{
  jurorId: string;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ jurorId, disabled, children }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `juror:${jurorId}`,
    data: { jurorId },
    disabled,
  });

  const style: React.CSSProperties | undefined = transform
    ? {
        transform: CSS.Translate.toString(transform),
        zIndex: isDragging ? 50 : undefined,
        opacity: isDragging ? 0.88 : undefined,
      }
    : undefined;

  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes} className="w-full h-full touch-manipulation">
      {children}
    </div>
  );
};

const TouchDroppableTarget: React.FC<{
  dropId: string;
  className?: string;
  activeClassName?: string;
  onClick?: () => void;
  onHtmlDragOver?: (e: React.DragEvent) => void;
  onHtmlDragLeave?: () => void;
  onHtmlDrop?: (e: React.DragEvent) => void;
  dataTour?: string;
  children: React.ReactNode;
}> = ({
  dropId,
  className = '',
  activeClassName = 'ring-2 ring-indigo-400',
  onClick,
  onHtmlDragOver,
  onHtmlDragLeave,
  onHtmlDrop,
  dataTour,
  children,
}) => {
  const { isOver, setNodeRef } = useDroppable({ id: dropId });
  return (
    <div
      ref={setNodeRef}
      data-tour={dataTour}
      onClick={onClick}
      onDragOver={onHtmlDragOver}
      onDragLeave={onHtmlDragLeave}
      onDrop={onHtmlDrop}
      className={`${className} ${isOver ? activeClassName : ''}`}
    >
      {children}
    </div>
  );
};

function getColumnSplits(totalCols: number, gutters: 'none' | '1'): number[] {
  if (gutters === 'none' || totalCols < 2) return [totalCols];
  const left = Math.ceil(totalCols / 2);
  const right = totalCols - left;
  return [left, right];
}

export const SeatingBoxView: React.FC = () => {
  const {
    activeCase,
    jurors,
    activeQuestionId,
    assignSeat,
    unseatJuror,
    recordPeremptoryStrike,
    recordCauseChallenge,
    prefillSequentialPanel,
    clearPanel,
    toggleAutoFillPanel,
    updateActiveCase,
    reorderGalleryJurors,
    moveJurorToGallerySpot,
    peremptoryStrikes,
  } = useCase();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );

  const [filter, setFilter] = useState<'all' | 'active' | 'positive' | 'negative' | 'struck'>('all');
  const [targetSeatModal, setTargetSeatModal] = useState<{ seatNumber: number; isAlternate: boolean } | null>(null);
  const [targetSeatSearch, setTargetSeatSearch] = useState('');
  const [draggedJurorId, setDraggedJurorId] = useState<string | null>(null);
  const [dragOverSeat, setDragOverSeat] = useState<string | null>(null);
  const [dragOverGalleryId, setDragOverGalleryId] = useState<string | null>(null);
  const [dragOverEmptyIndex, setDragOverEmptyIndex] = useState<number | null>(null);
  const [swappedJurorIds, setSwappedJurorIds] = useState<string[]>([]);
  const [confirmHoverStrike, setConfirmHoverStrike] = useState<{
    jurorId: string;
    action: 'cause' | 'plaintiff' | 'defense';
  } | null>(null);

  useEffect(() => {
    if (!confirmHoverStrike) return;
    const timer = setTimeout(() => setConfirmHoverStrike(null), 3500);
    return () => clearTimeout(timer);
  }, [confirmHoverStrike]);

  const panelRef = useRef<HTMLDivElement>(null);
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const prevAssignmentKeyRef = useRef<string | null>(null);
  const caseIdRef = useRef<string | undefined>(activeCase?.id);
  const animCleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset FLIP rect measurements when switching cases
  useEffect(() => {
    if (caseIdRef.current !== activeCase?.id) {
      caseIdRef.current = activeCase?.id;
      prevRectsRef.current.clear();
      prevAssignmentKeyRef.current = null;
    }
  }, [activeCase?.id]);

  // Fingerprint of current panel seat assignments (changes only on seat/pull/swap/strike, not note edits or drawer resize)
  const panelAssignmentKey = activeCase
    ? jurors
        .filter(j => j.seatNumber !== undefined)
        .map(j => `${j.id}:${j.isAlternate ? 'A' : 'S'}${j.seatNumber}`)
        .sort()
        .join('|')
    : '';

  // FLIP animation: smoothly animate juror cards sliding across the prospective panel
  useLayoutEffect(() => {
    if (!panelRef.current || !activeCase) return;

    const currentCards = panelRef.current.querySelectorAll<HTMLElement>('[data-panel-card-id]');
    const currentRects = new Map<string, DOMRect>();
    currentCards.forEach(el => {
      const id = el.getAttribute('data-panel-card-id');
      if (id) {
        currentRects.set(id, el.getBoundingClientRect());
      }
    });

    const prevKey = prevAssignmentKeyRef.current;
    const prevRects = prevRectsRef.current;
    prevAssignmentKeyRef.current = panelAssignmentKey;
    prevRectsRef.current = currentRects;

    // Skip animation on initial mount or when seat assignments did not change (e.g. note edits, drawer resize)
    if (prevKey === null || prevKey === panelAssignmentKey) {
      return;
    }

    if (animCleanupTimerRef.current) {
      clearTimeout(animCleanupTimerRef.current);
      animCleanupTimerRef.current = null;
    }

    const movedElements: { el: HTMLElement; deltaX: number; deltaY: number }[] = [];
    const newElements: HTMLElement[] = [];

    currentCards.forEach(el => {
      const id = el.getAttribute('data-panel-card-id');
      if (!id) return;
      const rect = currentRects.get(id);
      if (!rect) return;

      // Clear any leftover inline animation styles before measuring/inverting
      el.style.transform = '';
      el.style.transition = '';
      el.style.opacity = '';
      el.style.zIndex = '';

      const prevRect = prevRects.get(id);
      if (prevRect) {
        const deltaX = prevRect.left - rect.left;
        const deltaY = prevRect.top - rect.top;
        if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
          movedElements.push({ el, deltaX, deltaY });
        }
      } else {
        // Newly pulled into the panel from the pool or prefill
        newElements.push(el);
      }
    });

    if (movedElements.length === 0 && newElements.length === 0) return;

    // 1. Invert phase: place elements back at their previous visual position instantly
    movedElements.forEach(({ el, deltaX, deltaY }) => {
      el.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0)`;
      el.style.transition = 'none';
      el.style.zIndex = '30';
    });

    newElements.forEach(el => {
      el.style.transform = 'translate3d(40px, 12px, 0) scale(0.96)';
      el.style.opacity = '0';
      el.style.transition = 'none';
      el.style.zIndex = '25';
    });

    // Force reflow
    panelRef.current.getBoundingClientRect();

    // 2. Play phase: smoothly slide elements into their new positions
    const rafId = requestAnimationFrame(() => {
      movedElements.forEach(({ el }) => {
        el.style.transition = 'transform 480ms cubic-bezier(0.16, 1, 0.3, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      });

      newElements.forEach(el => {
        el.style.transition = 'transform 480ms cubic-bezier(0.16, 1, 0.3, 1), opacity 360ms ease-out';
        el.style.transform = 'translate3d(0, 0, 0) scale(1)';
        el.style.opacity = '1';
      });
    });

    animCleanupTimerRef.current = setTimeout(() => {
      movedElements.forEach(({ el }) => {
        el.style.transform = '';
        el.style.transition = '';
        el.style.zIndex = '';
      });
      newElements.forEach(el => {
        el.style.transform = '';
        el.style.transition = '';
        el.style.opacity = '';
        el.style.zIndex = '';
      });
      animCleanupTimerRef.current = null;
    }, 520);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [panelAssignmentKey, activeCase]);

  // Close target seat modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && targetSeatModal) {
        setTargetSeatModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [targetSeatModal]);

  if (!activeCase) return null;

  const boxSize = activeCase.boxSize || 6;
  const alternateCount = activeCase.alternateCount || 1;
  const autoFillEnabled = !!activeCase.autoFillPanel;
  const gridCols = activeCase.gridCols || 8;
  const gutters = (activeCase.galleryGutters === 'none' ? 'none' : '1') as 'none' | '1';
  const origin = activeCase.galleryOrigin || 'bottom-left';

  // Peremptory strike tracking (segregates main panel strikes from alternate strikes)
  const plaintiffStrikesUsed = peremptoryStrikes.filter(
    s => s.side === 'plaintiff_prosecution' && !s.isAlternateStrike
  ).length;
  const defenseStrikesUsed = peremptoryStrikes.filter(
    s => s.side === 'defense' && !s.isAlternateStrike
  ).length;
  const pAllowed = activeCase.plaintiffStrikesAllowed ?? 3;
  const dAllowed = activeCase.defenseStrikesAllowed ?? 3;
  const pRemaining = pAllowed - plaintiffStrikesUsed;
  const dRemaining = dAllowed - defenseStrikesUsed;
  const plaintiffLabel = activeCase.caseType === 'criminal' ? 'Prosecution' : 'Plaintiff';

  // Section 1 Row Calculation:
  // Regardless of how many jurors a panel has, fill every slot in div.mb-2 (up to 6)
  // before moving onto div.mb-4 and so on!
  const MAX_PANEL_ROW_SEATS = 6;
  const row1Seats = Array.from(
    { length: Math.min(boxSize, MAX_PANEL_ROW_SEATS) },
    (_, i) => i + 1
  );
  const row2Seats = boxSize > MAX_PANEL_ROW_SEATS
    ? Array.from(
        { length: Math.min(boxSize - MAX_PANEL_ROW_SEATS, MAX_PANEL_ROW_SEATS) },
        (_, i) => MAX_PANEL_ROW_SEATS + i + 1
      )
    : [];
  const row3Seats = boxSize > MAX_PANEL_ROW_SEATS * 2
    ? Array.from(
        { length: boxSize - MAX_PANEL_ROW_SEATS * 2 },
        (_, i) => MAX_PANEL_ROW_SEATS * 2 + i + 1
      )
    : [];

  const alternateSeats = Array.from({ length: alternateCount }, (_, i) => i + 1);

  // Map seated jurors
  const seatedMap = new Map<number, Juror>();
  const alternateMap = new Map<number, Juror>();
  
  jurors.forEach(j => {
    if (j.seatNumber !== undefined) {
      if (j.isAlternate) {
        alternateMap.set(j.seatNumber, j);
      } else {
        seatedMap.set(j.seatNumber, j);
      }
    }
  });

  // Filter matcher (determines if juror is highlighted or dimmed)
  const matchesFilter = (j: Juror): boolean => {
    if (filter === 'active') return !isJurorEliminated(j.status);
    if (filter === 'positive') return j.rating > 0;
    if (filter === 'negative') return j.rating < 0;
    if (filter === 'struck') return isJurorEliminated(j.status);

    return true;
  };

  // Unified @dnd-kit Touch + Pointer drop handler
  const handleDndKitDragEnd = (event: DragEndEvent) => {
    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    if (!activeId.startsWith('juror:') || !overId) return;
    const sourceJurorId = activeId.slice('juror:'.length);

    if (overId.startsWith('seat:') || overId.startsWith('alt:')) {
      const isAlt = overId.startsWith('alt:');
      const seatNum = parseInt(overId.split(':')[1], 10);
      if (!isNaN(seatNum)) {
        assignSeat(sourceJurorId, seatNum, isAlt);
      }
    } else if (overId.startsWith('gallery-juror:')) {
      const targetJurorId = overId.slice('gallery-juror:'.length);
      if (targetJurorId && targetJurorId !== sourceJurorId) {
        reorderGalleryJurors(sourceJurorId, targetJurorId);
      }
    } else if (overId.startsWith('gallery-empty:')) {
      const targetIdx = parseInt(overId.slice('gallery-empty:'.length), 10);
      if (!isNaN(targetIdx)) {
        moveJurorToGallerySpot(sourceJurorId, targetIdx);
      }
    }
  };

  // Drag and Drop handlers
  const handleDragStart = (e: React.DragEvent, jurorId: string) => {
    setDraggedJurorId(jurorId);
    e.dataTransfer.setData('text/plain', jurorId);
  };

  const handleSeatDrop = (seatNum: number, isAlt: boolean, e?: React.DragEvent) => {
    const sourceId = e?.dataTransfer?.getData('text/plain') || draggedJurorId;
    if (sourceId) {
      const existing = isAlt ? alternateMap.get(seatNum) : seatedMap.get(seatNum);
      assignSeat(sourceId, seatNum, isAlt);
      const affected = [sourceId];
      if (existing) affected.push(existing.id);
      setSwappedJurorIds(affected);
      setTimeout(() => setSwappedJurorIds([]), 800);
      setDraggedJurorId(null);
      setDragOverSeat(null);
    }
  };

  const handleGalleryDrop = (e: React.DragEvent, targetJuror: Juror) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain') || draggedJurorId;
    if (sourceId && sourceId !== targetJuror.id) {
      reorderGalleryJurors(sourceId, targetJuror.id);
      setSwappedJurorIds([sourceId, targetJuror.id]);
      setTimeout(() => setSwappedJurorIds([]), 800);
    }
    setDraggedJurorId(null);
    setDragOverGalleryId(null);
  };

  const handleGalleryEmptyDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain') || draggedJurorId;
    if (sourceId) {
      moveJurorToGallerySpot(sourceId, targetIndex);
      setSwappedJurorIds([sourceId]);
      setTimeout(() => setSwappedJurorIds([]), 800);
    }
    setDraggedJurorId(null);
    setDragOverEmptyIndex(null);
  };

  // Section 2 Gallery Calculations:
  const splits: number[] = getColumnSplits(gridCols, gutters);

  const jurorsMap = new Map(jurors.map(j => [j.id, j]));
  const galleryOrder = activeCase.galleryOrder;
  let slotJurors: (Juror | null)[] = [];

  if (galleryOrder && galleryOrder.length > 0) {
    slotJurors = galleryOrder.map(id => (id ? jurorsMap.get(id) || null : null));
    const placedIds = new Set(galleryOrder.filter(Boolean));
    const unplacedJurors = jurors
      .filter(j => !placedIds.has(j.id))
      .sort((a, b) => {
        const numA = parseInt(a.jurorNumber, 10);
        const numB = parseInt(b.jurorNumber, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return a.jurorNumber.localeCompare(b.jurorNumber);
      });
    let unplacedIdx = 0;
    for (let i = 0; i < slotJurors.length && unplacedIdx < unplacedJurors.length; i++) {
      if (slotJurors[i] === null) {
        slotJurors[i] = unplacedJurors[unplacedIdx++];
      }
    }
    while (unplacedIdx < unplacedJurors.length) {
      slotJurors.push(unplacedJurors[unplacedIdx++]);
    }
  } else {
    const sorted = [...jurors].sort((a, b) => {
      const numA = parseInt(a.jurorNumber, 10);
      const numB = parseInt(b.jurorNumber, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.jurorNumber.localeCompare(b.jurorNumber);
    });
    slotJurors = sorted;
  }

  const numRows = Math.max(1, Math.ceil(slotJurors.length / gridCols));
  const totalSlots = numRows * gridCols;
  while (slotJurors.length < totalSlots) {
    slotJurors.push(null);
  }

  const rowsData: { rowNumber: number; slots: { juror: Juror | null; slotIndex: number }[] }[] = [];
  for (let r = 0; r < numRows; r++) {
    const startIdx = r * gridCols;
    const rowSlots: { juror: Juror | null; slotIndex: number }[] = [];
    for (let c = 0; c < gridCols; c++) {
      const idx = startIdx + c;
      rowSlots.push({ juror: slotJurors[idx], slotIndex: idx });
    }
    if (origin === 'top-right') {
      rowSlots.reverse();
    }
    rowsData.push({ rowNumber: r + 1, slots: rowSlots });
  }

  const displayedRows = origin === 'bottom-left'
    ? [...rowsData].reverse()
    : rowsData;

  // Render a single seat slot in the Prospective Panel
  const renderSeatSlot = (seatNum: number, isAlt = false) => {
    const juror = isAlt ? alternateMap.get(seatNum) : seatedMap.get(seatNum);
    const label = isAlt ? `Alt ${seatNum}` : `Juror ${seatNum}`;
    const slotKey = `${isAlt ? 'alt' : 'seat'}-${seatNum}`;
    const dropKey = `${isAlt ? 'alt' : 'seat'}:${seatNum}`;
    const isOver = dragOverSeat === slotKey;

    if (juror) {
      const isDimmed = !matchesFilter(juror);
      return (
        <TouchDroppableTarget
          key={slotKey}
          dropId={dropKey}
          onHtmlDragOver={(e) => {
            e.preventDefault();
            setDragOverSeat(slotKey);
          }}
          onHtmlDragLeave={() => setDragOverSeat(null)}
          onHtmlDrop={(e) => {
            e.preventDefault();
            handleSeatDrop(seatNum, isAlt);
          }}
          className={`relative group rounded-xl min-h-[105px] ${
            isOver ? 'ring-2 ring-indigo-400' : ''
          }`}
        >
          {/* Card Wrapper with data-panel-card-id for FLIP sliding animation */}
          <div
            data-panel-card-id={juror.id}
            className="w-full h-full will-change-transform"
          >
            <TouchDraggableJuror jurorId={juror.id} disabled={Boolean(activeQuestionId)}>
              <JurorCard
                juror={juror}
                seatLabel={label}
                isDimmed={isDimmed}
                isDraggable={true}
                onDragStart={(e) => handleDragStart(e, juror.id)}
              />
            </TouchDraggableJuror>
          </div>

          {/* Strike for Cause button on top-left hover (2-step confirm guard) */}
          <div
            className={`absolute -top-2.5 -left-1 transition-opacity z-30 ${
              confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'cause'
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <Tooltip content="Challenge / Excuse for Cause (Click twice to confirm)" side="top" align="left">
              <button
                type="button"
                data-strike-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'cause') {
                    setConfirmHoverStrike(null);
                    recordCauseChallenge(
                      juror.id,
                      juror.strikeIntentNote || 'Excused for cause by court',
                      'granted'
                    );
                  } else {
                    setConfirmHoverStrike({ jurorId: juror.id, action: 'cause' });
                  }
                }}
                className={`border text-amber-100 rounded-full shadow transition-all flex items-center space-x-1 ${
                  confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'cause'
                    ? 'bg-amber-600 border-amber-300 text-slate-950 font-black text-[10px] px-2 py-0.5 ring-2 ring-amber-300'
                    : 'bg-amber-950 hover:bg-amber-800 border-amber-600 text-amber-200 p-1'
                }`}
                title="Challenge / Excuse for Cause"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'cause' && (
                  <span>Cause?</span>
                )}
              </button>
            </Tooltip>
          </div>

          {/* Quick Strike Buttons on top-right hover (2-step confirm guard) */}
          <div
            className={`absolute -top-2.5 right-1 flex items-center space-x-1 transition-opacity z-30 ${
              confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action !== 'cause'
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            <Tooltip
              content={
                pRemaining > 0
                  ? `Strike Peremptorily (${plaintiffLabel}) (${pRemaining} remaining — click twice)`
                  : pRemaining === 0
                  ? `Strike Peremptorily (${plaintiffLabel}) - 0 Remaining (Next is Excess)`
                  : `Strike Peremptorily (${plaintiffLabel}) - Extra (+${Math.abs(pRemaining)})`
              }
              side="top"
              align="right"
            >
              <button
                type="button"
                data-strike-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'plaintiff') {
                    setConfirmHoverStrike(null);
                    recordPeremptoryStrike(
                      juror.id,
                      'plaintiff_prosecution',
                      juror.strikeIntentNote || undefined
                    );
                  } else {
                    setConfirmHoverStrike({ jurorId: juror.id, action: 'plaintiff' });
                  }
                }}
                className={`relative rounded-full shadow transition-all border flex items-center space-x-1 ${
                  confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'plaintiff'
                    ? 'bg-rose-600 border-rose-300 text-white font-bold text-[10px] px-2 py-0.5 ring-2 ring-rose-300'
                    : pRemaining > 0
                    ? 'bg-rose-950 hover:bg-rose-800 border-rose-600 text-rose-200 p-1 cursor-pointer'
                    : pRemaining === 0
                    ? 'bg-amber-950/90 hover:bg-amber-800 border-amber-500 text-amber-200 ring-1 ring-amber-400/50 p-1 cursor-pointer'
                    : 'bg-amber-900 hover:bg-amber-800 border-amber-400 text-amber-100 ring-2 ring-amber-400/70 shadow-lg shadow-amber-950/60 p-1 cursor-pointer'
                }`}
                title={`Strike Peremptorily (${plaintiffLabel})`}
              >
                <Gavel className="w-3 h-3" />
                {confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'plaintiff' && (
                  <span>{activeCase.caseType === 'criminal' ? 'Pros?' : 'Plf?'}</span>
                )}
                {pRemaining < 0 && confirmHoverStrike?.jurorId !== juror.id && (
                  <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-slate-950 font-black text-[8px] px-1 rounded-full border border-amber-300 shadow leading-tight">
                    +{Math.abs(pRemaining)}
                  </span>
                )}
              </button>
            </Tooltip>

            <Tooltip
              content={
                dRemaining > 0
                  ? `Strike Peremptorily (Defense) (${dRemaining} remaining — click twice)`
                  : dRemaining === 0
                  ? 'Strike Peremptorily (Defense) - 0 Remaining (Next is Excess)'
                  : `Strike Peremptorily (Defense) - Extra (+${Math.abs(dRemaining)})`
              }
              side="top"
              align="right"
            >
              <button
                type="button"
                data-strike-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'defense') {
                    setConfirmHoverStrike(null);
                    recordPeremptoryStrike(
                      juror.id,
                      'defense',
                      juror.strikeIntentNote || undefined
                    );
                  } else {
                    setConfirmHoverStrike({ jurorId: juror.id, action: 'defense' });
                  }
                }}
                className={`relative rounded-full shadow transition-all border flex items-center space-x-1 ${
                  confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'defense'
                    ? 'bg-blue-600 border-blue-300 text-white font-bold text-[10px] px-2 py-0.5 ring-2 ring-blue-300'
                    : dRemaining > 0
                    ? 'bg-blue-950 hover:bg-blue-800 border-blue-600 text-blue-200 p-1 cursor-pointer'
                    : dRemaining === 0
                    ? 'bg-amber-950/90 hover:bg-amber-800 border-amber-500 text-amber-200 ring-1 ring-amber-400/50 p-1 cursor-pointer'
                    : 'bg-amber-900 hover:bg-amber-800 border-amber-400 text-amber-100 ring-2 ring-amber-400/70 shadow-lg shadow-amber-950/60 p-1 cursor-pointer'
                }`}
                title="Strike Peremptorily (Defense)"
              >
                <Gavel className="w-3 h-3" />
                {confirmHoverStrike?.jurorId === juror.id && confirmHoverStrike.action === 'defense' && (
                  <span>Def?</span>
                )}
                {dRemaining < 0 && confirmHoverStrike?.jurorId !== juror.id && (
                  <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-slate-950 font-black text-[8px] px-1 rounded-full border border-amber-300 shadow leading-tight">
                    +{Math.abs(dRemaining)}
                  </span>
                )}
              </button>
            </Tooltip>
          </div>
        </TouchDroppableTarget>
      );
    }

    return (
      <TouchDroppableTarget
        key={slotKey}
        dropId={dropKey}
        onClick={() => setTargetSeatModal({ seatNumber: seatNum, isAlternate: isAlt })}
        onHtmlDragOver={(e) => {
          e.preventDefault();
          setDragOverSeat(slotKey);
        }}
        onHtmlDragLeave={() => setDragOverSeat(null)}
        onHtmlDrop={(e) => {
          e.preventDefault();
          handleSeatDrop(seatNum, isAlt, e);
        }}
        activeClassName="border-indigo-400 bg-indigo-950/40 ring-2 ring-indigo-400/50"
        className={`h-[105px] border-2 border-dashed rounded-xl p-3 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
          isOver
            ? 'border-indigo-400 bg-indigo-950/40 ring-2 ring-indigo-400/50'
            : 'border-slate-800 hover:border-indigo-500/60 bg-slate-950/40 hover:bg-indigo-950/20'
        } group`}
      >
        <PlusCircle className="w-5 h-5 text-slate-500 group-hover:text-indigo-400 mb-1 transition-colors" />
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-indigo-300">
          {label}
        </span>
        <span className="text-[10px] text-slate-500 group-hover:text-indigo-400/80">
          Click to Seat
        </span>
      </TouchDroppableTarget>
    );
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDndKitDragEnd}>
      <div className="no-print flex-1 flex flex-col overflow-y-auto p-4 space-y-6 [overflow-anchor:none]">
      {/* SECTION 1: PROSPECTIVE PANEL */}
      <div ref={panelRef} className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center space-x-2">
            <Users className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-bold tracking-wide uppercase text-slate-200 flex items-center space-x-2">
                <span>Prospective Panel</span>
                <span className="text-xs px-2 py-0.2 rounded-full bg-slate-800 text-slate-300 font-mono">
                  {seatedMap.size} of {boxSize} Seated
                </span>
              </h2>
              <div className="text-[11px] text-slate-400 font-mono">
                Alternates: {alternateMap.size} / {alternateCount}
              </div>
            </div>
          </div>

          {/* Sequential Panel Prefill & Auto-refill Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Conditional Prefill or Clear Panel Button (mutually exclusive) */}
            {seatedMap.size > 0 || alternateMap.size > 0 ? (
              <button
                onClick={() => clearPanel()}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-rose-950/60 hover:border-rose-700/80 hover:text-rose-300 text-slate-300 border border-slate-700 rounded-lg text-xs font-semibold shadow-sm transition-all"
                title="Clear all seated jurors from the Prospective Panel and return them to the unseated pool"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Clear Panel</span>
              </button>
            ) : (
              <button
                onClick={() => prefillSequentialPanel(autoFillEnabled)}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow transition-colors"
                title="Pre-fill Prospective Panel with sequential unstruck jurors (Jurors 1, 2, ...)"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-200" />
                <span>Prefill Panel</span>
              </button>
            )}

            {/* Auto-fill Toggle */}
            <button
              onClick={toggleAutoFillPanel}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                autoFillEnabled
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 ring-2 ring-amber-500/30'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
              title="When enabled, if any seated panel juror is struck, remaining jurors slide and replacements are automatically pulled in!"
            >
              <Zap className={`w-3.5 h-3.5 ${autoFillEnabled ? 'text-amber-400 fill-amber-400' : 'text-slate-500'}`} />
              <span>Auto-Fill Panel: {autoFillEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {/* Row 1 / Primary Bench (Seats 1-6) */}
        {/* Fills every div.relative group.rounded-xl.transition-all in div.mb-2 before moving onto div.mb-4 */}
        <div data-tour="jury-box" className="mb-2">
          <div className="text-[11px] font-semibold uppercase text-slate-500 tracking-wider mb-1.5 px-1 flex items-center justify-between">
            <span>{boxSize > MAX_PANEL_ROW_SEATS ? 'Row 1 (Seats 1–6)' : 'Prospective Jury Box (Seats 1–6)'}</span>
            <span className="text-[10px] text-slate-600 font-mono">
              {row1Seats.filter(s => seatedMap.has(s)).length} / {row1Seats.length} Seated
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {row1Seats.map(num => renderSeatSlot(num, false))}
          </div>
        </div>

        {/* Row 2 (Seats 7-12, only if boxSize > 6) */}
        {row2Seats.length > 0 && (
          <div className="mb-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500 tracking-wider mb-1.5 px-1 flex items-center justify-between">
              <span>Row 2 (Seats 7–{MAX_PANEL_ROW_SEATS + row2Seats.length})</span>
              <span className="text-[10px] text-slate-600 font-mono">
                {row2Seats.filter(s => seatedMap.has(s)).length} / {row2Seats.length} Seated
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {row2Seats.map(num => renderSeatSlot(num, false))}
            </div>
          </div>
        )}

        {/* Row 3 (if boxSize > 12) */}
        {row3Seats.length > 0 && (
          <div className="mb-4">
            <div className="text-[11px] font-semibold uppercase text-slate-500 tracking-wider mb-1.5 px-1">
              <span>Row 3</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {row3Seats.map(num => renderSeatSlot(num, false))}
            </div>
          </div>
        )}

        {/* Alternates Bench */}
        <div className="pt-3 border-t border-slate-800/80">
          <div className="text-[11px] font-semibold uppercase text-purple-400 tracking-wider mb-2 px-1 flex items-center justify-between">
            <div className="flex items-center space-x-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Alternate Juror Bench</span>
              <span className="text-[10px] text-purple-300/70 font-mono">
                ({alternateMap.size} of {alternateCount} Seated)
              </span>
            </div>

            <div className="flex items-center space-x-1">
              <button
                type="button"
                onClick={() => {
                  if (alternateCount > 0) {
                    const lastAltJuror = alternateMap.get(alternateCount);
                    if (lastAltJuror) {
                      unseatJuror(lastAltJuror.id);
                    }
                    updateActiveCase({ alternateCount: alternateCount - 1 });
                  }
                }}
                disabled={alternateCount === 0}
                className="w-6 h-6 flex items-center justify-center rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-slate-300 hover:text-white border border-slate-700 transition-colors"
                title="Remove an alternate seat"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  updateActiveCase({ alternateCount: alternateCount + 1 });
                }}
                disabled={alternateCount >= 8}
                className="w-6 h-6 flex items-center justify-center rounded bg-purple-900/40 hover:bg-purple-800/60 border border-purple-700/60 text-purple-200 transition-colors"
                title="Add an alternate seat"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {alternateCount > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {alternateSeats.map(num => renderSeatSlot(num, true))}
            </div>
          ) : (
            <div className="text-center py-2.5 text-slate-500 text-[11px] border border-dashed border-slate-800 rounded-lg">
              No alternates configured. Click <span className="text-purple-400 font-bold">+</span> to add alternate seats.
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: VENIRE GALLERY GRID (Replaces plain pool) */}
      <div data-tour="jury-pool" className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 shadow-xl flex-1 flex flex-col space-y-4">
        {/* Gallery Controls Header */}
        <div className="sticky -top-4 z-20 bg-slate-900/95 backdrop-blur-md -mx-4 -mt-4 px-4 py-3 rounded-t-2xl border-b border-slate-800 shadow-md flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Grid className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="text-sm font-bold tracking-wide uppercase text-slate-200 flex items-center space-x-2">
                <span>Jury Pool</span>
                <span className="text-xs px-2 py-0.2 rounded-full bg-slate-800 text-slate-300 font-mono">
                  {jurors.length} Jurors
                </span>
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Filter Pills */}
            <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs">
              {(['all', 'active', 'positive', 'negative', 'struck'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-2 py-1 rounded capitalize transition-colors ${
                    filter === f
                      ? f === 'positive'
                        ? 'bg-emerald-950/80 text-emerald-300 font-medium'
                        : f === 'negative' || f === 'struck'
                        ? 'bg-rose-950/80 text-rose-300 font-medium'
                        : 'bg-indigo-600 text-white font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f === 'positive' ? 'Favorable' : f === 'negative' ? 'Unfavorable' : f}
                </button>
              ))}
            </div>

            {/* Courtroom Geometry & Aisle Adjusters */}
            <div data-tour="gallery-controls" className="flex items-center space-x-2 gap-y-1.5">
              {/* Vertical Aisle Walkway Simple On/Off Toggle */}
              <button
                type="button"
                onClick={() => updateActiveCase({ galleryGutters: gutters === 'none' ? '1' : 'none' })}
                className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  gutters === '1'
                    ? 'bg-indigo-950/70 border-indigo-600 text-indigo-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
                title={gutters === '1' ? 'Aisle is ON (click to turn OFF)' : 'Aisle is OFF (click to turn ON)'}
              >
                <span>Aisle</span>
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    gutters === '1' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {gutters === '1' ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Custom Column Selector */}
              <div className="flex items-center space-x-1.5 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800 text-xs text-slate-400">
                <label htmlFor="box-grid-cols" className="cursor-pointer">Cols:</label>
                <input
                  id="box-grid-cols"
                  type="number"
                  min={2}
                  max={30}
                  value={gridCols}
                  onChange={e => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val) && val >= 2 && val <= 30) {
                      updateActiveCase({ gridCols: val });
                    }
                  }}
                  className="w-12 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-200 font-semibold text-center outline-none focus:border-indigo-500"
                  title="Enter custom number of columns (2-30)"
                />
              </div>

              {activeCase.galleryOrder && activeCase.galleryOrder.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateActiveCase({ galleryOrder: undefined })}
                  className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg border border-amber-700/60 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50 text-xs font-medium transition-colors"
                  title="Reset custom dragged bench positions to sequential juror numbers"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Order</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Gallery Benches Canvas */}
        {jurors.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-xs">
            No jurors in gallery. Use the "Intake" button at the top to import a juror roster.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Top Label for Courtroom Orientation */}
            {origin === 'bottom-left' ? (
              <div className="text-center py-1 bg-slate-950/60 border border-dashed border-slate-800 rounded-lg text-[11px] font-semibold text-slate-500 uppercase tracking-widest">
                🚪 BACK OF COURTROOM / GALLERY ENTRANCE
              </div>
            ) : (
              <div className="text-center py-1.5 bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-900/40 rounded-xl text-xs font-bold text-indigo-300 uppercase tracking-widest shadow-inner">
                ⚖️ WELL OF COURT / COUNSEL TABLES & JUDGE’S BENCH
              </div>
            )}

            {/* Gallery Rows with optional central walkway aisle */}
            <div className="space-y-3">
              {displayedRows.map((row) => (
                <div key={row.rowNumber} className="flex items-center gap-2">
                  <div className="w-12 text-right text-[11px] font-mono text-slate-500 select-none">
                    Row {row.rowNumber}
                  </div>

                  <div className="flex-1 flex items-stretch gap-3">
                    {/* Render split banks (left and right sections if central aisle) */}
                    {(() => {
                      let colOffset = 0;
                      return splits.map((bankWidth, bankIdx) => {
                        const bankSlots = row.slots.slice(colOffset, colOffset + bankWidth);
                        const isLastBank = bankIdx === splits.length - 1;
                        colOffset += bankWidth;

                        return (
                          <React.Fragment key={bankIdx}>
                            {/* Bank Grid */}
                            <div
                              className="flex-1 grid gap-2.5"
                              style={{
                                gridTemplateColumns: `repeat(${bankWidth}, minmax(0, 1fr))`
                              }}
                            >
                              {bankSlots.map((slot) => {
                                const { juror, slotIndex } = slot;
                                if (!juror) {
                                  return (
                                    <TouchDroppableTarget
                                      key={`empty-${slotIndex}`}
                                      dropId={`gallery-empty:${slotIndex}`}
                                      onHtmlDragOver={(e) => {
                                        e.preventDefault();
                                        setDragOverEmptyIndex(slotIndex);
                                      }}
                                      onHtmlDragLeave={() => setDragOverEmptyIndex(null)}
                                      onHtmlDrop={(e) => handleGalleryEmptyDrop(e, slotIndex)}
                                      activeClassName="border-indigo-500/80 bg-indigo-950/40 text-indigo-300"
                                      className={`h-[105px] border border-dashed rounded-xl transition-all flex flex-col items-center justify-center p-2 text-center select-none ${
                                        dragOverEmptyIndex === slotIndex
                                          ? 'border-indigo-500/80 bg-indigo-950/40 text-indigo-300'
                                          : 'border-slate-800/80 bg-slate-950/20 text-slate-500 hover:border-slate-700 hover:text-slate-400'
                                      }`}
                                    >
                                      <Move className="w-4 h-4 mb-1 opacity-50" />
                                      <span className="text-[10px] font-medium leading-tight">
                                        Drag & drop juror here
                                      </span>
                                    </TouchDroppableTarget>
                                  );
                                }

                                const isDimmed = !matchesFilter(juror);
                                const isOver = dragOverGalleryId === juror.id;

                                return (
                                  <TouchDroppableTarget
                                    key={juror.id}
                                    dropId={`gallery-juror:${juror.id}`}
                                    dataTour="gallery-juror-card"
                                    onHtmlDragOver={(e) => {
                                      e.preventDefault();
                                      setDragOverGalleryId(juror.id);
                                    }}
                                    onHtmlDragLeave={() => setDragOverGalleryId(null)}
                                    onHtmlDrop={(e) => handleGalleryDrop(e, juror)}
                                    activeClassName="ring-2 ring-indigo-400 scale-[1.03] z-10"
                                    className={`relative group rounded-xl transition-all duration-200 ${
                                      isOver ? 'ring-2 ring-indigo-400 scale-[1.03] z-10' : ''
                                    }`}
                                  >
                                    <TouchDraggableJuror jurorId={juror.id} disabled={Boolean(activeQuestionId)}>
                                      <JurorCard
                                        juror={juror}
                                        isDimmed={isDimmed}
                                        isDraggable={true}
                                        onDragStart={(e) => handleDragStart(e, juror.id)}
                                      />
                                    </TouchDraggableJuror>
                                  </TouchDroppableTarget>
                                );
                              })}
                            </div>

                            {/* Clean Walkway Aisle between banks */}
                            {!isLastBank && (
                              <div className="w-9 self-stretch flex flex-col items-center justify-center relative select-none">
                                <div className="w-1.5 h-full rounded-full bg-slate-800/80 border border-slate-700/50" />
                                <span className="absolute top-1/2 -translate-y-1/2 -rotate-90 text-[8px] font-mono tracking-widest text-slate-500 uppercase whitespace-nowrap pointer-events-none">
                                  AISLE
                                </span>
                              </div>
                            )}
                          </React.Fragment>
                        );
                      });
                    })()}
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom Label for Courtroom Orientation */}
            {origin === 'bottom-left' ? (
              <div className="text-center py-2 bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-900/40 rounded-xl text-xs font-bold text-indigo-300 uppercase tracking-widest shadow-inner">
                ⚖️ WELL OF COURT / COUNSEL TABLES & JUDGE’S BENCH
              </div>
            ) : origin === 'top-right' ? (
              <div className="text-center py-1 bg-slate-950/60 border border-dashed border-slate-800 rounded-lg text-[11px] font-semibold text-slate-500 uppercase tracking-widest">
                🚪 BACK OF COURTROOM (Observer Seated Here)
              </div>
            ) : (
              <div className="text-center py-1 bg-slate-950/60 border border-dashed border-slate-800 rounded-lg text-[11px] font-semibold text-slate-500 uppercase tracking-widest">
                🚪 BACK OF COURTROOM / GALLERY ENTRANCE
              </div>
            )}
          </div>
        )}
      </div>

      {/* Target Seat Modal to select & seat a specific juror */}
      {targetSeatModal && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setTargetSeatModal(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-5 space-y-4 max-h-[85vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-100 flex items-center space-x-2">
                  <span>Seat Juror into</span>
                  <span className="px-2 py-0.5 rounded bg-indigo-950 border border-indigo-700/60 text-indigo-300 font-mono text-sm">
                    {targetSeatModal.isAlternate ? `Alternate ${targetSeatModal.seatNumber}` : `Panel Seat ${targetSeatModal.seatNumber}`}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Select an unstruck pool juror to place into this seat.
                </p>
              </div>
              <button
                onClick={() => setTargetSeatModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                autoFocus
                placeholder="Filter by juror #, name, occupation..."
                value={targetSeatSearch}
                onChange={e => setTargetSeatSearch(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 outline-none"
              />
            </div>

            {/* Juror List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[200px]">
              {(() => {
                const eligiblePoolJurors = jurors.filter(j => {
                  if (isJurorEliminated(j.status) || j.seatNumber !== undefined) return false;
                  if (!targetSeatSearch.trim()) return true;
                  const q = targetSeatSearch.toLowerCase();
                  return (
                    j.jurorNumber.toLowerCase().includes(q) ||
                    (j.fullName && j.fullName.toLowerCase().includes(q)) ||
                    (j.occupation && j.occupation.toLowerCase().includes(q)) ||
                    (j.notes && j.notes.toLowerCase().includes(q))
                  );
                });

                if (eligiblePoolJurors.length === 0) {
                  return (
                    <div className="text-center py-10 text-xs text-slate-500">
                      No unstruck pool jurors available to seat.
                    </div>
                  );
                }

                return eligiblePoolJurors.map(juror => (
                  <div
                    key={juror.id}
                    onClick={() => {
                      assignSeat(juror.id, targetSeatModal.seatNumber, targetSeatModal.isAlternate);
                      setTargetSeatModal(null);
                      setTargetSeatSearch('');
                    }}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-950/70 hover:bg-indigo-950/40 border border-slate-800 hover:border-indigo-500/60 cursor-pointer transition-all group"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <span className="text-sm font-extrabold font-mono text-indigo-400 bg-indigo-950/60 border border-indigo-800/60 px-2 py-1 rounded-lg">
                        #{juror.jurorNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-200 group-hover:text-white truncate">
                          {juror.fullName || `Juror #${juror.jurorNumber}`}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {juror.occupation || 'No occupation'} {(juror.areaOfCounty || juror.cityState) ? `• ${juror.areaOfCounty || juror.cityState}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      {juror.rating !== 0 && (
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          juror.rating > 0
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                            : 'bg-rose-950 text-rose-300 border border-rose-700'
                        }`}>
                          {juror.rating > 0 ? `+${juror.rating}` : juror.rating}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-indigo-400 group-hover:text-indigo-300 px-2.5 py-1 rounded-lg bg-slate-900 group-hover:bg-indigo-900/60 border border-slate-800 group-hover:border-indigo-700/60 transition-colors">
                        Seat Here →
                      </span>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}
      </div>
    </DndContext>
  );
};
