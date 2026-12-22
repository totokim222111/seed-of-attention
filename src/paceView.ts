import { banks, type Run } from './ai/pace';
import type { SeedAiBridge } from './ai/aiBridge';

let generation = 0;
let frame = 0;
export function stopPace() {
  generation++;
  cancelAnimationFrame(frame);
}
async function load(src:string) {
  const img = new Image();
  img.src = '/assets/art/' + src;
  await img.decode();
  return img;
}
export async function showPace(ai:SeedAiBridge) {
  stopPace();
  const id = generation;
  const chart = document.querySelector<HTMLCanvasElement>('#pace-canvas')!;
  const ctx = chart.getContext('2d')!;
  const note = document.getElementById('pace-note')!;
  const past = document.getElementById('pace-past')!;
  const current = document.getElementById('pace-now')!;
  const replay = document.querySelector<HTMLButtonElement>('#btn-pace-again')!;
  replay.disabled = true;
  note.textContent = '발판을 건너는 중…';
  past.replaceChildren();
  current.replaceChildren();
  ctx.clearRect(0,0,chart.width,chart.height);
  try {
    const [result, moss, cat] = await Promise.all([
      ai.pace.compare(ai.localBrain,ai.metrics.trainSteps),
      load('terrain/ledge_moss.png'), load('strips/hero_cat_run_4f.png'),
    ]);
    if (generation !== id) return;
    const {before,now,label} = result;
    if (label==='첫 측정') void ai.persistToIndexedDB();
    const summary = (box:HTMLElement, title:string, run:Run) => {
      const name = document.createElement('strong');
      name.textContent = title;
      box.replaceChildren(name, document.createTextNode(` 발판 ${run.landed}/4 · ${Math.round(run.distance/28)}m`));
    };
    summary(past,label,before);
    const minutes = Math.floor(ai.pace.time/60);
    summary(current,label==='첫 1분' && minutes>=2 ? `지금 · ${minutes}분` : '지금',now);
    const delta = now.landed-before.landed;
    note.textContent = label==='첫 측정' && before.steps===now.steps
      ? '이전 기록이 없어 지금을 기준으로 저장했어요. 연습한 뒤 다시 와 보세요.'
      : label==='훈련 전' ? '직접 1분간 뛰면 그때의 달리기를 새 기준으로 남겨요.'
      : before.steps===now.steps ? '연습한 뒤 다시 와서 두 고양이의 점프를 비교해 보세요.'
      : delta===0 ? '마지막 착지 지점이 같아요. 다른 높이의 발판도 연습해 보세요.'
      : delta<0 && now.distance>before.distance ? '더 멀리 뛰었지만 착지한 발판은 이전 기록에 못 미쳤어요.'
      : delta>0 ? `지금은 ${delta}칸 더 건넜어요.` : `예전보다 ${-delta}칸 일찍 멈췄어요. 짧은 점프와 긴 점프를 섞어 보세요.`;
    const x=(px:number)=>px*.595+12, y=(py:number)=>205+(py-720)*.595;
    function paint(idx:number) {
      ctx.clearRect(0,0,chart.width,chart.height);
      for (const [i,b] of banks.entries()) {
        const w = b.w*.595;
        ctx.drawImage(moss,x(b.x)-4,y(b.y)-12,w+8,112);
        if(i) {
          ctx.font='600 27px sans-serif';
          ctx.textAlign='center';
          ctx.fillStyle='#ddfff8';
          ctx.fillText(String(i),x(b.x)+w/2,y(b.y)+53);
        }
      }
      const draw = (run: Run, old: boolean) => {
        const color = old ? '#ffc879' : '#73fff0';
        const at=Math.min(idx,run.points.length-1);
        const [px,py]=run.points[at];
        ctx.save();
        ctx.beginPath();
        for(let j=0;j<=at;j++) {
          const [u,v]=run.points[j];
          ctx.lineTo(x(u),y(v)-(old?36:24));
        }
        if(old)ctx.setLineDash([12,10]);
        ctx.strokeStyle=color;
        ctx.lineWidth=old?5:4;
        ctx.shadowBlur=8;
        ctx.shadowColor=color;
        ctx.stroke();
        const sw=cat.width/4;
        ctx.translate(x(px),y(py)-(old?13:0));
        if(px < run.points[Math.max(0,at-1)][0])ctx.scale(-1,1);
        ctx.globalAlpha=old ? .78 : 1;
        if(old)ctx.filter='sepia(1) saturate(3)';
        ctx.drawImage(cat,sw*(Math.floor(at/2)%4),cat.height*.44,sw,cat.height*.56,-61,-54,112,62);
        ctx.restore();
      };
      draw(before,true);
      draw(now,false);
    }
    replay.disabled=false;
    const play=()=>{
      cancelAnimationFrame(frame);
      const start=performance.now();
      const last=Math.max(before.points.length,now.points.length)-1;
      const next=(time:number)=>{
        if(id!==generation)return;
        const idx=Math.max(0,Math.floor((time-start)/50));
        paint(Math.min(idx,last));
        if(idx<last)frame=requestAnimationFrame(next);
      };
      frame=requestAnimationFrame(next);
    };
    replay.onclick=play;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)paint(101);
    else play();
  } catch {
    if (generation===id) note.textContent='비교 화면을 열 수 없어요. 창을 닫았다가 다시 열어 주세요.';
  }
}
