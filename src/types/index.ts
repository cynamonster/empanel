export type JurorStatus = 
  | 'active'       // In the pool / in play
  | 'seated'       // In the jury box
  | 'alternate'    // Alternate juror
  | 'struck_plaintiff'  // Peremptory strike by Plaintiff/Prosecution
  | 'struck_defense'    // Peremptory strike by Defense
  | 'cause_granted'     // Excused for cause
  | 'cause_denied'      // Cause challenge raised but denied by judge
  | 'dismissed';        // Excused by court (hardship/etc.)

/**
 * Returns true if the juror has been eliminated from prospective service
 * (peremptorily struck, excused for cause, or excused/dismissed by the court).
 */
export function isJurorEliminated(status: JurorStatus): boolean {
  return (
    status === 'struck_plaintiff' ||
    status === 'struck_defense' ||
    status === 'cause_granted' ||
    status === 'dismissed'
  );
}

export interface Juror {
  id: string;
  caseId: string;
  jurorNumber: string;
  fullName: string;
  birthYear?: number | string;
  age?: number | string;
  gender?: string;
  raceEthnicity?: string;
  occupation?: string;
  employer?: string;
  areaOfCounty?: string;
  cityState?: string;
  cityOrZip?: string;
  maritalStatus?: string;
  education?: string;
  priorJuryService?: string;
  
  // Tactical ratings & assessment
  rating: number; // -3 (Strong Opponent Favorable) to 0 (Neutral) to +3 (Strong Our Favorable)
  status: JurorStatus;
  statusNotes?: string;
  notes: string;
  tags?: string[];
  
  // Tactical notes to self on strike intent
  strikeIntent?: 'none' | 'strike_peremptory' | 'strike_cause';
  strikeIntentNote?: string;
  
  // Seating assignment
  seatNumber?: number; // 1-12/14 for box, or grid index
  isAlternate?: boolean;
  
  // Hand raises / question responses: map of questionId -> response boolean or note
  responses: Record<string, { answeredYes: boolean; note?: string }>;
  
  createdAt: number;
  updatedAt: number;
}

export type CaseType = 'civil' | 'criminal';

export interface Case {
  id: string;
  name: string;
  caseNumber?: string;
  court?: string;
  judge?: string;
  caseType: CaseType;
  ourSide: 'plaintiff_prosecution' | 'defense';
  
  // Strike rules
  plaintiffStrikesAllowed: number;
  defenseStrikesAllowed: number;
  alternateStrikesAllowed: number;
  
  // Layout preferences
  layoutMode: 'box' | 'grid';
  boxSize: number; // typically 6, 8, 12, 14
  alternateCount: number; // typically 1-4
  gridRows: number;
  gridCols: number;
  galleryGutters?: 'none' | '1';
  galleryOrigin?: 'bottom-left' | 'top-left' | 'top-right';
  customSplits?: number[];
  galleryOrder?: (string | null)[]; // Array of juror IDs or null for empty spots to preserve dragged gallery layout
  autoFillPanel?: boolean; // Auto-prefill and pull in sequentially available jurors

  createdAt: number;
  updatedAt: number;
}

export interface Question {
  id: string;
  caseId: string;
  text: string;
  category?: string;
  order: number;
  createdAt: number;
}

export interface CauseChallenge {
  id: string;
  caseId: string;
  jurorId: string;
  jurorNumber: string;
  jurorName: string;
  raisedBy: 'our_side' | 'opponent';
  grounds: string; // e.g., "Expressed inability to be impartial on damages"
  ruling: 'pending' | 'granted' | 'denied';
  judgeComment?: string;
  timestamp: number;
}

export interface PeremptoryStrikeAction {
  id: string;
  caseId: string;
  jurorId: string;
  jurorNumber: string;
  jurorName: string;
  side: 'plaintiff_prosecution' | 'defense';
  round: number;
  isAlternateStrike?: boolean;
  author?: string;
  timestamp: number;
  notes?: string;
}

export interface WhisperMessage {
  id: string;
  sender: 'second_chair' | 'podium' | 'host';
  author?: string;
  text: string;
  timestamp: number;
  priority?: 'normal' | 'urgent';
  dismissed?: boolean;
}

export type ViewMode = 'table' | 'podium';

export type SyncRole = 'host' | 'second_chair' | 'podium' | 'viewer' | null;

export interface ConnectedPeer {
  id: string;
  role: 'host' | 'second_chair' | 'podium' | 'viewer';
  displayName?: string;
  joinedAt: number;
}

export interface PendingJoinRequest {
  peerId: string;
  role: 'second_chair' | 'podium' | 'viewer';
  displayName?: string;
  sasCode: string;
  requestedAt: number;
}

export type SyncStatus =
  | 'idle'
  | 'hosting'
  | 'joining'
  | 'awaiting_approval'
  | 'reconnecting'
  | 'connected_p2p'
  | 'connected_relay'
  | 'burned'
  | 'disconnected'
  | 'error';

