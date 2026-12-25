// A phone's own gestures (double tap to enlarge, pinch, magnifier, word selection) must never reach the game.
// Three layers keep them out and each has a hole the others cover. They were lost once when the game was rewritten, and
// again when a design audit called the locked zoom a flaw, so the build stops here when one of them is missing.
import { readFileSync, readdirSync } from 'node:fs';

const bad = [];
const need = (ok, what) => ok || bad.push(what);
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const view = /<meta name="viewport" content="([^"]*)"/.exec(read('index.html'))?.[1] ?? '';
for (const k of ['maximum-scale=1', 'user-scalable=no']) need(view.split(/,\s*/).includes(k), `index.html: the viewport tag lacks "${k}"`);

const rules = readdirSync(new URL('../src/', import.meta.url))
  .filter((f) => f.endsWith('.css'))
  .flatMap((f) => [...read('src/' + f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ f, who: m[1].trim(), css: m[2] })));
const scrolls = (r) => /overflow(-[xy])?:[^;]*\b(auto|scroll)\b/.test(r.css);
const page = rules.find((r) => /(^|,\s*)html\b/.test(r.who) && /touch-action/.test(r.css))?.css ?? '';
for (const k of ['touch-action: none', '-webkit-user-select: none', '-webkit-touch-callout: none']) need(page.includes(k), `ui.css: html, body, #app lack "${k}"`);
for (const r of rules) {
  const act = /touch-action:\s*([^;!]+)/.exec(r.css)?.[1].trim();
  // Safari starts from "auto" again inside anything that scrolls, so every such place has to speak for itself. With pan-y
  // alone it would still enlarge on a double tap (WebKit: touchActionAllowsDoubleTapToZoom). Everything else keeps the page's none.
  if (scrolls(r)) need(act === 'manipulation' || act === 'none', `${r.f}: ${r.who} scrolls, so it needs touch-action: manipulation (now ${act ?? 'nothing'})`);
  else if (!r.who.includes('.grown')) need(!act || act === 'none', `${r.f}: ${r.who} gives the browser a gesture back (touch-action: ${act})`);
}

const guard = read('src/touchguard.ts');
for (const k of ['touchstart', 'touchend', 'touchmove', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart', 'contextmenu']) need(guard.includes(`'${k}'`), `touchguard.ts no longer answers "${k}"`);
need(/passive:\s*false/.test(guard), 'touchguard.ts: passive listeners cannot refuse a gesture');
need(/^\s*guardTouch\(\);/m.test(read('src/main.ts')), 'main.ts no longer calls guardTouch()');

if (bad.length) {
  console.error('touch guard is broken:\n- ' + bad.join('\n- '));
  process.exit(1);
}
console.log(`touch guard is whole (${rules.filter(scrolls).length} scrolling places checked)`);
