/* ══════════════════════════════════════════════════════════════
   사다리 추첨 — engine + Liquid Glass UI wiring
   ══════════════════════════════════════════════════════════════ */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CFG = {
  minPlayers: 2,
  maxPlayers: 20,
  rows: 16,
  maxBridgesPerCol: 4,
};

/* ── state ─────────────────────────────────────────────────── */

const state = {
  count: 6,
  names: [],
  prizes: [],
  bridges: [],
  selection: null,          // { kind: 'player' | 'prize', index }
  hover: null,              // { kind, index }
  revealed: new Map(),      // playerIndex -> prizeIndex (owner of that slot)
  running: false,
  pending: false,           // a single trace is still walking
};

const canvas = $('ladderCanvas');
const ctx = canvas.getContext('2d');

let topChips = [], bottomChips = [];
let nameInputs = [], prizeInputs = [];
let geom = null;
let anim = null;            // { kind:'one'|'all', t0, dur, stagger }
let bridgeBornAt = 0;
let raf = null;

/* ── color ─────────────────────────────────────────────────── */

// Pastel tones: same hue wheel (golden angle, so neighbours differ),
// soft saturation — light pastel for dots/UI, a deeper pastel for canvas
// traces and text so each player is still clearly distinguishable.
const pastel = (i, lightness) => `hsl(${((i * 137.508) % 360).toFixed(2)} 52% ${lightness}%)`;
const colorFor = (i) => pastel(i, 68);
const traceColorFor = (i) => pastel(i, 58);

/* ── labels ────────────────────────────────────────────────── */

const playerName = (i) => (state.names[i] || '').trim() || `참가자 ${i + 1}`;
const prizeName = (j) => (state.prizes[j] || '').trim() || `당첨 ${j + 1}`;

/* ── ladder generation ─────────────────────────────────────── */

function generateLadder() {
  const cols = state.count;
  const rows = CFG.rows;
  const spans = cols - 1;
  const maxPerCol = CFG.maxBridgesPerCol;
  const perCol = new Array(spans).fill(0);
  const bridges = [];

  // row-major placement: two rungs may never touch the same pair of rails on one row,
  // otherwise the walk is no longer a bijection.
  for (let r = 0; r < rows; r++) {
    const taken = new Set();
    const order = Array.from({ length: spans }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const c of order) {
      if (perCol[c] >= maxPerCol) continue;
      if (taken.has(c) || taken.has(c - 1) || taken.has(c + 1)) continue;
      if (Math.random() < 0.44) {
        bridges.push({ c, r });
        taken.add(c);
        perCol[c]++;
      }
    }
  }

  // guarantee at least one crossing incident to every column (either side)
  const incident = (b, c) => b.c === c || b.c + 1 === c;
  const clashes = (b, c) => b.c === c || b.c + 1 === c || b.c === c + 1;
  for (let c = 0; c < spans; c++) {
    if (bridges.some((b) => incident(b, c))) continue;
    const free = [];
    for (let r = 0; r < rows; r++) {
      if (!bridges.some((b) => b.r === r && clashes(b, c))) free.push(r);
    }
    if (free.length) {
      bridges.push({ c, r: free[Math.floor(Math.random() * free.length)] });
      perCol[c]++;
    }
  }

  bridges.sort((a, b) => (a.r - b.r) || (a.c - b.c));
  state.bridges = bridges;
  bridgeBornAt = performance.now();
  state.revealed.clear();
  state.selection = null;
}

function bridgeRow(list, r, c) {
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.r === r && (b.c === c || b.c + 1 === c)) return b;
  }
  return null;
}

/** Trace a walker through the ladder. dir 'down' = name → item, 'up' = item → name. */
function traceLogical(startCol, dir = 'down') {
  const rows = CFG.rows;
  // 'down': start at the top rail, walk rows 0..rows-1.
  // 'up': start at the bottom rail (rows-1) and walk the REAL bridges
  // in reverse row order — never mirror the rows, or the drawn path
  // becomes a phantom ladder at flipped heights.
  const fromTop = dir !== 'up';
  const nodes = [{ c: startCol, r: fromTop ? 0 : rows - 1 }];
  let c = startCol;
  for (let k = 0; k < rows; k++) {
    const r = fromTop ? k : rows - 1 - k;
    const at = bridgeRow(state.bridges, r, c);
    if (at) {
      const nc = at.c === c ? at.c + 1 : at.c;
      nodes.push({ c, r }, { c: nc, r });
      c = nc;
    }
  }
  // end exactly on the far rail, not one gap beyond it
  nodes.push({ c, r: fromTop ? rows - 1 : 0 });

  const deduped = [];
  for (const n of nodes) {
    const prev = deduped[deduped.length - 1];
    if (!prev || prev.c !== n.c || prev.r !== n.r) deduped.push(n);
  }
  return { nodes, endCol: c };
}

/** who owns each bottom slot (prizeIndex -> playerIndex) for the current ladder */
function ownerOfSlot(slot) {
  for (let i = 0; i < state.count; i++) {
    if (traceLogical(i, 'down').endCol === slot) return i;
  }
  return -1;
}

/* ── geometry ──────────────────────────────────────────────── */

function sizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cols = state.count;
  const rows = CFG.rows;
  const padX = Math.min(48, Math.max(24, w * 0.035));
  geom = {
    w, h, cols, rows,
    padX,
    gapX: (w - padX * 2) / (cols - 1),
    padY: 24,
    gapY: (h - 48) / (rows - 1),
  };
  positionLabels();
}

const xAt = (c) => geom.padX + c * geom.gapX;
const yAt = (r) => geom.padY + r * geom.gapY;
const toPoints = (nodes) => nodes.map((n) => ({ x: xAt(n.c), y: yAt(n.r) }));

function positionLabels() {
  if (!geom) return;
  const fits = geom.gapX >= 88;
  const maxW = fits ? Math.min(180, Math.max(46, geom.gapX - 8)) : 190;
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
    chip.style.setProperty('--expand-w', `${Math.max(72, Math.min(190, room * 2 - 6))}px`);
    chip.setAttribute('aria-label', isTop
      ? `참가자 ${i + 1}: ${playerName(i)}`
      : `항목 ${i + 1}: ${prizeName(i)}`);
  });
}

/* ── drawing ───────────────────────────────────────────────── */

function introAlpha(index) {
  if (REDUCED) return 1;
  const t = (performance.now() - bridgeBornAt - index * 7) / 300;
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
  const dark = document.documentElement.dataset.theme === 'dark';
  const { cols, rows, padY, gapY } = geom;
  const top = padY, bottom = padY + (rows - 1) * gapY;

  // rails — one crisp stroke, no halo/glow
  for (let c = 0; c < cols; c++) {
    const hot = state.hover && state.hover.index === c && state.hover.activeRail;
    const pts = [{ x: xAt(c), y: top }, { x: xAt(c), y: bottom }];
    tube(pts, hot ? 'rgba(157,184,214,.85)' : dark ? 'rgba(255,255,255,.45)' : 'rgba(31,31,31,.45)', hot ? 2.6 : 2, 1);
  }

  // rungs with a staggered materialise
  const sorted = state.bridges;
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i];
    const a = introAlpha(i);
    if (a <= 0) continue;
    const y = yAt(b.r);
    const x1 = xAt(b.c), x2 = xAt(b.c + 1);
    const inset = (1 - a) * (x2 - x1) * 0.35;
    const pts = [{ x: x1 + inset, y }, { x: x2 - inset, y }];
    const hotRung = state.hover && state.hover.activeRail && (state.hover.index === b.c || state.hover.index === b.c + 1);
    tube(pts, hotRung ? 'rgba(157,184,214,.9)' : dark ? 'rgba(255,255,255,.55)' : 'rgba(31,31,31,.55)', 2.2, a);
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
  tube(out, color, 3.5, alpha);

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
    paintTrace(pts, traceColorFor(playerIdx), 1, 0.14, false);
  }

  if (anim && anim.kind === 'all') {
    for (let i = 0; i < state.count; i++) {
      const f = easeInOut(fracFor(i, ts));
      const pts = toPoints(traceLogical(i, 'down').nodes);
      paintTrace(pts, traceColorFor(i), f, 1, f < 1 || i === state.count - 1);
    }
  } else if (anim && anim.kind === 'one') {
    const f = easeInOut(clamp((ts - anim.t0) / anim.dur, 0, 1));
    const pts = tracePointsFor(sel);
    paintTrace(pts, traceColor(sel), f, 1, true);
  } else if (sel) {
    const pts = tracePointsFor(sel);
    paintTrace(pts, traceColor(sel), 1, 1, true);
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
  if (performance.now() - bridgeBornAt < 900) pending = true;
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

function select(kind, index) {
  const same = state.selection && state.selection.kind === kind && state.selection.index === index;
  if (same) { clearSelection(); return; }

  state.pending = true;
  state.selection = { kind, index };
  syncChips();
  updateReadout();
  anim = {
    kind: 'one',
    index,
    t0: performance.now(),
    dur: REDUCED ? 1 : 900,
  };
  requestFrame();
}

function clearSelection() {
  state.selection = null;
  state.pending = false;
  anim = null;
  state.running = false;
  syncChips();
  updateReadout();
  requestFrame();
}

function runAll() {
  if (state.running) return;
  state.running = true;
  state.pending = false;
  state.selection = null;
  syncChips();
  updateReadout();
  anim = { kind: 'all', t0: performance.now(), dur: REDUCED ? 1 : 1150, stagger: REDUCED ? 0 : 110 };
  requestFrame();
}

/* ── DOM: rail inputs ──────────────────────────────────────── */

function buildRail() {
  const box = $('inputPairsContainer');
  box.innerHTML = '';
  nameInputs = [];
  prizeInputs = [];

  for (let i = 0; i < state.count; i++) {
    const row = document.createElement('div');
    row.className = 'pair';
    row.style.animationDelay = `${Math.min(i * 35, 400)}ms`;

    const nameField = document.createElement('label');
    nameField.className = 'field';
    nameField.dataset.pair = i;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.color = colorFor(i);
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = state.names[i] ?? '';
    nameInput.placeholder = `참가자 ${i + 1}`;
    nameInput.maxLength = 18;
    nameInput.setAttribute('aria-label', `${i + 1}번 참가자 이름`);
    // Tab order: all names first (1..N), then all prizes (N+1..2N)
    nameInput.tabIndex = i + 1;
    nameField.append(swatch, nameInput);

    const prizeField = document.createElement('label');
    prizeField.className = 'field';
    const prizeInput = document.createElement('input');
    prizeInput.type = 'text';
    prizeInput.value = state.prizes[i] ?? '';
    prizeInput.placeholder = `당첨 ${i + 1}`;
    prizeInput.maxLength = 18;
    prizeInput.setAttribute('aria-label', `${i + 1}번 결과 항목`);
    prizeInput.tabIndex = state.count + i + 1;
    prizeField.append(prizeInput);

    row.append(nameField, prizeField);
    box.appendChild(row);

    nameInputs.push(nameInput);
    prizeInputs.push(prizeInput);

    nameInput.addEventListener('input', () => { state.names[i] = nameInput.value; refreshLabels(); });
    prizeInput.addEventListener('input', () => { state.prizes[i] = prizeInput.value; refreshLabels(); });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runAll(); } });
    prizeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runAll(); } });

    // the colour bead doubles as a "trace this person" control
    swatch.setAttribute('role', 'button');
    swatch.setAttribute('tabindex', '-1'); // click only, keep Tab on the inputs
    swatch.title = '이 참가자만 추적';
    const act = (e) => { e.preventDefault(); select('player', i); };
    swatch.addEventListener('click', act);
    swatch.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); act(e); } });

    nameField.addEventListener('mouseenter', () => { state.hover = { kind: 'player', index: i, activeRail: true }; requestFrame(); });
    nameField.addEventListener('mouseleave', () => { state.hover = null; requestFrame(); });
  }
}

/* ── DOM: board chips ──────────────────────────────────────── */

function makeChip(kind, i) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'chip';
  chip.dataset.kind = kind;
  chip.dataset.index = String(i);
  chip.style.setProperty('--chip', colorFor(i));

  const dot = document.createElement('span');
  dot.className = 'dot';
  const num = document.createElement('span');
  num.className = 'num';
  num.textContent = String(i + 1);
  const txt = document.createElement('span');
  txt.className = 'txt';
  chip.append(dot, num, txt);
  chip.addEventListener('click', () => select(kind, i));
  chip.addEventListener('mouseenter', () => { state.hover = { kind, index: i, activeRail: true }; requestFrame(); });
  chip.addEventListener('mouseleave', () => { state.hover = null; requestFrame(); });
  return chip;
}

function buildChips() {
  const top = $('topLabelsContainer');
  const bottom = $('bottomLabelsContainer');
  top.innerHTML = '';
  bottom.innerHTML = '';
  topChips = [];
  bottomChips = [];

  for (let i = 0; i < state.count; i++) {
    const chip = makeChip('player', i);
    top.appendChild(chip);
    topChips.push(chip);
  }
  for (let j = 0; j < state.count; j++) {
    const chip = makeChip('prize', j);
    bottom.appendChild(chip);
    bottomChips.push(chip);
  }
  refreshLabels();
  syncChips();
  positionLabels();
}

function refreshLabels() {
  topChips.forEach((chip, i) => { chip.querySelector('.txt').textContent = playerName(i); });
  bottomChips.forEach((chip, j) => { chip.querySelector('.txt').textContent = prizeName(j); });
  positionLabels();
  updateReadout();
}

function syncChips() {
  const sel = state.selection;
  const ownerOf = new Map(); // prizeIndex -> playerIndex
  for (const [p, q] of state.revealed) ownerOf.set(q, p);

  topChips.forEach((chip, i) => {
    chip.setAttribute('aria-pressed', String(!!sel && sel.kind === 'player' && sel.index === i));
    chip.classList.toggle('revealed', state.revealed.has(i));
    chip.title = state.revealed.has(i)
      ? `${playerName(i)} → ${prizeName(state.revealed.get(i))}`
      : ' 눌러서 결과 확인';
  });
  bottomChips.forEach((chip, j) => {
    const owner = ownerOf.get(j);
    chip.setAttribute('aria-pressed', String(!!sel && sel.kind === 'prize' && sel.index === j));
    chip.classList.toggle('revealed', owner !== undefined);
    if (owner !== undefined) chip.style.setProperty('--chip', colorFor(owner));
    else chip.style.setProperty('--chip', colorFor(j));
  });

  nameInputs.forEach((inp, i) => {
    const field = inp.parentElement;
    field.classList.toggle('revealed', state.revealed.has(i));
    field.classList.toggle('active', !!sel && sel.kind === 'player' && sel.index === i);
  });
}

function syncRevealed() { syncChips(); updateReadout(); }

/* ── DOM: readout ──────────────────────────────────────────── */

function updateReadout() {
  const idle = $('readoutIdle');
  const live = $('readoutLive');
  const sel = state.selection;

  const prog = $('readoutProgress');
  prog.textContent = `${state.revealed.size} / ${state.count} 확인`;
  prog.hidden = state.revealed.size === 0;

  if (!sel) {
    live.hidden = true;
    idle.hidden = false;
    return;
  }

  let name, result, kindLabel, hue;
  if (state.pending) {
    result = '…';
  }
  if (sel.kind === 'player') {
    kindLabel = '참가자';
    name = playerName(sel.index);
    if (!state.pending) result = prizeName(state.revealed.has(sel.index) ? state.revealed.get(sel.index) : traceLogical(sel.index, 'down').endCol);
    hue = traceColorFor(sel.index);
  } else {
    kindLabel = '항목';
    name = prizeName(sel.index);
    if (!state.pending) {
      const owner = ownerOfSlot(sel.index);
      result = owner >= 0 ? playerName(owner) : '—';
      hue = traceColorFor(Math.max(owner, 0));
    } else {
      const owner = ownerOfSlot(sel.index);
      hue = traceColorFor(owner >= 0 ? owner : sel.index);
    }
  }

  $('readoutResult').classList.toggle('pending', !!state.pending);

  $('readoutKind').textContent = kindLabel;
  $('readoutName').textContent = name;
  $('readoutResult').textContent = result;
  const box = $('readout');
  box.style.setProperty('--chip', hue);

  idle.hidden = true;
  live.hidden = false;
}

/* ── DOM: modals ───────────────────────────────────────────── */

let lastFocus = null;

function openModal(node) {
  if (!(lastFocus && lastFocus.closest && lastFocus.closest('.scrim.show')))
    lastFocus = document.activeElement;
  node.classList.add('show');
  const focusTarget = node.querySelector('.btn-primary, .btn-danger, button');
  if (focusTarget) focusTarget.focus();
}

function closeModal(node) {
  node.classList.remove('show');
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function showResults() {
  const list = $('resultsList');
  list.innerHTML = '';
  for (let i = 0; i < state.count; i++) {
    const q = traceLogical(i, 'down').endCol;
    const row = document.createElement('div');
    row.className = 'result-row';
    row.style.setProperty('--c', colorFor(i));
    row.style.animationDelay = `${Math.min(i * 45, 600)}ms`;
    row.innerHTML = `
      <span class="who"></span>
      <svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h14M13 7l5 5-5 5"/></svg>
      <span class="what"></span>`;
    row.querySelector('.who').textContent = playerName(i);
    row.querySelector('.what').textContent = prizeName(q);
    row.addEventListener('click', () => { closeModal($('resultModal')); select('player', i); });
    list.appendChild(row);
  }
  updateReadout();
  openModal($('resultModal'));
}

/* ── count control ─────────────────────────────────────────── */

function applyCount() {
  anim = null;
  state.running = false;
  state.pending = false;
  state.selection = null;
  state.names.length = state.count;
  state.prizes.length = state.count;
  const shown = $('playerCountDisplay');
  shown.textContent = String(state.count);
  shown.classList.remove('pop');
  void shown.offsetWidth;
  shown.classList.add('pop');
  $('decreaseBtn').disabled = state.count <= CFG.minPlayers;
  $('increaseBtn').disabled = state.count >= CFG.maxPlayers;
  generateLadder();
  buildRail();
  buildChips();
  sizeCanvas();
  updateReadout();
  requestFrame();
}

function setCount(next) {
  const count = clamp(next, CFG.minPlayers, CFG.maxPlayers);
  if (count === state.count) return;
  state.count = count;
  applyCount();
}

/* ── reset ─────────────────────────────────────────────────── */

function resetAll() {
  state.names = [];
  state.prizes = [];
  state.count = 6;
  applyCount();
}

/* ── theme ─────────────────────────────────────────────────── */

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = $('themeToggleBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', String(theme === 'dark'));
    btn.setAttribute('aria-label', theme === 'dark' ? '라이트 모드 전환' : '다크 모드 전환');
    btn.title = btn.getAttribute('aria-label');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#111417' : '#f8f9fa');
  try { localStorage.setItem('ladder-theme', theme); } catch (e) { /* private mode */ }
  requestFrame(); // redraw skeleton with theme-appropriate rail colours
}

/* ── init ──────────────────────────────────────────────────── */

function init() {
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  $('playerCountDisplay').textContent = String(state.count);
  $('decreaseBtn').disabled = state.count <= CFG.minPlayers;
  $('increaseBtn').disabled = state.count >= CFG.maxPlayers;
  $('decreaseBtn').addEventListener('click', () => setCount(state.count - 1));
  $('increaseBtn').addEventListener('click', () => setCount(state.count + 1));
  $('shuffleBtn').addEventListener('click', () => {
    clearSelection();
    generateLadder();
    buildChips();
    updateReadout();
    requestFrame();
  });
  $('startBtn').addEventListener('click', runAll);
  $('resetBtn').addEventListener('click', () => openModal($('confirmModal')));
  $('cancelResetBtn').addEventListener('click', () => closeModal($('confirmModal')));
  $('confirmResetBtn').addEventListener('click', () => { closeModal($('confirmModal')); resetAll(); });
  $('closeModalBtn').addEventListener('click', () => closeModal($('resultModal')));
  $('readoutClear').addEventListener('click', clearSelection);
  $('themeToggleBtn').addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  document.querySelectorAll('.scrim').forEach((scrim) => {
    scrim.addEventListener('click', (e) => { if (e.target === scrim) closeModal(scrim); });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const open = document.querySelector('.scrim.show');
      if (open) closeModal(open);
      else if (state.selection) clearSelection();
    }
    if (e.key === 'Enter' && !(e.target.closest && e.target.closest('input, button, [role="button"]')) && !document.querySelector('.scrim.show')) runAll();
  });

  const wrap = canvas.parentElement;
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => { sizeCanvas(); requestFrame(); }).observe(wrap);
  } else {
    window.addEventListener('resize', () => { sizeCanvas(); requestFrame(); });
  }

  generateLadder();
  buildRail();
  buildChips();
  sizeCanvas();
  updateReadout();
  requestFrame();
}

document.addEventListener('DOMContentLoaded', init);
