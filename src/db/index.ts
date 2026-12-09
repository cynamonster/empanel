import Dexie, { type EntityTable } from 'dexie';
import type { Case, Juror, Question, CauseChallenge, PeremptoryStrikeAction } from '../types';

export interface AppSetting {
  key: string;
  value: any;
}

export class VoirDireDatabase extends Dexie {
  cases!: EntityTable<Case, 'id'>;
  jurors!: EntityTable<Juror, 'id'>;
  questions!: EntityTable<Question, 'id'>;
  causeChallenges!: EntityTable<CauseChallenge, 'id'>;
  peremptoryStrikes!: EntityTable<PeremptoryStrikeAction, 'id'>;
  appSettings!: EntityTable<AppSetting, 'key'>;

  constructor() {
    super('VoirDireDB');
    this.version(1).stores({
      cases: 'id, name, caseType, updatedAt',
      jurors: 'id, caseId, jurorNumber, status, seatNumber, rating, updatedAt',
      questions: 'id, caseId, order',
      causeChallenges: 'id, caseId, jurorId, ruling, timestamp',
      peremptoryStrikes: 'id, caseId, jurorId, side, round, timestamp'
    });
    this.version(2).stores({
      appSettings: 'key'
    });
  }
}

export const db = new VoirDireDatabase();

/**
 * Requests browser persistent storage so Safari/iPadOS ITP and Chromium storage
 * pressure do not evict confidential trial data between pre-trial prep and trial day.
 */
export async function ensurePersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const alreadyPersisted = navigator.storage.persisted
        ? await navigator.storage.persisted()
        : false;
      if (alreadyPersisted) return true;
      return await navigator.storage.persist();
    }
  } catch (e) {
    // Non-fatal in restricted/iframe contexts
  }
  return false;
}

export async function getSavedViewerPin(): Promise<string | null> {
  try {
    const setting = await db.appSettings.get('viewerPin');
    if (setting?.value) return setting.value;
  } catch (e) {}
  try {
    return localStorage.getItem('empanel_viewer_pin') || null;
  } catch (e) {
    return null;
  }
}

export async function saveViewerPin(pin: string): Promise<void> {
  try {
    await db.appSettings.put({ key: 'viewerPin', value: pin });
  } catch (e) {}
  try {
    localStorage.setItem('empanel_viewer_pin', pin);
  } catch (e) {}
}

export async function clearSavedViewerPin(): Promise<void> {
  try {
    await db.appSettings.delete('viewerPin');
  } catch (e) {}
  try {
    localStorage.removeItem('empanel_viewer_pin');
  } catch (e) {}
}

export interface NewCaseOptions {
  name?: string;
  ourSide?: 'plaintiff_prosecution' | 'defense';
  boxSize?: number;
  alternateCount?: number;
  plaintiffStrikesAllowed?: number;
  defenseStrikesAllowed?: number;
  alternateStrikesAllowed?: number;
  autoFillPanel?: boolean;
}

export async function createDefaultCase(
  type: 'civil' | 'criminal' = 'criminal',
  options: NewCaseOptions = {}
): Promise<Case> {
  const isCriminal = type === 'criminal';
  const defaultStrikes = isCriminal ? 6 : 3;
  const newCase: Case = {
    id: `case-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: options.name?.trim() || (isCriminal ? 'New Criminal Trial' : 'New Civil Trial'),
    caseType: type,
    ourSide: options.ourSide || (isCriminal ? 'defense' : 'plaintiff_prosecution'),
    plaintiffStrikesAllowed: options.plaintiffStrikesAllowed ?? defaultStrikes,
    defenseStrikesAllowed: options.defenseStrikesAllowed ?? defaultStrikes,
    alternateStrikesAllowed: options.alternateStrikesAllowed ?? 1,
    layoutMode: 'box',
    boxSize: options.boxSize ?? 12,
    alternateCount: options.alternateCount ?? 2,
    gridRows: 4,
    gridCols: 8,
    galleryGutters: '1',
    galleryOrigin: 'bottom-left',
    autoFillPanel: options.autoFillPanel ?? true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  await db.cases.add(newCase);
  return newCase;
}
