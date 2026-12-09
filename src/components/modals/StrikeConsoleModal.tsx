import React, { useState, useEffect } from 'react';
import { useCase } from '../../context/CaseContext';
import { isJurorEliminated } from '../../types';
import {
  Gavel,
  ShieldAlert,
  RotateCcw,
  Sparkles,
  BarChart3,
  Printer,
} from 'lucide-react';

interface StrikeConsoleModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StrikeConsoleModal: React.FC<StrikeConsoleModalProps> = ({ isOpen, onClose }) => {
  const {
    activeCase,
    jurors,
    peremptoryStrikes,
    causeChallenges,
    revertStrike,
    recordPeremptoryStrike,
  } = useCase();

  const [activeTab, setActiveTab] = useState<'strikes' | 'recommendations' | 'causes' | 'batson'>('recommendations');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !activeCase) return null;

  const plaintiffAllowed = activeCase.plaintiffStrikesAllowed || 3;
  const defenseAllowed = activeCase.defenseStrikesAllowed || 3;
  const altAllowed = activeCase.alternateStrikesAllowed ?? 1;

  const plaintiffStrikes = peremptoryStrikes.filter(
    s => s.side === 'plaintiff_prosecution' && !s.isAlternateStrike
  );
  const defenseStrikes = peremptoryStrikes.filter(
    s => s.side === 'defense' && !s.isAlternateStrike
  );
  const altPlaintiffStrikes = peremptoryStrikes.filter(
    s => s.side === 'plaintiff_prosecution' && s.isAlternateStrike
  );
  const altDefenseStrikes = peremptoryStrikes.filter(
    s => s.side === 'defense' && s.isAlternateStrike
  );

  const pRemaining = plaintiffAllowed - plaintiffStrikes.length;
  const dRemaining = defenseAllowed - defenseStrikes.length;

  // Recommendation engine: Find active/seated jurors with negative ratings (excluding struck, cause_granted, AND dismissed)
  const strikeCandidates = jurors
    .filter(j => !isJurorEliminated(j.status))
    .sort((a, b) => {
      const aSeated = a.seatNumber !== undefined ? 1 : 0;
      const bSeated = b.seatNumber !== undefined ? 1 : 0;
      if (aSeated !== bSeated) return bSeated - aSeated;
      return a.rating - b.rating;
    });

  // Batson tracking demographics calculation
  const calculateDemographics = (list: typeof jurors) => {
    const genders: Record<string, number> = {};
    const races: Record<string, number> = {};

    list.forEach(j => {
      const g = (j.gender || 'Unknown').trim();
      genders[g] = (genders[g] || 0) + 1;

      const r = (j.raceEthnicity || 'Unknown').trim();
      races[r] = (races[r] || 0) + 1;
    });

    return { genders, races };
  };

  const seatedJurors = jurors.filter(j => j.seatNumber !== undefined && !j.isAlternate);
  const struckByPlaintiff = jurors.filter(j => j.status === 'struck_plaintiff');
  const struckByDefense = jurors.filter(j => j.status === 'struck_defense');

  const seatedDemo = calculateDemographics(seatedJurors);
  const plfDemo = calculateDemographics(struckByPlaintiff);
  const defDemo = calculateDemographics(struckByDefense);

  return (
    <div
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 text-slate-100"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl p-6 shadow-2xl flex flex-col max-h-[88vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-400">
              <Gavel className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Strategic Strike Console</h3>
              <p className="text-xs text-slate-400">
                Turn-based peremptory tracking, cause rulings, strike recommendations & Batson log
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200 p-1">
            ✕
          </button>
        </div>

        {/* Big Scoreboard Bar */}
        <div className="grid grid-cols-2 gap-4 py-3">
          {/* Plaintiff / Prosecution */}
          <div className={`bg-slate-950/80 border rounded-xl p-3 flex items-center justify-between ${
            pRemaining < 0 ? 'border-amber-500/70 shadow-[0_0_15px_rgba(245,158,11,0.15)]' : 'border-rose-900/60'
          }`}>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                  {activeCase.caseType === 'criminal' ? 'Prosecution' : 'Plaintiff'} Strikes
                </span>
                {pRemaining < 0 && (
                  <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    Excess Granted
                  </span>
                )}
              </div>
              <div className="text-xl font-mono font-extrabold mt-0.5 flex items-baseline space-x-2">
                {pRemaining < 0 ? (
                  <span className="text-amber-400">Extra (+{Math.abs(pRemaining)})</span>
                ) : (
                  <span className="text-rose-200">{pRemaining} Remaining</span>
                )}
                <span className="text-xs text-slate-500 font-normal">
                  ({plaintiffStrikes.length} of {plaintiffAllowed} used)
                </span>
              </div>
            </div>
            <div className="flex space-x-1 items-center">
              {Array.from({ length: Math.max(plaintiffAllowed, plaintiffStrikes.length) }).map((_, idx) => {
                const isExtra = idx >= plaintiffAllowed;
                const isUsed = idx < plaintiffStrikes.length;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border ${
                      isExtra
                        ? 'bg-amber-500 border-amber-300 shadow-sm animate-pulse'
                        : isUsed
                        ? 'bg-rose-600 border-rose-400 shadow-sm'
                        : 'border-slate-700 bg-slate-900'
                    }`}
                    title={
                      isExtra
                        ? `Supplemental Strike (+${idx - plaintiffAllowed + 1})`
                        : isUsed
                        ? 'Strike Used'
                        : 'Strike Available'
                    }
                  />
                );
              })}
            </div>
          </div>

          {/* Defense */}
          <div className={`bg-slate-950/80 border rounded-xl p-3 flex items-center justify-between ${
            dRemaining < 0 ? 'border-amber-500/70 shadow-[0_0_15px_rgba(245,158,11,0.15)]' : 'border-blue-900/60'
          }`}>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400">
                  Defense Strikes
                </span>
                {dRemaining < 0 && (
                  <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    Excess Granted
                  </span>
                )}
              </div>
              <div className="text-xl font-mono font-extrabold mt-0.5 flex items-baseline space-x-2">
                {dRemaining < 0 ? (
                  <span className="text-amber-400">Extra (+{Math.abs(dRemaining)})</span>
                ) : (
                  <span className="text-blue-200">{dRemaining} Remaining</span>
                )}
                <span className="text-xs text-slate-500 font-normal">
                  ({defenseStrikes.length} of {defenseAllowed} used)
                </span>
              </div>
            </div>
            <div className="flex space-x-1 items-center">
              {Array.from({ length: Math.max(defenseAllowed, defenseStrikes.length) }).map((_, idx) => {
                const isExtra = idx >= defenseAllowed;
                const isUsed = idx < defenseStrikes.length;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border ${
                      isExtra
                        ? 'bg-amber-500 border-amber-300 shadow-sm animate-pulse'
                        : isUsed
                        ? 'bg-blue-600 border-blue-400 shadow-sm'
                        : 'border-slate-700 bg-slate-900'
                    }`}
                    title={
                      isExtra
                        ? `Supplemental Strike (+${idx - defenseAllowed + 1})`
                        : isUsed
                        ? 'Strike Used'
                        : 'Strike Available'
                    }
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex space-x-2 border-b border-slate-800 pb-2 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('recommendations')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'recommendations' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Strike Recommendations</span>
          </button>
          <button
            onClick={() => setActiveTab('strikes')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'strikes' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Gavel className="w-3.5 h-3.5" />
            <span>Peremptory Log ({peremptoryStrikes.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('causes')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'causes' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Cause Challenges ({causeChallenges.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('batson')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'batson' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Batson & Demographics Record</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="py-4 flex-1 overflow-y-auto space-y-4">
          {/* TAB 1: RECOMMENDATIONS */}
          {activeTab === 'recommendations' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Prioritizing jurors with negative favorability ratings, especially currently seated in the box:
                </span>
                <span className="font-mono text-slate-500">
                  {strikeCandidates.filter(c => c.rating < 0).length} Unfavorable Jurors Identified
                </span>
              </div>

              <div className="space-y-2">
                {strikeCandidates.slice(0, 10).map((cand, idx) => {
                  const isSeated = cand.seatNumber !== undefined;
                  return (
                    <div
                      key={cand.id}
                      className={`p-3 rounded-xl border flex items-center justify-between transition-colors ${
                        cand.rating < 0
                          ? isSeated
                            ? 'bg-rose-950/40 border-rose-700/80 shadow-md'
                            : 'bg-slate-950 border-rose-900/40'
                          : 'bg-slate-950 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <span className="font-mono font-bold text-xs text-slate-400">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-sm text-slate-100 font-mono">
                              Juror #{cand.jurorNumber}
                            </span>
                            <span className="text-slate-200 text-xs font-semibold">
                              {cand.fullName}
                            </span>
                            {isSeated && (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                SEAT {cand.seatNumber}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                            <span>{cand.occupation || 'No occupation'}</span>
                            {cand.strikeIntent && cand.strikeIntent !== 'none' && (
                              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                                cand.strikeIntent === 'strike_cause'
                                  ? 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                                  : 'bg-blue-950/70 border-blue-500/50 text-blue-300'
                              }`}>
                                {cand.strikeIntent === 'strike_cause' ? 'Cause Plan' : 'Peremptory Plan'}
                              </span>
                            )}
                          </div>
                          {cand.strikeIntentNote && (
                            <p className="text-[11px] text-amber-300/90 italic truncate max-w-sm mt-0.5" title={cand.strikeIntentNote}>
                              "{cand.strikeIntentNote}"
                            </p>
                          )}
                          {!cand.strikeIntentNote && cand.notes && (
                            <p className="text-[11px] text-slate-400 italic truncate max-w-sm mt-0.5" title={cand.notes}>
                              {cand.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-3">
                        <div className="text-right">
                          <span className={`text-xs font-extrabold font-mono px-2 py-0.5 rounded ${
                            cand.rating < 0 ? 'bg-rose-600 text-white' :
                            cand.rating > 0 ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-400'
                          }`}>
                            Rating: {cand.rating > 0 ? `+${cand.rating}` : cand.rating}
                          </span>
                        </div>

                        {/* Direct Strike Buttons */}
                        <div className="flex space-x-1.5">
                          <button
                            onClick={() => recordPeremptoryStrike(cand.id, 'plaintiff_prosecution', cand.strikeIntentNote || cand.notes)}
                            className="px-2.5 py-1 bg-rose-900/80 hover:bg-rose-800 text-rose-200 rounded-lg text-xs font-semibold border border-rose-700"
                            title={`Strike using ${activeCase.caseType === 'criminal' ? 'Prosecution' : 'Plaintiff'} peremptory`}
                          >
                            Strike ({activeCase.caseType === 'criminal' ? 'Pros' : 'P'})
                          </button>
                          <button
                            onClick={() => recordPeremptoryStrike(cand.id, 'defense', cand.strikeIntentNote || cand.notes)}
                            className="px-2.5 py-1 bg-blue-900/80 hover:bg-blue-800 text-blue-200 rounded-lg text-xs font-semibold border border-blue-700"
                            title="Strike using Defense peremptory"
                          >
                            Strike (Def)
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: PEREMPTORY LOG */}
          {activeTab === 'strikes' && (
            <div className="space-y-2">
              {peremptoryStrikes.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No peremptory strikes exercised yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden bg-slate-950">
                  {peremptoryStrikes.map(s => (
                    <div key={s.id} className="p-3 flex items-center justify-between text-xs hover:bg-slate-900/50">
                      <div className="flex items-center space-x-3">
                        <span className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                          s.side === 'plaintiff_prosecution' ? 'bg-rose-900/70 text-rose-300' : 'bg-blue-900/70 text-blue-300'
                        }`}>
                          {s.side === 'plaintiff_prosecution' ? (activeCase.caseType === 'criminal' ? 'Prosecution' : 'Plaintiff') : 'Defense'} {s.isAlternateStrike ? `Alt Round ${s.round}` : `Round ${s.round}`}
                        </span>
                        <div>
                          <span className="font-bold font-mono text-slate-100">
                            Juror #{s.jurorNumber}
                          </span>
                          <span className="text-slate-300 ml-2">{s.jurorName}</span>
                          {s.author && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                              by {s.author}
                            </span>
                          )}
                          {s.notes && <p className="text-[11px] text-slate-500 mt-0.5">{s.notes}</p>}
                        </div>
                      </div>

                      <div className="flex items-center space-x-3">
                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <button
                          onClick={() => revertStrike(s.jurorId)}
                          className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center space-x-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Undo Strike</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CAUSE CHALLENGES */}
          {activeTab === 'causes' && (
            <div className="space-y-2">
              {causeChallenges.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No challenges for cause recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {causeChallenges.map(c => (
                    <div key={c.id} className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold font-mono text-slate-100">
                            Juror #{c.jurorNumber}
                          </span>
                          <span className="text-slate-300 font-medium">{c.jurorName}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700 text-slate-400">
                            {c.raisedBy === 'opponent' ? 'Opposing Counsel' : 'Our Side'}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          c.ruling === 'granted' ? 'bg-red-900/70 text-red-200 border border-red-700' :
                          c.ruling === 'denied' ? 'bg-amber-900/70 text-amber-200 border border-amber-700' :
                          'bg-indigo-900/70 text-indigo-200'
                        }`}>
                          Ruling: {c.ruling}
                        </span>
                      </div>
                      <div className="text-slate-400 bg-slate-900 p-2 rounded-lg border border-slate-800/80 space-y-1">
                        <div><strong className="text-slate-300">Grounds:</strong> {c.grounds}</div>
                        {c.judgeComment && (
                          <div className="text-[11px] text-amber-300/90"><strong className="text-amber-200">Court Record:</strong> {c.judgeComment}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: BATSON / DEMOGRAPHICS */}
          {activeTab === 'batson' && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400 leading-relaxed">
                <strong className="text-slate-200 block mb-1">Batson / J.E.B. Challenge Preservation</strong>
                Record of demographic strike distribution to ensure compliance with Batson v. Kentucky and preserve appellate records.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* Seated Jury */}
                <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                  <h4 className="font-bold text-slate-200 border-b border-slate-850 pb-1.5 mb-2">
                    Seated Jury ({seatedJurors.length})
                  </h4>
                  <div className="space-y-1 text-slate-400">
                    <strong className="text-slate-300 text-[10px] uppercase block">Gender:</strong>
                    {Object.entries(seatedDemo.genders).map(([g, count]) => (
                      <div key={g} className="flex justify-between">
                        <span>{g}</span>
                        <span className="font-mono text-slate-200">{count}</span>
                      </div>
                    ))}
                    <strong className="text-slate-300 text-[10px] uppercase block pt-2">Race / Ethnicity:</strong>
                    {Object.entries(seatedDemo.races).map(([r, count]) => (
                      <div key={r} className="flex justify-between">
                        <span>{r}</span>
                        <span className="font-mono text-slate-200">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Struck by Plaintiff / Prosecution */}
                <div className="bg-slate-950 p-3 rounded-xl border border-rose-900/40">
                  <h4 className="font-bold text-rose-300 border-b border-slate-850 pb-1.5 mb-2">
                    {activeCase.caseType === 'criminal' ? 'Struck by Prosecution' : 'Struck by Plaintiff'} ({struckByPlaintiff.length})
                  </h4>
                  <div className="space-y-1 text-slate-400">
                    <strong className="text-slate-300 text-[10px] uppercase block">Gender:</strong>
                    {Object.entries(plfDemo.genders).map(([g, count]) => (
                      <div key={g} className="flex justify-between">
                        <span>{g}</span>
                        <span className="font-mono text-slate-200">{count}</span>
                      </div>
                    ))}
                    <strong className="text-slate-300 text-[10px] uppercase block pt-2">Race / Ethnicity:</strong>
                    {Object.entries(plfDemo.races).map(([r, count]) => (
                      <div key={r} className="flex justify-between">
                        <span>{r}</span>
                        <span className="font-mono text-slate-200">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Struck by Defense */}
                <div className="bg-slate-950 p-3 rounded-xl border border-blue-900/40">
                  <h4 className="font-bold text-blue-300 border-b border-slate-850 pb-1.5 mb-2">
                    Struck by Defense ({struckByDefense.length})
                  </h4>
                  <div className="space-y-1 text-slate-400">
                    <strong className="text-slate-300 text-[10px] uppercase block">Gender:</strong>
                    {Object.entries(defDemo.genders).map(([g, count]) => (
                      <div key={g} className="flex justify-between">
                        <span>{g}</span>
                        <span className="font-mono text-slate-200">{count}</span>
                      </div>
                    ))}
                    <strong className="text-slate-300 text-[10px] uppercase block pt-2">Race / Ethnicity:</strong>
                    {Object.entries(defDemo.races).map(([r, count]) => (
                      <div key={r} className="flex justify-between">
                        <span>{r}</span>
                        <span className="font-mono text-slate-200">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Alternate Strike Summary (when alternate seats > 0) */}
        {(activeCase.alternateCount ?? 0) > 0 && (
          <div className="px-3 py-1.5 bg-purple-950/30 border border-purple-800/40 rounded-xl flex items-center justify-between text-[11px] text-purple-200 mb-1">
            <span className="font-semibold uppercase tracking-wider text-purple-300">
              Separate Alternate Strike Pool ({altAllowed} Allowed / Side):
            </span>
            <div className="font-mono space-x-3">
              <span>
                {activeCase.caseType === 'criminal' ? 'Pros' : 'Plf'} Alt: {Math.max(0, altAllowed - altPlaintiffStrikes.length)}/{altAllowed}
              </span>
              <span className="text-purple-700">|</span>
              <span>
                Def Alt: {Math.max(0, altAllowed - altDefenseStrikes.length)}/{altAllowed}
              </span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-slate-800 pt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              onClose();
              setTimeout(() => window.print(), 120);
            }}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-indigo-300 font-semibold rounded-xl text-xs transition-colors flex items-center space-x-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Courtroom Strike Sheet</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 font-semibold rounded-xl text-xs transition-colors"
          >
            Close Console
          </button>
        </div>
      </div>
    </div>
  );
};
