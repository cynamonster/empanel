import React, { createContext, useContext, useEffect, useState, useMemo, useRef } from 'react';
import {
  isJurorEliminated,
  type Case,
  type Juror,
  type Question,
  type CauseChallenge,
  type PeremptoryStrikeAction,
  type ViewMode,
  type SyncStatus,
  type WhisperMessage,
  type SyncRole,
  type ConnectedPeer,
  type PendingJoinRequest,
} from '../types';
import { db, createDefaultCase, getSavedViewerPin, saveViewerPin, clearSavedViewerPin, type NewCaseOptions } from '../db';
import { getDemoCaseData } from '../data/demoCase';
import { syncSession } from '../sync/syncSession';
import { generatePin } from '../sync/crypto';

interface CaseContextValue {
  cases: Case[];
  activeCase: Case | null;
  jurors: Juror[];
  questions: Question[];
  causeChallenges: CauseChallenge[];
  peremptoryStrikes: PeremptoryStrikeAction[];

  // Selection and UI state
  selectedJurorId: string | null;
  setSelectedJurorId: (id: string | null) => void;
  activeQuestionId: string | null;
  setActiveQuestionId: (id: string | null) => void;
  lastSelectedQuestionId: string | null;
  toggleQuestionLogger: () => void;

  searchTerm: string;
  setSearchTerm: (term: string) => void;
  statusFilter: string;
  setStatusFilter: (filter: string) => void;

  // View mode
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;

  // Real-time E2EE Sync & Pairing
  syncStatus: SyncStatus;
  syncRole: SyncRole;
  syncPin: string | null;
  syncQrSecret: string | null;
  localSasCode: string | null;
  pendingJoinRequests: PendingJoinRequest[];
  syncAttempts: { current: number; max: number };
  syncLatency: number | null;
  connectedPeers: ConnectedPeer[];
  peerDisplayName: string;
  setPeerDisplayName: (name: string) => void;
  sessionEndedPrompt: boolean;
  startHostingSync: (displayName?: string) => Promise<string>;
  joinSyncSession: (pin: string, requestedRole?: 'second_chair' | 'podium', displayName?: string, qrSecret?: string) => Promise<void>;
  approveJoinRequest: (peerId: string) => Promise<void>;
  rejectJoinRequest: (peerId: string) => void;
  changeSyncRole: (newRole: 'second_chair' | 'podium') => Promise<void>;
  resolveSessionEnded: (keepLocalCopy: boolean) => Promise<void>;
  burnSyncRoom: () => void;
  disconnectSync: () => void;

  // Real-time Whispers (Prompter cues)
  whispers: WhisperMessage[];
  activeWhisper: WhisperMessage | null;
  sendWhisper: (text: string, priority?: 'normal' | 'urgent') => Promise<WhisperMessage | undefined>;
  dismissWhisper: (messageId: string) => void;

  // Case operations
  switchCase: (caseId: string) => Promise<void>;
  createNewCase: (type: 'civil' | 'criminal', customName?: string, options?: NewCaseOptions) => Promise<Case>;
  updateActiveCase: (updates: Partial<Case>) => Promise<void>;
  deleteCase: (caseId: string) => Promise<void>;

  // Juror operations
  addJurors: (newJurors: Juror[]) => Promise<void>;
  updateJuror: (jurorId: string, updates: Partial<Juror>) => Promise<void>;
  deleteJuror: (jurorId: string) => Promise<void>;
  assignSeat: (jurorId: string, seatNumber: number, isAlternate?: boolean) => Promise<void>;
  unseatJuror: (jurorId: string) => Promise<void>;
  setJurorRating: (jurorId: string, rating: number) => Promise<void>;
  dismissJuror: (jurorId: string, reason?: string) => Promise<void>;

  // Question operations
  addQuestion: (text: string, category?: string) => Promise<Question>;
  updateQuestion: (questionId: string, updates: Partial<Question>) => Promise<void>;
  deleteQuestion: (questionId: string) => Promise<void>;
  toggleJurorResponse: (jurorId: string, questionId: string) => Promise<void>;

  // Strike operations
  recordPeremptoryStrike: (jurorId: string, side: 'plaintiff_prosecution' | 'defense', notes?: string) => Promise<void>;
  recordCauseChallenge: (
    jurorId: string,
    grounds: string,
    ruling: 'pending' | 'granted' | 'denied',
    comment?: string,
    raisedBy?: 'our_side' | 'opponent'
  ) => Promise<void>;
  revertStrike: (jurorId: string) => Promise<void>;

  // Undo / Redo
  canUndo: boolean;
  canRedo: boolean;
  undo: () => Promise<void>;
  redo: () => Promise<void>;

  // Prospective Panel Auto-Fill & Refill
  prefillSequentialPanel: (enableAutoFill?: boolean) => Promise<void>;
  clearPanel: () => Promise<void>;
  toggleAutoFillPanel: () => Promise<void>;

  // Gallery Dragging & Reordering
  reorderGalleryJurors: (sourceJurorId: string, targetJurorId: string) => Promise<void>;
  moveJurorToGallerySpot: (sourceJurorId: string, targetIndex: number) => Promise<void>;
  updateAisleSplits: (splits: number[]) => Promise<void>;

  // Backup & Import
  restoreFromBackup: (backupData: any) => Promise<void>;
  loadDemoCase: (variant?: 'criminal' | 'civil') => Promise<void>;
  refreshData: () => Promise<void>;

  lastSyncActivity: number;
}

const CaseContext = createContext<CaseContextValue | null>(null);

export const CaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cases, setCases] = useState<Case[]>([]);
  const [activeCase, setActiveCase] = useState<Case | null>(null);
  const [jurors, setJurors] = useState<Juror[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [causeChallenges, setCauseChallenges] = useState<CauseChallenge[]>([]);
  const [peremptoryStrikes, setPeremptoryStrikes] = useState<PeremptoryStrikeAction[]>([]);

  const [selectedJurorId, setSelectedJurorId] = useState<string | null>(null);
  const [activeQuestionId, setActiveQuestionIdState] = useState<string | null>(null);
  const [lastSelectedQuestionId, setLastSelectedQuestionId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [peerDisplayName, setPeerDisplayNameState] = useState<string>(() => {
    try {
      return (typeof window !== 'undefined' && localStorage.getItem('empanel_peer_name')) || '';
    } catch (e) {
      return '';
    }
  });

  const setPeerDisplayName = (name: string) => {
    setPeerDisplayNameState(name);
    try {
      if (name.trim()) {
        localStorage.setItem('empanel_peer_name', name.trim());
      } else {
        localStorage.removeItem('empanel_peer_name');
      }
    } catch (e) {}
    syncSession.setDisplayName(name);
  };

  // View Mode & E2EE Sync State
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncRole, setSyncRole] = useState<SyncRole>(null);
  const [syncPin, setSyncPin] = useState<string | null>(null);
  const [syncQrSecret, setSyncQrSecret] = useState<string | null>(null);
  const [localSasCode, setLocalSasCode] = useState<string | null>(null);
  const [pendingJoinRequests, setPendingJoinRequests] = useState<PendingJoinRequest[]>([]);
  const [syncAttempts, setSyncAttempts] = useState<{ current: number; max: number }>({ current: 0, max: 3 });
  const [syncLatency, setSyncLatency] = useState<number | null>(null);
  const [connectedPeers, setConnectedPeers] = useState<ConnectedPeer[]>([]);
  const [sessionEndedPrompt, setSessionEndedPrompt] = useState(false);
  const priorCaseIdRef = useRef<string | null>(null);
  const syncedCaseIdRef = useRef<string | null>(null);
  const [whispers, setWhispers] = useState<WhisperMessage[]>([]);
  const [activeWhisper, setActiveWhisper] = useState<WhisperMessage | null>(null);
  const [lastSyncActivity, setLastSyncActivity] = useState<number>(0);

  const activeCaseRef = useRef(activeCase);
  activeCaseRef.current = activeCase;
  const jurorsRef = useRef(jurors);
  jurorsRef.current = jurors;
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const causeChallengesRef = useRef(causeChallenges);
  causeChallengesRef.current = causeChallenges;
  const peremptoryStrikesRef = useRef(peremptoryStrikes);
  peremptoryStrikesRef.current = peremptoryStrikes;
  const activeQuestionIdRef = useRef(activeQuestionId);
  activeQuestionIdRef.current = activeQuestionId;
  const localTabChannelRef = useRef<BroadcastChannel | null>(null);
  const localTabIdRef = useRef<string>(`tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  const notifyLocalTabs = () => {
    try {
      localTabChannelRef.current?.postMessage({
        tabId: localTabIdRef.current,
        caseId: activeCaseRef.current?.id,
        ts: Date.now(),
      });
    } catch (e) {}
  };

  const setActiveQuestionId = (id: string | null) => {
    activeQuestionIdRef.current = id;
    setActiveQuestionIdState(id);
    if (id && id !== 'new') {
      setLastSelectedQuestionId(id);
    }
    syncSession.sendMutation({ type: 'SET_ACTIVE_QUESTION', questionId: id === 'new' ? null : id });
  };

  const toggleQuestionLogger = () => {
    if (activeQuestionIdRef.current) {
      setActiveQuestionId(null);
    } else {
      setSelectedJurorId(null);
      const currentQuestions = questionsRef.current;
      if (lastSelectedQuestionId && currentQuestions.some(q => q.id === lastSelectedQuestionId)) {
        setActiveQuestionId(lastSelectedQuestionId);
      } else if (currentQuestions.length > 0) {
        setActiveQuestionId(currentQuestions[0].id);
      } else {
        const isCivil = activeCaseRef.current?.caseType === 'civil';
        const newQ: Question = {
          id: `q-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          caseId: activeCaseRef.current?.id || 'default',
          text: isCivil
            ? 'Have you or a close family member ever been a party to a civil lawsuit or filed an injury claim?'
            : 'Have you or a family member ever had experience with law enforcement?',
          category: 'General',
          order: 1,
          createdAt: Date.now(),
        };
        db.questions.add(newQ).catch(() => {});
        questionsRef.current = [...currentQuestions, newQ];
        setQuestions(questionsRef.current);
        syncSession.sendMutation({ type: 'ADD_QUESTION', question: newQ });
        setActiveQuestionId(newQ.id);
      }
    }
  };

  // History for Undo / Redo
  const [undoStack, setUndoStack] = useState<{
    jurors: Juror[];
    peremptoryStrikes: PeremptoryStrikeAction[];
    causeChallenges: CauseChallenge[];
  }[]>([]);
  const [redoStack, setRedoStack] = useState<{
    jurors: Juror[];
    peremptoryStrikes: PeremptoryStrikeAction[];
    causeChallenges: CauseChallenge[];
  }[]>([]);

  const pushSnapshot = () => {
    setUndoStack(prev => [
      ...prev.slice(-35),
      {
        jurors: JSON.parse(JSON.stringify(jurorsRef.current)),
        peremptoryStrikes: JSON.parse(JSON.stringify(peremptoryStrikesRef.current)),
        causeChallenges: JSON.parse(JSON.stringify(causeChallengesRef.current)),
      },
    ]);
    setRedoStack([]);
  };

  const buildSnapshotPayload = () => ({
    activeCase: activeCaseRef.current,
    jurors: jurorsRef.current,
    questions: questionsRef.current,
    causeChallenges: causeChallengesRef.current,
    peremptoryStrikes: peremptoryStrikesRef.current,
    activeQuestionId: activeQuestionIdRef.current,
  });

  const refreshData = async () => {
    const allCases = await db.cases.orderBy('updatedAt').reverse().toArray();
    setCases(allCases);

    let currentCase = activeCaseRef.current;
    if (!currentCase && allCases.length > 0) {
      currentCase = allCases[0];
      activeCaseRef.current = currentCase;
      setActiveCase(currentCase);
    } else if (allCases.length === 0) {
      const def = await createDefaultCase('criminal');
      setCases([def]);
      currentCase = def;
      activeCaseRef.current = def;
      setActiveCase(def);
    }

    if (currentCase) {
      const [caseJurors, caseQuestions, caseCauses, caseStrikes] = await Promise.all([
        db.jurors.where('caseId').equals(currentCase.id).toArray(),
        db.questions.where('caseId').equals(currentCase.id).sortBy('order'),
        db.causeChallenges.where('caseId').equals(currentCase.id).reverse().sortBy('timestamp'),
        db.peremptoryStrikes.where('caseId').equals(currentCase.id).reverse().sortBy('timestamp'),
      ]);

      jurorsRef.current = caseJurors;
      questionsRef.current = caseQuestions;
      causeChallengesRef.current = caseCauses;
      peremptoryStrikesRef.current = caseStrikes;

      setJurors(caseJurors);
      setQuestions(caseQuestions);
      setCauseChallenges(caseCauses);
      setPeremptoryStrikes(caseStrikes);
    }
  };

  useEffect(() => {
    refreshData();

    getSavedViewerPin().then(savedPin => {
      if (savedPin) {
        const savedRole = (localStorage.getItem('empanel_viewer_role') as 'second_chair' | 'podium') || 'second_chair';
        joinSyncSession(savedPin, savedRole).catch(err => {
          console.warn('Failed to auto-reconnect viewer session:', err);
        });
      }
    });

    // Keep multiple un-paired browser tabs on the same device synchronized with IndexedDB
    try {
      const ch = new BroadcastChannel('empanel-local-db-sync');
      localTabChannelRef.current = ch;
      ch.onmessage = (ev) => {
        if (ev.data?.tabId && ev.data.tabId !== localTabIdRef.current) {
          refreshData().catch(() => {});
        }
      };
      return () => {
        localTabChannelRef.current = null;
        try { ch.close(); } catch (e) {}
      };
    } catch (e) {
      return undefined;
    }
  }, []);

  useEffect(() => {
    // Only broadcast local IndexedDB refresh pings when NOT in a live paired SyncSession
    if (lastSyncActivity > 0 && syncStatus === 'idle' && !syncRole) {
      notifyLocalTabs();
    }
  }, [lastSyncActivity, syncStatus, syncRole]);

  // Listen for real-time E2EE sync events from peers
  useEffect(() => {
    syncSession.setEvents({
      onStatusChange: (status) => {
        setSyncStatus(status);
        if ((status === 'connected_p2p' || status === 'connected_relay') && syncSession.getRole() === 'host') {
          syncSession.sendMutation({
            type: 'SNAPSHOT',
            payload: buildSnapshotPayload(),
          });
        }
      },
      onPeerJoined: () => {
        if (syncSession.getRole() === 'host') {
          syncSession.sendMutation({
            type: 'SNAPSHOT',
            payload: buildSnapshotPayload(),
          });
        }
      },
      onAttemptChange: (current, max) => {
        setSyncAttempts({ current, max });
      },
      onPeersChange: (peers) => {
        setConnectedPeers(peers);
      },
      onPendingRequestsChange: (requests) => {
        setPendingJoinRequests(requests);
      },
      onSasReady: (sas) => {
        setLocalSasCode(sas);
      },
      onHostDisconnected: () => {
        setSessionEndedPrompt(true);
      },
      onLatencyUpdate: (latencyMs) => {
        setSyncLatency(latencyMs);
      },
      onWhisperReceived: (whisper) => {
        setWhispers(prev => (prev.some(w => w.id === whisper.id) ? prev : [whisper, ...prev]));
        setActiveWhisper(whisper);
      },
      onMutationReceived: async (mutation) => {
        setLastSyncActivity(Date.now());
        switch (mutation.type) {
          case 'SNAPSHOT': {
            const incomingCase = mutation.payload.activeCase;
            const targetCaseId = incomingCase?.id || activeCaseRef.current?.id;

            if (incomingCase) {
              if (syncSession.getRole() !== 'host' && incomingCase.id !== priorCaseIdRef.current) {
                syncedCaseIdRef.current = incomingCase.id;
              }
              activeCaseRef.current = incomingCase;
              setActiveCase(incomingCase);
              setCases(prev => {
                const exists = prev.some(c => c.id === incomingCase.id);
                return exists ? prev.map(c => (c.id === incomingCase.id ? incomingCase : c)) : [incomingCase, ...prev];
              });
            }
            if (Array.isArray(mutation.payload.jurors)) {
              jurorsRef.current = mutation.payload.jurors;
              setJurors(mutation.payload.jurors);
            }
            if (Array.isArray(mutation.payload.questions)) {
              questionsRef.current = mutation.payload.questions;
              setQuestions(mutation.payload.questions);
            }
            if (Array.isArray(mutation.payload.causeChallenges)) {
              causeChallengesRef.current = mutation.payload.causeChallenges;
              setCauseChallenges(mutation.payload.causeChallenges);
            }
            if (Array.isArray(mutation.payload.peremptoryStrikes)) {
              peremptoryStrikesRef.current = mutation.payload.peremptoryStrikes;
              setPeremptoryStrikes(mutation.payload.peremptoryStrikes);
            }
            if (mutation.payload.activeQuestionId !== undefined) {
              activeQuestionIdRef.current = mutation.payload.activeQuestionId;
              setActiveQuestionIdState(mutation.payload.activeQuestionId);
            }

            // Atomically persist snapshot inside a single RW transaction so same-origin tabs never observe partial state
            await db
              .transaction(
                'rw',
                [db.cases, db.jurors, db.questions, db.causeChallenges, db.peremptoryStrikes],
                async () => {
                  if (incomingCase) {
                    await db.cases.put(incomingCase);
                  }
                  if (Array.isArray(mutation.payload.jurors)) {
                    if (targetCaseId) await db.jurors.where('caseId').equals(targetCaseId).delete();
                    if (mutation.payload.jurors.length > 0) await db.jurors.bulkPut(mutation.payload.jurors);
                  }
                  if (Array.isArray(mutation.payload.questions)) {
                    if (targetCaseId) await db.questions.where('caseId').equals(targetCaseId).delete();
                    if (mutation.payload.questions.length > 0) await db.questions.bulkPut(mutation.payload.questions);
                  }
                  if (Array.isArray(mutation.payload.causeChallenges)) {
                    if (targetCaseId) await db.causeChallenges.where('caseId').equals(targetCaseId).delete();
                    if (mutation.payload.causeChallenges.length > 0) {
                      await db.causeChallenges.bulkPut(mutation.payload.causeChallenges);
                    }
                  }
                  if (Array.isArray(mutation.payload.peremptoryStrikes)) {
                    if (targetCaseId) await db.peremptoryStrikes.where('caseId').equals(targetCaseId).delete();
                    if (mutation.payload.peremptoryStrikes.length > 0) {
                      await db.peremptoryStrikes.bulkPut(mutation.payload.peremptoryStrikes);
                    }
                  }
                }
              )
              .catch(() => {});
            break;
          }

          case 'REQUEST_SNAPSHOT':
            if (syncSession.getRole() === 'host') {
              syncSession.sendMutation({
                type: 'SNAPSHOT',
                payload: buildSnapshotPayload(),
              });
            }
            break;

          case 'SET_ACTIVE_QUESTION':
            activeQuestionIdRef.current = mutation.questionId;
            setActiveQuestionIdState(mutation.questionId);
            if (mutation.questionId) {
              setLastSelectedQuestionId(mutation.questionId);
            }
            break;

          case 'ADD_JURORS': {
            const incoming: Juror[] = mutation.jurors || [];
            if (incoming.length === 0) break;
            const incomingIds = new Set(incoming.map(j => j.id));
            const next = [...jurorsRef.current.filter(j => !incomingIds.has(j.id)), ...incoming];
            jurorsRef.current = next;
            setJurors(next);
            db.jurors.bulkPut(incoming).catch(() => {});
            break;
          }

          case 'BATCH_JUROR_UPDATE': {
            const map = new Map(mutation.jurors.map((u: Juror) => [u.id, u]));
            const next = jurorsRef.current.map(j => map.get(j.id) || j);
            jurorsRef.current = next;
            setJurors(next);
            db.jurors.bulkPut(mutation.jurors).catch(() => {});
            break;
          }

          case 'UPDATE_JUROR': {
            let updatedJuror: Juror | undefined;
            const next = jurorsRef.current.map(j => {
              if (j.id === mutation.jurorId) {
                const merged: Juror = { ...j, ...mutation.updates, updatedAt: Date.now() };
                updatedJuror = merged;
                return merged;
              }
              return j;
            });
            jurorsRef.current = next;
            setJurors(next);
            if (updatedJuror) {
              db.jurors.put(updatedJuror).catch(() => {});
            }
            break;
          }

          case 'DELETE_JUROR': {
            const { jurorId } = mutation;
            db.jurors.delete(jurorId).catch(() => {});
            const nextJurors = jurorsRef.current.filter(j => j.id !== jurorId);
            jurorsRef.current = nextJurors;
            setJurors(nextJurors);
            setSelectedJurorId(prev => (prev === jurorId ? null : prev));
            if (activeCaseRef.current?.galleryOrder?.includes(jurorId)) {
              const updatedOrder = activeCaseRef.current.galleryOrder.map(id => (id === jurorId ? null : id));
              const updatedCase = { ...activeCaseRef.current, galleryOrder: updatedOrder, updatedAt: Date.now() };
              activeCaseRef.current = updatedCase;
              setActiveCase(updatedCase);
              db.cases.put(updatedCase).catch(() => {});
            }
            db.peremptoryStrikes.where('jurorId').equals(jurorId).delete().catch(() => {});
            db.causeChallenges.where('jurorId').equals(jurorId).delete().catch(() => {});
            const nextStrikes = peremptoryStrikesRef.current.filter(s => s.jurorId !== jurorId);
            const nextCauses = causeChallengesRef.current.filter(c => c.jurorId !== jurorId);
            peremptoryStrikesRef.current = nextStrikes;
            causeChallengesRef.current = nextCauses;
            setPeremptoryStrikes(nextStrikes);
            setCauseChallenges(nextCauses);
            break;
          }

          case 'UPDATE_CASE': {
            if (!activeCaseRef.current) break;
            const updated = { ...activeCaseRef.current, ...mutation.updates, updatedAt: Date.now() };
            activeCaseRef.current = updated;
            setActiveCase(updated);
            setCases(prev => prev.map(c => (c.id === updated.id ? updated : c)));
            db.cases.put(updated).catch(() => {});
            break;
          }

          case 'ADD_QUESTION': {
            const q: Question = mutation.question;
            if (!q || questionsRef.current.some(existing => existing.id === q.id)) break;
            const next = [...questionsRef.current, q].sort((a, b) => a.order - b.order);
            questionsRef.current = next;
            setQuestions(next);
            db.questions.put(q).catch(() => {});
            break;
          }

          case 'UPDATE_QUESTION': {
            let target: Question | undefined;
            const next = questionsRef.current.map(q => {
              if (q.id === mutation.questionId) {
                const merged: Question = { ...q, ...mutation.updates };
                target = merged;
                return merged;
              }
              return q;
            });
            questionsRef.current = next;
            setQuestions(next);
            if (target) db.questions.put(target).catch(() => {});
            break;
          }

          case 'DELETE_QUESTION': {
            const next = questionsRef.current.filter(q => q.id !== mutation.questionId);
            questionsRef.current = next;
            setQuestions(next);
            db.questions.delete(mutation.questionId).catch(() => {});
            if (activeQuestionIdRef.current === mutation.questionId) {
              activeQuestionIdRef.current = null;
              setActiveQuestionIdState(null);
            }
            break;
          }

          case 'SET_RESPONSE': {
            let target: Juror | undefined;
            const next = jurorsRef.current.map(j => {
              if (j.id !== mutation.jurorId) return j;
              target = {
                ...j,
                responses: {
                  ...(j.responses || {}),
                  [mutation.questionId]: mutation.response,
                },
                updatedAt: Date.now(),
              };
              return target;
            });
            jurorsRef.current = next;
            setJurors(next);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'TOGGLE_RESPONSE': {
            let target: Juror | undefined;
            const next = jurorsRef.current.map(j => {
              if (j.id !== mutation.jurorId) return j;
              const existing = j.responses?.[mutation.questionId]?.answeredYes;
              const existingNote = j.responses?.[mutation.questionId]?.note;
              target = {
                ...j,
                responses: {
                  ...(j.responses || {}),
                  [mutation.questionId]: {
                    answeredYes: !existing,
                    note: existingNote,
                  },
                },
                updatedAt: Date.now(),
              };
              return target;
            });
            jurorsRef.current = next;
            setJurors(next);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'ASSIGN_SEAT': {
            let target: Juror | undefined;
            const next = jurorsRef.current.map(j => {
              if (j.id === mutation.jurorId) {
                target = {
                  ...j,
                  seatNumber: mutation.seatNumber,
                  isAlternate: mutation.isAlternate,
                  status: mutation.isAlternate ? ('alternate' as const) : ('seated' as const),
                };
                return target;
              }
              return j;
            });
            jurorsRef.current = next;
            setJurors(next);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'UNSEAT_JUROR': {
            let target: Juror | undefined;
            const next = jurorsRef.current.map(j => {
              if (j.id === mutation.jurorId) {
                target = {
                  ...j,
                  seatNumber: undefined,
                  isAlternate: false,
                  status: j.status === 'seated' || j.status === 'alternate' ? ('active' as const) : j.status,
                };
                return target;
              }
              return j;
            });
            jurorsRef.current = next;
            setJurors(next);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'RECORD_STRIKE': {
            if (!peremptoryStrikesRef.current.some(s => s.id === mutation.strike.id)) {
              const nextStrikes = [mutation.strike, ...peremptoryStrikesRef.current];
              peremptoryStrikesRef.current = nextStrikes;
              setPeremptoryStrikes(nextStrikes);
              db.peremptoryStrikes.put(mutation.strike).catch(() => {});
            }
            let target: Juror | undefined;
            const nextJurors = jurorsRef.current.map(j => {
              if (j.id !== mutation.strike.jurorId) return j;
              target = {
                ...j,
                status:
                  mutation.strike.side === 'plaintiff_prosecution'
                    ? ('struck_plaintiff' as const)
                    : ('struck_defense' as const),
                seatNumber: undefined,
                isAlternate: false,
              };
              return target;
            });
            jurorsRef.current = nextJurors;
            setJurors(nextJurors);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'RECORD_CAUSE': {
            const exists = causeChallengesRef.current.some(c => c.id === mutation.challenge.id);
            const nextCauses = exists
              ? causeChallengesRef.current.map(c => (c.id === mutation.challenge.id ? mutation.challenge : c))
              : [mutation.challenge, ...causeChallengesRef.current];
            causeChallengesRef.current = nextCauses;
            setCauseChallenges(nextCauses);
            db.causeChallenges.put(mutation.challenge).catch(() => {});

            let target: Juror | undefined;
            const nextJurors = jurorsRef.current.map(j => {
              if (j.id !== mutation.challenge.jurorId) return j;
              const ruling = mutation.challenge.ruling;
              target = {
                ...j,
                status:
                  ruling === 'granted'
                    ? ('cause_granted' as const)
                    : ruling === 'denied'
                    ? ('cause_denied' as const)
                    : j.status,
                statusNotes: `Cause Challenge: ${mutation.challenge.grounds} (${String(ruling).toUpperCase()})`,
                seatNumber: ruling === 'granted' ? undefined : j.seatNumber,
                isAlternate: ruling === 'granted' ? false : j.isAlternate,
              };
              return target;
            });
            jurorsRef.current = nextJurors;
            setJurors(nextJurors);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'REVERT_STRIKE': {
            const nextStrikes = peremptoryStrikesRef.current.filter(s => s.jurorId !== mutation.jurorId);
            const nextCauses = causeChallengesRef.current.filter(c => c.jurorId !== mutation.jurorId);
            peremptoryStrikesRef.current = nextStrikes;
            causeChallengesRef.current = nextCauses;
            setPeremptoryStrikes(nextStrikes);
            setCauseChallenges(nextCauses);
            db.peremptoryStrikes.where('jurorId').equals(mutation.jurorId).delete().catch(() => {});
            db.causeChallenges.where('jurorId').equals(mutation.jurorId).delete().catch(() => {});

            let target: Juror | undefined;
            const nextJurors = jurorsRef.current.map(j => {
              if (j.id === mutation.jurorId) {
                target = {
                  ...j,
                  status:
                    j.seatNumber !== undefined
                      ? j.isAlternate
                        ? ('alternate' as const)
                        : ('seated' as const)
                      : ('active' as const),
                  statusNotes: undefined,
                };
                return target;
              }
              return j;
            });
            jurorsRef.current = nextJurors;
            setJurors(nextJurors);
            if (target) db.jurors.put(target).catch(() => {});
            break;
          }

          case 'DISMISS_WHISPER':
            setActiveWhisper(prev => (prev?.id === mutation.messageId ? null : prev));
            setWhispers(prev =>
              prev.map(w => (w.id === mutation.messageId ? { ...w, dismissed: true } : w))
            );
            break;
        }
      },
    });
  }, []);

  const switchCase = async (caseId: string) => {
    const target = await db.cases.get(caseId);
    if (target) {
      activeCaseRef.current = target;
      setActiveCase(target);
      setSelectedJurorId(null);
      activeQuestionIdRef.current = null;
      setActiveQuestionIdState(null);
      setUndoStack([]);
      setRedoStack([]);
      const [caseJurors, caseQuestions, caseCauses, caseStrikes] = await Promise.all([
        db.jurors.where('caseId').equals(target.id).toArray(),
        db.questions.where('caseId').equals(target.id).sortBy('order'),
        db.causeChallenges.where('caseId').equals(target.id).reverse().sortBy('timestamp'),
        db.peremptoryStrikes.where('caseId').equals(target.id).reverse().sortBy('timestamp'),
      ]);
      jurorsRef.current = caseJurors;
      questionsRef.current = caseQuestions;
      causeChallengesRef.current = caseCauses;
      peremptoryStrikesRef.current = caseStrikes;
      setJurors(caseJurors);
      setQuestions(caseQuestions);
      setCauseChallenges(caseCauses);
      setPeremptoryStrikes(caseStrikes);

      if (syncSession.getRole() === 'host') {
        syncSession.sendMutation({
          type: 'SNAPSHOT',
          payload: {
            activeCase: target,
            jurors: caseJurors,
            questions: caseQuestions,
            causeChallenges: caseCauses,
            peremptoryStrikes: caseStrikes,
            activeQuestionId: null,
          },
        });
      }
    }
  };

  const createNewCase = async (
    type: 'civil' | 'criminal',
    customName?: string,
    options: NewCaseOptions = {}
  ) => {
    const newCase = await createDefaultCase(type, {
      ...options,
      name: customName?.trim() || options.name,
    });
    await refreshData();
    await switchCase(newCase.id);
    return newCase;
  };

  const updateActiveCase = async (updates: Partial<Case>) => {
    const current = activeCaseRef.current;
    if (!current) return;
    const updated = { ...current, ...updates, updatedAt: Date.now() };
    activeCaseRef.current = updated;
    await db.cases.put(updated);
    setActiveCase(updated);
    setCases(prev => prev.map(c => (c.id === updated.id ? updated : c)));
    syncSession.sendMutation({ type: 'UPDATE_CASE', updates });
  };

  const deleteCase = async (caseId: string) => {
    await Promise.all([
      db.cases.delete(caseId),
      db.jurors.where('caseId').equals(caseId).delete(),
      db.questions.where('caseId').equals(caseId).delete(),
      db.causeChallenges.where('caseId').equals(caseId).delete(),
      db.peremptoryStrikes.where('caseId').equals(caseId).delete(),
    ]);
    const remaining = cases.filter(c => c.id !== caseId);
    setCases(remaining);
    if (remaining.length > 0) {
      await switchCase(remaining[0].id);
    } else {
      const def = await createDefaultCase('criminal');
      setCases([def]);
      await switchCase(def.id);
    }
  };

  const addJurors = async (newJurors: Juror[]) => {
    if (!activeCaseRef.current || newJurors.length === 0) return;
    await db.jurors.bulkPut(newJurors);
    const existingIds = new Set(newJurors.map(j => j.id));
    const next = [...jurorsRef.current.filter(j => !existingIds.has(j.id)), ...newJurors];
    jurorsRef.current = next;
    setJurors(next);
    syncSession.sendMutation({ type: 'ADD_JURORS', jurors: newJurors });
    setLastSyncActivity(Date.now());
  };

  const updateJuror = async (jurorId: string, updates: Partial<Juror>) => {
    const existing = jurorsRef.current.find(j => j.id === jurorId);
    if (!existing) return;
    const updated: Juror = { ...existing, ...updates, updatedAt: Date.now() };
    const next = jurorsRef.current.map(j => (j.id === jurorId ? updated : j));
    jurorsRef.current = next;
    setJurors(next);
    await db.jurors.put(updated);
    syncSession.sendMutation({ type: 'UPDATE_JUROR', jurorId, updates });
    setLastSyncActivity(Date.now());
  };

  const deleteJuror = async (jurorId: string) => {
    pushSnapshot();
    await db.jurors.delete(jurorId).catch(() => {});
    const nextJurors = jurorsRef.current.filter(j => j.id !== jurorId);
    jurorsRef.current = nextJurors;
    setJurors(nextJurors);
    if (selectedJurorId === jurorId) {
      setSelectedJurorId(null);
    }
    if (activeCaseRef.current?.galleryOrder?.includes(jurorId)) {
      const updatedGallery = activeCaseRef.current.galleryOrder.map(id => (id === jurorId ? null : id));
      await updateActiveCase({ galleryOrder: updatedGallery });
    }
    await db.peremptoryStrikes.where('jurorId').equals(jurorId).delete().catch(() => {});
    await db.causeChallenges.where('jurorId').equals(jurorId).delete().catch(() => {});
    const nextStrikes = peremptoryStrikesRef.current.filter(s => s.jurorId !== jurorId);
    const nextCauses = causeChallengesRef.current.filter(c => c.jurorId !== jurorId);
    peremptoryStrikesRef.current = nextStrikes;
    causeChallengesRef.current = nextCauses;
    setPeremptoryStrikes(nextStrikes);
    setCauseChallenges(nextCauses);

    syncSession.sendMutation({ type: 'DELETE_JUROR', jurorId });
    setLastSyncActivity(Date.now());
  };

  const assignSeat = async (jurorId: string, seatNumber: number, isAlternate = false) => {
    const currentJurors = jurorsRef.current;
    const target = currentJurors.find(j => j.id === jurorId);
    if (!target) return;
    pushSnapshot();

    const occupant = currentJurors.find(
      j => j.seatNumber === seatNumber && Boolean(j.isAlternate) === Boolean(isAlternate)
    );
    const oldSeat = target.seatNumber;
    const oldAlt = target.isAlternate;
    const now = Date.now();

    const toUpdate: Juror[] = [];

    if (occupant && occupant.id !== target.id) {
      if (oldSeat !== undefined) {
        toUpdate.push({
          ...occupant,
          seatNumber: oldSeat,
          isAlternate: oldAlt,
          status: oldAlt ? 'alternate' : 'seated',
          updatedAt: now,
        });
      } else {
        toUpdate.push({
          ...occupant,
          seatNumber: undefined,
          isAlternate: false,
          status: occupant.status === 'seated' || occupant.status === 'alternate' ? 'active' : occupant.status,
          updatedAt: now,
        });
      }
    }

    toUpdate.push({
      ...target,
      seatNumber,
      isAlternate,
      status: isAlternate ? 'alternate' : 'seated',
      updatedAt: now,
    });

    const map = new Map(toUpdate.map(u => [u.id, u]));
    const next = currentJurors.map(j => map.get(j.id) || j);
    jurorsRef.current = next;
    setJurors(next);
    await db.jurors.bulkPut(toUpdate);
    syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: toUpdate });
    setLastSyncActivity(now);
  };

  const shiftAndPullReplacement = async (
    vacatedSeat: number,
    excludedJurorId: string,
    isAlternateVacated = false,
    primaryUpdate?: Juror
  ) => {
    const currentCase = activeCaseRef.current;
    if (!currentCase) return;
    const currentJurors = jurorsRef.current;
    const boxSize = currentCase.boxSize || 6;
    const alternateCount = currentCase.alternateCount ?? 1;
    const now = Date.now();

    const updates: Juror[] = [];
    if (primaryUpdate) {
      updates.push(primaryUpdate);
    }
    const handledIds = new Set<string>([excludedJurorId]);

    // Pool candidate finder: strictly excludes struck, cause_granted, AND hardship-dismissed jurors!
    const findPoolCandidate = (): Juror | undefined => {
      return currentJurors
        .filter(
          j =>
            !handledIds.has(j.id) &&
            !isJurorEliminated(j.status) &&
            j.seatNumber === undefined &&
            !updates.some(u => u.id === j.id)
        )
        .sort((a, b) => {
          const numA = parseInt(a.jurorNumber, 10);
          const numB = parseInt(b.jurorNumber, 10);
          if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
          return a.jurorNumber.localeCompare(b.jurorNumber);
        })[0];
    };

    if (!isAlternateVacated) {
      const remainingPanelJurors = currentJurors
        .filter(
          j =>
            j.id !== excludedJurorId &&
            j.seatNumber !== undefined &&
            !j.isAlternate &&
            !isJurorEliminated(j.status)
        )
        .sort((a, b) => (a.seatNumber || 0) - (b.seatNumber || 0));

      remainingPanelJurors.forEach(j => {
        if (j.seatNumber !== undefined && j.seatNumber > vacatedSeat) {
          updates.push({
            ...j,
            seatNumber: j.seatNumber - 1,
            updatedAt: now,
          });
          handledIds.add(j.id);
        }
      });

      const endPanelSeatNumber = Math.min(boxSize, remainingPanelJurors.length + 1);

      const seatedAlternates = currentJurors
        .filter(
          j =>
            j.id !== excludedJurorId &&
            j.seatNumber !== undefined &&
            j.isAlternate &&
            !isJurorEliminated(j.status)
        )
        .sort((a, b) => (a.seatNumber || 0) - (b.seatNumber || 0));

      if (seatedAlternates.length > 0) {
        const promotedAlt = seatedAlternates[0];
        updates.push({
          ...promotedAlt,
          seatNumber: endPanelSeatNumber,
          isAlternate: false,
          status: 'seated',
          updatedAt: now,
        });
        handledIds.add(promotedAlt.id);

        for (let i = 1; i < seatedAlternates.length; i++) {
          const alt = seatedAlternates[i];
          updates.push({
            ...alt,
            seatNumber: (alt.seatNumber || i + 1) - 1,
            isAlternate: true,
            status: 'alternate',
            updatedAt: now,
          });
          handledIds.add(alt.id);
        }

        const openAltSeat = seatedAlternates.length;
        if (openAltSeat <= alternateCount) {
          const candidate = findPoolCandidate();
          if (candidate) {
            updates.push({
              ...candidate,
              seatNumber: openAltSeat,
              isAlternate: true,
              status: 'alternate',
              updatedAt: now,
            });
            handledIds.add(candidate.id);
          }
        }
      } else {
        const candidate = findPoolCandidate();
        if (candidate) {
          updates.push({
            ...candidate,
            seatNumber: endPanelSeatNumber,
            isAlternate: false,
            status: 'seated',
            updatedAt: now,
          });
          handledIds.add(candidate.id);
        }
      }
    } else {
      const seatedAlternates = currentJurors
        .filter(
          j =>
            j.id !== excludedJurorId &&
            j.seatNumber !== undefined &&
            j.isAlternate &&
            !isJurorEliminated(j.status)
        )
        .sort((a, b) => (a.seatNumber || 0) - (b.seatNumber || 0));

      seatedAlternates.forEach(alt => {
        if (alt.seatNumber !== undefined && alt.seatNumber > vacatedSeat) {
          updates.push({
            ...alt,
            seatNumber: alt.seatNumber - 1,
            updatedAt: now,
          });
          handledIds.add(alt.id);
        }
      });

      const openAltSeat = Math.min(alternateCount, seatedAlternates.length + 1);
      if (openAltSeat > 0) {
        const candidate = findPoolCandidate();
        if (candidate) {
          updates.push({
            ...candidate,
            seatNumber: openAltSeat,
            isAlternate: true,
            status: 'alternate',
            updatedAt: now,
          });
          handledIds.add(candidate.id);
        }
      }
    }

    if (updates.length > 0) {
      const updateMap = new Map(updates.map(u => [u.id, u]));
      const next = currentJurors.map(j => updateMap.get(j.id) || j);
      jurorsRef.current = next;
      setJurors(next);
      await db.jurors.bulkPut(updates);
      syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: updates });
    }
  };

  const unseatJuror = async (jurorId: string) => {
    const juror = jurorsRef.current.find(j => j.id === jurorId);
    if (!juror) return;
    pushSnapshot();
    const oldSeatNumber = juror.seatNumber;
    const oldIsAlternate = juror.isAlternate;

    const updated: Juror = {
      ...juror,
      seatNumber: undefined,
      isAlternate: false,
      status: juror.status === 'seated' || juror.status === 'alternate' ? 'active' : juror.status,
      updatedAt: Date.now(),
    };

    if (activeCaseRef.current?.autoFillPanel && oldSeatNumber !== undefined) {
      await shiftAndPullReplacement(oldSeatNumber, jurorId, oldIsAlternate, updated);
    } else {
      const next = jurorsRef.current.map(j => (j.id === jurorId ? updated : j));
      jurorsRef.current = next;
      setJurors(next);
      await db.jurors.put(updated);
      syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: [updated] });
    }
  };

  const dismissJuror = async (jurorId: string, reason?: string) => {
    const currentCase = activeCaseRef.current;
    const juror = jurorsRef.current.find(j => j.id === jurorId);
    if (!currentCase || !juror) return;

    pushSnapshot();
    const oldSeatNumber = juror.seatNumber;
    const oldIsAlternate = juror.isAlternate;

    const dismissedUpdate: Juror = {
      ...juror,
      status: 'dismissed',
      statusNotes: reason?.trim()
        ? `Excused by Court: ${reason.trim()}`
        : 'Excused by Court (Hardship / Statutory Exemption)',
      seatNumber: undefined,
      isAlternate: false,
      updatedAt: Date.now(),
    };

    if (currentCase.autoFillPanel && oldSeatNumber !== undefined) {
      await shiftAndPullReplacement(oldSeatNumber, jurorId, oldIsAlternate, dismissedUpdate);
    } else {
      const next = jurorsRef.current.map(j => (j.id === jurorId ? dismissedUpdate : j));
      jurorsRef.current = next;
      setJurors(next);
      await db.jurors.put(dismissedUpdate);
      syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: [dismissedUpdate] });
    }
    setLastSyncActivity(Date.now());
  };

  const setJurorRating = async (jurorId: string, rating: number) => {
    pushSnapshot();
    await updateJuror(jurorId, { rating });
  };

  const addQuestion = async (text: string, category = 'General') => {
    if (!activeCaseRef.current) throw new Error('No active case');
    const newQ: Question = {
      id: `q-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      caseId: activeCaseRef.current.id,
      text,
      category,
      order: questionsRef.current.length + 1,
      createdAt: Date.now(),
    };
    await db.questions.add(newQ);
    const next = [...questionsRef.current, newQ];
    questionsRef.current = next;
    setQuestions(next);
    syncSession.sendMutation({ type: 'ADD_QUESTION', question: newQ });
    return newQ;
  };

  const updateQuestion = async (questionId: string, updates: Partial<Question>) => {
    const existing = questionsRef.current.find(q => q.id === questionId);
    if (!existing) return;
    const updated = { ...existing, ...updates };
    await db.questions.put(updated);
    const next = questionsRef.current.map(q => (q.id === questionId ? updated : q));
    questionsRef.current = next;
    setQuestions(next);
    syncSession.sendMutation({ type: 'UPDATE_QUESTION', questionId, updates });
  };

  const deleteQuestion = async (questionId: string) => {
    await db.questions.delete(questionId);
    const next = questionsRef.current.filter(q => q.id !== questionId);
    questionsRef.current = next;
    setQuestions(next);
    syncSession.sendMutation({ type: 'DELETE_QUESTION', questionId });
    if (activeQuestionIdRef.current === questionId) {
      setActiveQuestionId(null);
    }
  };

  const toggleJurorResponse = async (jurorId: string, questionId: string) => {
    const juror = jurorsRef.current.find(j => j.id === jurorId);
    if (!juror) return;

    const existing = Boolean(juror.responses?.[questionId]?.answeredYes);
    const existingNote = juror.responses?.[questionId]?.note;
    const nextResponse = {
      answeredYes: !existing,
      note: existingNote,
    };

    const updatedJuror: Juror = {
      ...juror,
      responses: {
        ...(juror.responses || {}),
        [questionId]: nextResponse,
      },
      updatedAt: Date.now(),
    };

    const next = jurorsRef.current.map(j => (j.id === jurorId ? updatedJuror : j));
    jurorsRef.current = next;
    setJurors(next);
    await db.jurors.put(updatedJuror);
    syncSession.sendMutation({
      type: 'SET_RESPONSE',
      jurorId,
      questionId,
      response: nextResponse,
    });
    setLastSyncActivity(Date.now());
  };

  const recordPeremptoryStrike = async (
    jurorId: string,
    side: 'plaintiff_prosecution' | 'defense',
    notes?: string
  ) => {
    const currentCase = activeCaseRef.current;
    const juror = jurorsRef.current.find(j => j.id === jurorId);
    if (!currentCase || !juror) return;

    pushSnapshot();

    const oldSeatNumber = juror.seatNumber;
    const oldIsAlternate = Boolean(juror.isAlternate);

    const priorStrikesForSide = peremptoryStrikesRef.current.filter(
      s => s.side === side && Boolean(s.isAlternateStrike) === oldIsAlternate
    ).length;
    const round = priorStrikesForSide + 1;

    const partyLabel =
      side === 'plaintiff_prosecution'
        ? currentCase.caseType === 'criminal'
          ? 'Prosecution'
          : 'Plaintiff'
        : 'Defense';

    const strikeAction: PeremptoryStrikeAction = {
      id: `strike-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      caseId: currentCase.id,
      jurorId,
      jurorNumber: juror.jurorNumber,
      jurorName: juror.fullName,
      side,
      round,
      isAlternateStrike: oldIsAlternate || undefined,
      author: peerDisplayName || undefined,
      timestamp: Date.now(),
      notes,
    };

    await db.peremptoryStrikes.add(strikeAction);
    const nextStrikes = [strikeAction, ...peremptoryStrikesRef.current];
    peremptoryStrikesRef.current = nextStrikes;
    setPeremptoryStrikes(nextStrikes);

    const newStatus = side === 'plaintiff_prosecution' ? 'struck_plaintiff' : 'struck_defense';
    const struckUpdate: Juror = {
      ...juror,
      status: newStatus,
      statusNotes: `${oldIsAlternate ? 'Alternate ' : ''}Peremptory Strike Round ${round} (${partyLabel})`,
      seatNumber: undefined,
      isAlternate: false,
      updatedAt: Date.now(),
    };

    if (currentCase.autoFillPanel && oldSeatNumber !== undefined) {
      await shiftAndPullReplacement(oldSeatNumber, jurorId, oldIsAlternate, struckUpdate);
    } else {
      const next = jurorsRef.current.map(j => (j.id === jurorId ? struckUpdate : j));
      jurorsRef.current = next;
      setJurors(next);
      await db.jurors.put(struckUpdate);
      syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: [struckUpdate] });
    }
    syncSession.sendMutation({ type: 'RECORD_STRIKE', strike: strikeAction });
    setLastSyncActivity(Date.now());
  };

  const recordCauseChallenge = async (
    jurorId: string,
    grounds: string,
    ruling: 'pending' | 'granted' | 'denied',
    comment?: string,
    raisedBy: 'our_side' | 'opponent' = 'our_side'
  ) => {
    const currentCase = activeCaseRef.current;
    const juror = jurorsRef.current.find(j => j.id === jurorId);
    if (!currentCase || !juror) return;

    pushSnapshot();

    const oldSeatNumber = juror.seatNumber;
    const oldIsAlternate = Boolean(juror.isAlternate);

    // Update existing pending cause challenge for this juror if one exists
    const existingPending = causeChallengesRef.current.find(
      c => c.jurorId === jurorId && c.ruling === 'pending'
    );

    const cause: CauseChallenge = existingPending
      ? {
          ...existingPending,
          raisedBy,
          grounds,
          ruling,
          judgeComment: comment ?? existingPending.judgeComment,
          timestamp: Date.now(),
        }
      : {
          id: `cause-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          caseId: currentCase.id,
          jurorId,
          jurorNumber: juror.jurorNumber,
          jurorName: juror.fullName,
          raisedBy,
          grounds,
          ruling,
          judgeComment: comment,
          timestamp: Date.now(),
        };

    await db.causeChallenges.put(cause);
    const nextCauses = existingPending
      ? causeChallengesRef.current.map(c => (c.id === cause.id ? cause : c))
      : [cause, ...causeChallengesRef.current];
    causeChallengesRef.current = nextCauses;
    setCauseChallenges(nextCauses);

    let newStatus = juror.status;
    let seatNumber = juror.seatNumber;
    let isAlternate = juror.isAlternate;

    if (ruling === 'granted') {
      newStatus = 'cause_granted';
      seatNumber = undefined;
      isAlternate = false;
    } else if (ruling === 'denied') {
      newStatus = 'cause_denied';
    }

    const causeUpdate: Juror = {
      ...juror,
      status: newStatus,
      statusNotes: `Cause Challenge (${raisedBy === 'our_side' ? 'Our Side' : 'Opponent'}): ${grounds} (${ruling.toUpperCase()})`,
      seatNumber,
      isAlternate,
      updatedAt: Date.now(),
    };

    if (ruling === 'granted' && currentCase.autoFillPanel && oldSeatNumber !== undefined) {
      await shiftAndPullReplacement(oldSeatNumber, jurorId, oldIsAlternate, causeUpdate);
    } else {
      const next = jurorsRef.current.map(j => (j.id === jurorId ? causeUpdate : j));
      jurorsRef.current = next;
      setJurors(next);
      await db.jurors.put(causeUpdate);
      syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: [causeUpdate] });
    }
    syncSession.sendMutation({ type: 'RECORD_CAUSE', challenge: cause });
    setLastSyncActivity(Date.now());
  };

  const revertStrike = async (jurorId: string) => {
    pushSnapshot();

    await db.peremptoryStrikes.where('jurorId').equals(jurorId).delete();
    await db.causeChallenges.where('jurorId').equals(jurorId).delete();

    const nextStrikes = peremptoryStrikesRef.current.filter(s => s.jurorId !== jurorId);
    const nextCauses = causeChallengesRef.current.filter(c => c.jurorId !== jurorId);
    peremptoryStrikesRef.current = nextStrikes;
    causeChallengesRef.current = nextCauses;
    setPeremptoryStrikes(nextStrikes);
    setCauseChallenges(nextCauses);

    const existing = jurorsRef.current.find(j => j.id === jurorId);
    const restoredStatus =
      existing?.seatNumber !== undefined
        ? existing.isAlternate
          ? ('alternate' as const)
          : ('seated' as const)
        : ('active' as const);

    await updateJuror(jurorId, {
      status: restoredStatus,
      statusNotes: undefined,
    });
    syncSession.sendMutation({ type: 'REVERT_STRIKE', jurorId });
  };

  // E2EE Sync Session & Whisper Controls
  const startHostingSync = async (displayName?: string): Promise<string> => {
    if (displayName !== undefined) {
      setPeerDisplayName(displayName);
    }
    const pin = generatePin();
    setSyncPin(pin);
    setSyncRole('host');
    setLocalSasCode(null);
    setPendingJoinRequests([]);
    await syncSession.startHosting(pin, displayName ?? peerDisplayName);
    setSyncQrSecret(syncSession.getQrSecret());
    return pin;
  };

  const joinSyncSession = async (
    pin: string,
    requestedRole: 'second_chair' | 'podium' = 'second_chair',
    displayName?: string,
    qrSecret?: string
  ): Promise<void> => {
    if (displayName !== undefined) {
      setPeerDisplayName(displayName);
    }
    if (activeCaseRef.current?.id && !priorCaseIdRef.current) {
      priorCaseIdRef.current = activeCaseRef.current.id;
    }
    setSyncPin(pin);
    setSyncQrSecret(null);
    setLocalSasCode(null);
    setPendingJoinRequests([]);
    setSyncRole(requestedRole);
    try {
      localStorage.setItem('empanel_viewer_role', requestedRole);
    } catch (e) {}
    await saveViewerPin(pin);
    await syncSession.joinSession(pin, requestedRole, displayName ?? peerDisplayName, qrSecret);
    setViewMode(requestedRole === 'podium' ? 'podium' : 'table');
  };

  const approveJoinRequest = async (peerId: string): Promise<void> => {
    await syncSession.approvePeer(peerId);
  };

  const rejectJoinRequest = (peerId: string): void => {
    syncSession.rejectPeer(peerId);
  };

  const changeSyncRole = async (newRole: 'second_chair' | 'podium'): Promise<void> => {
    setSyncRole(newRole);
    try {
      localStorage.setItem('empanel_viewer_role', newRole);
    } catch (e) {}
    setViewMode(newRole === 'podium' ? 'podium' : 'table');
    await syncSession.setRole(newRole);
  };

  const resolveSessionEnded = async (keepLocalCopy: boolean): Promise<void> => {
    setSessionEndedPrompt(false);
    clearSavedViewerPin().catch(() => {});
    try {
      localStorage.removeItem('empanel_viewer_role');
    } catch (e) {}
    syncSession.cleanup();
    setSyncPin(null);
    setSyncQrSecret(null);
    setLocalSasCode(null);
    setPendingJoinRequests([]);
    setSyncRole(null);
    setConnectedPeers([]);
    setSyncStatus('idle');
    setViewMode('table');

    const syncedId = syncedCaseIdRef.current;
    const priorId = priorCaseIdRef.current;
    syncedCaseIdRef.current = null;
    priorCaseIdRef.current = null;

    if (!keepLocalCopy && syncedId && syncedId !== priorId) {
      await Promise.all([
        db.cases.delete(syncedId),
        db.jurors.where('caseId').equals(syncedId).delete(),
        db.questions.where('caseId').equals(syncedId).delete(),
        db.causeChallenges.where('caseId').equals(syncedId).delete(),
        db.peremptoryStrikes.where('caseId').equals(syncedId).delete(),
      ]).catch(() => {});
      await refreshData();
    }

    if (!keepLocalCopy && priorId) {
      await switchCase(priorId);
    }
  };

  const burnSyncRoom = () => {
    disconnectSync();
  };

  const disconnectSync = () => {
    const isNonHostViewer = syncRole === 'second_chair' || syncRole === 'podium' || syncRole === 'viewer';
    const hasCachedSharedCase = Boolean(
      isNonHostViewer && syncedCaseIdRef.current && syncedCaseIdRef.current !== priorCaseIdRef.current
    );

    clearSavedViewerPin().catch(() => {});
    try {
      localStorage.removeItem('empanel_viewer_role');
    } catch (e) {}
    syncSession.disconnect();
    setSyncPin(null);
    setSyncQrSecret(null);
    setLocalSasCode(null);
    setPendingJoinRequests([]);
    setSyncRole(null);
    setConnectedPeers([]);
    setSyncStatus('idle');
    setViewMode('table');

    if (hasCachedSharedCase) {
      setSessionEndedPrompt(true);
    }
  };

  const sendWhisper = async (text: string, priority: 'normal' | 'urgent' = 'normal') => {
    const w = await syncSession.sendWhisper(text, priority);
    if (w) {
      setWhispers(prev => (prev.some(existing => existing.id === w.id) ? prev : [w, ...prev]));
    }
    return w;
  };

  const dismissWhisper = (messageId: string) => {
    setActiveWhisper(null);
    setWhispers(prev =>
      prev.map(w => (w.id === messageId ? { ...w, dismissed: true } : w))
    );
    syncSession.sendMutation({ type: 'DISMISS_WHISPER', messageId });
  };

  const undo = async () => {
    if (syncRole === 'podium' || syncRole === 'viewer') return;
    if (undoStack.length === 0 || !activeCaseRef.current) return;
    const targetCase = activeCaseRef.current;
    const previous = undoStack[undoStack.length - 1];
    const newUndo = undoStack.slice(0, -1);

    const currentSnapshot = {
      jurors: JSON.parse(JSON.stringify(jurorsRef.current)),
      peremptoryStrikes: JSON.parse(JSON.stringify(peremptoryStrikesRef.current)),
      causeChallenges: JSON.parse(JSON.stringify(causeChallengesRef.current)),
    };
    setRedoStack(prev => [...prev, currentSnapshot]);
    setUndoStack(newUndo);

    jurorsRef.current = previous.jurors;
    peremptoryStrikesRef.current = previous.peremptoryStrikes;
    causeChallengesRef.current = previous.causeChallenges;

    setJurors(previous.jurors);
    setPeremptoryStrikes(previous.peremptoryStrikes);
    setCauseChallenges(previous.causeChallenges);

    await db.jurors.where('caseId').equals(targetCase.id).delete();
    if (previous.jurors.length > 0) await db.jurors.bulkPut(previous.jurors);

    await db.peremptoryStrikes.where('caseId').equals(targetCase.id).delete();
    if (previous.peremptoryStrikes.length > 0) await db.peremptoryStrikes.bulkPut(previous.peremptoryStrikes);

    await db.causeChallenges.where('caseId').equals(targetCase.id).delete();
    if (previous.causeChallenges.length > 0) await db.causeChallenges.bulkPut(previous.causeChallenges);

    syncSession.sendMutation({
      type: 'SNAPSHOT',
      payload: {
        activeCase: targetCase,
        jurors: previous.jurors,
        questions: questionsRef.current,
        causeChallenges: previous.causeChallenges,
        peremptoryStrikes: previous.peremptoryStrikes,
        activeQuestionId: activeQuestionIdRef.current,
      },
    });
    setLastSyncActivity(Date.now());
  };

  const redo = async () => {
    if (syncRole === 'podium' || syncRole === 'viewer') return;
    if (redoStack.length === 0 || !activeCaseRef.current) return;
    const targetCase = activeCaseRef.current;
    const next = redoStack[redoStack.length - 1];
    const newRedo = redoStack.slice(0, -1);

    const currentSnapshot = {
      jurors: JSON.parse(JSON.stringify(jurorsRef.current)),
      peremptoryStrikes: JSON.parse(JSON.stringify(peremptoryStrikesRef.current)),
      causeChallenges: JSON.parse(JSON.stringify(causeChallengesRef.current)),
    };
    setUndoStack(prev => [...prev, currentSnapshot]);
    setRedoStack(newRedo);

    jurorsRef.current = next.jurors;
    peremptoryStrikesRef.current = next.peremptoryStrikes;
    causeChallengesRef.current = next.causeChallenges;

    setJurors(next.jurors);
    setPeremptoryStrikes(next.peremptoryStrikes);
    setCauseChallenges(next.causeChallenges);

    await db.jurors.where('caseId').equals(targetCase.id).delete();
    if (next.jurors.length > 0) await db.jurors.bulkPut(next.jurors);

    await db.peremptoryStrikes.where('caseId').equals(targetCase.id).delete();
    if (next.peremptoryStrikes.length > 0) await db.peremptoryStrikes.bulkPut(next.peremptoryStrikes);

    await db.causeChallenges.where('caseId').equals(targetCase.id).delete();
    if (next.causeChallenges.length > 0) await db.causeChallenges.bulkPut(next.causeChallenges);

    syncSession.sendMutation({
      type: 'SNAPSHOT',
      payload: {
        activeCase: targetCase,
        jurors: next.jurors,
        questions: questionsRef.current,
        causeChallenges: next.causeChallenges,
        peremptoryStrikes: next.peremptoryStrikes,
        activeQuestionId: activeQuestionIdRef.current,
      },
    });
    setLastSyncActivity(Date.now());
  };

  const prefillSequentialPanel = async (enableAutoFill = true) => {
    const currentCase = activeCaseRef.current;
    if (!currentCase) return;
    pushSnapshot();

    const boxSize = currentCase.boxSize || 12;
    const alternateCount = currentCase.alternateCount ?? 2;
    const now = Date.now();

    const available = jurorsRef.current
      .filter(j => !isJurorEliminated(j.status))
      .sort((a, b) => {
        const numA = parseInt(a.jurorNumber, 10);
        const numB = parseInt(b.jurorNumber, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return a.jurorNumber.localeCompare(b.jurorNumber);
      });

    const updatedJurors = jurorsRef.current.map(j => {
      const idx = available.findIndex(a => a.id === j.id);
      if (idx !== -1 && idx < boxSize) {
        return {
          ...j,
          seatNumber: idx + 1,
          isAlternate: false,
          status: 'seated' as const,
          updatedAt: now,
        };
      }
      if (idx >= boxSize && idx < boxSize + alternateCount) {
        return {
          ...j,
          seatNumber: idx - boxSize + 1,
          isAlternate: true,
          status: 'alternate' as const,
          updatedAt: now,
        };
      }
      return {
        ...j,
        seatNumber: undefined,
        isAlternate: false,
        status: j.status === 'seated' || j.status === 'alternate' ? ('active' as const) : j.status,
        updatedAt: now,
      };
    });

    jurorsRef.current = updatedJurors;
    setJurors(updatedJurors);
    await db.jurors.bulkPut(updatedJurors);
    syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: updatedJurors });

    if (enableAutoFill !== undefined) {
      await updateActiveCase({ autoFillPanel: enableAutoFill });
    }
  };

  const clearPanel = async () => {
    if (!activeCaseRef.current) return;
    pushSnapshot();
    const now = Date.now();

    const updatedJurors = jurorsRef.current.map(j => {
      if (j.seatNumber !== undefined) {
        return {
          ...j,
          seatNumber: undefined,
          isAlternate: false,
          status: j.status === 'seated' || j.status === 'alternate' ? ('active' as const) : j.status,
          updatedAt: now,
        };
      }
      return j;
    });

    jurorsRef.current = updatedJurors;
    setJurors(updatedJurors);
    await db.jurors.bulkPut(updatedJurors);
    syncSession.sendMutation({ type: 'BATCH_JUROR_UPDATE', jurors: updatedJurors });
  };

  const toggleAutoFillPanel = async () => {
    if (!activeCaseRef.current) return;
    const nextVal = !activeCaseRef.current.autoFillPanel;
    if (nextVal) {
      await prefillSequentialPanel(true);
    } else {
      await updateActiveCase({ autoFillPanel: false });
    }
  };

  const reorderGalleryJurors = async (sourceJurorId: string, targetJurorId: string) => {
    const currentCase = activeCaseRef.current;
    if (!currentCase || sourceJurorId === targetJurorId) return;
    pushSnapshot();

    const sourceJuror = jurorsRef.current.find(j => j.id === sourceJurorId);
    if (sourceJuror && sourceJuror.seatNumber !== undefined) {
      await unseatJuror(sourceJurorId);
    }

    let order: (string | null)[] = currentCase.galleryOrder ? [...currentCase.galleryOrder] : [];
    if (order.length === 0) {
      const sorted = [...jurorsRef.current].sort((a, b) => {
        const numA = parseInt(a.jurorNumber, 10);
        const numB = parseInt(b.jurorNumber, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return a.jurorNumber.localeCompare(b.jurorNumber);
      });
      order = sorted.map(j => j.id);
    }

    if (!order.includes(sourceJurorId)) order.push(sourceJurorId);
    if (!order.includes(targetJurorId)) order.push(targetJurorId);

    const sIdx = order.indexOf(sourceJurorId);
    const tIdx = order.indexOf(targetJurorId);
    if (sIdx !== -1 && tIdx !== -1) {
      const temp = order[sIdx];
      order[sIdx] = order[tIdx];
      order[tIdx] = temp;
      await updateActiveCase({ galleryOrder: order });
    }
  };

  const moveJurorToGallerySpot = async (sourceJurorId: string, targetIndex: number) => {
    const currentCase = activeCaseRef.current;
    if (!currentCase || targetIndex < 0) return;
    pushSnapshot();

    const sourceJuror = jurorsRef.current.find(j => j.id === sourceJurorId);
    if (sourceJuror && sourceJuror.seatNumber !== undefined) {
      await unseatJuror(sourceJurorId);
    }

    const sorted = [...jurorsRef.current].sort((a, b) => {
      const numA = parseInt(a.jurorNumber, 10);
      const numB = parseInt(b.jurorNumber, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.jurorNumber.localeCompare(b.jurorNumber);
    });

    let order: (string | null)[] = currentCase.galleryOrder ? [...currentCase.galleryOrder] : [];
    if (order.length === 0) {
      order = sorted.map(j => j.id);
    }

    while (order.length <= targetIndex) {
      order.push(null);
    }

    const currIdx = order.indexOf(sourceJurorId);
    if (currIdx !== -1) {
      order[currIdx] = null;
    }

    order[targetIndex] = sourceJurorId;
    await updateActiveCase({ galleryOrder: order });
  };

  const updateAisleSplits = async (splits: number[]) => {
    if (!activeCaseRef.current) return;
    await updateActiveCase({ customSplits: splits });
  };

  // Keyboard shortcut listener for Undo / Redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const cmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      if (cmdOrCtrl && !e.altKey) {
        if (e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
          e.preventDefault();
          redo();
        } else if (!e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
          e.preventDefault();
          undo();
        } else if (!e.shiftKey && (e.key === 'y' || e.key === 'Y')) {
          e.preventDefault();
          redo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undoStack, redoStack, syncRole]);

  const restoreFromBackup = async (backupData: any) => {
    if (!backupData || !backupData.caseData || !backupData.caseData.id) {
      throw new Error('Invalid backup file format: missing caseData');
    }

    const {
      caseData,
      jurors: importedJurors = [],
      questions: importedQuestions = [],
      causeChallenges: importedCauses = [],
      peremptoryStrikes: importedStrikes = [],
    } = backupData;

    await Promise.all([
      db.jurors.where('caseId').equals(caseData.id).delete(),
      db.questions.where('caseId').equals(caseData.id).delete(),
      db.causeChallenges.where('caseId').equals(caseData.id).delete(),
      db.peremptoryStrikes.where('caseId').equals(caseData.id).delete(),
    ]);

    await db.cases.put(caseData);
    if (importedJurors.length) await db.jurors.bulkPut(importedJurors);
    if (importedQuestions.length) await db.questions.bulkPut(importedQuestions);
    if (importedCauses.length) await db.causeChallenges.bulkPut(importedCauses);
    if (importedStrikes.length) await db.peremptoryStrikes.bulkPut(importedStrikes);

    await refreshData();
    await switchCase(caseData.id);
  };

  const loadDemoCase = async (variant: 'criminal' | 'civil' = 'criminal') => {
    const demo = getDemoCaseData(variant);
    await db.cases.put(demo.caseData);
    await db.jurors.bulkPut(demo.jurors);
    await db.questions.bulkPut(demo.questions);
    if (demo.causeChallenges.length > 0) await db.causeChallenges.bulkPut(demo.causeChallenges);
    if (demo.peremptoryStrikes.length > 0) await db.peremptoryStrikes.bulkPut(demo.peremptoryStrikes);

    await refreshData();
    await switchCase(demo.caseData.id);
  };

  const value = useMemo(() => ({
    cases,
    activeCase,
    jurors,
    questions,
    causeChallenges,
    peremptoryStrikes,
    selectedJurorId,
    setSelectedJurorId,
    activeQuestionId,
    setActiveQuestionId,
    lastSelectedQuestionId,
    toggleQuestionLogger,
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    viewMode,
    setViewMode,
    syncStatus,
    syncRole,
    syncPin,
    syncQrSecret,
    localSasCode,
    pendingJoinRequests,
    syncAttempts,
    syncLatency,
    connectedPeers,
    peerDisplayName,
    setPeerDisplayName,
    sessionEndedPrompt,
    startHostingSync,
    joinSyncSession,
    approveJoinRequest,
    rejectJoinRequest,
    changeSyncRole,
    resolveSessionEnded,
    burnSyncRoom,
    disconnectSync,
    whispers,
    activeWhisper,
    sendWhisper,
    dismissWhisper,
    switchCase,
    createNewCase,
    updateActiveCase,
    deleteCase,
    addJurors,
    updateJuror,
    deleteJuror,
    assignSeat,
    unseatJuror,
    setJurorRating,
    dismissJuror,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    toggleJurorResponse,
    recordPeremptoryStrike,
    recordCauseChallenge,
    revertStrike,
    restoreFromBackup,
    loadDemoCase,
    refreshData,
    canUndo: syncRole !== 'podium' && syncRole !== 'viewer' && undoStack.length > 0,
    canRedo: syncRole !== 'podium' && syncRole !== 'viewer' && redoStack.length > 0,
    undo,
    redo,
    prefillSequentialPanel,
    clearPanel,
    toggleAutoFillPanel,
    reorderGalleryJurors,
    moveJurorToGallerySpot,
    updateAisleSplits,
    lastSyncActivity,
  }), [
    cases,
    activeCase,
    jurors,
    questions,
    causeChallenges,
    peremptoryStrikes,
    selectedJurorId,
    activeQuestionId,
    lastSelectedQuestionId,
    searchTerm,
    statusFilter,
    viewMode,
    syncStatus,
    syncRole,
    syncPin,
    syncQrSecret,
    localSasCode,
    pendingJoinRequests,
    syncAttempts,
    syncLatency,
    connectedPeers,
    peerDisplayName,
    sessionEndedPrompt,
    whispers,
    activeWhisper,
    undoStack.length,
    redoStack.length,
    lastSyncActivity,
  ]);

  return <CaseContext.Provider value={value}>{children}</CaseContext.Provider>;
};

export const useCase = () => {
  const context = useContext(CaseContext);
  if (!context) {
    throw new Error('useCase must be used within a CaseProvider');
  }
  return context;
};
