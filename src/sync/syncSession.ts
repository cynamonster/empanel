// Peer-to-Peer & E2EE Relay Session Manager for Empanel
import {
  deriveRoomId,
  generateQrSecret,
  generateEcdhKeyPair,
  deriveEcdhSessionAndSas,
  computeQrProof,
  verifyQrProof,
  encryptPayload,
  decryptPayload,
  createAuthChallenge,
  computeAuthProof,
  verifyAuthProof,
  type EncryptedEnvelope,
  type EmpanelKey,
  type EcdhKeyPairMaterial,
} from './crypto';
import type { SyncStatus, WhisperMessage, SyncRole, ConnectedPeer, PendingJoinRequest } from '../types';

export type { SyncRole };

export type SyncMutation =
  | {
      type: 'SNAPSHOT';
      payload: {
        activeCase: any;
        jurors: any[];
        questions: any[];
        causeChallenges: any[];
        peremptoryStrikes: any[];
        activeQuestionId?: string | null;
      };
    }
  | { type: 'REQUEST_SNAPSHOT' }
  | { type: 'SET_ACTIVE_QUESTION'; questionId: string | null }
  | { type: 'ADD_JURORS'; jurors: any[] }
  | { type: 'BATCH_JUROR_UPDATE'; jurors: any[] }
  | { type: 'UPDATE_JUROR'; jurorId: string; updates: any }
  | { type: 'DELETE_JUROR'; jurorId: string }
  | { type: 'UPDATE_CASE'; updates: any }
  | { type: 'ADD_QUESTION'; question: any }
  | { type: 'UPDATE_QUESTION'; questionId: string; updates: any }
  | { type: 'DELETE_QUESTION'; questionId: string }
  | {
      type: 'SET_RESPONSE';
      jurorId: string;
      questionId: string;
      response: { answeredYes: boolean; note?: string };
    }
  | { type: 'TOGGLE_RESPONSE'; jurorId: string; questionId: string }
  | { type: 'ASSIGN_SEAT'; jurorId: string; seatNumber: number; isAlternate?: boolean }
  | { type: 'UNSEAT_JUROR'; jurorId: string }
  | { type: 'RECORD_STRIKE'; strike: any }
  | { type: 'RECORD_CAUSE'; challenge: any }
  | { type: 'REVERT_STRIKE'; jurorId: string }
  | { type: 'WHISPER'; message: WhisperMessage }
  | { type: 'DISMISS_WHISPER'; messageId: string }
  | { type: 'PEER_ROLE_UPDATE'; peerId: string; role: SyncRole; displayName?: string }
  | { type: 'PEER_LIST'; peers: ConnectedPeer[] }
  | { type: 'HOST_LEAVE' }
  | { type: 'PING'; timestamp: number }
  | { type: 'PONG'; timestamp: number };

type SyncWireMutation = SyncMutation & {
  __mid?: string;
  __sender?: string;
};

type SignalingMessage =
  | { type: 'PEER_JOIN'; peerId: string; role: SyncRole; displayName?: string; publicKey: string }
  | {
      type: 'AUTH_CHALLENGE';
      challenge: string;
      targetPeerId: string;
      hostId: string;
      hostPublicKey: string;
    }
  | {
      type: 'AUTH_PROOF';
      proof: string;
      qrProof?: string;
      peerId: string;
      role?: SyncRole;
      displayName?: string;
    }
  | { type: 'AUTH_SUCCESS'; peerId?: string; hostId?: string }
  | { type: 'AUTH_FAIL'; peerId?: string; message?: string }
  | { type: 'BURN_ROOM' }
  | { type: 'WEBRTC_OFFER'; sdp: EncryptedEnvelope; fromPeerId: string; targetPeerId: string }
  | { type: 'WEBRTC_ANSWER'; sdp: EncryptedEnvelope; fromPeerId: string; targetPeerId: string }
  | { type: 'WEBRTC_ICE'; candidate: EncryptedEnvelope; fromPeerId: string; targetPeerId: string }
  | { type: 'RELAY_MUTATION'; envelope: EncryptedEnvelope; fromPeerId?: string; targetPeerId?: string }
  | { type: 'PEER_LEAVE'; peerId?: string }
  | { type: 'HOST_DISCONNECT' };

export interface SyncSessionEvents {
  onStatusChange?: (status: SyncStatus) => void;
  onAttemptChange?: (attempts: number, max: number) => void;
  onPeerJoined?: () => void;
  onPeersChange?: (peers: ConnectedPeer[]) => void;
  onPendingRequestsChange?: (requests: PendingJoinRequest[]) => void;
  onSasReady?: (sasCode: string | null) => void;
  onMutationReceived?: (mutation: SyncMutation) => void;
  onWhisperReceived?: (whisper: WhisperMessage) => void;
  onError?: (error: string) => void;
  onLatencyUpdate?: (latencyMs: number) => void;
  onHostDisconnected?: () => void;
}

// Zero third-party STUN servers by default: local LAN WebRTC connects directly via host ICE
// candidates, while cross-network devices route opaque AES-256-GCM envelopes via `/api/relay`.
const RTC_CONFIG: RTCConfiguration = {
  iceServers: [],
};

const MAX_SEEN_MUTATION_IDS = 1000;

interface PendingPeerAuth {
  peerId: string;
  role: 'second_chair' | 'podium' | 'viewer';
  displayName?: string;
  publicKey: string;
  hostEcdh: EcdhKeyPairMaterial;
  sessionKey: EmpanelKey;
  sasCode: string;
  challenge: string;
  proofVerified: boolean;
  requestedAt: number;
}

export class SyncSession {
  private peerId: string = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'p-' + Math.random().toString(36).substring(2, 9);
  private displayName: string | undefined = undefined;
  private role: SyncRole | null = null;
  private pin: string | null = null;
  private roomId: string | null = null;
  private qrSecret: string | null = null;
  private joinQrSecret: string | null = null;
  private localEcdh: EcdhKeyPairMaterial | null = null;
  private localSasCode: string | null = null;
  private peerKeys: Map<string, EmpanelKey> = new Map();
  private pendingApprovals: Map<string, PendingPeerAuth> = new Map();
  private status: SyncStatus = 'idle';
  private peers: Map<string, ConnectedPeer> = new Map();

  private bc: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private peerConnections: Map<string, RTCPeerConnection> = new Map();
  private dataChannels: Map<string, RTCDataChannel> = new Map();
  private iceCandidateQueues: Map<string, RTCIceCandidateInit[]> = new Map();
  private seenMutationIds: Set<string> = new Set();
  private mutationSeq: number = 0;

  private events: SyncSessionEvents = {};
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private joinRetryInterval: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts: number = 0;
  private isExplicitDisconnect: boolean = false;
  private hostPeerId: string | null = null;
  private lastPingSent: number = 0;
  private hmrBound: boolean = false;

  constructor(events: SyncSessionEvents = {}) {
    this.events = events;
  }

  public setEvents(events: SyncSessionEvents) {
    this.events = { ...this.events, ...events };
  }

  public getPeerId(): string {
    return this.peerId;
  }

  public getDisplayName(): string | undefined {
    return this.displayName;
  }

  public setDisplayName(name?: string) {
    this.displayName = name?.trim() || undefined;
    const selfPeer = this.peers.get(this.peerId);
    if (selfPeer) {
      selfPeer.displayName = this.displayName;
    }
    if (this.status === 'connected_p2p' || this.status === 'connected_relay') {
      if (this.role === 'host') {
        this.broadcastPeerList();
      } else {
        this.sendMutation({
          type: 'PEER_ROLE_UPDATE',
          peerId: this.peerId,
          role: this.role,
          displayName: this.displayName,
        });
      }
    }
  }

  public getPeers(): ConnectedPeer[] {
    return Array.from(this.peers.values());
  }

  public getStatus(): SyncStatus {
    return this.status;
  }

  public getRole(): SyncRole | null {
    return this.role;
  }

  public async setRole(newRole: SyncRole) {
    this.role = newRole;
    if (this.status === 'connected_p2p' || this.status === 'connected_relay') {
      if (this.role === 'host') {
        this.peers.set(this.peerId, {
          id: this.peerId,
          role: 'host',
          displayName: this.displayName,
          joinedAt: Date.now(),
        });
        this.broadcastPeerList();
      } else {
        await this.sendMutation({
          type: 'PEER_ROLE_UPDATE',
          peerId: this.peerId,
          role: newRole,
          displayName: this.displayName,
        });
      }
    }
  }

  public getPin(): string | null {
    return this.pin;
  }

  public getQrSecret(): string | null {
    return this.qrSecret;
  }

  public getLocalSasCode(): string | null {
    return this.localSasCode;
  }

  public getPendingRequests(): PendingJoinRequest[] {
    return Array.from(this.pendingApprovals.values())
      .filter(p => p.proofVerified)
      .map(p => ({
        peerId: p.peerId,
        role: p.role,
        displayName: p.displayName,
        sasCode: p.sasCode,
        requestedAt: p.requestedAt,
      }));
  }

  public getFailedAttempts(): { current: number; max: number } {
    return { current: 0, max: 0 };
  }

  private recordMutationId(mid: string): boolean {
    if (this.seenMutationIds.has(mid)) {
      return false;
    }
    if (this.seenMutationIds.size >= MAX_SEEN_MUTATION_IDS) {
      const oldest = this.seenMutationIds.values().next().value;
      if (oldest) this.seenMutationIds.delete(oldest);
    }
    this.seenMutationIds.add(mid);
    return true;
  }

  private setStatus(newStatus: SyncStatus) {
    if (this.status === newStatus) return;
    this.status = newStatus;
    this.events.onStatusChange?.(newStatus);
  }

  private broadcastPeerList() {
    if (this.role === 'host') {
      const list = this.getPeers();
      this.events.onPeersChange?.(list);
      this.sendMutation({ type: 'PEER_LIST', peers: list });
    }
  }

  /**
   * Host starts a pairing session with the given 4-character room code.
   */
  public async startHosting(pin: string, displayName?: string) {
    this.cleanup();
    this.isExplicitDisconnect = false;
    this.reconnectAttempts = 0;
    if (displayName !== undefined) {
      this.displayName = displayName.trim() || undefined;
    }
    this.role = 'host';
    this.pin = pin;
    this.qrSecret = generateQrSecret();
    this.hostPeerId = this.peerId;
    this.peers.clear();
    this.peers.set(this.peerId, {
      id: this.peerId,
      role: 'host',
      displayName: this.displayName,
      joinedAt: Date.now(),
    });
    this.setStatus('hosting');
    this.events.onPeersChange?.(this.getPeers());
    this.events.onPendingRequestsChange?.([]);

    try {
      this.roomId = await deriveRoomId(pin);
      this.initSignaling();
    } catch (err: any) {
      this.setStatus('error');
      this.events.onError?.(err?.message || 'Failed to initialize host security');
    }
  }

  /**
   * Peer joins a session with the 4-character room code, initial role, and optional QR secret.
   */
  public async joinSession(
    pin: string,
    initialRole: SyncRole = 'viewer',
    displayName?: string,
    qrSecret?: string
  ) {
    this.cleanup();
    this.isExplicitDisconnect = false;
    this.reconnectAttempts = 0;
    this.hostPeerId = null;
    if (displayName !== undefined) {
      this.displayName = displayName.trim() || undefined;
    }
    this.role = initialRole;
    this.pin = pin;
    this.joinQrSecret = qrSecret || null;
    this.peers.clear();
    this.setStatus('joining');

    try {
      this.roomId = await deriveRoomId(pin);
      this.localEcdh = await generateEcdhKeyPair();
      this.initSignaling();

      const sendJoin = () => {
        if (this.status === 'joining' && this.localEcdh) {
          this.sendSignalingMessage({
            type: 'PEER_JOIN',
            peerId: this.peerId,
            role: this.role || 'viewer',
            displayName: this.displayName,
            publicKey: this.localEcdh.publicKeyB64,
          });
        }
      };

      sendJoin();
      let attempts = 0;
      this.joinRetryInterval = setInterval(() => {
        if (this.status !== 'joining' || attempts++ >= 30) {
          if (this.joinRetryInterval) clearInterval(this.joinRetryInterval);
          return;
        }
        sendJoin();
      }, 1000);
    } catch (err: any) {
      this.setStatus('error');
      this.events.onError?.(err?.message || 'Failed to initialize session encryption');
    }
  }

  private scheduleReconnect() {
    if (this.isExplicitDisconnect || !this.roomId) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => {
      if (this.isExplicitDisconnect || !this.roomId) return;
      this.initSignaling();
    }, delay);
  }

  private initSignaling() {
    if (!this.roomId) return;

    // 1. Vite HMR Dev WebSocket (only register listener once per instance)
    const hot = (import.meta as any).hot;
    if (hot && !this.hmrBound) {
      this.hmrBound = true;
      hot.on('empanel:signal', (payload: any) => {
        if (payload && payload.roomId && payload.roomId === this.roomId) {
          this.handleSignalingMessage(payload.msg);
        }
      });
    }

    // 2. BroadcastChannel fallback for offline same-browser cross-tab pairing
    try {
      if (this.bc) {
        try { this.bc.close(); } catch (e) {}
      }
      this.bc = new BroadcastChannel(`empanel-room-${this.roomId}`);
      this.bc.onmessage = (event) => {
        this.handleSignalingMessage(event.data);
      };
    } catch (e) {
      // BroadcastChannel unavailable
    }

    // 3. Dedicated WebSocket signaling relay (LAN & Internet)
    const relayUrl = (window as any).__EMPANEL_RELAY_URL__ || this.getRelayUrl();
    if (relayUrl) {
      try {
        if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
          return;
        }
        if (this.ws) {
          try { this.ws.close(); } catch (e) {}
        }
        this.ws = new WebSocket(`${relayUrl}?room=${this.roomId}&role=${this.role}&peer=${this.peerId}`);
        this.ws.onopen = () => {
          this.reconnectAttempts = 0;
          if (this.role === 'host') {
            if (this.status === 'reconnecting') {
              const hasOpenP2P = Array.from(this.dataChannels.values()).some(dc => dc.readyState === 'open');
              this.setStatus(hasOpenP2P ? 'connected_p2p' : this.peers.size > 1 ? 'connected_relay' : 'hosting');
              this.broadcastPeerList();
            }
          } else {
            if ((this.status === 'joining' || this.status === 'reconnecting') && this.localEcdh) {
              this.sendSignalingMessage({
                type: 'PEER_JOIN',
                peerId: this.peerId,
                role: this.role || 'viewer',
                displayName: this.displayName,
                publicKey: this.localEcdh.publicKeyB64,
              });
            }
          }
        };
        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            this.handleSignalingMessage(data);
          } catch (err) {
            console.error('Failed to parse WS message', err);
          }
        };
        this.ws.onclose = () => {
          if (!this.isExplicitDisconnect && this.roomId && this.status !== 'idle' && this.status !== 'burned' && this.status !== 'error') {
            const hasOpenP2P = Array.from(this.dataChannels.values()).some(dc => dc.readyState === 'open');
            if (!hasOpenP2P && this.status !== 'reconnecting') {
              this.setStatus('reconnecting');
            }
            this.scheduleReconnect();
          } else if (this.status === 'connected_relay' || this.status === 'connected_p2p') {
            this.setStatus('disconnected');
          }
        };
        this.ws.onerror = () => {
          // Handled cleanly by onclose + scheduleReconnect
        };
      } catch (e) {
        if (!this.isExplicitDisconnect && this.roomId) {
          this.scheduleReconnect();
        }
      }
    }
  }

  private getRelayUrl(): string | null {
    if (typeof window === 'undefined') return null;
    const customRelay = (window as any).__EMPANEL_RELAY_URL__;
    if (customRelay) return customRelay;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/api/relay`;
  }

  private sendSignalingMessage(msg: SignalingMessage) {
    let sentViaWs = false;

    // 1. Primary backbone: WebSocket relay across LAN & Internet
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
        sentViaWs = true;
      } catch (err) {}
    }

    // 2. Fallback: BroadcastChannel & Vite HMR bus only when WS relay is not active
    // Prevents double-delivering WebRTC offers/answers across same-browser tabs.
    if (!sentViaWs) {
      if (this.bc) {
        try {
          this.bc.postMessage(msg);
        } catch (err) {}
      }
      const hot = (import.meta as any).hot;
      if (hot) {
        try {
          hot.send('empanel:signal', { roomId: this.roomId, msg });
        } catch (e) {}
      }
    }
  }

  private closePeerWebRTC(remotePeerId: string) {
    const dc = this.dataChannels.get(remotePeerId);
    if (dc) {
      try { dc.close(); } catch (e) {}
      this.dataChannels.delete(remotePeerId);
    }
    const pc = this.peerConnections.get(remotePeerId);
    if (pc) {
      try { pc.close(); } catch (e) {}
      this.peerConnections.delete(remotePeerId);
    }
    this.iceCandidateQueues.delete(remotePeerId);
  }

  public async approvePeer(peerId: string): Promise<void> {
    if (this.role !== 'host') return;
    const pending = this.pendingApprovals.get(peerId);
    if (!pending) return;

    this.pendingApprovals.delete(peerId);
    this.events.onPendingRequestsChange?.(this.getPendingRequests());

    this.peerKeys.set(peerId, pending.sessionKey);
    const alreadyKnown = this.peers.has(peerId);
    this.peers.set(peerId, {
      id: peerId,
      role: pending.role,
      displayName: pending.displayName,
      joinedAt: this.peers.get(peerId)?.joinedAt || Date.now(),
    });
    const hasOpenP2P = Array.from(this.dataChannels.values()).some(dc => dc.readyState === 'open');
    this.setStatus(hasOpenP2P ? 'connected_p2p' : 'connected_relay');
    this.startHeartbeat();
    this.sendSignalingMessage({ type: 'AUTH_SUCCESS', peerId, hostId: this.peerId });
    this.broadcastPeerList();
    this.events.onPeerJoined?.();

    const existingPc = this.peerConnections.get(peerId);
    if (!alreadyKnown || !existingPc || existingPc.connectionState === 'failed' || existingPc.connectionState === 'closed') {
      await this.initWebRTC(true, peerId);
    }
  }

  public rejectPeer(peerId: string): void {
    if (this.role !== 'host') return;
    if (!this.pendingApprovals.has(peerId)) return;
    this.pendingApprovals.delete(peerId);
    this.events.onPendingRequestsChange?.(this.getPendingRequests());
    this.sendSignalingMessage({
      type: 'AUTH_FAIL',
      peerId,
      message: 'Join request was declined by the Host.',
    });
  }

  private async handleSignalingMessage(msg: SignalingMessage) {
    switch (msg.type) {
      case 'PEER_JOIN':
        if (this.role === 'host' && this.pin && msg.peerId && msg.peerId !== this.peerId && msg.publicKey) {
          const existingPending = this.pendingApprovals.get(msg.peerId);
          if (existingPending && existingPending.publicKey === msg.publicKey) {
            this.sendSignalingMessage({
              type: 'AUTH_CHALLENGE',
              challenge: existingPending.challenge,
              targetPeerId: msg.peerId,
              hostId: this.peerId,
              hostPublicKey: existingPending.hostEcdh.publicKeyB64,
            });
            break;
          }

          try {
            const hostEcdh = await generateEcdhKeyPair();
            const { sessionKey, sasCode } = await deriveEcdhSessionAndSas({
              localPrivateKey: hostEcdh.privateKey,
              localPublicKeyB64: hostEcdh.publicKeyB64,
              remotePublicKeyB64: msg.publicKey,
              hostPeerId: this.peerId,
              joinerPeerId: msg.peerId,
              roomCode: this.pin,
            });
            const challenge = createAuthChallenge();
            this.pendingApprovals.set(msg.peerId, {
              peerId: msg.peerId,
              role: (msg.role as any) || 'second_chair',
              displayName: msg.displayName,
              publicKey: msg.publicKey,
              hostEcdh,
              sessionKey,
              sasCode,
              challenge,
              proofVerified: false,
              requestedAt: Date.now(),
            });
            this.sendSignalingMessage({
              type: 'AUTH_CHALLENGE',
              challenge,
              targetPeerId: msg.peerId,
              hostId: this.peerId,
              hostPublicKey: hostEcdh.publicKeyB64,
            });
          } catch (e) {
            this.sendSignalingMessage({ type: 'AUTH_FAIL', peerId: msg.peerId, message: 'Key exchange failed' });
          }
        }
        break;

      case 'AUTH_CHALLENGE':
        if (
          this.role !== 'host' &&
          this.localEcdh &&
          this.pin &&
          msg.targetPeerId === this.peerId &&
          msg.hostPublicKey
        ) {
          try {
            this.hostPeerId = msg.hostId;
            const { sessionKey, sasCode } = await deriveEcdhSessionAndSas({
              localPrivateKey: this.localEcdh.privateKey,
              localPublicKeyB64: this.localEcdh.publicKeyB64,
              remotePublicKeyB64: msg.hostPublicKey,
              hostPeerId: msg.hostId,
              joinerPeerId: this.peerId,
              roomCode: this.pin,
            });
            this.peerKeys.set(msg.hostId, sessionKey);
            this.localSasCode = sasCode;
            this.events.onSasReady?.(sasCode);
            if (!this.joinQrSecret) {
              this.setStatus('awaiting_approval');
            }
            if (this.joinRetryInterval) {
              clearInterval(this.joinRetryInterval);
              this.joinRetryInterval = null;
            }
            const proof = await computeAuthProof(sessionKey, msg.challenge, this.peerId);
            const qrProof = this.joinQrSecret
              ? await computeQrProof(this.joinQrSecret, msg.challenge, this.peerId, this.localEcdh.publicKeyB64)
              : undefined;
            this.sendSignalingMessage({
              type: 'AUTH_PROOF',
              proof,
              qrProof,
              peerId: this.peerId,
              role: this.role || 'second_chair',
              displayName: this.displayName,
            });
          } catch (e) {
            this.setStatus('error');
            this.events.onError?.('ECDH key agreement failed.');
          }
        }
        break;

      case 'AUTH_PROOF':
        if (this.role === 'host' && msg.peerId) {
          const pending = this.pendingApprovals.get(msg.peerId);
          if (!pending || pending.proofVerified) break;

          const isValid = await verifyAuthProof(
            pending.sessionKey,
            pending.challenge,
            msg.proof,
            msg.peerId
          );
          if (!isValid) {
            this.pendingApprovals.delete(msg.peerId);
            this.sendSignalingMessage({ type: 'AUTH_FAIL', peerId: msg.peerId, message: 'Cryptographic handshake failed' });
            break;
          }

          pending.role = (msg.role as any) || pending.role;
          if (msg.displayName !== undefined) {
            pending.displayName = msg.displayName;
          }
          pending.proofVerified = true;

          // Auto-approve immediately if peer presented a valid QR fragment secret
          if (
            msg.qrProof &&
            this.qrSecret &&
            (await verifyQrProof(this.qrSecret, pending.challenge, msg.peerId, pending.publicKey, msg.qrProof))
          ) {
            await this.approvePeer(msg.peerId);
          } else {
            this.events.onPendingRequestsChange?.(this.getPendingRequests());
          }
        }
        break;

      case 'AUTH_SUCCESS':
        if (this.role !== 'host' && (!msg.peerId || msg.peerId === this.peerId)) {
          if (msg.hostId) {
            this.hostPeerId = msg.hostId;
          }
          if (this.joinRetryInterval) {
            clearInterval(this.joinRetryInterval);
            this.joinRetryInterval = null;
          }
          this.reconnectAttempts = 0;
          if (this.status !== 'connected_p2p') {
            this.setStatus('connected_relay');
          }
          this.startHeartbeat();
          this.sendMutation({ type: 'REQUEST_SNAPSHOT' });
          if (this.role && this.role !== 'viewer') {
            this.sendMutation({
              type: 'PEER_ROLE_UPDATE',
              peerId: this.peerId,
              role: this.role,
              displayName: this.displayName,
            });
          }
          if (this.hostPeerId && !this.peerConnections.has(this.hostPeerId)) {
            await this.initWebRTC(false, this.hostPeerId);
          }
        }
        break;

      case 'AUTH_FAIL':
        if (this.role !== 'host' && (!msg.peerId || msg.peerId === this.peerId)) {
          if (this.joinRetryInterval) {
            clearInterval(this.joinRetryInterval);
            this.joinRetryInterval = null;
          }
          this.setStatus('error');
          this.events.onError?.(msg.message || 'Connection declined by Host. Check the 4-character Room Code.');
        }
        break;

      case 'BURN_ROOM':
        this.cleanupConnections();
        this.setStatus('disconnected');
        break;

      case 'WEBRTC_OFFER': {
        const remoteKey = this.peerKeys.get(msg.fromPeerId);
        if (this.role !== 'host' && remoteKey && msg.targetPeerId === this.peerId) {
          try {
            const remoteId = msg.fromPeerId;
            this.hostPeerId = remoteId;
            let pc = this.peerConnections.get(remoteId);
            if (!pc || pc.signalingState === 'closed') {
              pc = await this.initWebRTC(false, remoteId);
            }
            if (!pc || pc.signalingState !== 'stable') {
              return;
            }
            const offer = await decryptPayload<RTCSessionDescriptionInit>(remoteKey, msg.sdp);
            await this.handleOffer(remoteId, offer);
          } catch (e) {
            // Relay transport remains active if WebRTC negotiation cannot complete
          }
        }
        break;
      }

      case 'WEBRTC_ANSWER': {
        const remoteKey = this.peerKeys.get(msg.fromPeerId);
        if (this.role === 'host' && remoteKey && msg.targetPeerId === this.peerId) {
          const pc = this.peerConnections.get(msg.fromPeerId);
          if (pc && pc.signalingState === 'have-local-offer') {
            try {
              const answer = await decryptPayload<RTCSessionDescriptionInit>(remoteKey, msg.sdp);
              await pc.setRemoteDescription(new RTCSessionDescription(answer));
              await this.flushIceCandidates(msg.fromPeerId);
            } catch (e) {
              // Relay transport remains active
            }
          }
        }
        break;
      }

      case 'WEBRTC_ICE': {
        const remoteKey = this.peerKeys.get(msg.fromPeerId);
        if (remoteKey && msg.targetPeerId === this.peerId) {
          try {
            const candidate = await decryptPayload<RTCIceCandidateInit>(remoteKey, msg.candidate);
            if (candidate) {
              const pc = this.peerConnections.get(msg.fromPeerId);
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } else {
                const q = this.iceCandidateQueues.get(msg.fromPeerId) || [];
                q.push(candidate);
                this.iceCandidateQueues.set(msg.fromPeerId, q);
              }
            }
          } catch (e) {}
        }
        break;
      }

      case 'RELAY_MUTATION': {
        if (msg.targetPeerId && msg.targetPeerId !== this.peerId) break;
        const senderKey = msg.fromPeerId ? this.peerKeys.get(msg.fromPeerId) : undefined;
        if (senderKey && msg.fromPeerId !== this.peerId) {
          try {
            const mutation = await decryptPayload<SyncWireMutation>(senderKey, msg.envelope);
            this.processIncomingMutation(mutation, msg.fromPeerId);
          } catch (e) {
            console.error('Failed to decrypt relay mutation', e);
          }
        }
        break;
      }

      case 'PEER_LEAVE':
        if (msg.peerId) {
          this.closePeerWebRTC(msg.peerId);
          this.peerKeys.delete(msg.peerId);
          if (this.pendingApprovals.delete(msg.peerId)) {
            this.events.onPendingRequestsChange?.(this.getPendingRequests());
          }
          if (this.role !== 'host' && this.hostPeerId && msg.peerId === this.hostPeerId) {
            this.cleanupConnections();
            this.setStatus('disconnected');
            this.events.onHostDisconnected?.();
            return;
          }
          this.peers.delete(msg.peerId);
          if (this.role === 'host') {
            this.broadcastPeerList();
            if (this.peers.size <= 1) {
              this.setStatus('hosting');
            }
          } else {
            this.events.onPeersChange?.(Array.from(this.peers.values()));
          }
        }
        break;

      case 'HOST_DISCONNECT':
        if (this.role !== 'host') {
          this.cleanupConnections();
          this.setStatus('disconnected');
          this.events.onHostDisconnected?.();
        }
        break;
    }
  }

  private async flushIceCandidates(remotePeerId: string) {
    const pc = this.peerConnections.get(remotePeerId);
    const queue = this.iceCandidateQueues.get(remotePeerId);
    if (!pc || !pc.remoteDescription || !queue) return;
    while (queue.length > 0) {
      const candidate = queue.shift();
      if (candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {}
      }
    }
  }

  private async initWebRTC(isHost: boolean, remotePeerId: string): Promise<RTCPeerConnection | undefined> {
    if (typeof RTCPeerConnection === 'undefined') {
      this.setStatus('connected_relay');
      this.startHeartbeat();
      return undefined;
    }

    try {
      this.closePeerWebRTC(remotePeerId);
      const pc = new RTCPeerConnection(RTC_CONFIG);
      this.peerConnections.set(remotePeerId, pc);
      this.iceCandidateQueues.set(remotePeerId, []);

      pc.onicecandidate = async (event) => {
        const remoteKey = this.peerKeys.get(remotePeerId);
        if (event.candidate && remoteKey) {
          const candJson = event.candidate.toJSON ? event.candidate.toJSON() : {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid,
            sdpMLineIndex: event.candidate.sdpMLineIndex,
          };
          const envelope = await encryptPayload(remoteKey, candJson);
          this.sendSignalingMessage({
            type: 'WEBRTC_ICE',
            candidate: envelope,
            fromPeerId: this.peerId,
            targetPeerId: remotePeerId,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          const anyOtherOpen = Array.from(this.dataChannels.entries()).some(
            ([id, dc]) => id !== remotePeerId && dc.readyState === 'open'
          );
          if (!anyOtherOpen && this.status === 'connected_p2p') {
            this.setStatus('connected_relay');
          }
        }
      };

      if (isHost) {
        const dc = pc.createDataChannel('empanel-sync', { ordered: true });
        this.dataChannels.set(remotePeerId, dc);
        this.setupDataChannel(remotePeerId, dc);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const remoteKey = this.peerKeys.get(remotePeerId);
        if (remoteKey) {
          const offerInit = (offer as any).toJSON
            ? (offer as any).toJSON()
            : { type: offer.type, sdp: offer.sdp };
          const envelope = await encryptPayload(remoteKey, offerInit);
          this.sendSignalingMessage({
            type: 'WEBRTC_OFFER',
            sdp: envelope,
            fromPeerId: this.peerId,
            targetPeerId: remotePeerId,
          });
        }
      } else {
        pc.ondatachannel = (event) => {
          this.dataChannels.set(remotePeerId, event.channel);
          this.setupDataChannel(remotePeerId, event.channel);
        };
      }

      setTimeout(() => {
        if (this.status === 'hosting' || this.status === 'joining') {
          if (this.role === 'host' && this.peers.size <= 1) return;
          this.setStatus('connected_relay');
          this.startHeartbeat();
          if (this.role !== 'host') {
            this.sendMutation({ type: 'REQUEST_SNAPSHOT' });
          }
        }
      }, 3500);

      return pc;
    } catch (err) {
      this.setStatus('connected_relay');
      this.startHeartbeat();
      return undefined;
    }
  }

  private async handleOffer(remotePeerId: string, offer: RTCSessionDescriptionInit) {
    const pc = this.peerConnections.get(remotePeerId);
    if (!pc) return;
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    await this.flushIceCandidates(remotePeerId);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    const remoteKey = this.peerKeys.get(remotePeerId);
    if (remoteKey) {
      const answerInit = (answer as any).toJSON
        ? (answer as any).toJSON()
        : { type: answer.type, sdp: answer.sdp };
      const envelope = await encryptPayload(remoteKey, answerInit);
      this.sendSignalingMessage({
        type: 'WEBRTC_ANSWER',
        sdp: envelope,
        fromPeerId: this.peerId,
        targetPeerId: remotePeerId,
      });
    }
  }

  private setupDataChannel(remotePeerId: string, channel: RTCDataChannel) {
    channel.onopen = () => {
      this.setStatus('connected_p2p');
      this.startHeartbeat();
      if (this.role !== 'host') {
        this.sendMutation({ type: 'REQUEST_SNAPSHOT' });
      }
    };

    channel.onclose = () => {
      this.dataChannels.delete(remotePeerId);
      const anyOpen = Array.from(this.dataChannels.values()).some(dc => dc.readyState === 'open');
      if (!anyOpen && this.status === 'connected_p2p') {
        this.setStatus('connected_relay');
      }
    };

    channel.onmessage = async (event) => {
      const remoteKey = this.peerKeys.get(remotePeerId);
      if (!remoteKey) return;
      try {
        const envelope: EncryptedEnvelope = JSON.parse(event.data);
        const mutation = await decryptPayload<SyncWireMutation>(remoteKey, envelope);
        this.processIncomingMutation(mutation, remotePeerId);
      } catch (err) {
        console.error('DataChannel decryption failed', err);
      }
    };
  }

  private processIncomingMutation(mutation: SyncWireMutation, fromPeerId?: string) {
    if (mutation.__sender && mutation.__sender === this.peerId) {
      return;
    }
    if (mutation.__mid && !this.recordMutationId(mutation.__mid)) {
      // Strictly drop duplicate delivery across WebRTC + WebSocket relay
      return;
    }

    if (mutation.type === 'PING') {
      this.sendMutation({ type: 'PONG', timestamp: mutation.timestamp });
      return;
    }
    if (mutation.type === 'PONG') {
      const latency = Date.now() - mutation.timestamp;
      this.events.onLatencyUpdate?.(Math.max(1, Math.round(latency / 2)));
      return;
    }
    if (mutation.type === 'PEER_ROLE_UPDATE') {
      if (this.role === 'host') {
        const role = mutation.role || 'second_chair';
        const existing = this.peers.get(mutation.peerId);
        if (existing) {
          existing.role = role;
          if (mutation.displayName !== undefined) {
            existing.displayName = mutation.displayName;
          }
        } else {
          this.peers.set(mutation.peerId, {
            id: mutation.peerId,
            role,
            displayName: mutation.displayName,
            joinedAt: Date.now(),
          });
        }
        this.broadcastPeerList();
      }
      return;
    }
    if (mutation.type === 'PEER_LIST') {
      this.peers.clear();
      for (const p of mutation.peers) {
        this.peers.set(p.id, p);
      }
      this.events.onPeersChange?.(mutation.peers);
      return;
    }
    if (mutation.type === 'HOST_LEAVE') {
      if (this.role !== 'host') {
        this.setStatus('disconnected');
        this.events.onHostDisconnected?.();
      }
      return;
    }
    if (mutation.type === 'WHISPER') {
      this.events.onWhisperReceived?.(mutation.message);
    }

    // In star topology with per-peer ECDH keys, Host forwards peer mutations to other peers
    if (
      this.role === 'host' &&
      fromPeerId &&
      mutation.type !== 'REQUEST_SNAPSHOT' &&
      this.peerKeys.size > 1
    ) {
      this.forwardWireMutationToPeers(mutation, fromPeerId).catch(() => {});
    }

    this.events.onMutationReceived?.(mutation);
  }

  private startHeartbeat() {
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = setInterval(() => {
      if (this.status === 'connected_p2p' || this.status === 'connected_relay') {
        this.lastPingSent = Date.now();
        this.sendMutation({ type: 'PING', timestamp: this.lastPingSent });
      }
    }, 4000);
  }

  private async sendEncryptedWireToPeer(targetPeerId: string, key: EmpanelKey, wirePayload: SyncWireMutation) {
    const envelope = await encryptPayload(key, wirePayload);

    // 1. Direct WebRTC DataChannel
    const dc = this.dataChannels.get(targetPeerId);
    if (dc && dc.readyState === 'open') {
      try {
        dc.send(JSON.stringify(envelope));
      } catch (e) {}
    }

    // 2. Targeted E2EE relay fallback (deduplicated by __mid)
    this.sendSignalingMessage({
      type: 'RELAY_MUTATION',
      envelope,
      fromPeerId: this.peerId,
      targetPeerId,
    });
  }

  private async forwardWireMutationToPeers(wirePayload: SyncWireMutation, excludePeerId: string) {
    for (const [targetPeerId, key] of this.peerKeys.entries()) {
      if (targetPeerId === excludePeerId) continue;
      await this.sendEncryptedWireToPeer(targetPeerId, key, wirePayload);
    }
  }

  /**
   * Broadcasts an AES-256-GCM encrypted, ID-deduplicated mutation across all approved peers.
   */
  public async sendMutation(mutation: SyncMutation) {
    if (this.peerKeys.size === 0) return;
    try {
      const mid = `${this.peerId}-${Date.now()}-${++this.mutationSeq}`;
      this.recordMutationId(mid);
      const wirePayload: SyncWireMutation = {
        ...mutation,
        __mid: mid,
        __sender: this.peerId,
      };

      for (const [targetPeerId, key] of this.peerKeys.entries()) {
        await this.sendEncryptedWireToPeer(targetPeerId, key, wirePayload);
      }
    } catch (err) {
      console.error('Failed to send mutation', err);
    }
  }

  /**
   * Sends a quick tactical whisper message between sessions.
   */
  public async sendWhisper(text: string, priority: 'normal' | 'urgent' = 'normal') {
    const sender = this.role === 'host' ? 'host' : this.role === 'second_chair' ? 'second_chair' : 'podium';
    const whisper: WhisperMessage = {
      id: `w-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      sender,
      author: this.displayName,
      text: text.trim(),
      timestamp: Date.now(),
      priority,
    };
    await this.sendMutation({ type: 'WHISPER', message: whisper });
    return whisper;
  }

  /**
   * Disconnects and announces departure to peers.
   */
  public disconnect() {
    this.isExplicitDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      if (this.role === 'host') {
        this.sendSignalingMessage({ type: 'HOST_DISCONNECT' });
        this.sendMutation({ type: 'HOST_LEAVE' });
      } else {
        this.sendSignalingMessage({ type: 'PEER_LEAVE', peerId: this.peerId });
      }
    } catch (e) {}
    this.cleanup();
  }

  public burnRoom() {
    this.isExplicitDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.disconnect();
  }

  private cleanupConnections() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.joinRetryInterval) {
      clearInterval(this.joinRetryInterval);
      this.joinRetryInterval = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    for (const dc of this.dataChannels.values()) {
      try { dc.close(); } catch (e) {}
    }
    this.dataChannels.clear();
    for (const pc of this.peerConnections.values()) {
      try { pc.close(); } catch (e) {}
    }
    this.peerConnections.clear();
    this.iceCandidateQueues.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {}
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch (e) {}
      this.bc = null;
    }
  }

  public cleanup() {
    this.isExplicitDisconnect = true;
    this.cleanupConnections();
    this.role = null;
    this.pin = null;
    this.roomId = null;
    this.qrSecret = null;
    this.joinQrSecret = null;
    this.localEcdh = null;
    this.localSasCode = null;
    this.peerKeys.clear();
    this.pendingApprovals.clear();
    this.hostPeerId = null;
    this.seenMutationIds.clear();
    this.status = 'idle';
    this.events.onSasReady?.(null);
    this.events.onPendingRequestsChange?.([]);
  }
}

export const syncSession = new SyncSession();
