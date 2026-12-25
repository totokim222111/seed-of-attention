import { habitsOf, slipOf, type Trace } from '../ai/hand';
import { GATE_NAME, type GateKind } from '../core/course';
import { josa } from './dream';
import type { Report } from './save';

/** Words and pictures for one fact: the cat moves the way its player does. Every number here was counted, on both sides the same way. */

/** The habit that stands out most, as something to put before a noun. */
export function manner(t: Trace): string {
  const h = habitsOf(t);
  const far: [number, string, string][] = [
    [(h.dash - 0.1) / 0.04, '질주를 아끼지 않는', t.dashable > 300 ? '질주보다 발을 믿는' : ''],
    [(h.jump - 0.22) / 0.08, '통통 튀는', '땅을 딛고 달리는'],
    [(h.still - 0.1) / 0.05, '한 번 더 살피는', '멈추지 않는'],
  ];
  const [d, more, less] = far.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))[0];
  return (Math.abs(d) < 0.8 ? '' : d > 0 ? more : less) || '고르게 걷는';
}
/** How often a leap went wrong, short enough for a line in a list. */
export function slipLine(t: Trace, k: GateKind): string {
  const n = Math.round(slipOf(t, k) * 100);
  return n < 1 ? '거의 빗나가지 않음' : `100번에 ${n}번 빗나감`;
}
/** What the dream says while it walks new ways. */
export function dreamLine(t: Trace): string {
  const n = Math.round(slipOf(t, 'mix') * 100);
  return `${manner(t)} 네 손버릇대로 새 길을 걷는다. ${n < 1 ? '거의 빗나가지 않는 손이다.' : `백 번 뛰면 ${n}번 빗나가는 손이다.`}`;
}
export const cleanOf = (r: Report) => r.gates.filter((g) => !g.falls && !g.helped && !g.skipped).length;
/** Seven gates are few, so time and falls say what the count alone may miss. */
export function tally(r: Report): string {
  const sec = Math.round(r.gates.reduce((a, g) => a + g.sec, 0)),
    falls = r.gates.reduce((a, g) => a + g.falls, 0);
  return `${sec}초 동안 달리며 ${falls ? `${falls}번 넘어졌습니다.` : '한 번도 넘어지지 않았습니다.'}`;
}

/** Why the hardest gate was hard, if the counts can tell. */
export function hardest(r: Report, you: Trace): string {
  const pain = (g: Report['gates'][number]) => (g.skipped ? 1000 : 0) + (g.helped ? 200 : 0) + g.falls * 60 + g.sec;
  const w = r.gates.reduce((a, g) => (pain(g) > pain(a) ? g : a));
  if (!w.falls && !w.skipped && !w.helped) return '네가 보여 준 것을 하나도 놓치지 않았습니다.';
  const name = GATE_NAME[w.kind];
  const seen = you.tries[w.kind],
    own = slipOf(you, w.kind),
    all = slipOf(you, 'mix');
  const why = w.kind === 'mix' ? '' : seen < 12 ? ' 네가 아직 조금밖에 보여 주지 않은 동작입니다.' : w.kind !== 'fight' && own > all * 1.25 && own > 0.012 ? ' 네 손도 자주 빗나간 동작입니다.' : '';
  return `가장 어려워한 곳은 ${josa(name, '이었', '였')}습니다.${why}`;
}

function bars(rows: [string, number, number][], top: number) {
  const d = document.createElement('div');
  d.className = 'alike';
  d.innerHTML = `<p><b class="you">너</b><b class="cat">고양이</b></p>${rows
    .map(([name, a, b]) => {
      const w = (v: number) => `${Math.min(100, (v / top) * 100).toFixed(1)}%`;
      const n = (v: number) => `${Math.round(v * 100)}%`;
      return `<div><span>${name}</span><i class="you" style="--v:${w(a)}"></i><em>${n(a)}</em><i class="cat" style="--v:${w(b)}"></i><em>${n(b)}</em></div>`;
    })
    .join('')}`;
  return d;
}
/** Share of moving time spent on each habit, side by side. */
export function alike(you: Trace, cat: Trace): HTMLElement {
  const a = habitsOf(you),
    b = habitsOf(cat);
  return bars([['점프', a.jump, b.jump], ['질주', a.dash, b.dash], ['멈춰 살피기', a.still, b.still]], Math.max(0.3, a.jump, b.jump, a.still, b.still, a.dash, b.dash));
}
export function reportCard(r: Report, you: Trace): HTMLElement {
  const box = document.createElement('div');
  box.className = 'report';
  const ol = document.createElement('ol');
  for (const g of r.gates) {
    const li = document.createElement('li');
    const how = g.skipped ? '돌아감' : g.helped ? '네가 다시 보여 줌' : g.falls ? `${g.falls}번 넘어짐` : '한 번에';
    if (!g.falls && !g.helped && !g.skipped) li.className = 'clean';
    li.innerHTML = `<b>${GATE_NAME[g.kind]}</b><span>${how}</span><em>${Math.round(g.sec)}초</em>`;
    ol.append(li);
  }
  // Without a journey there is no hand to compare the cat with.
  if (!you.moves) {
    box.append(ol);
    return box;
  }
  const side = document.createElement('div');
  const h = document.createElement('h3');
  h.textContent = '손버릇';
  side.append(h, alike(you, r.cat));
  box.append(ol, side);
  return box;
}
