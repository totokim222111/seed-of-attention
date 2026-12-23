import type { Ability, BossKind } from '../core/level';
import type { Device } from './input';

/** Every line the game speaks. The narrator is the light that leads the cat, so it talks to the player as "너". */
export const INTRO = [
  '숲이 잠든 밤, 빛 한 방울이 떨어졌다.',
  '빛이 닿은 자리에서 작은 고양이가 눈을 떴다.',
  '네가 그 빛이다. 네가 이끌면 고양이는 배운다.\n언젠가 네 손 없이도 달릴 수 있도록.',
];
export const NOTES: Record<string, string> = {
  ram: '껍질벌레는 앞만 보고 달린다. 금 간 벽을 등지고 서서 달려들게 하자.',
  spitter: '뱉기 전에는 몸이 부푼다. 부풀면 자리를 옮기자.',
  flood: '물이 차오른다. 멈추지 말고 위로!',
  return: '날아오는 씨앗을 붙잡아 금 간 벽으로 돌려보내자.',
  knight: '방패는 앞만 막는다. 내려친 뒤나 등 뒤가 빈틈이다.',
  letgo: '여기부터는 고양이 혼자 간다. 네가 보여 준 것만 가지고.',
};
export const SHOWN: Record<Ability, [string, string]> = {
  double: ['이중 도약', '공중에서 한 번 더 뛴다'],
  wall: ['벽 타기', '벽에 닿은 채 뛰면 반대쪽으로 솟구친다'],
  bash: ['되울림', '빛이나 날아오는 것을 붙잡고, 겨눈 쪽으로 자신을 쏜다'],
  dash: ['빛 질주', '빛의 벽과 공격을 뚫고 달린다'],
};
export const BOSS_LINE: Record<BossKind, string[]> = {
  husk: ['돌진을 뛰어넘어. 벽에 부딪히면 그때가 빈틈이야.', '같은 쪽만 때리면 껍질이 외워 버려. 반대쪽이나 위에서 때려 봐.'],
  leviathan: ['화살표가 흐르는 높이를 비워. 벽에 박히면 할퀴자.', '물이 차오르면 벽을 타고 올라가.'],
  archon: ['다섯 빛 가운데 금빛 하나만 진짜야. 붙잡아서 돌려보내.', '바닥에 원이 생기면 그 자리로 떨어져.'],
  heart: ['빛의 벽과 고리는 질주로 뚫려. 세 번 버티면 심장이 식어.', '바닥을 치면 불길이 양쪽으로 번져. 뛰어넘자.'],
  oracle: ['늘 하던 대로 움직이면 맞아. 가던 길을 꺾어 세 번 속이자.', '속이면 추락해. 고양이와 함께 때리자.'],
};
export const BOSS_END: Record<BossKind, string> = {
  husk: '외우기만 하던 껍질이 벗겨졌다.',
  leviathan: '거꾸로 흐르던 물이 제 길을 찾았다.',
  archon: '소란이 걷히고 신호 하나가 남았다.',
  heart: '끓던 심장이 식어 종소리가 돌아왔다.',
  oracle: '예측할 수 없는 둘이 나란히 서 있다.',
};
const KEYCAP: Record<string, Record<Device, string[]>> = {
  move: { key: ['←', '→'], pad: ['L'], touch: [] },
  jump: { key: ['Space'], pad: ['A'], touch: [] },
  hold: { key: ['Space'], pad: ['A'], touch: [] },
  attack: { key: ['J', '클릭'], pad: ['X'], touch: [] },
  double: { key: ['Space', 'Space'], pad: ['A', 'A'], touch: [] },
  wall: { key: ['Space'], pad: ['A'], touch: [] },
  bash: { key: ['F', '우클릭'], pad: ['B'], touch: [] },
  dash: { key: ['Shift'], pad: ['RB'], touch: [] },
  use: { key: ['E'], pad: ['Y'], touch: [] },
  map: { key: ['M'], pad: ['View'], touch: [] },
  wait: { key: [], pad: [], touch: [] },
};
export const TOUCH_BUTTON: Record<string, string> = { move: '.t-stick', jump: '.t-jump', hold: '.t-jump', double: '.t-jump', wall: '.t-jump', attack: '.t-atk', bash: '.t-bash', dash: '.t-dash' };
/** What is printed on the pad in the player's hands. */
const SONY: Record<string, string> = { A: '✕', B: '○', X: '□', Y: '△', RB: 'R1', View: 'Create' };
let sony = false;
export const padIs = (id: string) => (sony = /054c|sony|playstation|dualsense|dualshock/i.test(id));
export const caps = (key: string, d: Device) => (KEYCAP[key]?.[d] ?? []).map((c) => (d === 'pad' && sony ? (SONY[c] ?? c) : c));
export const ABILITY_KEY: Record<Ability, string> = { double: 'double', wall: 'wall', bash: 'bash', dash: 'dash' };

export const ENDING = ['빛이 스러진 뒤에도 고양이는 달렸다.', '네가 보여 준 만큼,\n그리고 네가 보여 주지 않은 곳까지.'];
