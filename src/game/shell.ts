import { REGIONS } from '../data/regions';
import { packBrain, unpackBrain, mindWith, type BrainInfo } from '../ai/brain';
import { Dreamer, waysFor, type Night } from '../ai/dreamer';
import { GATE_KINDS, GATE_NAME, type GateKind } from '../core/course';
import type { Ability, Biome, BossKind } from '../core/level';
import { computeRunScore, downloadSharedBrain, fetchLeaderboard, getDailyBoardInfo, getSavedNickname, submitLeaderboardRun } from './board';
import { Challenge, type RunResult } from './challenge';
import { Dream } from './dream';
import { Exam, LastHall } from './exam';
import { Hud } from './hud';
import { Journey, petalsFor } from './journey';
import { Epilogue } from './epilogue';
import { cleanOf, dreamLine, hardest, manner, reportCard, slipLine, tally } from './likeness';
import { veil, wait, type Ctx, type Scene } from './loop';
import type { MenuKey } from './input';
import type { Item } from './panel';
import { hasOldSave, loadSave, newSave, writeSave, writeSettings, type Report, type SaveData } from './save';
import { ENDING, INTRO } from './story';

const ENDLESS = 'endless-v17';
const SKILL: Partial<Record<GateKind, Ability>> = { double: 'double', wall: 'wall', bash: 'bash', dash: 'dash' };
/** What each place leaves behind in the cat's sleep. */
const LEARNT: Record<string, GateKind> = { pond: 'double', sluice: 'wall', canopy: 'bash', foundry: 'dash' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Title, menus and the road between scenes. */
export class Shell {
  private scene: Scene | null = null;
  private save: SaveData | null = null;
  private title = $('title-overlay');
  private away: ReturnType<typeof setTimeout> | null = null;
  readonly dreamer = new Dreamer();
  private guest: { head: Float32Array; info: BrainInfo; name: string } | null = null;

  constructor(readonly c: Ctx, readonly land: { enter(): Promise<void>; leave(): void }) {
    c.input.onUse = () => this.scene?.use?.();
    c.input.onKey = (k) => this.key(k);
    c.input.onMenu = (k) => this.pad(k);
    c.panel.onToggle = (on) => c.snd.tone(on ? 1300 : 18000, 0.1);
    $('prompt').onclick = () => this.scene?.use?.();
    $('btn-pause').onclick = () => this.pause();
    $('btn-map').onclick = () => this.map();
    $('btn-new-game').onclick = () => this.askNew();
    $('btn-continue').onclick = () => void this.go(this.save ?? newSave());
    $('btn-title-settings').onclick = () => this.settings(() => c.panel.close());
    $('btn-title-challenges').onclick = () => this.view('challenges');
    $('btn-challenge-back').onclick = () => this.view('home');
    $('btn-title-endless').onclick = () => void this.solo(ENDLESS);
    $('btn-title-daily').onclick = () => void this.solo('daily');
    $('btn-title-leaderboard').onclick = () => void this.ranking(ENDLESS);
    const file = $<HTMLInputElement>('brain-file-input');
    $('btn-title-load-brain').onclick = () => file.click();
    file.onchange = () => {
      const f = file.files?.[0];
      file.value = '';
      if (f) void this.bring(f);
    };
  }
  update(dt: number) {
    if (!this.scene) return;
    if (this.c.panel.open && !this.scene.alive) dt = 0;
    this.scene.update(dt);
  }
  hidden() {
    if (this.save) this.dreamer.keep();
    if (this.scene && !this.c.panel.open) this.pause();
  }
  async start() {
    await this.c.art.common(() => {});
    for (const id of ['btn-new-game', 'btn-continue']) $<HTMLButtonElement>(id).disabled = false;
    this.home();
    void this.dreamer.wake().catch(() => {});
  }

  // ------------------------------------------------------------------ title
  private view(v: 'home' | 'challenges') {
    $('title-home').classList.toggle('hidden', v !== 'home');
    $('title-challenges').classList.toggle('hidden', v !== 'challenges');
    this.title.querySelector<HTMLElement>('.title-content')!.dataset.view = v;
    if (v !== 'home') $('btn-title-endless').focus({ preventScroll: true });
  }
  private home() {
    this.save = loadSave();
    const s = this.save;
    const go = $('btn-continue'),
      fresh = $('btn-new-game');
    go.classList.toggle('hidden', !s);
    go.classList.toggle('title-link-primary', !!s);
    fresh.classList.toggle('title-link-primary', !s);
    if (s) $('title-continue-meta').textContent = `${REGIONS.find((r) => r.id === s.region)?.name ?? ''} · ${clock(s.time)}`;
    const note = $('title-imported');
    note.classList.toggle('hidden', !!s || !hasOldSave());
    note.textContent = '숲이 새로 지어져 이전 여정은 이어지지 않아요.';
    this.view('home');
    this.title.hidden = this.title.inert = false;
    if (this.away) clearTimeout(this.away);
    this.title.classList.remove('fading');
    this.c.snd.play('dream');
    (s ? go : fresh).focus({ preventScroll: true });
  }
  private hideTitle() {
    // A second press while the page fades must not start a second journey.
    this.title.inert = true;
    this.title.classList.add('fading');
    if (this.away) clearTimeout(this.away);
    this.away = setTimeout(() => (this.title.hidden = true), 420);
  }
  async toTitle() {
    this.c.panel.close();
    if (this.journey || this.scene instanceof Exam) this.dreamer.keep();
    await veil(true);
    this.scene?.leave();
    this.scene = null;
    this.c.stage.clear();
    this.land.leave();
    this.home();
    await veil(false);
  }
  private askNew() {
    if (!this.save) return void this.begin();
    this.c.panel.show({
      title: '새 여정을 시작할까요?', text: '지금까지 걸어온 길과 고양이가 배운 것을 모두 지웁니다.',
      items: [{ label: '돌아가기', main: true, run: () => this.c.panel.close() }, { label: '새 여정 시작', note: '되돌릴 수 없어요', run: () => { this.c.panel.close(); void this.begin(); } }],
    });
  }
  private async begin() {
    this.c.snd.unlock();
    void this.land.enter();
    const s = newSave();
    writeSave(s);
    void this.dreamer.wake(true).catch(() => {});
    await this.intro();
    await this.go(s, true);
  }
  private intro(): Promise<void> {
    const box = $('intro-overlay'),
      line = $('intro-line');
    const slides = [1, 2, 3].map((i) => $('intro-slide-' + i));
    box.classList.remove('hidden', 'fading');
    this.hideTitle();
    let i = -1;
    return new Promise((ok) => {
      let timer = 0;
      const next = (skip = false) => {
        clearTimeout(timer);
        if (skip || ++i >= INTRO.length) {
          window.removeEventListener('keydown', key, true);
          box.classList.add('fading');
          setTimeout(() => box.classList.add('hidden'), 700);
          ok();
          return;
        }
        slides.forEach((s, k) => s.classList.toggle('active', k === i));
        line.textContent = INTRO[i];
        timer = window.setTimeout(next, 6200);
      };
      const key = (e: KeyboardEvent) => {
        if (e.repeat) return;
        e.stopPropagation();
        e.preventDefault();
        next(e.code === 'Escape');
      };
      window.addEventListener('keydown', key, true);
      box.onpointerdown = () => next();
      next();
    });
  }

  // ------------------------------------------------------------------ journey
  async go(s: SaveData, fresh = false) {
    this.save = s;
    this.c.snd.unlock();
    void this.land.enter();
    this.hideTitle();
    $('veil').style.transitionDuration = fresh ? '0ms' : '300ms';
    $('veil').classList.add('on');
    const j: Journey = new Journey(this.c, s, {
      sleep: (from) => this.sleep(j, LEARNT[from] ?? 'hop'),
      dream: (id) => this.shrine(id),
      exam: () => void this.exam(s),
      title: () => void this.toTitle(),
      demo: (obs, act, kind) => {
        s.shown++;
        this.dreamer.show(obs, act, kind);
        if (s.shown % 40 === 0) {
          this.want(s);
          this.dreamer.keep();
        }
      },
    });
    this.scene = j;
    if (!fresh) await new Promise((r) => setTimeout(r, 320));
    if (this.scene !== j) return;
    await j.enter(s.region, s.shrine);
  }
  // ------------------------------------------------------------------ dreams
  /** Tell the sleeping part what to look for: only what the player has shown. */
  private want(s: SaveData) {
    const gates: Partial<Record<GateKind, number>> = {};
    for (const k of this.known(s)) gates[k] = waysFor(this.taught(s, k));
    const bosses: Partial<Record<BossKind, number>> = {};
    for (const b of s.bosses) bosses[b as BossKind] = 3;
    this.dreamer.want(gates, bosses, s.hand);
  }
  private known(s: SaveData): GateKind[] {
    return GATE_KINDS.filter((k) => (SKILL[k] ? s.got.some((g) => g.endsWith(':' + SKILL[k])) : k !== 'mix' || ['double', 'wall', 'bash', 'dash'].every((a) => s.got.some((g) => g.endsWith(':' + a)))) && this.taught(s, k) > 0);
  }
  private taught(s: SaveData, k: GateKind) {
    return k === 'mix' ? Math.min(s.taught.double, s.taught.wall, s.taught.bash, s.taught.dash) + s.taught.mix : s.taught[k];
  }
  private async sleep(j: Journey, kind: GateKind) {
    const s = j.save;
    if (!this.taught(s, kind)) kind = 'hop';
    j.leave();
    await this.night(s, kind, j.sim.L.biome);
    this.scene = j;
  }
  /** One night. Whatever happens on screen, the learning finishes and is kept. */
  private async night(s: SaveData, kind: GateKind, biome: Biome) {
    try {
      await this.dreamer.wake();
    } catch {
      return;
    }
    this.want(s);
    const d = new Dream(this.c, this.dreamer, kind, this.taught(s, kind), biome, dreamLine(s.hand));
    this.scene = d;
    void d.learned.then((n) => this.note(s, n));
    await d.begin();
    await d.over;
    d.leave();
  }
  private note(s: SaveData, n: Night) {
    if (s !== this.save) return;
    s.dreams = s.dreams.filter((d) => d.kind !== n.kind);
    s.dreams.push({ kind: n.kind, before: n.before, after: n.after, n: n.n });
    writeSave(s);
  }
  private async exam(s: SaveData) {
    this.scene?.leave();
    this.scene = null;
    try {
      await this.dreamer.wake();
    } catch {
      this.c.panel.show({ title: '고양이가 깨어나지 못했어요', text: '학습 자료를 내려받지 못했습니다. 연결을 확인하고 다시 들어와 주세요.', items: [{ label: '제목으로', main: true, run: () => void this.toTitle() }], back: () => void this.toTitle() });
      return;
    }
    // Whoever has already let go once and only left during the last fight goes straight back to it.
    if (!s.passed || s.finished) {
      const past = s.report;
      const e = new Exam(this.c, this.dreamer, s);
      this.scene = e;
      await e.begin();
      await e.over;
      if (this.scene !== e) return;
      await veil(true);
      if (this.scene !== e) return;
      e.leave();
      this.dreamer.keep();
      if (!(await this.report(s, past))) return;
    }
    const h = new LastHall(this.c, this.dreamer, s);
    this.scene = h;
    await h.begin();
    await h.over;
    if (this.scene !== h) return;
    await veil(true, 900);
    if (this.scene !== h) return;
    h.leave();
    s.finished = true;
    writeSave(s);
    await this.ending(s);
  }
  /** What the cat made of the lessons. The player may go back and teach some more before the last room. */
  private report(s: SaveData, past: Report | null): Promise<boolean> {
    const r = s.report!,
      n = cleanOf(r),
      was = past ? cleanOf(past) : -1;
    const { panel } = this.c;
    void veil(false, 500);
    return new Promise((ok) => {
      const on = () => {
        panel.close();
        ok(true);
      };
      panel.show({
        title: n === 7 ? '일곱 관문을 모두 한\u00a0번에' : n ? `일곱 관문 가운데 ${n}곳을 한\u00a0번에` : '넘어져도 끝까지 건넜다',
        text: `${tally(r)}${was < 0 || was === n ? '' : ` 지난번에는 ${was}곳이었습니다.`} 너를 닮아 ${manner(r.cat)} 고양이입니다. ${hardest(r, s.hand)}`,
        body: reportCard(r, s.hand), wide: true,
        items: [
          { label: '마지막 방으로', main: true, run: on },
          ...(n < 7 ? [{ label: '더 가르치고 다시 보기', note: '쉼터에서 다시 꿈꾸면 시험을 새로 봅니다', run: () => {
            panel.close();
            s.passed = false;
            writeSave(s);
            ok(false);
            void this.go(s);
          } }] : []),
        ],
        back: () => {},
      });
    });
  }
  private async ending(s: SaveData) {
    const best = s.dreams.map((d) => d.after / d.n);
    const sum = GATE_KINDS.reduce((a, k) => a + s.taught[k], 0);
    const last = new Epilogue(this.c, this.dreamer);
    this.scene = last;
    this.c.snd.play('dream', 2);
    await last.begin();
    for (const t of ENDING.match(/[^.]+\./g)!) this.c.hud.whisper(t.trim(), 3.6);
    await wait(8200);
    if (this.scene !== last) return;
    this.c.panel.close();
    this.c.panel.show({
      title: '여정의 끝', clear: true,
      body: list([
        ['함께 걸은 시간', clock(s.time)], ['네가 보여 준 동작', `${sum.toLocaleString()}번`], ['꿈에서 찾은 길', `${Object.values(this.dreamer.ways).reduce((a, v) => a + v, 0)}개`],
        ['처음 보는 길을 건널 확률', best.length ? `${Math.round((best.reduce((a, v) => a + v, 0) / best.length) * 100)}%` : '재지 않음'], ['시험을 한 번에 건넌 곳', s.report ? `일곱 가운데 ${cleanOf(s.report)}곳` : '-'], ['혼자 넘어진 횟수', `${s.falls}번`],
      ]),
      items: [{ label: '제목으로', main: true, note: '이제 고양이의 도전에서 혼자 달릴 수 있어요', run: () => void this.toTitle() }, { label: '고양이 내보내기', note: '배운 것을 파일로 간직합니다', run: () => void this.send(s) }],
      back: () => void this.toTitle(),
    });
  }

  // ------------------------------------------------------------------ alone
  private info(s: SaveData | null): BrainInfo {
    const skill: BrainInfo['skill'] = {};
    for (const d of s?.dreams ?? []) skill[d.kind] = d.after / d.n;
    return { skill, shown: s?.shown ?? 0, ways: Object.values(this.dreamer.ways).reduce((a, v) => a + v, 0) };
  }
  private async solo(board: string, again?: number) {
    const guest = this.guest;
    if (this.title.inert) return;
    this.title.inert = true;
    this.c.snd.unlock();
    void this.land.enter();
    try {
      await this.dreamer.wake();
    } catch {
      this.title.inert = false;
      this.c.panel.show({ title: '고양이가 깨어나지 못했어요', text: '연결을 확인하고 다시 시도해 주세요.', items: [{ label: '돌아가기', main: true, run: () => this.c.panel.close() }] });
      return;
    }
    const daily = getDailyBoardInfo();
    const seed = board === 'daily' ? daily.seed : (again ?? 1 + (Date.now() % 899999));
    const info = guest?.info ?? this.info(this.save);
    const net = await mindWith(guest?.head ?? this.dreamer.head);
    await veil(true, 300);
    this.title.hidden = true;
    const run = new Challenge(this.c, net, seed, guest?.name ?? '고양이', info.skill);
    this.scene = run;
    await run.begin();
    const r = await run.over;
    if (this.scene !== run) return;
    if (!r) return void this.toTitle();
    // A daily run belongs to the day it started, even when it ends after midnight.
    this.result(board, board === 'daily' ? daily.boardKey : board, seed, r, info, guest ? null : this.dreamer.head);
  }
  private result(board: string, key: string, seed: number, r: RunResult, info: BrainInfo, head: Float32Array | null) {
    const { panel } = this.c;
    const score = computeRunScore(r.sectors, r.bosses, r.distance);
    const body = document.createElement('div');
    body.append(list([['점수', score.toLocaleString()], ['달린 거리', `${r.distance.toLocaleString()}m`], ['지나온 구간', `${r.sectors}`], ['이긴 수호자', `${r.bosses}`]]));
    const items: Item[] = [];
    let sending = false;
    if (head) {
      const l = document.createElement('label');
      l.className = 'dial';
      l.innerHTML = '<span>이름</span><input type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="이름없는씨앗">';
      const name = l.querySelector('input')!;
      name.value = getSavedNickname();
      body.append(l);
      items.push({ label: '세계 순위에 올리기', main: true, note: '이름과 기록, 고양이가 배운 것이 함께 공개됩니다', run: () => void (async () => {
        if (sending) return;
        sending = true;
        const said = body.querySelector('p') ?? body.appendChild(document.createElement('p'));
        said.textContent = '올리는 중';
        const brain = await packBrain(head, { ...info, name: name.value.trim() });
        const q = await submitLeaderboardRun({ board: key, nickname: name.value.trim() || '이름없는씨앗', sectors: r.sectors, distanceM: r.distance, bosses: r.bosses, elapsedSec: Math.max(1, Math.round(r.time)), seed, trainSteps: 0, playerTransitions: info.shown, avgPlanMs: Math.max(0.1, r.ms), checksum: '00000000', brainRawBytes: brain });
        if (q.ok && q.online) return void this.ranking(key, q.id, q.rank);
        sending = false;
        said.textContent = q.error ?? '지금은 연결할 수 없어 이 기기에만 남겼어요.';
      })() });
    }
    items.push({ label: '다시 달리기', main: !head, run: () => { panel.close(); void this.toTitle().then(() => this.solo(board, seed)); } }, { label: '제목으로', run: () => void this.toTitle() });
    panel.show({ title: r.where ? `${r.where}에서 멈췄습니다` : '달리기를 마쳤습니다', body, items, back: () => {} });
  }
  private async ranking(board: string, mine = '', rank = 0) {
    const { panel } = this.c;
    const back = () => (this.scene ? void this.toTitle() : panel.close());
    const daily = board.startsWith('daily');
    const other = daily ? ENDLESS : 'daily';
    const tabs: Item = { label: daily ? '무한 도전 보기' : '오늘의 도전 보기', run: () => void this.ranking(other) };
    panel.show({ title: '세계 순위', text: '불러오는 중', items: [{ label: '돌아가기', main: true, run: back }], back });
    const q = await fetchLeaderboard(board, 30);
    if (!panel.open) return;
    const box = document.createElement('ol');
    box.className = 'ranks';
    q.runs.forEach((r, i) => {
      const e = document.createElement('li');
      if (r.id === mine) e.className = 'mine';
      const n = document.createElement('b'), who = document.createElement('span'), pt = document.createElement('em');
      n.textContent = String(i + 1);
      who.textContent = r.nickname;
      pt.textContent = r.score.toLocaleString();
      e.append(n, who, pt);
      if (r.has_brain) {
        const v = document.createElement('button');
        v.type = 'button';
        v.textContent = '달리기 보기';
        v.onclick = () => void this.watch(r.id, r.nickname, board, r.seed, v);
        e.append(v);
      }
      box.append(e);
    });
    const unseen = mine && !q.runs.some((r) => r.id === mine) ? (rank > 50 ? `이번 기록은 ${rank}위예요. 순위에는 50위까지만 남습니다.` : `이번 기록은 ${rank}위로 올랐어요. 여기에는 ${q.runs.length}위까지 보입니다.`) : '';
    panel.show({ title: daily ? '오늘의 순위' : '세계 순위', text: !q.online ? '지금은 연결할 수 없어 이 기기의 기록만 보여요.' : unseen ? unseen : q.runs.length ? '' : '아직 아무도 달리지 않았어요. 첫 기록을 남겨 보세요.', body: box, wide: true, items: [{ label: '돌아가기', main: true, run: back }, tabs], back });
  }
  private async watch(id: string, name: string, board: string, seed: number, b: HTMLButtonElement) {
    b.disabled = true;
    b.textContent = '부르는 중';
    const d = await downloadSharedBrain(id);
    try {
      if (!d.ok || !d.bytes) throw new Error(d.error ?? '불러오지 못했어요');
      const g = await unpackBrain(d.bytes);
      this.guest = { ...g, name: `${name}의 고양이` };
      this.c.panel.close();
      if (this.scene) await this.toTitle();
      const play = this.solo(board, seed);
      this.guest = null;
      await play;
    } catch (e) {
      b.textContent = '볼 수 없음';
      b.title = (e as Error).message;
    }
  }
  private async send(s: SaveData) {
    const u = URL.createObjectURL(new Blob([(await packBrain(this.dreamer.head, this.info(s))) as BlobPart]));
    const a = document.createElement('a');
    a.href = u;
    a.download = 'cat.brain';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  private async bring(f: File) {
    const { panel } = this.c;
    try {
      if (f.size > 600_000) throw new Error('고양이의 훈련 파일이 아니에요.');
      const g = await unpackBrain(new Uint8Array(await f.arrayBuffer()));
      const go = (board: string) => { panel.close(); this.guest = { ...g, name: g.info.name || '불러온 고양이' }; const p = this.solo(board); this.guest = null; void p; };
      panel.show({
        title: g.info.name || '불러온 고양이', text: `${g.info.shown.toLocaleString()}번 보고 배운 고양이입니다.`,
        items: [
          { label: '무한 도전에 내보내기', main: true, run: () => go(ENDLESS) },
          ...(this.save ? [{ label: '내 고양이로 맞이하기', note: '지금 여정의 고양이가 이 고양이의 습관을 이어받습니다', run: () => void this.welcome(g) }] : []),
          { label: '돌아가기', run: () => panel.close() },
        ],
      });
    } catch (e) {
      panel.show({ title: '불러올 수 없어요', text: (e as Error).message, items: [{ label: '돌아가기', main: true, run: () => panel.close() }] });
    }
  }

  private async welcome(g: { head: Float32Array; info: BrainInfo }) {
    const s = this.save!;
    await this.dreamer.wake();
    this.dreamer.adopt(g.head);
    // The old measurements belonged to the old habits.
    s.dreams = [];
    writeSave(s);
    this.c.panel.close();
  }
  private get journey(): Journey | null {
    return this.scene instanceof Journey ? this.scene : null;
  }

  // ------------------------------------------------------------------ menus
  /** A pad has no focus of its own, so it borrows the keyboard's. */
  private pad(k: MenuKey): boolean {
    const { panel } = this.c;
    const at = document.activeElement;
    if (!$('intro-overlay').classList.contains('hidden')) {
      if (k === 'ok' || k === 'back') window.dispatchEvent(new KeyboardEvent('keydown', { code: k === 'ok' ? 'Space' : 'Escape' }));
      return true;
    }
    if (panel.open) {
      if (k === 'up' || k === 'down') panel.walk(k === 'up' ? -1 : 1);
      else if (k === 'back') panel.goBack();
      else if (k === 'ok') (at as HTMLElement | null)?.click();
      else if (at instanceof HTMLInputElement && at.type === 'range') {
        at.value = String(Number(at.value) + (k === 'left' ? -5 : 5));
        at.dispatchEvent(new Event('input'));
      } else panel.walk(k === 'left' ? -1 : 1);
      return true;
    }
    if (this.scene || this.title.hidden) return false;
    const all = [...this.title.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.offsetParent);
    const i = all.indexOf(at as HTMLButtonElement);
    if (k === 'back') this.view('home');
    else if (k === 'ok') all[Math.max(0, i)]?.click();
    else all[(i + (k === 'up' || k === 'left' ? -1 : 1) + all.length) % all.length]?.focus({ preventScroll: true });
    return true;
  }
  private key(k: string): boolean {
    const { panel } = this.c;
    if (panel.open) {
      if (k === 'Escape') {
        panel.goBack();
        return true;
      }
      return false;
    }
    if (!this.scene) {
      if (k === 'Escape') this.view('home');
      return false;
    }
    if (k === 'Escape' || k === 'KeyP') this.pause();
    else if (k === 'KeyM') this.map();
    else return false;
    return true;
  }
  pause() {
    const { panel } = this.c;
    if (!this.scene || panel.open) return;
    if (this.scene.pause) return this.scene.pause();
    panel.show({
      title: '일시정지',
      items: [
        { label: '계속하기', main: true, run: () => panel.close() },
        ...(this.journey ? [{ label: '지도', run: () => this.map(() => { panel.close(); this.pause(); }) }] : []),
        { label: '설정', run: () => this.settings(() => { panel.close(); this.pause(); }) },
        { label: '제목으로', note: this.journey ? '여정은 마지막 쉼터에 저장되어 있어요' : undefined, run: () => void this.toTitle() },
      ],
    });
  }
  settings(back: () => void) {
    const { set, snd, stage, panel } = this.c;
    const keep = () => {
      writeSettings(set);
      snd.levels(set.music, set.fx, set.muted);
      stage.shakeK = set.shake;
    };
    panel.show({
      title: '설정', back,
      items: [
        { label: '음악', range: { value: set.music, set: (v) => { set.music = v; keep(); } } },
        { label: '효과음', range: { value: set.fx, set: (v) => { set.fx = v; keep(); snd.note(5, 0.2, 0.5); } } },
        { label: '화면 흔들림', range: { value: set.shake, set: (v) => { set.shake = v; keep(); } } },
        { label: '느긋하게', note: '꽃잎을 세 장 더 가지고 다닙니다', flip: { value: set.gentle, set: (v) => { set.gentle = v; keep(); this.petals(); } } },
        { label: '조작 보기', run: () => this.controls(() => this.settings(back)) },
        { label: '돌아가기', main: true, run: back },
      ],
    });
  }
  private petals() {
    const j = this.journey;
    const a = j?.sim?.actors[0];
    if (!j || !a) return;
    a.maxHp = petalsFor(j.save, this.c.set.gentle);
    a.hp = Math.min(a.maxHp, this.c.set.gentle ? a.hp + 3 : a.hp);
  }
  private controls(back: () => void) {
    const d = document.createElement('dl');
    d.className = 'keys';
    const rows: [string, string][] = [['move', '걷기'], ['jump', '뛰기. 길게 누르면 더 높이'], ['attack', '할퀴기. 위·아래와 함께 누르면 그쪽으로'], ['dash', '빛 질주'], ['bash', '되울림. 누른 채 방향을 고르고 놓기'], ['use', '쉼터에서 꿈꾸기']];
    const dev = this.c.hud.device === 'touch' ? 'key' : this.c.hud.device;
    for (const [k, t] of rows) d.insertAdjacentHTML('beforeend', `<dt>${Hud.keys(k, dev)}</dt><dd>${t}</dd>`);
    this.c.panel.show({ title: '조작', body: d, back, items: [{ label: '돌아가기', main: true, run: back }] });
  }
  map(back?: () => void) {
    const j = this.journey;
    const { panel, hud } = this.c;
    if (!j?.sim || (panel.open && !back)) return;
    const done = back ?? (() => panel.close());
    const box = document.createElement('div');
    const chain = document.createElement('div');
    chain.className = 'map-chain';
    for (const r of REGIONS) {
      const e = document.createElement(r.id === j.sim.L.id ? 'b' : 'span');
      const known = j.save.shrines.some((s) => s.startsWith(r.id + '/')) || r.id === j.sim.L.id;
      e.textContent = known ? r.name : '아직 모르는 곳';
      chain.append(e);
    }
    const c = document.createElement('canvas');
    c.className = 'map-view';
    c.width = 1960;
    c.height = 906;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', '지금 있는 곳의 지도');
    box.append(chain, c);
    panel.show({ title: '기억의 지도', body: box, wide: true, back: done, items: [{ label: '돌아가기', main: true, run: done }] });
    hud.fullMap(c, j.sim);
  }
  private shrine(id: string) {
    const j = this.journey!;
    const { panel } = this.c;
    const L = j.sim.L;
    const s = j.save;
    const body = document.createElement('div');
    body.className = 'skills';
    const known = this.known(s);
    const rate = (k: GateKind) => s.dreams.find((d) => d.kind === k);
    for (const k of known) {
      const r = rate(k);
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<b>${GATE_NAME[k]}</b><i style="--v:${r ? (r.after / r.n) * 100 : 0}%"></i><small>${r ? `처음 보는 길 ${r.n}곳 중 ${r.after}곳` : '아직 꿈꾸지 않음'} · ${k === 'fight' || k === 'mix' ? `${this.taught(s, k)}번 보여 줌` : `네 손은 ${s.hand.tries[k] < 8 ? '아직 잘 모름' : slipLine(s.hand, k)}`}</small>`;
      b.onclick = () => {
        panel.close();
        void this.nap(j, k);
      };
      body.append(b);
    }
    const items: Item[] = [
      { label: '일어나기', main: true, run: () => panel.close() },
      { label: '다른 쉼터로', note: `${s.shrines.length}곳을 알고 있어요`, off: s.shrines.length < 2, run: () => this.travel(id) },
    ];
    if (s.passed) items.push({ label: '고양이 내보내기', run: () => void this.send(s) });
    panel.show({ title: L.shrines.find((q) => q.id === id)?.name || '쉼터', text: known.length ? `고양이는 네 손버릇대로 길을 꿈꿉니다. 지금은 ${manner(s.hand)} 손입니다. 무엇을 꿈꿀까요?` : '', body, items });
  }
  private async nap(j: Journey, k: GateKind) {
    await veil(true, 400);
    const { id, biome } = j.sim.L;
    j.leave();
    await this.night(j.save, k, biome);
    this.scene = j;
    await j.enter(id, j.save.shrine, false);
  }
  private travel(here: string) {
    const j = this.journey!;
    const { panel } = this.c;
    const items: Item[] = [];
    for (const r of REGIONS) {
      const L = r.make();
      for (const s of L.shrines) if (j.save.shrines.includes(`${r.id}/${s.id}`)) items.push({ label: s.name, note: r.name, off: s.id === here, run: () => { panel.close(); void j.jumpTo(r.id, s.id); } });
    }
    const back = () => this.shrine(here);
    items.push({ label: '돌아가기', main: true, run: back });
    panel.show({ title: '어느 쉼터로 갈까', items, back });
  }
}
function list(rows: [string, string][]) {
  const d = document.createElement('dl');
  d.className = 'sum';
  for (const [k, v] of rows) {
    const a = document.createElement('dt'),
      b = document.createElement('dd');
    a.textContent = k;
    b.textContent = v;
    d.append(a, b);
  }
  return d;
}
export function clock(t: number) {
  const m = Math.floor(t / 60);
  return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`;
}
