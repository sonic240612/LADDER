function introAlpha(index) {
  if (REDUCED) return 1;
  const t = (performance.now() - bridgeBornAt - index * CFG.tuning.introStaggerMs) / CFG.tuning.introDurMs;
  return clamp(easeOut(clamp(t, 0, 1)), 0, 1);
}

function tube(points, color, width, alpha) {
  if (points.length < 2 || alpha <= 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawSkeleton(ts) {
  const dark = isDark();
  const { cols, rows, padY, gapY } = geom;
  const top = padY, bottom = padY + (rows - 1) * gapY;

  // rails — one crisp stroke, no halo/glow
  for (let c = 0; c < cols; c++) {
    const hot = state.hover && state.hover.index === c && state.hover.activeRail;
    const pts = [{ x: xAt(c), y: top }, { x: xAt(c), y: bottom }];
    tube(pts, hot ? 'rgba(157,184,214,.85)' : dark ? 'rgba(255,255,255,.45)' : 'rgba(31,31,31,.45)', hot ? CFG.tuning.railHotWidth : CFG.tuning.railStrokeWidth, 1);
  }

  // rungs with a staggered materialise
  const sorted = state.bridges;
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    const a = introAlpha(i);
    if (a <= 0) continue;
    const y = yAt(b.r);
    const x1 = xAt(b.c), x2 = xAt(b.c + 1);
    const inset = (1 - a) * (x2 - x1) * CFG.tuning.insetShrink;
    const pts = [{ x: x1 + inset, y }, { x: x2 - inset, y }];
    const hotRung = state.hover && state.hover.activeRail && (state.hover.index === b.c || state.hover.index === b.c + 1);
    tube(pts, hotRung ? 'rgba(157,184,214,.9)' : dark ? 'rgba(255,255,255,.55)' : 'rgba(31,31,31,.55)', CFG.tuning.rungStrokeWidth, a);
    ctx.globalAlpha = a;
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = dark ? 'rgba(255,255,255,.40)' : 'rgba(31,31,31,.35)';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;
}

function subPath(points, frac) {
  const target = pathLength(points) * clamp(frac, 0, 1);
  const out = [points[0]];
  let acc = 0;
  let head = points[0];
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (acc + d <= target) {
      out.push(points[i]);
      acc += d;
      head = points[i];
    } else {
      const t = d === 0 ? 0 : (target - acc) / d;
      head = { x: lerp(points[i - 1].x, points[i].x, t), y: lerp(points[i - 1].y, points[i].y, t) };
      out.push(head);
      break;
    }
  }
  return { out, head, done: frac >= 1 };
}

function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

function paintTrace(points, color, frac, alpha, showHead) {
  if (frac <= 0) return;
  const { out, head } = subPath(points, frac);
  // one crisp stroke only — no layered halo, no shadow glow
  tube(out, color, CFG.tuning.traceStrokeWidth, alpha);

  if (!head) return;
  // landing / travelling bead — flat solid dot
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(head.x, head.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(head.x, head.y - 1, 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.fill();
  ctx.restore();
}

function fracFor(index, ts) {
  if (!anim) return 1;
  if (anim.kind === 'all') {
    const start = anim.t0 + index * anim.stagger;
    return clamp((ts - start) / anim.dur, 0, 1);
  }
  return anim.index === index ? clamp((ts - anim.t0) / anim.dur, 0, 1) : 0;
}

function draw(ts) {
  if (!geom) return;
  ctx.clearRect(0, 0, geom.w, geom.h);
  drawSkeleton(ts);

  const sel = state.selection;

  // previously revealed paths, kept as faint trails (also while a new trace runs)
  for (const [playerIdx] of state.revealed) {
    if (sel && sel.kind === 'player' && sel.index === playerIdx) continue;
    const pts = toPoints(traceLogical(playerIdx, 'down').nodes);
    paintTrace(pts, traceColorFor(playerIdx), 1, CFG.tuning.revealedAlpha, false);
  }

  if (anim && anim.kind === 'all') {
    for (let i = 0; i < state.count; i++) {
      const f = easeInOut(fracFor(i, ts));
      const pts = toPoints(traceLogical(i, 'down').nodes);
      paintTrace(pts, traceColorFor(i), f, 1, f < 1 || i === state.count - 1);
    }
  } else if (sel) {
    // 'one' animates the same selection path; without anim it is static.
    const f = (anim && anim.kind === 'one')
      ? easeInOut(clamp((ts - anim.t0) / anim.dur, 0, 1)) : 1;
    paintTrace(tracePointsFor(sel), traceColor(sel), f, 1, true);
  }

  ctx.globalAlpha = 1;
}

function traceColor(sel) {
  if (sel.kind === 'prize') return traceColorFor(Math.max(ownerOfSlot(sel.index), 0));
  return traceColorFor(sel.index);
}

function tracePointsFor(sel) {
  const dir = sel.kind === 'player' ? 'down' : 'up';
  return toPoints(traceLogical(sel.index, dir).nodes);
}

/* ── animation loop ────────────────────────────────────────── */

function requestFrame() {
  if (raf === null) raf = requestAnimationFrame(frame);
}

function animTotalDur(a) {
  return a.kind === 'all' ? a.dur + (state.count - 1) * a.stagger : a.dur;
}

function frame(ts) {
  raf = null;
  draw(ts);
  let pending = false;
  if (anim) {
    const p = (ts - anim.t0) / animTotalDur(anim);
    if (p >= 1) { settleAnim(); } else { pending = true; }
  }
  if (performance.now() - bridgeBornAt < CFG.tuning.introMs) pending = true;
  if (pending) requestFrame();
}

function settleAnim() {
  const finished = anim;
  anim = null;
  state.running = false;
  if (finished.kind === 'one') {
    state.pending = false;
    commitReveal(state.selection);
  } else {
    for (let i = 0; i < state.count; i++) state.revealed.set(i, traceLogical(i, 'down').endCol);
    syncRevealed();
    showResults();
  }
  requestFrame();
}

function commitReveal(sel) {
  if (!sel) return;
  if (sel.kind === 'player') state.revealed.set(sel.index, traceLogical(sel.index, 'down').endCol);
  else state.revealed.set(ownerOfSlot(sel.index), sel.index);
  syncRevealed();
}

/* ── selection ─────────────────────────────────────────────── */
