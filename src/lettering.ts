// Rendered phrase sizes in em. Keep the Korean text in the document for accessibility.
const phrases: Record<string, [number, number]> = {
 "이어하기": [3.33, 0],
 "여정 시작": [3.7, -1.28],
 "새 여정": [2.75, -2.56],
 "고양이의 도전": [5.47, -3.84],
 "무한 도전": [3.92, -5.12],
 "오늘의 도전": [4.75, -6.4],
 "꿈속 복습": [4.04, -7.68],
 "기억 회상": [3.65, -8.96],
 "일시정지": [3.27, -10.24],
 "계속하기": [3.54, -11.52],
 "설정": [1.69, -12.8],
 "세계 순위": [3.73, -14.08],
 "기억의 지도": [4.45, -15.36],
 "새 여정을 시작할까요?": [9.12, -16.64],
 "돌아가기": [3.65, -17.92],
 "새 여정 시작": [4.83, -19.2],
 "기억 석판": [3.66, -20.48],
 "여정의 끝": [3.66, -21.76],
 "같은 길 재도전": [5.88, -23.04],
 "훈련과 도전": [4.75, -24.32],
 "물거울 이동 · 기록": [7.29, -25.6],
 "메인 메뉴로": [4.57, -26.88],
 "약점 훈련": [3.74, -28.16],
 "고양이에게 맡기기": [7.11, -29.44],
 "안전 발판으로 복귀": [7.77, -30.72],
 "여정으로 복귀": [5.53, -32],
 "최초의 연못 너머": [6.42, -33.28],
 "연못 물거울": [4.71, -34.56],
 "귀의 물거울 성소": [6.7, -35.84],
 "뒷면 물거울": [4.63, -37.12],
 "역류 수문 물거울": [6.89, -38.4],
 "갈림길 물거울": [5.55, -39.68],
 "수관 물거울": [4.91, -40.96],
 "냉각구 물거울": [5.73, -42.24],
 "거울 해안 물거울": [6.77, -43.52],
 "첨탑 물거울": [4.74, -44.8],
 "최후의 물거울": [5.6, -46.08]
};
const height = 47.36;

function ink(label: string): Node {
  const metric = phrases[label];
  if (!metric) return document.createTextNode(label);
  const span = document.createElement('span');
  span.className = 'ink-word';
  span.textContent = label;
  span.style.setProperty('--advance', metric[0] + 'em');
  span.style.setProperty('--row', metric[1] + 'em');
  return span;
}

export function lettering(node: Element, label: string, tail = '') {
  node.replaceChildren(ink(label));
  if (tail) node.append(tail);
}

// Only dress exact labels. Leave the icon, accessible name, hints and live stats in place.
export function dressLabels(root: ParentNode) {
  const labels = [
    '.title-link .voyage-label', '#btn-title-challenges', '.title-choice h2', '.course-list button',
    '.modal-panel h2', '#shrine-modal .tab-btn', '.pause-actions button', '.pause-actions button > span',
    '.trial-action-grid button', '.trial-action-grid button > span', '.dream-actions-row button',
  ];
  for (const el of root.querySelectorAll(labels.join(','))) {
    if (el.classList.contains('ink-word')) continue;
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const text = node.textContent!.trim();
      if (phrases[text]) node.replaceWith(ink(text));
    }
  }
}

export function mountLettering() {
  if (!CSS.supports('mask-image', 'url(a)') && !CSS.supports('-webkit-mask-image', 'url(a)')) return;
  document.documentElement.style.setProperty('--ink-height', height + 'em');
  dressLabels(document);
  // Delay masking until each image is ready. If either request fails the original text stays visible.
  for (const asset of ['title', 'body']) {
    const img = new Image();
    const small = window.devicePixelRatio < 1.5 ? '-sm' : '';
    img.src = '/assets/type/ink-' + asset + small + '.webp';
    img.decode().then(() => {
      document.documentElement.style.setProperty('--stamp-' + asset, 'url("' + img.src + '")');
      document.documentElement.classList.add('ink-' + asset);
    })
      .catch(() => { /* The normal font is already on screen. */ });
  }
}
