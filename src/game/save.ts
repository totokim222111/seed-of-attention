import { newTrace, type Trace } from '../ai/hand';
import type { GateKind } from '../core/course';

const KEY = 'seed-of-attention-v17';
const SET = 'seed-of-attention-settings-v17';
export interface Report {
  /** Falls before the gate was behind it, seconds spent, and whether the player had to help or walk around it. */
  gates: { kind: GateKind; falls: number; sec: number; helped: boolean; skipped: boolean }[];
  /** The cat, counted the same way as the player. */
  cat: Trace;
}
export interface SaveData {
  v: 17;
  region: string;
  shrine: string;
  got: string[];
  doors: string[];
  bells: string[];
  bosses: string[];
  seen: string[];
  shrines: string[];
  /** Squares of each region the cat has walked through: flowers stay open there and the map stays drawn. */
  trail: Record<string, number[]>;
  /** Drops of light already taken, one bit field per jump. */
  drops: Record<string, number[]>;
  /** How often the player has shown each skill. The cat may only dream about what it has been shown. */
  taught: Record<GateKind, number>;
  /** Measured on gates the cat never trained on: share cleared before and after the latest dream. */
  dreams: { kind: GateKind; before: number; after: number; n: number }[];
  /** How the player's own hand moves: what the cat inherits. */
  hand: Trace;
  /** The latest exam, gate by gate. */
  report: Report | null;
  /** The latest rehearsal of the exam, taken before the journey was over. It opens nothing and closes nothing. */
  trial: Report | null;
  steps: number;
  shown: number;
  time: number;
  deaths: number;
  /** Falls of the cat alone in the exam it passed. */
  falls: number;
  passed: boolean;
  finished: boolean;
}
export const noTaught = (): Record<GateKind, number> => ({ hop: 0, double: 0, wall: 0, bash: 0, dash: 0, fight: 0, mix: 0 });
export const newSave = (): SaveData => ({
  v: 17, region: 'pond', shrine: '', got: [], doors: [], bells: [], bosses: [], seen: [], shrines: [], trail: {}, drops: {}, taught: noTaught(), dreams: [], hand: newTrace(), report: null, trial: null, steps: 0, shown: 0, time: 0, deaths: 0, falls: 0, passed: false, finished: false,
});
export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveData;
    return s.v === 17 ? { ...newSave(), ...s, taught: { ...noTaught(), ...s.taught }, hand: { ...newTrace(), ...s.hand } } : null;
  } catch {
    return null;
  }
}
export function writeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Private windows may refuse storage. The journey still works until the tab closes. */
  }
}
/** Journeys from the previous edition cannot continue because every place was rebuilt. */
export const hasOldSave = () => {
  try {
    return Object.keys(localStorage).some((k) => /^seed_v\d+/.test(k) && /save|slot|state/i.test(k));
  } catch {
    return false;
  }
};

export interface Settings {
  music: number;
  fx: number;
  muted: boolean;
  shake: number;
  gentle: boolean;
}
export function loadSettings(): Settings {
  const d: Settings = { music: 0.7, fx: 0.85, muted: false, shake: 1, gentle: false };
  try {
    return { ...d, ...(JSON.parse(localStorage.getItem(SET) ?? '{}') as Partial<Settings>) };
  } catch {
    return d;
  }
}
export function writeSettings(s: Settings) {
  try {
    localStorage.setItem(SET, JSON.stringify(s));
  } catch {
    /* see above */
  }
}

const DB = 'seed-of-attention-mind';
function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('mind');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
/** What the cat has learned lives beside the save because it is a few hundred kilobytes of numbers. */
export async function putMind(v: unknown): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((ok, no) => {
      const t = db.transaction('mind', 'readwrite');
      t.objectStore('mind').put(v, 'now');
      t.oncomplete = () => ok();
      t.onerror = () => no(t.error);
    });
    db.close();
  } catch {
    /* no storage, no memory between visits */
  }
}
export async function getMind<T>(): Promise<T | null> {
  try {
    const db = await open();
    const v = await new Promise<T | null>((ok, no) => {
      const r = db.transaction('mind').objectStore('mind').get('now');
      r.onsuccess = () => ok((r.result as T) ?? null);
      r.onerror = () => no(r.error);
    });
    db.close();
    return v;
  } catch {
    return null;
  }
}
