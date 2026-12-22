import { LevelBuilder, type Biome, type BossKind, type Level } from './level';

const HOME: Record<BossKind, Biome> = { husk: 'pond', leviathan: 'sluice', archon: 'canopy', heart: 'foundry', oracle: 'spire' };
export const BOSS_NAME: Record<BossKind, string> = { husk: '과적합의 허물', leviathan: '역류의 수룡', archon: '잡음의 집정관', heart: '유리 심장', oracle: '완전한 예측' };

/** A guardian alone in its hall. The dream, the endless road and the last hall all use this room. */
export function bossArena(k: BossKind, biome: Biome = HOME[k]): Level {
  const w = k === 'leviathan' ? 1060 : 1760;
  const b = new LevelBuilder('arena-' + k, BOSS_NAME[k], biome, w, 1100);
  b.spawn(w * 0.24, 800);
  b.poly([[-160, 850], [w * 0.24, 850], [w * 0.5, 847], [w * 0.76, 850], [w + 160, 850], [w + 160, 1400], [-160, 1400]], 10);
  b.poly([[-160, -200], [40, -200], [60, 900], [-160, 900]], 10);
  b.poly([[w + 160, -200], [w - 40, -200], [w - 60, 900], [w + 160, 900]], 10);
  if (k === 'leviathan') b.branch(w / 2 - 80, 640, 160);
  else {
    b.branch(330, 680, 190);
    b.branch(w - 520, 680, 190);
    if (k === 'archon' || k === 'oracle') b.branch(w / 2 - 90, 560, 180);
  }
  if (k === 'archon') b.lantern([w * 0.33, 450], [w * 0.67, 450]);
  b.boss(k, k === 'oracle' ? w / 2 : w * 0.72, k === 'archon' ? 460 : k === 'oracle' ? 560 : 790, 80, w - 80, 850, k === 'archon' ? 60 : 100);
  b.trail([w * 0.24, 820], [w / 2, 820]);
  return b.build();
}
