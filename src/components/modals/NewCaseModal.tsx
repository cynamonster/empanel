import React, { useState, useRef } from 'react';
import { useCase } from '../../context/CaseContext';
import { Plus, Scale, Shield, Check, Upload, AlertCircle } from 'lucide-react';

interface NewCaseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NewCaseModal: React.FC<NewCaseModalProps> = ({ isOpen, onClose }) => {
  const { createNewCase, restoreFromBackup } = useCase();
  const [caseType, setCaseType] = useState<'civil' | 'criminal'>('criminal');
  const [ourSide, setOurSide] = useState<'plaintiff_prosecution' | 'defense'>('defense');
  const [boxSize, setBoxSize] = useState<number>(12);
  const [strikesPerSide, setStrikesPerSide] = useState<number>(6);
  const [alternateCount, setAlternateCount] = useState<number>(2);
  const [name, setName] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const selectPreset = (type: 'civil' | 'criminal') => {
    setCaseType(type);
    if (type === 'civil') {
      setOurSide('plaintiff_prosecution');
      setStrikesPerSide(3);
      setBoxSize(12);
      setAlternateCount(2);
    } else {
      setOurSide('defense');
      setStrikesPerSide(6);
      setBoxSize(12);
      setAlternateCount(2);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await createNewCase(caseType, name.trim() || undefined, {
      ourSide,
      boxSize,
      alternateCount,
      plaintiffStrikesAllowed: strikesPerSide,
      defenseStrikesAllowed: strikesPerSide,
      alternateStrikesAllowed: alternateCount > 0 ? 1 : 0,
    });
    setName('');
    setRestoreError(null);
    onClose();
  };

  const handleBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError(null);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        await restoreFromBackup(parsed);
        onClose();
      } catch (err: any) {
        setRestoreError(err?.message || 'Invalid JSON backup file');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 text-slate-100"
      onClick={onClose}
    >
      <form
        onSubmit={handleCreate}
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <Plus className="w-5 h-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">Create New Trial Case</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200">
            ✕
          </button>
        </div>

        {/* Case Type Presets */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 block">
            Select Practice Area & Preset:
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => selectPreset('civil')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                caseType === 'civil'
                  ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center space-x-1.5 font-bold text-sm text-white mb-1">
                <Scale className="w-4 h-4 text-indigo-400" />
                <span>Civil Trial</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Plaintiff vs. Defense • Default 3 strikes/side
              </p>
            </button>

            <button
              type="button"
              onClick={() => selectPreset('criminal')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                caseType === 'criminal'
                  ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center space-x-1.5 font-bold text-sm text-white mb-1">
                <Shield className="w-4 h-4 text-indigo-400" />
                <span>Criminal Trial</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Prosecution vs. Defense • Default 6 strikes/side
              </p>
            </button>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">
            Case Title / Caption:
          </label>
          <input
            type="text"
            placeholder={caseType === 'civil' ? 'e.g. Miller v. Apex Logistics Corp.' : 'e.g. State v. Marcus Hayes'}
            value={name}
            onChange={e => setName(e.target.value)}
            autoFocus
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-500"
          />
        </div>

        {/* Representing & Courtroom Rules */}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Representing
            </label>
            <select
              value={ourSide}
              onChange={e => setOurSide(e.target.value as 'plaintiff_prosecution' | 'defense')}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
            >
              <option value="plaintiff_prosecution">
                {caseType === 'criminal' ? 'Prosecution' : 'Plaintiff'}
              </option>
              <option value="defense">Defense</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Jury Size
            </label>
            <select
              value={boxSize}
              onChange={e => {
                const sz = parseInt(e.target.value, 10);
                setBoxSize(sz);
                setAlternateCount(sz === 6 ? 1 : 2);
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500"
            >
              <option value={12}>12 Jurors</option>
              <option value={6}>6 Jurors</option>
              <option value={8}>8 Jurors</option>
              <option value={14}>14 Jurors</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-400 block mb-1">
              Strikes / Side
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={strikesPerSide}
              onChange={e => setStrikesPerSide(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Restore Existing Backup Option */}
        <div className="pt-2 border-t border-slate-800/80">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleBackupFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-2 px-3 bg-slate-950 hover:bg-slate-800 border border-dashed border-slate-700 hover:border-indigo-500/60 rounded-xl text-xs text-slate-300 font-medium flex items-center justify-center space-x-2 transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-400" />
            <span>Or Restore Case from JSON Backup File...</span>
          </button>
          {restoreError && (
            <div className="mt-2 p-2 rounded-lg bg-rose-950/60 border border-rose-700/60 text-rose-300 text-[11px] flex items-center space-x-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{restoreError}</span>
            </div>
          )}
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 text-slate-300 rounded-xl text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs flex items-center space-x-1"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Create Case</span>
          </button>
        </div>
      </form>
    </div>
  );
};
