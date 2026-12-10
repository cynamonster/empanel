import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useCase } from '../../context/CaseContext';
import { formatPin, normalizePin, isValidPin, PIN_LENGTH } from '../../sync/crypto';
import { generateQrSvgPath } from '../../utils/qrCode';
import {
  Radio,
  Laptop,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  X,
  Wifi,
  ArrowRight,
  QrCode,
  Scale,
  User,
  Lock,
} from 'lucide-react';

interface PairSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'host' | 'viewer';
}

export const PairSessionModal: React.FC<PairSessionModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'host',
}) => {
  const {
    syncStatus,
    syncRole,
    syncPin,
    syncQrSecret,
    localSasCode,
    pendingJoinRequests,
    connectedPeers,
    peerDisplayName,
    setPeerDisplayName,
    startHostingSync,
    joinSyncSession,
    approveJoinRequest,
    rejectJoinRequest,
    disconnectSync,
  } = useCase();

  const [tab, setTab] = useState<'host' | 'viewer'>(initialTab);
  const [selectedJoinRole, setSelectedJoinRole] = useState<'second_chair' | 'podium'>('second_chair');
  const [inputPin, setInputPin] = useState('');
  const [nameDraft, setNameDraft] = useState(peerDisplayName || '');
  const [copied, setCopied] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [lanIp, setLanIp] = useState<string | null>(null);
  const [lanPort, setLanPort] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pinInputRef = useRef<HTMLInputElement>(null);
  const prevStatusRef = useRef(syncStatus);

  useEffect(() => {
    setNameDraft(peerDisplayName || '');
  }, [peerDisplayName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      fetch('/api/lan-ip')
        .then(res => res.json())
        .then(data => {
          if (data?.ip) setLanIp(data.ip);
          if (data?.port) setLanPort(data.port);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  // Fragment-only join URL (#join=XXXX&qr=...) so QR secret is NEVER transmitted in HTTP requests or server logs
  const mobileJoinUrl = useMemo(() => {
    if (!syncPin) return '';
    const hostname = window.location.hostname;
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
    const portPart = window.location.port || (lanPort ? String(lanPort) : '');
    const targetHost = isLocal && lanIp
      ? `${lanIp}${portPart ? `:${portPart}` : ''}`
      : window.location.host;
    const qrPart = syncQrSecret ? `&qr=${syncQrSecret}` : '';
    return `${window.location.protocol}//${targetHost}/#join=${formatPin(syncPin)}${qrPart}`;
  }, [syncPin, syncQrSecret, lanIp, lanPort]);

  const qrData = useMemo(() => {
    if (!mobileJoinUrl) return null;
    try {
      return generateQrSvgPath(mobileJoinUrl);
    } catch {
      return null;
    }
  }, [mobileJoinUrl]);

  useEffect(() => {
    if (isOpen) {
      prevStatusRef.current = syncStatus;
    }
  }, [isOpen]);

  useEffect(() => {
    const wasConnected =
      prevStatusRef.current === 'connected_p2p' || prevStatusRef.current === 'connected_relay';
    const isNowConnected =
      syncStatus === 'connected_p2p' || syncStatus === 'connected_relay';

    if (isOpen && isNowConnected && !wasConnected) {
      setIsSubmitting(false);
      if (tab === 'viewer' || syncRole === 'second_chair' || syncRole === 'podium' || syncRole === 'viewer') {
        const timer = setTimeout(() => {
          onClose();
        }, 250);
        return () => clearTimeout(timer);
      }
    }

    if (isOpen && syncStatus === 'error' && isSubmitting) {
      setIsSubmitting(false);
      setErrorMessage('Connection failed or declined by Host. Check the 4-character Room Code.');
    }

    prevStatusRef.current = syncStatus;
  }, [isOpen, tab, syncRole, syncStatus, isSubmitting, onClose]);

  useEffect(() => {
    if (!isSubmitting || syncStatus === 'awaiting_approval') return;
    const timeout = setTimeout(() => {
      setIsSubmitting(false);
      setErrorMessage('Connection timed out. Ensure the host session is active.');
    }, 15000);
    return () => clearTimeout(timeout);
  }, [isSubmitting, syncStatus]);

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setTab(initialTab);
      }
      setErrorMessage(null);
      if (initialTab === 'viewer') {
        setTimeout(() => pinInputRef.current?.focus(), 150);
      } else if (initialTab === 'host' && !syncPin) {
        startHostingSync(nameDraft).catch(err => {
          setErrorMessage(err?.message || 'Failed to generate session code');
        });
      }
    }
  }, [isOpen, initialTab]);

  const handleSelectHostTab = () => {
    setTab('host');
    setErrorMessage(null);
    if (!syncPin) {
      startHostingSync(nameDraft).catch(err => {
        setErrorMessage(err?.message || 'Failed to generate session code');
      });
    }
  };

  const handleSelectViewerTab = () => {
    setTab('viewer');
    setErrorMessage(null);
    setTimeout(() => pinInputRef.current?.focus(), 100);
  };

  if (!isOpen) return null;

  const handleGenerateFreshPin = async () => {
    try {
      setErrorMessage(null);
      await startHostingSync(nameDraft);
    } catch (e: any) {
      setErrorMessage(e?.message || 'Failed to generate pairing code');
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizePin(inputPin);
    if (!isValidPin(clean)) {
      setErrorMessage('Enter a valid 4-character Room Code (e.g. K7M9, excluding I, O, 0, 1)');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await joinSyncSession(clean, selectedJoinRole, nameDraft);
    } catch (e: any) {
      setIsSubmitting(false);
      setErrorMessage(e?.message || 'Failed to connect with host session');
    }
  };

  const handleCopyPin = () => {
    if (!syncPin) return;
    navigator.clipboard.writeText(formatPin(syncPin));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyUrl = () => {
    if (!mobileJoinUrl) return;
    navigator.clipboard.writeText(mobileJoinUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const isConnected = syncStatus === 'connected_p2p' || syncStatus === 'connected_relay';

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-750 w-full max-w-lg max-h-[90vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/50 flex-shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-400">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                Zero-Knowledge Co-Counsel Sync
              </h2>
              <p className="text-xs text-slate-400">
                Ephemeral ECDH P-256 + AES-256-GCM • Zero-knowledge relay
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="flex border-b border-slate-800 bg-slate-950/40 p-1.5 gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleSelectHostTab}
            className={`flex-1 py-2.5 px-3 text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-2 ${
              tab === 'host'
                ? 'bg-slate-800 text-indigo-300 shadow border border-slate-700/80 ring-1 ring-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <Laptop className="w-4 h-4 text-indigo-400" />
            <span>Host Session</span>
          </button>
          <button
            type="button"
            onClick={handleSelectViewerTab}
            className={`flex-1 py-2.5 px-3 text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-2 ${
              tab === 'viewer'
                ? 'bg-slate-800 text-amber-300 shadow border border-slate-700/80 ring-1 ring-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <Radio className="w-4 h-4 text-amber-400" />
            <span>Join Session</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Team Member Display Name / Attribution */}
          <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-3">
            <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5 mb-1.5">
              <User className="w-3.5 h-3.5 text-indigo-400" />
              <span>Your Name / Initials (for Strike & Whisper Attribution)</span>
            </label>
            <input
              type="text"
              placeholder="e.g. J. Rivera (2nd Chair) or K. Park (Lead)"
              value={nameDraft}
              onChange={e => {
                setNameDraft(e.target.value);
                setPeerDisplayName(e.target.value);
              }}
              className="w-full bg-slate-900 border border-slate-700 focus:border-indigo-500 rounded-lg px-3 py-1.5 text-xs text-slate-100 outline-none"
            />
          </div>

          {tab === 'host' ? (
            <div className="space-y-4">
              {errorMessage && (
                <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {syncPin ? (
                <div className="space-y-4">
                  {syncStatus === 'reconnecting' && (
                    <div className="bg-amber-950/50 border border-amber-500/40 rounded-xl p-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
                        <span className="text-xs font-bold text-amber-300">
                          Connection Interrupted — Reconnecting...
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={disconnectSync}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-rose-300 border border-slate-700 rounded-lg text-xs font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {isConnected && (
                    <div className="bg-emerald-950/50 border border-emerald-500/40 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span className="text-xs font-bold text-emerald-300">
                            {connectedPeers.length > 1
                              ? `${connectedPeers.length - 1} Co-Counsel Device${connectedPeers.length > 2 ? 's' : ''} Linked`
                              : 'Session Active & Syncing'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={disconnectSync}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-slate-300 hover:text-rose-300 border border-slate-700 rounded-lg text-xs font-medium"
                        >
                          End Session
                        </button>
                      </div>

                      {connectedPeers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-emerald-500/20">
                          {connectedPeers.map(peer => {
                            const roleTag =
                              peer.role === 'host'
                                ? '★ Host'
                                : peer.role === 'second_chair'
                                ? '2nd Chair'
                                : '1st Chair (Podium)';
                            return (
                              <span
                                key={peer.id}
                                className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                                  peer.role === 'host'
                                    ? 'bg-slate-800 border-slate-650 text-slate-300'
                                    : peer.role === 'second_chair'
                                    ? 'bg-indigo-900/60 border-indigo-500/50 text-indigo-200'
                                    : 'bg-amber-900/60 border-amber-500/50 text-amber-200'
                                }`}
                              >
                                {peer.displayName ? `${peer.displayName} (${roleTag})` : roleTag}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {pendingJoinRequests.length > 0 && (
                    <div className="bg-amber-950/50 border border-amber-500/50 rounded-xl p-3.5 space-y-2.5 animate-in fade-in duration-150">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-400" />
                          <span>Pending Device Verification ({pendingJoinRequests.length})</span>
                        </span>
                        <span className="text-[10px] text-amber-200/80">Match 4-digit code on device</span>
                      </div>
                      {pendingJoinRequests.map(req => {
                        const roleLabel =
                          req.role === 'second_chair'
                            ? 'Second Chair'
                            : req.role === 'podium'
                            ? 'First Chair (Podium)'
                            : 'Viewer';
                        return (
                          <div
                            key={req.peerId}
                            className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 border border-amber-500/30 rounded-lg px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {req.displayName || roleLabel}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {roleLabel} • Verify SAS:{' '}
                                <span className="font-mono font-black text-amber-300 text-xs tracking-widest">
                                  {req.sasCode}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => rejectJoinRequest(req.peerId)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-rose-950/70 text-slate-300 hover:text-rose-300 border border-slate-700 rounded-lg text-xs font-medium"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => approveJoinRequest(req.peerId)}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold shadow-sm"
                              >
                                Approve ({req.sasCode})
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 sm:p-5 text-center space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      4-Character Room Code
                    </div>
                    <div className="flex items-center justify-center gap-2.5">
                      <div className="font-mono text-3xl sm:text-4xl font-black tracking-[0.28em] text-indigo-300 bg-slate-900 border-2 border-indigo-500/40 px-6 py-2.5 rounded-2xl shadow-inner select-all">
                        {formatPin(syncPin)}
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyPin}
                        title="Copy Room Code"
                        className="p-3 bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-300 hover:text-white rounded-xl transition-colors shadow"
                      >
                        {copied ? <Check className="w-5 h-5 text-emerald-400" /> : <Copy className="w-5 h-5" />}
                      </button>
                    </div>

                    <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-300/90">
                      <Lock className="w-3 h-3" />
                      <span>QR auto-approves • Manual code entry uses 4-digit ECDH verification</span>
                    </div>

                    {qrData && (
                      <div className="pt-1 flex flex-col items-center gap-2">
                        <div className="bg-white p-3 rounded-2xl shadow-lg border border-slate-700/50">
                          <svg
                            viewBox={`0 0 ${qrData.size} ${qrData.size}`}
                            className="w-36 h-36"
                            shapeRendering="crispEdges"
                          >
                            <path d={qrData.path} fill="#0f172a" />
                          </svg>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                          <QrCode className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Scan QR to Auto-Join (Fragment `#join` — Never Sent to Server Logs)</span>
                        </div>
                      </div>
                    )}

                    {mobileJoinUrl && (
                      <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-left">
                        <span className="text-[11px] font-mono text-slate-300 truncate flex-1 select-all">
                          {mobileJoinUrl}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyUrl}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-indigo-300 border border-slate-700 rounded-lg text-xs font-medium flex items-center gap-1 shrink-0"
                        >
                          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs px-1 text-slate-400">
                    <span className="text-indigo-300 flex items-center gap-2">
                      <Wifi className="w-4 h-4 text-indigo-400 animate-pulse" />
                      Awaiting challenge-authenticated peers...
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateFreshPin}
                      className="text-slate-400 hover:text-indigo-300 font-medium flex items-center gap-1 hover:underline text-xs"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Rotate Code</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6">
                  <RefreshCw className="w-6 h-6 animate-spin text-indigo-400 mx-auto" />
                  <p className="text-xs text-slate-400 mt-2">Generating 4-character room code...</p>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              {syncStatus === 'awaiting_approval' && localSasCode && (
                <div className="bg-indigo-950/60 border-2 border-indigo-500/50 rounded-2xl p-4 text-center space-y-2 animate-in fade-in duration-150">
                  <div className="text-xs font-bold text-indigo-200 flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Awaiting Host Approval</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Confirm this 4-digit ECDH verification code matches the Host screen:
                  </p>
                  <div className="font-mono text-3xl font-black tracking-[0.25em] text-amber-300 bg-slate-900 border border-amber-500/40 inline-block px-5 py-2 rounded-xl">
                    {localSasCode}
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSubmitting(false);
                        disconnectSync();
                      }}
                      className="text-xs text-slate-400 hover:text-rose-300 underline"
                    >
                      Cancel Request
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Enter 4-Character Room Code from Host Console:
                </label>
                <input
                  ref={pinInputRef}
                  type="text"
                  maxLength={4}
                  placeholder="K7M9"
                  value={inputPin}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, PIN_LENGTH);
                    setInputPin(formatPin(raw));
                  }}
                  className="w-full px-4 py-3 bg-slate-950 border-2 border-slate-700 focus:border-indigo-500 rounded-xl font-mono text-center text-3xl tracking-[0.35em] text-indigo-300 focus:outline-none focus:ring-4 focus:ring-indigo-500/20"
                />
              </div>

              {/* Role Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">
                  Select Your Courtroom Role:
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedJoinRole('second_chair')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedJoinRole === 'second_chair'
                        ? 'bg-indigo-600/20 border-indigo-500 text-indigo-100 ring-1 ring-indigo-500/50'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center space-x-1.5 font-bold text-xs text-indigo-300 mb-1">
                      <Scale className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Second Chair</span>
                    </div>
                    <p className="text-[10px] leading-tight text-slate-400">
                      Full table console: ratings, strikes, notes & seating chart
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedJoinRole('podium')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selectedJoinRole === 'podium'
                        ? 'bg-amber-600/20 border-amber-500 text-amber-100 ring-1 ring-amber-500/50'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center space-x-1.5 font-bold text-xs text-amber-300 mb-1">
                      <Radio className="w-3.5 h-3.5 text-amber-400" />
                      <span>First Chair (Podium)</span>
                    </div>
                    <p className="text-[10px] leading-tight text-slate-400">
                      Glanceable lectern view with jury box, pool & silent whispers
                    </p>
                  </button>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting || normalizePin(inputPin).length !== PIN_LENGTH}
                className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 disabled:opacity-40 text-white font-semibold rounded-xl text-sm shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Authenticating & Connecting...</span>
                  </>
                ) : (
                  <>
                    <span>
                      {selectedJoinRole === 'second_chair'
                        ? 'Connect as Second Chair (Table Console)'
                        : 'Connect as First Chair (Podium View)'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
