import React from 'react';
import { useCase } from '../../context/CaseContext';
import { isJurorEliminated, type Juror } from '../../types';

export const CourtroomPrintSheet: React.FC = () => {
  const { activeCase, jurors, peremptoryStrikes, causeChallenges } = useCase();

  if (!activeCase) return null;

  const isCriminal = activeCase.caseType === 'criminal';
  const plaintiffLabel = isCriminal ? 'Prosecution' : 'Plaintiff';
  const boxSize = activeCase.boxSize || 6;
  const alternateCount = activeCase.alternateCount ?? 1;

  const seatedMap = new Map<number, Juror>();
  const alternateMap = new Map<number, Juror>();
  jurors.forEach(j => {
    if (j.seatNumber !== undefined && !isJurorEliminated(j.status)) {
      if (j.isAlternate) alternateMap.set(j.seatNumber, j);
      else seatedMap.set(j.seatNumber, j);
    }
  });

  const plaintiffStrikes = [...peremptoryStrikes]
    .filter(s => s.side === 'plaintiff_prosecution')
    .sort((a, b) => a.timestamp - b.timestamp);
  const defenseStrikes = [...peremptoryStrikes]
    .filter(s => s.side === 'defense')
    .sort((a, b) => a.timestamp - b.timestamp);
  const hardshipExcusals = jurors.filter(j => j.status === 'dismissed');

  const countDemo = (list: Juror[]) => {
    const genders: Record<string, number> = {};
    const races: Record<string, number> = {};
    list.forEach(j => {
      const g = (j.gender || 'Unspecified').trim();
      const r = (j.raceEthnicity || 'Unspecified').trim();
      genders[g] = (genders[g] || 0) + 1;
      races[r] = (races[r] || 0) + 1;
    });
    return { genders, races };
  };

  const seatedList = Array.from(seatedMap.values());
  const plfStruckList = jurors.filter(j => j.status === 'struck_plaintiff');
  const defStruckList = jurors.filter(j => j.status === 'struck_defense');
  const seatedDemo = countDemo(seatedList);
  const plfDemo = countDemo(plfStruckList);
  const defDemo = countDemo(defStruckList);

  const formatDemoSummary = (map: Record<string, number>) =>
    Object.entries(map)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' • ') || 'None';

  return (
    <div className="print-only hidden print:block bg-white text-black p-6 font-sans text-xs leading-snug">
      {/* Header */}
      <div className="border-b-2 border-black pb-3 mb-4 flex items-start justify-between">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-600">
            Official Voir Dire Seating Chart & Peremptory Strike Record
          </div>
          <h1 className="text-xl font-black tracking-tight mt-0.5">{activeCase.name}</h1>
          <div className="text-xs text-neutral-700 mt-1 space-x-3">
            {activeCase.caseNumber && <span><strong>Cause/Docket:</strong> {activeCase.caseNumber}</span>}
            {activeCase.court && <span><strong>Court:</strong> {activeCase.court}</span>}
            {activeCase.judge && <span><strong>Judge:</strong> {activeCase.judge}</span>}
          </div>
        </div>
        <div className="text-right text-[11px] text-neutral-700">
          <div>
            <strong>Counsel For:</strong>{' '}
            {activeCase.ourSide === 'plaintiff_prosecution' ? plaintiffLabel : 'Defense'}
          </div>
          <div>
            <strong>Venire Pool:</strong> {jurors.length} Prospective Jurors
          </div>
          <div>
            <strong>Printed:</strong> {new Date().toLocaleString()}
          </div>
        </div>
      </div>

      {/* Section 1: Seated Jury Box */}
      <div className="mb-5">
        <h2 className="text-xs font-black uppercase tracking-wider border-b border-neutral-400 pb-1 mb-2">
          1. Empaneled / Prospective Jury Box ({seatedMap.size} of {boxSize} Seated)
        </h2>
        <div className="grid grid-cols-6 gap-2">
          {Array.from({ length: boxSize }, (_, i) => i + 1).map(seatNum => {
            const j = seatedMap.get(seatNum);
            return (
              <div key={seatNum} className="border border-black rounded p-1.5 min-h-[64px] break-inside-avoid">
                <div className="flex items-center justify-between border-b border-neutral-300 pb-0.5 mb-1 text-[10px] font-bold">
                  <span>SEAT {seatNum}</span>
                  {j && <span>#{j.jurorNumber}</span>}
                </div>
                {j ? (
                  <div>
                    <div className="font-bold text-[11px] leading-tight">{j.fullName}</div>
                    <div className="text-[10px] text-neutral-700 truncate">{j.occupation || ''}</div>
                    <div className="text-[9px] text-neutral-600">
                      {[j.age ? `${j.age}y` : null, j.gender, j.raceEthnicity].filter(Boolean).join(' / ')}
                    </div>
                  </div>
                ) : (
                  <div className="text-[10px] italic text-neutral-400 pt-2">Vacant</div>
                )}
              </div>
            );
          })}
        </div>

        {alternateCount > 0 && (
          <div className="mt-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 mb-1">
              Alternate Jurors ({alternateMap.size} of {alternateCount})
            </div>
            <div className="grid grid-cols-6 gap-2">
              {Array.from({ length: alternateCount }, (_, i) => i + 1).map(altNum => {
                const j = alternateMap.get(altNum);
                return (
                  <div key={altNum} className="border border-neutral-700 border-dashed rounded p-1.5 min-h-[54px] break-inside-avoid">
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span>ALT {altNum}</span>
                      {j && <span>#{j.jurorNumber}</span>}
                    </div>
                    {j ? (
                      <div className="font-semibold text-[11px] mt-0.5">{j.fullName}</div>
                    ) : (
                      <div className="text-[10px] italic text-neutral-400">Vacant</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Peremptory Strikes by Side */}
      <div className="mb-5 break-inside-avoid">
        <h2 className="text-xs font-black uppercase tracking-wider border-b border-neutral-400 pb-1 mb-2">
          2. Peremptory Strike Sheet
        </h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="font-bold text-[11px] mb-1">
              {plaintiffLabel} Peremptory Strikes ({plaintiffStrikes.length} Exercised / {activeCase.plaintiffStrikesAllowed} Statutory)
            </div>
            <table className="w-full border-collapse border border-neutral-400 text-[10px]">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-neutral-400 px-1.5 py-1 text-left">Rnd</th>
                  <th className="border border-neutral-400 px-1.5 py-1 text-left">Juror #</th>
                  <th className="border border-neutral-400 px-1.5 py-1 text-left">Name</th>
                </tr>
              </thead>
              <tbody>
                {plaintiffStrikes.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="border border-neutral-400 px-1.5 py-1.5 italic text-neutral-500">
                      None recorded
                    </td>
                  </tr>
                ) : (
                  plaintiffStrikes.map(s => (
                    <tr key={s.id}>
                      <td className="border border-neutral-400 px-1.5 py-1 font-mono">
                        {s.isAlternateStrike ? `Alt ${s.round}` : s.round}
                      </td>
                      <td className="border border-neutral-400 px-1.5 py-1 font-mono font-bold">#{s.jurorNumber}</td>
                      <td className="border border-neutral-400 px-1.5 py-1">{s.jurorName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div>
            <div className="font-bold text-[11px] mb-1">
              Defense Peremptory Strikes ({defenseStrikes.length} Exercised / {activeCase.defenseStrikesAllowed} Statutory)
            </div>
            <table className="w-full border-collapse border border-neutral-400 text-[10px]">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-neutral-400 px-1.5 py-1 text-left">Rnd</th>
                  <th className="border border-neutral-400 px-1.5 py-1 text-left">Juror #</th>
                  <th className="border border-neutral-400 px-1.5 py-1 text-left">Name</th>
                </tr>
              </thead>
              <tbody>
                {defenseStrikes.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="border border-neutral-400 px-1.5 py-1.5 italic text-neutral-500">
                      None recorded
                    </td>
                  </tr>
                ) : (
                  defenseStrikes.map(s => (
                    <tr key={s.id}>
                      <td className="border border-neutral-400 px-1.5 py-1 font-mono">
                        {s.isAlternateStrike ? `Alt ${s.round}` : s.round}
                      </td>
                      <td className="border border-neutral-400 px-1.5 py-1 font-mono font-bold">#{s.jurorNumber}</td>
                      <td className="border border-neutral-400 px-1.5 py-1">{s.jurorName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Section 3: Cause Challenges & Hardship Excusals */}
      <div className="mb-5 break-inside-avoid">
        <h2 className="text-xs font-black uppercase tracking-wider border-b border-neutral-400 pb-1 mb-2">
          3. Cause Challenges ({causeChallenges.length}) & Court Hardship Excusals ({hardshipExcusals.length})
        </h2>
        <table className="w-full border-collapse border border-neutral-400 text-[10px]">
          <thead>
            <tr className="bg-neutral-100">
              <th className="border border-neutral-400 px-1.5 py-1 text-left">Juror</th>
              <th className="border border-neutral-400 px-1.5 py-1 text-left">Type / Movant</th>
              <th className="border border-neutral-400 px-1.5 py-1 text-left">Ruling</th>
              <th className="border border-neutral-400 px-1.5 py-1 text-left">Grounds & Record Notes</th>
            </tr>
          </thead>
          <tbody>
            {causeChallenges.length === 0 && hardshipExcusals.length === 0 ? (
              <tr>
                <td colSpan={4} className="border border-neutral-400 px-1.5 py-1.5 italic text-neutral-500">
                  No cause challenges or court excusals recorded.
                </td>
              </tr>
            ) : (
              <>
                {causeChallenges.map(c => (
                  <tr key={c.id}>
                    <td className="border border-neutral-400 px-1.5 py-1 font-semibold">
                      #{c.jurorNumber} {c.jurorName}
                    </td>
                    <td className="border border-neutral-400 px-1.5 py-1">
                      Cause ({c.raisedBy === 'opponent' ? 'Opponent' : 'Our Side'})
                    </td>
                    <td className="border border-neutral-400 px-1.5 py-1 font-bold uppercase">{c.ruling}</td>
                    <td className="border border-neutral-400 px-1.5 py-1">
                      {c.grounds}
                      {c.judgeComment ? ` [Court: ${c.judgeComment}]` : ''}
                    </td>
                  </tr>
                ))}
                {hardshipExcusals.map(h => (
                  <tr key={h.id}>
                    <td className="border border-neutral-400 px-1.5 py-1 font-semibold">
                      #{h.jurorNumber} {h.fullName}
                    </td>
                    <td className="border border-neutral-400 px-1.5 py-1">Court Excusal</td>
                    <td className="border border-neutral-400 px-1.5 py-1 font-bold uppercase">EXCUSED</td>
                    <td className="border border-neutral-400 px-1.5 py-1">{h.statusNotes || 'Hardship'}</td>
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Section 4: Batson / J.E.B. Summary & Counsel Signature */}
      <div className="break-inside-avoid space-y-4">
        <div>
          <h2 className="text-xs font-black uppercase tracking-wider border-b border-neutral-400 pb-1 mb-2">
            4. Batson v. Kentucky / J.E.B. Demographic Preservation Summary
          </h2>
          <table className="w-full border-collapse border border-neutral-400 text-[10px]">
            <thead>
              <tr className="bg-neutral-100">
                <th className="border border-neutral-400 px-2 py-1 text-left">Group</th>
                <th className="border border-neutral-400 px-2 py-1 text-left">Gender Distribution</th>
                <th className="border border-neutral-400 px-2 py-1 text-left">Race / Ethnicity Distribution</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-neutral-400 px-2 py-1 font-bold">Seated Jury ({seatedList.length})</td>
                <td className="border border-neutral-400 px-2 py-1">{formatDemoSummary(seatedDemo.genders)}</td>
                <td className="border border-neutral-400 px-2 py-1">{formatDemoSummary(seatedDemo.races)}</td>
              </tr>
              <tr>
                <td className="border border-neutral-400 px-2 py-1 font-bold">
                  {plaintiffLabel} Strikes ({plfStruckList.length})
                </td>
                <td className="border border-neutral-400 px-2 py-1">{formatDemoSummary(plfDemo.genders)}</td>
                <td className="border border-neutral-400 px-2 py-1">{formatDemoSummary(plfDemo.races)}</td>
              </tr>
              <tr>
                <td className="border border-neutral-400 px-2 py-1 font-bold">
                  Defense Strikes ({defStruckList.length})
                </td>
                <td className="border border-neutral-400 px-2 py-1">{formatDemoSummary(defDemo.genders)}</td>
                <td className="border border-neutral-400 px-2 py-1">{formatDemoSummary(defDemo.races)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="pt-6 grid grid-cols-2 gap-8 text-[11px]">
          <div className="border-t border-black pt-1">
            Submitted by Counsel for{' '}
            <strong>{activeCase.ourSide === 'plaintiff_prosecution' ? plaintiffLabel : 'Defense'}</strong>
          </div>
          <div className="border-t border-black pt-1">Date / Clerk Receipt</div>
        </div>
      </div>
    </div>
  );
};
