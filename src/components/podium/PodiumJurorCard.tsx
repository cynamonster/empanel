import React from 'react';
import { isJurorEliminated, type CaseType, type Juror } from '../../types';
import { Hand, ShieldAlert, Gavel, UserMinus } from 'lucide-react';

interface PodiumJurorCardProps {
  juror: Juror;
  caseType?: CaseType;
  highContrastLight?: boolean;
  compactListMode?: boolean;
  activeQuestionId: string | null;
  seatLabel: string;
  isAlternate?: boolean;
  onSelect: () => void;
  isSelected?: boolean;
}

export const PodiumJurorCard: React.FC<PodiumJurorCardProps> = ({
  juror,
  caseType = 'criminal',
  highContrastLight = false,
  compactListMode = false,
  activeQuestionId,
  seatLabel,
  onSelect,
  isSelected = false,
}) => {
  const currentResponse = activeQuestionId ? juror.responses?.[activeQuestionId] : undefined;
  const isHandRaised = !!currentResponse?.answeredYes;

  const isStruck = isJurorEliminated(juror.status);
  const isCausePlan = !isStruck && juror.strikeIntent === 'strike_cause';
  const isPeremptoryPlan = !isStruck && juror.strikeIntent === 'strike_peremptory';

  const rating = juror.rating || 0;
  let ratingBorder = highContrastLight ? 'border-slate-300' : 'border-slate-800';
  let ratingBg = highContrastLight ? 'bg-white' : 'bg-slate-900/90';

  if (isStruck) {
    ratingBorder = highContrastLight ? 'border-slate-300 opacity-50' : 'border-slate-800/80 opacity-40';
    ratingBg = highContrastLight ? 'bg-slate-200/70' : 'bg-slate-950/80';
  } else if (isCausePlan) {
    ratingBorder = 'border-amber-500/70 ring-1 ring-amber-500/25';
    ratingBg = highContrastLight ? 'bg-amber-50' : 'bg-amber-950/25';
  } else if (isPeremptoryPlan) {
    ratingBorder = 'border-blue-500/70 ring-1 ring-blue-500/25';
    ratingBg = highContrastLight ? 'bg-blue-50' : 'bg-blue-950/25';
  } else if (rating > 0) {
    ratingBorder = rating >= 2 ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-emerald-500/60';
    ratingBg = highContrastLight ? 'bg-emerald-50' : 'bg-emerald-950/20';
  } else if (rating < 0) {
    ratingBorder = rating <= -2 ? 'border-rose-500 ring-2 ring-rose-500/20' : 'border-rose-500/60';
    ratingBg = highContrastLight ? 'bg-rose-50' : 'bg-rose-950/20';
  }

  if (isHandRaised && !isStruck) {
    ratingBorder = 'border-amber-400 ring-4 ring-amber-500/40 shadow-lg shadow-amber-500/20 animate-pulse opacity-100';
    ratingBg = highContrastLight ? 'bg-amber-100' : 'bg-amber-950/35';
  }

  const primaryText = highContrastLight ? 'text-slate-900' : 'text-slate-100';
  const secondaryText = highContrastLight ? 'text-slate-700' : 'text-slate-300';
  const mutedText = highContrastLight ? 'text-slate-500' : 'text-slate-400';

  const statusTag = isStruck
    ? juror.status === 'cause_granted'
      ? 'Cause'
      : juror.status === 'dismissed'
      ? 'Excused'
      : juror.status === 'struck_plaintiff'
      ? caseType === 'criminal'
        ? 'Struck (Pros)'
        : 'Struck (Plf)'
      : 'Struck (Def)'
    : null;

  return (
    <div
      onClick={onSelect}
      className={`relative cursor-pointer transition-all duration-150 rounded-xl md:rounded-2xl p-2.5 md:p-3.5 flex flex-col justify-between border md:border-2 ${ratingBorder} ${ratingBg} ${
        isSelected ? 'scale-[1.02] ring-2 md:ring-4 ring-indigo-500' : 'hover:scale-[1.01]'
      } ${compactListMode ? 'min-h-[84px]' : 'min-h-[84px] md:min-h-[142px]'}`}
    >
      {/* Top Bar: Juror #, Seat Badge, Rating */}
      <div className="flex items-center justify-between gap-1.5 border-b border-slate-800/30 pb-1.5">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <span
            className={`text-sm md:text-lg font-mono font-extrabold ${
              isStruck ? 'line-through text-slate-500' : primaryText
            }`}
          >
            #{juror.jurorNumber}
          </span>
          {statusTag ? (
            <span className="text-[10px] uppercase font-mono font-bold px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1">
              {juror.status === 'dismissed' && <UserMinus className="w-2.5 h-2.5" />}
              <span>{statusTag}</span>
            </span>
          ) : isCausePlan ? (
            <span className="text-[10px] uppercase font-mono font-black px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" /> Cause
            </span>
          ) : isPeremptoryPlan ? (
            <span className="text-[10px] uppercase font-mono font-black px-1.5 py-0.5 rounded-md bg-blue-500/20 text-blue-400 border border-blue-500/40 flex items-center gap-1">
              <Gavel className="w-3 h-3" /> Strike
            </span>
          ) : juror.seatNumber !== undefined ? (
            <span
              className={`text-[10px] uppercase font-mono font-black px-1.5 py-0.5 rounded-md ${
                juror.isAlternate
                  ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40'
                  : 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/40'
              }`}
            >
              {juror.isAlternate ? `Alt ${juror.seatNumber}` : `Seat ${juror.seatNumber}`}
            </span>
          ) : seatLabel !== 'Pool' ? (
            <span className="text-[10px] uppercase font-mono font-bold px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
              {seatLabel}
            </span>
          ) : null}
        </div>

        {rating !== 0 && !isStruck && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
              rating > 0
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            {rating > 0 ? `+${rating}` : rating}
          </span>
        )}
      </div>

      {/* Center: Full Name & Occupation */}
      <div className="py-1.5 space-y-0.5 min-w-0">
        <div
          className={`text-xs sm:text-sm md:text-base font-bold tracking-tight leading-snug truncate ${
            isStruck ? 'line-through text-slate-500' : primaryText
          }`}
        >
          {juror.fullName}
        </div>
        <div className={`text-[11px] md:text-xs font-medium truncate ${secondaryText}`}>
          {juror.occupation || 'Occupation Not Listed'}
        </div>
        {juror.employer && !compactListMode && (
          <div className={`hidden md:block text-[11px] truncate ${mutedText}`}>
            {juror.employer}
          </div>
        )}
      </div>

      {/* Bottom Tactical Tags & Hand Raise Alert */}
      <div className="pt-1 flex items-center justify-between gap-1.5 min-w-0">
        {isHandRaised ? (
          <div className="flex items-center gap-1 px-2 py-0.5 bg-amber-500 text-slate-950 rounded-md text-[10px] md:text-xs font-black">
            <Hand className="w-3 h-3 md:w-3.5 md:h-3.5 fill-slate-950" />
            <span>HAND RAISED</span>
          </div>
        ) : juror.strikeIntentNote ? (
          <span className={`text-[10px] italic truncate ${mutedText}`} title={juror.strikeIntentNote}>
            "{juror.strikeIntentNote}"
          </span>
        ) : juror.notes ? (
          <span className={`text-[10px] italic truncate ${mutedText}`} title={juror.notes}>
            {juror.notes}
          </span>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
};
