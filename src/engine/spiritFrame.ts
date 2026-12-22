// A nine-slice rim. The middle stretches, the metalwork and drops stay at the same scale.
function pondRim() {
  const plate = document.createElement('canvas');
  const size = 160;
  plate.width = plate.height = size * 3;
  const c = plate.getContext('2d');
  if (!c) return;
  c.scale(3, 3);
  const metal = c.createLinearGradient(4, 4, 35, 35);
  for (const [y, color] of [
    [0, '#9c7142'], [.14, '#fff2b1'], [.23, '#cc9f57'], [.35, '#ffebaf'],
    [.5, '#c89448'], [.62, '#f9dfa0'], [.9, '#a48553'], [1, '#dec38b'],
  ] as const) metal.addColorStop(y, color);
  function quarter(g: CanvasRenderingContext2D) {
    const stroke = (d: string, color: string | CanvasGradient, width: number) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke(new Path2D(d));
    };
    // The two stems sprout from the same bezel.
    for (let i = 0; i < 2; i++) {
      g.save();
      if (i) g.transform(0, 1, 1, 0, 0, 0);
      const edge = 'M15 15 L23.5 6.5 H80.1';
      stroke(edge, '#02111e', 2.25);
      stroke(edge, metal, .92);
      stroke('M18 18 Q20 16 28 13.5 C49 7.5 53 11 80.1 10.4', 'rgba(157,242,233,.43)', .66);
      stroke('M13 13 C23 2 33 3 43 6.5 S61 11.5 68 6.5', metal, .74);
      stroke('M15 15 C23 21 32 10 45 10 Q52 10 56 14', metal, .85);
      stroke('M23 17 Q32 17 38 13 Q42 11 48 13', 'rgba(209,206,137,.7)', .58);
      const leaf = new Path2D('M19 14 C21 9 27 8 33 9 C28 10 26 15 19 14 M36 15 Q43 12 49 15 Q42 18 36 15 M43 6 Q48 1 54 4 Q50 7 43 6');
      g.fillStyle = metal;
      g.fill(leaf);
      stroke('M21 13 Q25 11 29 10', '#77552c', .65);
      for (const [x, y, r] of [[15, 6, 1], [30, 19, .92], [51, 15, .65], [59, 5.7, .85], [68, 6.5, 1.4]]) {
        g.fillStyle = '#fbdf9e';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    const gem = g.createRadialGradient(12, 11, .4, 13, 13, 8);
    gem.addColorStop(0, '#fffed3');
    gem.addColorStop(.3, '#94fff3');
    gem.addColorStop(.66, '#159b9e');
    gem.addColorStop(1, '#07303b');
    const bezel = new Path2D('M6 6 Q13 10 18 9 Q16 16 21 21 Q14 17 9 18 Q10 13 6 6Z');
    g.fillStyle = '#163644'; g.fill(bezel);
    g.strokeStyle = metal; g.lineWidth = 1; g.stroke(bezel);
    g.save();
    g.shadowColor = '#36ffe9'; g.shadowBlur = 14;
    g.fillStyle = gem;
    g.fill(new Path2D('M9 9 Q17 9 17 17 Q9 17 9 9Z'));
    g.restore();
    stroke('M2 2 L9 9 M18 18 L24 24', metal, .88);
    g.fillStyle = '#fff3c6';
    g.fill(new Path2D('M4 0 L5 3 L8 4 L5 5 L4 8 L3 5 L0 4 L3 3Z'));
  }
  for (let i = 0; i < 4; i++) {
    quarter(c);
    c.translate(size, 0);
    c.rotate(Math.PI / 2);
  }
  if (window.devicePixelRatio < 1.5) {
    const small = document.createElement('canvas');
    small.width = small.height = size;
    const pixels = small.getContext('2d');
    if (pixels) {
      pixels.imageSmoothingQuality = 'high';
      pixels.drawImage(plate, 0, 0, size, size);
      document.documentElement.style.setProperty('--pond-slice', '72');
      return small.toDataURL();
    }
  }
  return plate.toDataURL();
}

export function mountSpiritFrames() {
  const rim = pondRim();
  if (rim) document.documentElement.style.setProperty('--pond-rim', 'url(' + rim + ')');
  for (const panel of document.querySelectorAll('.modal-backdrop > .modal-panel')) {
    const frame = document.createElement('div');
    frame.className = 'spirit-frame';
    const crest = document.createElement('i');
    crest.className = 'pond-crest';
    crest.setAttribute('aria-hidden', 'true');
    panel.replaceWith(frame);
    frame.append(crest, panel);
  }
}
