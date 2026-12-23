/* ── geometry: canvas sizing & chip placement (depends on model) ── */

function sizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, CFG.tuning.dprCap);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cols = state.count;
  const rows = CFG.rows;
  const padX = Math.min(CFG.tuning.padXMax, Math.max(CFG.tuning.padXMin, w * CFG.tuning.padXRatio));
  geom = {
    w, h, cols, rows,
    padX,
    gapX: (w - padX * 2) / (cols - 1),
    padY: CFG.tuning.padY,
    gapY: (h - CFG.tuning.canvasHeightReserve) / (rows - 1),
  };
  positionLabels();
}

const xAt = (c) => geom.padX + c * geom.gapX;
const yAt = (r) => geom.padY + r * geom.gapY;
const toPoints = (nodes) => nodes.map((n) => ({ x: xAt(n.c), y: yAt(n.r) }));

function positionLabels() {
  if (!geom) return;
  const fits = geom.gapX >= CFG.tuning.fitsGapPx;
  const maxW = fits
    ? Math.min(CFG.tuning.chipMaxWidth, Math.max(CFG.tuning.chipMinWidth, geom.gapX - 8))
    : CFG.tuning.chipCompactMaxWidth;
  const font = state.count > 14 ? '.66rem' : state.count > 10 ? '.71rem' : '.78rem';
  [...topChips, ...bottomChips].forEach((chip, idx) => {
    const isTop = idx < topChips.length;
    const i = isTop ? idx : idx - topChips.length;
    chip.dataset.compact = String(!fits);
    chip.style.left = `${xAt(i)}px`;
    chip.style.maxWidth = `${maxW}px`;
    chip.style.fontSize = font;
    // a compact capsule unfolds only as far as the board allows
    const room = Math.min(xAt(i), geom.w - xAt(i));
    chip.style.setProperty('--expand-w', `${Math.max(CFG.tuning.expandMinPx, Math.min(CFG.tuning.expandMaxPx, room * 2 - CFG.tuning.expandInsetPx))}px`);
    chip.setAttribute('aria-label', isTop
      ? `참가자 ${i + 1}: ${playerName(i)}`
      : `항목 ${i + 1}: ${prizeName(i)}`);
  });
}

/* ── drawing ───────────────────────────────────────────────── */
