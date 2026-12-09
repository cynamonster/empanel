import React, { useState } from 'react';
import { useCase } from '../../context/CaseContext';
import { Send, MessageSquare, Check } from 'lucide-react';

interface WhisperInputBarProps {
  onOpenPairModal: (tab?: 'host' | 'viewer') => void;
}

const QUICK_CHIPS = [
  'Push on bias for cause',
  'Ask about prior lawsuits',
  'Wrap up questioning',
  'Strong for our side',
];

export const WhisperInputBar: React.FC<WhisperInputBarProps> = () => {
  const { syncStatus, sendWhisper } = useCase();
  const [text, setText] = useState('');
  const [justSent, setJustSent] = useState(false);

  const isConnected = syncStatus === 'connected_p2p' || syncStatus === 'connected_relay';

  if (!isConnected) {
    return null;
  }

  const handleSend = async (cueText?: string) => {
    const toSend = cueText || text;
    if (!toSend.trim()) return;

    await sendWhisper(toSend.trim());
    if (!cueText) setText('');
    setJustSent(true);
    setTimeout(() => setJustSent(false), 1500);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="no-print bg-slate-900 border-t border-slate-800 px-3 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs z-20">
      <div className="flex-1 flex items-center space-x-2 max-w-4xl mx-auto w-full">
        <div className="flex items-center space-x-1.5 text-slate-400 flex-shrink-0 font-medium">
          <MessageSquare className="w-4 h-4 text-amber-400" />
          <span className="hidden sm:inline">Whisper to Podium:</span>
        </div>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Silent cue to lead counsel at lectern... (Enter to send)"
          className="flex-1 min-w-0 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-lg px-3 py-1.5 text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
        />

        <button
          type="button"
          onClick={() => handleSend()}
          disabled={!text.trim()}
          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-30 disabled:hover:bg-amber-600 text-white font-semibold rounded-lg flex items-center space-x-1 transition-all flex-shrink-0"
        >
          {justSent ? <Check className="w-3.5 h-3.5 text-white" /> : <Send className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">Send</span>
        </button>

        {/* Quick Tactical Chips on wide desktop viewports */}
        <div className="hidden xl:flex items-center space-x-1.5 flex-shrink-0 pl-2">
          {QUICK_CHIPS.map((chip, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSend(chip)}
              className="px-2 py-1 bg-slate-800 hover:bg-slate-750 border border-slate-700 hover:border-amber-500/50 rounded text-slate-300 hover:text-amber-200 transition-colors text-[11px]"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
