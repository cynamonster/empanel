import React, { useState, useEffect } from 'react';
import { CaseProvider, useCase } from './context/CaseContext';
import { Navbar } from './components/layout/Navbar';
import { SeatingBoxView } from './components/seating/SeatingBoxView';
import { JurorDetailDrawer } from './components/drawer/JurorDetailDrawer';
import { QuestionLoggerDrawer } from './components/drawer/QuestionLoggerDrawer';
import { IntakeModal } from './components/modals/IntakeModal';
import { StrikeConsoleModal } from './components/modals/StrikeConsoleModal';
import { CaseSettingsModal } from './components/modals/CaseSettingsModal';
import { NewCaseModal } from './components/modals/NewCaseModal';
import { PairSessionModal } from './components/modals/PairSessionModal';
import { SessionEndedModal } from './components/modals/SessionEndedModal';
import { PodiumView } from './components/podium/PodiumView';
import { WhisperInputBar } from './components/podium/WhisperInputBar';
import { LandingPage } from './components/landing/LandingPage';
import { OnboardingWizard } from './components/onboarding/OnboardingWizard';
import { CourtroomPrintSheet } from './components/print/CourtroomPrintSheet';
import { normalizePin, isValidPin } from './sync/crypto';
import { MessageSquare, Lock } from 'lucide-react';

function extractJoinFromLocation(): { pin: string; qr?: string } | null {
  if (typeof window === 'undefined') return null;
  if (window.location.hash && window.location.hash.length > 1) {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const hPin = hashParams.get('join') || hashParams.get('pin');
    const hQr = hashParams.get('qr') || undefined;
    if (hPin) return { pin: hPin, qr: hQr };
  }
  const searchParams = new URLSearchParams(window.location.search);
  const sPin = searchParams.get('join') || searchParams.get('pin');
  const sQr = searchParams.get('qr') || undefined;
  return sPin ? { pin: sPin, qr: sQr } : null;
}

interface CourtroomWorkspaceProps {
  onReturnToLanding: () => void;
}

const CourtroomWorkspace: React.FC<CourtroomWorkspaceProps> = ({ onReturnToLanding }) => {
  const {
    viewMode,
    syncRole,
    syncStatus,
    connectedPeers,
    pendingJoinRequests,
    approveJoinRequest,
    rejectJoinRequest,
    joinSyncSession,
    loadDemoCase,
    activeWhisper,
    dismissWhisper,
  } = useCase();

  const [isIntakeOpen, setIsIntakeOpen] = useState(false);
  const [isStrikeConsoleOpen, setIsStrikeConsoleOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isNewCaseOpen, setIsNewCaseOpen] = useState(false);
  const [isPairOpen, setIsPairOpen] = useState(false);
  const [pairModalTab, setPairModalTab] = useState<'host' | 'viewer'>('host');
  
  // First-run Onboarding Wizard state
  const [isTutorialOpen, setIsTutorialOpen] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const completed = localStorage.getItem('empanel_onboarding_completed');
        // Do not auto-open in podium mode
        if (completed !== 'true' && viewMode !== 'podium' && syncRole !== 'podium') {
          return true;
        }
      }
    } catch (e) {}
    return false;
  });

  // Auto-connect if URL fragment (#join=CODE&qr=SECRET) or query contains a valid room code
  useEffect(() => {
    try {
      const joinData = extractJoinFromLocation();
      if (joinData && syncRole !== 'host') {
        const clean = normalizePin(joinData.pin);
        if (isValidPin(clean)) {
          window.history.replaceState({}, '', window.location.pathname);
          joinSyncSession(clean, 'second_chair', undefined, joinData.qr).catch(err => {
            console.error('Auto-join from URL failed', err);
          });
        }
      }
    } catch (e) {}
  }, []);

  const handleOpenPairModal = (tab: 'host' | 'viewer' = 'host') => {
    setPairModalTab(tab);
    setIsPairOpen(true);
  };

  // Explicit podium mode: render Podium View while keeping shared modals mounted
  return (
    <>
      {viewMode === 'podium' || syncRole === 'podium' ? (
        <PodiumView onOpenPairModal={handleOpenPairModal} />
      ) : (
        <div className="app-shell flex flex-col h-screen w-screen overflow-hidden bg-slate-950 text-slate-100 font-sans">
          {/* Top Navigation */}
          <Navbar
            onOpenIntake={() => setIsIntakeOpen(true)}
            onOpenStrikeConsole={() => setIsStrikeConsoleOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenNewCase={() => setIsNewCaseOpen(true)}
            onOpenPairModal={handleOpenPairModal}
            onReturnToLanding={onReturnToLanding}
            onOpenTutorial={() => setIsTutorialOpen(true)}
          />

          {/* Real-time Group Question Logger Banner (When Active) */}
          <QuestionLoggerDrawer />

          {/* Incoming Silent Whisper Alert from Podium / Co-Counsel */}
          {activeWhisper && !activeWhisper.dismissed && (
            <div className="no-print bg-indigo-950/95 border-b border-indigo-500/50 px-4 py-2.5 flex items-center justify-between gap-3 z-25 shadow-lg">
              <div className="flex items-center space-x-2.5 min-w-0">
                <MessageSquare className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 shrink-0">
                  Whisper from {activeWhisper.author || (activeWhisper.sender === 'podium' ? 'Podium' : 'Co-Counsel')}:
                </span>
                <span className="text-xs sm:text-sm font-semibold text-white truncate">
                  {activeWhisper.text}
                </span>
              </div>
              <button
                type="button"
                onClick={() => dismissWhisper(activeWhisper.id)}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 rounded-lg shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Main 2-Pane Command Center */}
          <div className="flex-1 flex overflow-hidden relative">
            {/* Left/Center Workspace: Seating Layout */}
            <main className="flex-1 flex flex-col overflow-hidden relative">
              <SeatingBoxView />
            </main>

            {/* Right Collapsible Context Drawer: Juror Profiling & Courtroom Action */}
            <JurorDetailDrawer />
          </div>

          {/* Second Chair Whisper Input & Live Sync Status Bar (visible when a podium peer is connected) */}
          {(syncStatus === 'connected_p2p' || syncStatus === 'connected_relay') &&
            connectedPeers.some(p => p.role === 'podium') && (
              <WhisperInputBar onOpenPairModal={handleOpenPairModal} />
            )}

          {/* Table Console Modals */}
          <IntakeModal isOpen={isIntakeOpen} onClose={() => setIsIntakeOpen(false)} />
          <StrikeConsoleModal isOpen={isStrikeConsoleOpen} onClose={() => setIsStrikeConsoleOpen(false)} />
          <CaseSettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
          <NewCaseModal isOpen={isNewCaseOpen} onClose={() => setIsNewCaseOpen(false)} />

          {/* First-Run & On-Demand Interactive Spotlight Tour */}
          <OnboardingWizard
            isOpen={isTutorialOpen}
            onClose={() => setIsTutorialOpen(false)}
            onLoadDemo={() => loadDemoCase('criminal')}
            onCloseIntake={() => setIsIntakeOpen(false)}
            isStrikeConsoleOpen={isStrikeConsoleOpen}
          />
        </div>
      )}

      {/* Printable Courtroom Seating Chart, Strike Sheet & Batson Summary */}
      <CourtroomPrintSheet />

      {/* Host Pending Join Approval Banner (Visible across Table & Podium views) */}
      {syncRole === 'host' && pendingJoinRequests.length > 0 && (
        <div className="no-print fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-slate-900/95 border-2 border-amber-500/60 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md space-y-2 animate-in fade-in slide-in-from-bottom-4 duration-150">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Co-Counsel Device Requesting Access</span>
          </div>
          {pendingJoinRequests.map(req => {
            const roleLabel =
              req.role === 'second_chair'
                ? 'Second Chair'
                : req.role === 'podium'
                ? 'First Chair (Podium)'
                : 'Viewer';
            return (
              <div key={req.peerId} className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {req.displayName || roleLabel}
                    </div>
                    <div className="text-[11px] text-slate-400">{roleLabel}</div>
                  </div>
                  <div className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 font-mono text-sm font-black tracking-widest text-amber-300">
                    {req.sasCode}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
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
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold shadow"
                  >
                    Approve ({req.sasCode})
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Shared Session Modals (kept mounted across Table <-> Podium transitions) */}
      <PairSessionModal
        isOpen={isPairOpen}
        onClose={() => setIsPairOpen(false)}
        initialTab={pairModalTab}
      />
      <SessionEndedModal />
    </>
  );
};

const MainApp: React.FC = () => {
  const { joinSyncSession, loadDemoCase } = useCase();

  // State-driven (Zero Path) screen selector: 'landing' or 'courtroom'
  const [activeView, setActiveView] = useState<'landing' | 'courtroom'>(() => {
    try {
      if (typeof window !== 'undefined') {
        if (extractJoinFromLocation()) return 'courtroom';
        const params = new URLSearchParams(window.location.search);
        // Explicit demo or view override
        if (params.get('demo') || params.get('view') === 'courtroom' || params.get('view') === 'app') return 'courtroom';
        // Installed standalone PWA launch
        if (
          window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as any).standalone === true
        ) {
          return 'courtroom';
        }
        // User preference flag
        if (localStorage.getItem('empanel_screen_pref') === 'courtroom') {
          return 'courtroom';
        }
      }
    } catch (e) {}
    return 'landing';
  });

  // Handle URL ?demo=true|criminal|civil auto-load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const demoParam = params.get('demo');
      if (demoParam === 'civil') {
        loadDemoCase('civil');
      } else if (demoParam === 'true' || demoParam === '1' || demoParam === 'criminal') {
        loadDemoCase('criminal');
      }
    } catch (e) {}
  }, []);

  const handleLaunchApp = () => {
    setActiveView('courtroom');
  };

  const handleLaunchDemo = async (variant: 'criminal' | 'civil' = 'criminal') => {
    await loadDemoCase(variant);
    setActiveView('courtroom');
  };

  const handleJoinSession = async (pin: string) => {
    setActiveView('courtroom');
    await joinSyncSession(pin, 'second_chair');
  };

  if (activeView === 'landing') {
    return (
      <LandingPage
        onLaunchApp={handleLaunchApp}
        onLaunchDemo={handleLaunchDemo}
        onJoinSession={handleJoinSession}
      />
    );
  }

  return (
    <CourtroomWorkspace
      onReturnToLanding={() => setActiveView('landing')}
    />
  );
};

export default function App() {
  return (
    <CaseProvider>
      <MainApp />
    </CaseProvider>
  );
}
