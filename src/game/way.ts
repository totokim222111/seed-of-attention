import { BOSS_NAME } from '../core/arena';
import type { Level } from '../core/level';
import { regionById } from '../data/regions';
import { DROPS } from '../data/traces';
import { along } from './lead';
import type { SaveData } from './save';
import { SHOWN } from './story';

export type StopKind = 'shrine' | 'gift' | 'seed' | 'guardian' | 'gate';
/** A place worth knowing in a region. `at` is its share of the way through, from 0 to 1. */
export interface Stop {
  kind: StopKind; id: string; name: string; x: number; y: number; at: number; done: boolean;
}

const built = new Map<string, Level>();
/** Regions never change shape, so the one a page looks at is built only once. */
export function land(id: string): Level {
  let L = built.get(id);
  if (!L) built.set(id, (L = regionById(id)!.make()));
  return L;
}

/** Everything a region holds, in the order it is met. The line over the journey and the map read the same list. */
export function stops(L: Level, s: SaveData): Stop[] {
  const out: Stop[] = [];
  const put = (kind: StopKind, id: string, name: string, x: number, y: number, done: boolean) => out.push({ kind, id, name, x, y, at: along(L.id, x, y), done });
  for (const q of L.shrines) put('shrine', q.id, q.name, q.x, q.y, s.shrines.includes(`${L.id}/${q.id}`));
  for (const p of L.pickups) {
    if (p.kind === 'ability') put('gift', p.id, SHOWN[p.ability!][0], p.x, p.y, s.got.includes(p.id));
    if (p.kind === 'seed') put('seed', p.id, '빛씨앗', p.x, p.y, s.got.includes(p.id));
  }
  if (L.boss) put('guardian', L.boss.kind, BOSS_NAME[L.boss.kind], L.boss.x, L.boss.floor, s.bosses.includes(L.boss.kind));
  for (const p of L.portals) if (p.at === 'start') put('gate', p.to, p.label, p.x + p.w / 2, p.y + p.h, p.to === 'exam' ? s.passed : s.seen.includes('sleep:' + L.id));
  return out.sort((a, b) => a.at - b.at);
}
/** The next thing on the way. Whatever was walked past counts as behind, even when it was never touched. */
export function goal(list: Stop[]): Stop | null {
  const way = list.filter((q) => q.kind !== 'seed');
  const far = Math.max(0, ...way.filter((q) => q.done).map((q) => q.at));
  return way.find((q) => !q.done && q.at >= far) ?? null;
}
/** What someone coming back after a break wants to know, in one line. */
export function goalLine(list: Stop[], s: SaveData): string {
  const g = goal(list);
  if (!g) return list.some((q) => q.kind === 'seed' && !q.done) ? '이 숲은 깨어났습니다. 남은 빛씨앗의 자리가 지도에 보입니다.' : '이 숲에서 할 일을 모두 마쳤습니다.';
  if (g.kind === 'shrine') return `'${g.name}' 쉼터까지 빛을 따라가세요.`;
  if (g.kind === 'gift') return '새 힘이 잠든 곳까지 빛을 따라가세요.';
  if (g.kind === 'guardian') return s.seen.includes('met:' + g.id) ? `수호자 '${g.name}'을 잠재우세요.`.replace(/'을/, `'${tail(g.name) ? '을' : '를'}`) : '이 숲의 수호자가 앞을 지키고 있습니다.';
  return g.id === 'exam' ? '고양이가 홀로 달릴 문이 앞에 있습니다.' : `'${g.name}'${tail(g.name) ? '으로' : '로'} 가는 문이 열렸습니다.`;
}
/** Whether a Korean word ends in a closing consonant. A closing ㄹ counts as open here because no name needs it. */
const tail = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0;

/** Drops of light taken in a region, and how many there are. */
export function dropsIn(id: string, s: SaveData): [number, number] {
  const all = DROPS[id] ?? [],
    got = s.drops[id] ?? [];
  let n = 0,
    m = 0;
  all.forEach((g, i) => {
    const k = g.split(' ').length;
    m += k;
    for (let b = 0; b < k; b++) if ((got[i] ?? 0) & (1 << b)) n++;
  });
  return [n, m];
}
