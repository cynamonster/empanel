import React, { useState, useEffect, useMemo } from 'react';
import { useCase } from '../../context/CaseContext';
import { PodiumJurorCard } from './PodiumJurorCard';
import { isJurorEliminated, type Juror } from '../../types';
import {
  Radio,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  MessageSquare,
  X,
  User,
  Scale,
  Hand,
  FileText,
  Unlink,
  ShieldAlert,
  Gavel,
  LayoutGrid,
  Users,
  Send,
  Check,
} from 'lucide-react';

interface PodiumViewProps {
  onOpenPairModal?: (tab?: 'host' | 'viewer') => void;
}

function getColumnSplits(totalCols: number, gutters: 'none' | '1'): number[] {
  if (gutters === 'none' || totalCols < 2) return [totalCols];
  const left = Math.ceil(totalCols / 2);
  const right = totalCols - left;
  return [left, right];
}

export const PodiumView: React.FC<PodiumViewProps> = () => {
  const {
    activeCase,
    jurors,
    questions,
    activeQuestionId,
    activeWhisper,
    dismissWhisper,
    sendWhisper,
    syncStatus,
    changeSyncRole,
    disconnectSync,
  } = useCase();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [highContrastLight, setHighContrastLight] = useState(false);
  const [spotlightJurorId, setSpotlightJurorId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  const [podiumSection, setPodiumSection] = useState<'all' | 'box' | 'gallery'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'box' : 'all'
  );
  const [replyText, setReplyText] = useState('');
  const [replySent, setReplySent] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      if (!isInput && e.key === ' ' && activeWhisper) {
        e.preventDefault();
        dismissWhisper(activeWhisper.id);
      } else if (e.key === 'Escape' && spotlightJurorId) {
        setSpotlightJurorId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeWhisper, spotlightJurorId]);

  const gridCols = activeCase?.gridCols || 8;
  const boxSize = activeCase?.boxSize || 6;
  const alternateCount = activeCase?.alternateCount ?? 1;
  const gutters = (activeCase?.galleryGutters === 'none' ? 'none' : '1') as 'none' | '1';
  const origin = activeCase?.galleryOrigin || 'bottom-left';

  const splits = useMemo(() => getColumnSplits(gridCols, gutters), [gridCols, gutters]);

  // Seated Jury Box + Alternates
  const seatedPanel = useMemo(() => {
    const panel = jurors
      .filter(j => j.seatNumber !== undefined && !j.isAlternate && !isJurorEliminated(j.status))
      .sort((a, b) => (a.seatNumber || 0) - (b.seatNumber || 0));
    const alts = jurors
      .filter(j => j.seatNumber !== undefined && j.isAlternate && !isJurorEliminated(j.status))
      .sort((a, b) => (a.seatNumber || 0) - (b.seatNumber || 0));
    return { panel, alts };
  }, [jurors]);

  // Preserve exact galleryOrder slots (including null gaps) so coordinates match counsel table
  const slotJurors = useMemo(() => {
    const jurorsMap = new Map(jurors.map(j => [j.id, j]));
    const galleryOrder = activeCase?.galleryOrder;
    let slots: (Juror | null)[] = [];

    if (galleryOrder && galleryOrder.length > 0) {
      slots = galleryOrder.map(id => (id ? jurorsMap.get(id) || null : null));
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
      for (let i = 0; i < slots.length && unplacedIdx < unplacedJurors.length; i++) {
        if (slots[i] === null) {
          slots[i] = unplacedJurors[unplacedIdx++];
        }
      }
      while (unplacedIdx < unplacedJurors.length) {
        slots.push(unplacedJurors[unplacedIdx++]);
      }
    } else {
      slots = [...jurors].sort((a, b) => {
        const numA = parseInt(a.jurorNumber, 10);
        const numB = parseInt(b.jurorNumber, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return a.jurorNumber.localeCompare(b.jurorNumber);
      });
    }

    const totalRows = Math.max(1, Math.ceil(slots.length / gridCols));
    const totalSlots = totalRows * gridCols;
    const padded = [...slots];
    while (padded.length < totalSlots) {
      padded.push(null);
    }
    return padded;
  }, [jurors, activeCase?.galleryOrder, gridCols]);

  const numRows = Math.max(1, Math.ceil(slotJurors.length / gridCols));
  const rowsData = useMemo(() => {
    const rows: { rowNumber: number; jurors: (Juror | null)[] }[] = [];
    for (let r = 0; r < numRows; r++) {
      const startIdx = r * gridCols;
      const rowJurors: (Juror | null)[] = [];
      for (let c = 0; c < gridCols; c++) {
        rowJurors.push(slotJurors[startIdx + c] || null);
      }
      if (origin === 'top-right') {
        rowJurors.reverse();
      }
      rows.push({ rowNumber: r + 1, jurors: rowJurors });
    }
    return origin === 'bottom-left' ? [...rows].reverse() : rows;
  }, [numRows, gridCols, slotJurors, origin]);

  if (!activeCase) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-950 text-slate-200 gap-3 font-sans p-6 text-center">
        <Radio className="w-10 h-10 text-indigo-400 animate-pulse" />
        <div className="text-base font-semibold text-slate-200">Connecting to Courtroom Session...</div>
        <div className="text-xs text-slate-400 font-mono">Syncing live jury pool data with table console</div>
        <button
          type="button"
          onClick={() => disconnectSync()}
          className="mt-4 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold transition-colors flex items-center gap-1.5"
        >
          <Unlink className="w-3.5 h-3.5 text-rose-400" />
          <span>Cancel & Return to Table Console</span>
        </button>
      </div>
    );
  }

  const activeQuestion = questions.find(q => q.id === activeQuestionId);
  const totalRaisedHands = activeQuestionId
    ? jurors.filter(j => j.responses?.[activeQuestionId]?.answeredYes).length
    : 0;
  const spotlightJuror = jurors.find(j => j.id === spotlightJurorId);

  const themeClasses = highContrastLight
    ? 'bg-slate-100 text-slate-900'
    : 'bg-slate-950 text-slate-100';

  const handleReplySend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    await sendWhisper(replyText.trim());
    setReplyText('');
    setReplySent(true);
    setTimeout(() => setReplySent(false), 1500);
  };

  const showBoxSection = podiumSection === 'all' || podiumSection === 'box';
  const showGallerySection = podiumSection === 'all' || podiumSection === 'gallery';

  return (
    <div className={`h-screen w-screen overflow-hidden flex flex-col font-sans transition-colors duration-150 ${themeClasses}`}>
      {/* Top Lectern HUD */}
      <header
        className={`px-3 sm:px-6 py-2 sm:py-2.5 border-b flex items-center justify-between gap-2 shadow-md relative z-20 ${
          highContrastLight ? 'bg-white border-slate-300' : 'bg-slate-900/95 border-slate-800'
        }`}
      >
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
          <div className="flex items-center space-x-1.5 text-indigo-500 font-black tracking-tight text-sm sm:text-lg shrink-0">
            <Scale className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span className="hidden sm:inline">EMPANEL</span>
          </div>

          {/* Section Switcher: All / Jury Box / Pool */}
          <div
            className={`flex items-center p-0.5 rounded-lg border text-[11px] font-semibold ${
              highContrastLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-950 border-slate-800'
            }`}
          >
            {(['all', 'box', 'gallery'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setPodiumSection(mode)}
                className={`px-2 py-1 rounded-md transition-colors ${
                  podiumSection === mode
                    ? 'bg-indigo-600 text-white'
                    : highContrastLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === 'all' ? 'All' : mode === 'box' ? `Box (${seatedPanel.panel.length})` : `Pool (${jurors.length})`}
              </button>
            ))}
          </div>
        </div>

        {/* Sync Status Badge & Action Controls */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
          <div
            className={`flex items-center space-x-1.5 px-2 py-1 border rounded-lg text-[11px] font-mono ${
              highContrastLight ? 'bg-slate-100 border-slate-300 text-slate-800' : 'bg-slate-800/80 border-slate-700/80 text-slate-300'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                syncStatus === 'connected_p2p'
                  ? 'bg-emerald-500 animate-pulse'
                  : syncStatus === 'connected_relay'
                  ? 'bg-amber-400'
                  : syncStatus === 'reconnecting'
                  ? 'bg-amber-500 animate-ping'
                  : 'bg-slate-500'
              }`}
            />
            <span>
              {syncStatus === 'connected_p2p'
                ? 'Direct'
                : syncStatus === 'connected_relay'
                ? 'Relay'
                : syncStatus === 'reconnecting'
                ? 'Syncing...'
                : 'Local'}
            </span>
          </div>

          {/* High-Contrast Lectern Light Mode Toggle */}
          <button
            type="button"
            onClick={() => setHighContrastLight(!highContrastLight)}
            title="Toggle High-Contrast Lectern Light Mode"
            className={`p-1.5 sm:p-2 rounded-lg border transition-colors ${
              highContrastLight
                ? 'bg-slate-200 border-slate-300 text-slate-800'
                : 'bg-slate-800 hover:bg-slate-750 border-slate-700 text-slate-300'
            }`}
          >
            {highContrastLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
          </button>

          {/* Switch to Second Chair Table Console */}
          <button
            type="button"
            onClick={() => changeSyncRole('second_chair')}
            title="Switch to Second Chair Table Console"
            className="flex items-center space-x-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-400 text-xs font-semibold transition-colors"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Table Console</span>
          </button>

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className={`hidden sm:inline-flex p-2 rounded-lg border transition-colors ${
              highContrastLight
                ? 'bg-slate-200 border-slate-300 text-slate-800'
                : 'bg-slate-800 hover:bg-slate-750 border-slate-700 text-slate-300'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          {/* Disconnect Button */}
          <button
            type="button"
            onClick={() => {
              if (confirm('Disconnect this viewer session and return to table console?')) {
                disconnectSync();
              }
            }}
            title="Disconnect viewer session"
            className="flex items-center space-x-1 px-2 sm:px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-400 text-xs font-semibold transition-colors"
          >
            <Unlink className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Disconnect</span>
          </button>
        </div>
      </header>

      {/* Real-time Second Chair Prompter / Whisper Alert Banner */}
      {activeWhisper && !activeWhisper.dismissed && (
        <div className="absolute top-14 left-3 right-3 md:left-8 md:right-8 z-40 max-w-4xl mx-auto px-4 sm:px-6 py-3.5 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 text-slate-950 shadow-2xl rounded-2xl flex items-start sm:items-center justify-between gap-3 border-2 border-amber-200 animate-in slide-in-from-top-4 duration-200">
          <div className="flex items-start sm:items-center space-x-3 flex-1 min-w-0">
            <div className="p-2 bg-slate-950/15 rounded-xl flex-shrink-0">
              <MessageSquare className="w-5 h-5 text-slate-950 font-bold" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-900/80">
                Message from {activeWhisper.author || 'Counsel Table'}
              </div>
              <div className="text-base sm:text-xl font-extrabold tracking-tight text-slate-950 break-words whitespace-normal leading-snug">
                {activeWhisper.text}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dismissWhisper(activeWhisper.id)}
            className="px-3.5 py-2 bg-slate-950 hover:bg-slate-900 text-amber-300 font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 flex-shrink-0"
          >
            <span>Dismiss</span>
            <span className="font-mono text-[10px] opacity-70 bg-slate-800 px-1.5 py-0.5 rounded hidden sm:inline">
              Space
            </span>
          </button>
        </div>
      )}

      {/* Active Group Question Banner (Synced Live from Counsel Table) */}
      {activeQuestion && (
        <div
          className={`px-4 sm:px-6 py-2.5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            highContrastLight
              ? 'bg-indigo-50 border-indigo-200 text-slate-900'
              : 'bg-indigo-950/50 border-indigo-500/30 text-slate-100'
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <span className="px-2 py-0.5 bg-indigo-600 text-white rounded-md text-xs font-mono font-bold shrink-0">
              Q{activeQuestion.order || 1}
            </span>
            <span className="text-xs sm:text-sm md:text-base font-bold leading-snug">
              {activeQuestion.text}
            </span>
          </div>

          <div className="flex items-center space-x-1.5 px-3 py-1 bg-amber-500 text-slate-950 rounded-xl text-xs sm:text-sm font-black shrink-0 self-start sm:self-auto">
            <Hand className="w-3.5 h-3.5 fill-slate-950" />
            <span>{totalRaisedHands} Raised Hands</span>
          </div>
        </div>
      )}

      {/* Main Lectern Canvas */}
      <main className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6 space-y-5">
        {/* SECTION 1: PROSPECTIVE JURY BOX & ALTERNATES */}
        {showBoxSection && (seatedPanel.panel.length > 0 || seatedPanel.alts.length > 0) && (
          <section
            className={`rounded-2xl border p-3 sm:p-4 space-y-3 ${
              highContrastLight ? 'bg-white border-slate-300 shadow-sm' : 'bg-slate-900/70 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Users className="w-4 h-4 text-indigo-500" />
                <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider">
                  Prospective Jury Box ({seatedPanel.panel.length} of {boxSize} Seated
                  {alternateCount > 0 ? ` • ${seatedPanel.alts.length}/${alternateCount} Alt` : ''})
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {seatedPanel.panel.map(juror => (
                <PodiumJurorCard
                  key={`box-${juror.id}`}
                  juror={juror}
                  caseType={activeCase.caseType}
                  highContrastLight={highContrastLight}
                  compactListMode={isMobile}
                  seatLabel={`Seat ${juror.seatNumber}`}
                  isAlternate={false}
                  activeQuestionId={activeQuestionId}
                  onSelect={() => setSpotlightJurorId(juror.id)}
                  isSelected={spotlightJurorId === juror.id}
                />
              ))}
              {seatedPanel.alts.map(juror => (
                <PodiumJurorCard
                  key={`alt-${juror.id}`}
                  juror={juror}
                  caseType={activeCase.caseType}
                  highContrastLight={highContrastLight}
                  compactListMode={isMobile}
                  seatLabel={`Alt ${juror.seatNumber}`}
                  isAlternate={true}
                  activeQuestionId={activeQuestionId}
                  onSelect={() => setSpotlightJurorId(juror.id)}
                  isSelected={spotlightJurorId === juror.id}
                />
              ))}
            </div>
          </section>
        )}

        {/* SECTION 2: VENIRE POOL (Readable 2-col card deck on mobile; Courtroom Bench Map on tablet/desktop) */}
        {showGallerySection && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider opacity-80">
                {isMobile ? `Venire Jury Pool (${jurors.length})` : `Courtroom Gallery Bench Map (${jurors.length})`}
              </h2>
            </div>

            {isMobile ? (
              <div className="grid grid-cols-2 gap-2.5">
                {slotJurors
                  .filter((j): j is Juror => j !== null)
                  .map(juror => {
                    const seatLabel =
                      juror.seatNumber !== undefined
                        ? juror.isAlternate
                          ? `Alt ${juror.seatNumber}`
                          : `Seat ${juror.seatNumber}`
                        : 'Pool';
                    return (
                      <PodiumJurorCard
                        key={juror.id}
                        juror={juror}
                        caseType={activeCase.caseType}
                        highContrastLight={highContrastLight}
                        compactListMode={true}
                        seatLabel={seatLabel}
                        isAlternate={juror.isAlternate}
                        activeQuestionId={activeQuestionId}
                        onSelect={() => setSpotlightJurorId(juror.id)}
                        isSelected={spotlightJurorId === juror.id}
                      />
                    );
                  })}
              </div>
            ) : (
              <div className="space-y-3">
                {rowsData.map(row => (
                  <div key={row.rowNumber} className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
                    {(() => {
                      let colOffset = 0;
                      return splits.map((bankWidth, bankIdx) => {
                        const bankJurors = row.jurors.slice(colOffset, colOffset + bankWidth);
                        const isLastBank = bankIdx === splits.length - 1;
                        colOffset += bankWidth;

                        return (
                          <React.Fragment key={bankIdx}>
                            <div
                              className="flex-1 grid gap-2.5 min-w-[280px]"
                              style={{
                                gridTemplateColumns: `repeat(${bankWidth}, minmax(130px, 1fr))`,
                              }}
                            >
                              {bankJurors.map((juror, cIdx) => {
                                if (!juror) {
                                  return (
                                    <div
                                      key={`empty-${cIdx}`}
                                      className={`min-h-[142px] border border-dashed rounded-2xl ${
                                        highContrastLight
                                          ? 'border-slate-300 bg-slate-200/40'
                                          : 'border-slate-800 bg-slate-950/20'
                                      }`}
                                    />
                                  );
                                }

                                const seatLabel =
                                  juror.seatNumber !== undefined
                                    ? juror.isAlternate
                                      ? `Alt ${juror.seatNumber}`
                                      : `Seat ${juror.seatNumber}`
                                    : 'Pool';

                                return (
                                  <PodiumJurorCard
                                    key={juror.id}
                                    juror={juror}
                                    caseType={activeCase.caseType}
                                    highContrastLight={highContrastLight}
                                    seatLabel={seatLabel}
                                    isAlternate={juror.isAlternate}
                                    activeQuestionId={activeQuestionId}
                                    onSelect={() => setSpotlightJurorId(juror.id)}
                                    isSelected={spotlightJurorId === juror.id}
                                  />
                                );
                              })}
                            </div>

                            {!isLastBank && (
                              <div className="flex flex-col items-center justify-center px-1.5 select-none shrink-0">
                                <div className="h-full border-r-2 border-dashed border-slate-700/50" />
                                <span className="text-[9px] font-mono tracking-widest text-slate-500 uppercase rotate-90 my-2">
                                  Aisle
                                </span>
                                <div className="h-full border-r-2 border-dashed border-slate-700/50" />
                              </div>
                            )}
                          </React.Fragment>
                        );
                      });
                    })()}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Two-Way Silent Reply Bar (Podium -> Counsel Table) */}
      {(syncStatus === 'connected_p2p' || syncStatus === 'connected_relay') && (
        <form
          onSubmit={handleReplySend}
          className={`px-3 sm:px-6 py-2 border-t flex items-center gap-2 text-xs z-20 ${
            highContrastLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-800'
          }`}
        >
          <div className="max-w-3xl mx-auto w-full flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" />
            <input
              type="text"
              value={replyText}
              onChange={e => setReplyText(e.target.value)}
              placeholder="Silent whisper back to counsel table..."
              className={`flex-1 min-w-0 rounded-lg px-3 py-1.5 border outline-none ${
                highContrastLight
                  ? 'bg-slate-100 border-slate-300 text-slate-900 focus:border-indigo-600'
                  : 'bg-slate-950 border-slate-700 text-slate-200 focus:border-indigo-500'
              }`}
            />
            <button
              type="submit"
              disabled={!replyText.trim()}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-30 text-white font-semibold rounded-lg flex items-center gap-1 shrink-0"
            >
              {replySent ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Whisper Table</span>
            </button>
          </div>
        </form>
      )}

      {/* Hot-Seat Spotlight Dossier Modal */}
      {spotlightJuror && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-end"
          onClick={() => setSpotlightJurorId(null)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-slate-900 text-slate-100 border-l border-slate-750 w-full max-w-lg h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200"
          >
            <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
              <div className="flex items-center gap-3 min-w-0">
                <div className="font-mono text-2xl sm:text-3xl font-black text-indigo-400 bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700 shrink-0">
                  #{spotlightJuror.jurorNumber}
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-100 truncate">
                    {spotlightJuror.fullName}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {spotlightJuror.seatNumber !== undefined
                      ? spotlightJuror.isAlternate
                        ? `Alternate ${spotlightJuror.seatNumber}`
                        : `Panel Seat ${spotlightJuror.seatNumber}`
                      : 'Jury Pool'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSpotlightJurorId(null)}
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {((spotlightJuror.strikeIntent && spotlightJuror.strikeIntent !== 'none') ||
                spotlightJuror.strikeIntentNote) && (
                <div
                  className={`p-4 rounded-xl border flex flex-col gap-2 ${
                    spotlightJuror.strikeIntent === 'strike_cause'
                      ? 'bg-amber-950/40 border-amber-500/50 text-amber-200'
                      : spotlightJuror.strikeIntent === 'strike_peremptory'
                      ? 'bg-blue-950/40 border-blue-500/50 text-blue-200'
                      : 'bg-slate-900 border-slate-750 text-slate-200'
                  }`}
                >
                  <span className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    {spotlightJuror.strikeIntent === 'strike_cause' ? (
                      <>
                        <ShieldAlert className="w-4 h-4 text-amber-400" />
                        <span>Second Chair Plan: Strike For Cause</span>
                      </>
                    ) : spotlightJuror.strikeIntent === 'strike_peremptory' ? (
                      <>
                        <Gavel className="w-4 h-4 text-blue-400" />
                        <span>Second Chair Plan: Peremptory Strike</span>
                      </>
                    ) : (
                      <>
                        <Gavel className="w-4 h-4 text-slate-400" />
                        <span>Second Chair Strike Assessment Notes</span>
                      </>
                    )}
                  </span>
                  {spotlightJuror.strikeIntentNote && (
                    <p className="text-xs italic bg-slate-900/80 p-2.5 rounded-lg border border-slate-800 text-slate-200 leading-relaxed">
                      "{spotlightJuror.strikeIntentNote}"
                    </p>
                  )}
                </div>
              )}

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <User className="w-4 h-4 text-indigo-400" />
                  Juror Background
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Occupation:</span>
                    <span className="font-semibold text-slate-200">{spotlightJuror.occupation || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Employer:</span>
                    <span className="font-semibold text-slate-200">{spotlightJuror.employer || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Age / Gender:</span>
                    <span className="font-semibold text-slate-200">
                      {spotlightJuror.age || '—'} / {spotlightJuror.gender || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Location:</span>
                    <span className="font-semibold text-slate-200">
                      {spotlightJuror.cityOrZip || spotlightJuror.cityState || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Education:</span>
                    <span className="font-semibold text-slate-200">{spotlightJuror.education || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Prior Jury Service:</span>
                    <span className="font-semibold text-slate-200">{spotlightJuror.priorJuryService || 'None'}</span>
                  </div>
                </div>
              </div>

              {spotlightJuror.notes && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-amber-400" />
                    Second Chair Tactical Notes
                  </h3>
                  <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {spotlightJuror.notes}
                  </p>
                </div>
              )}

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Hand className="w-4 h-4 text-emerald-400" />
                  Question Hand-Raise Responses
                </h3>
                <div className="space-y-2">
                  {questions.map(q => {
                    const resp = spotlightJuror.responses?.[q.id];
                    const isYes = !!resp?.answeredYes;
                    return (
                      <div
                        key={q.id}
                        className={`p-3 rounded-lg border text-xs flex items-start justify-between gap-3 ${
                          isYes
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-200 font-medium'
                            : 'bg-slate-900 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div>
                          <span className="font-bold text-slate-300 block mb-0.5">
                            Q{q.order}: {q.text}
                          </span>
                          {resp?.note && (
                            <span className="text-xs text-amber-300 italic block mt-1">
                              Note: {resp.note}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                            isYes ? 'bg-amber-400 text-slate-950 font-black' : 'bg-slate-800 text-slate-500'
                          }`}
                        >
                          {isYes ? 'YES' : 'NO'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950 text-right">
              <button
                type="button"
                onClick={() => setSpotlightJurorId(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-semibold rounded-lg transition-colors"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
