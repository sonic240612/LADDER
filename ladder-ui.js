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
    dur: REDUCED ? 1 : CFG.tuning.oneDurMs,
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
  anim = { kind: 'all', t0: performance.now(), dur: REDUCED ? 1 : CFG.tuning.allDurMs, stagger: REDUCED ? 0 : CFG.tuning.allStaggerMs };
  requestFrame();
}

/* ── DOM: rail inputs ──────────────────────────────────────── */

// One text field for both name & prize inputs — same shape, different target.
function makeTextField({ value, placeholder, ariaLabel, tabIndex, onInput }) {
  const field = document.createElement('label');
  field.className = 'field';
  const input = document.createElement('input');
  input.type = 'text';
  input.value = value ?? '';
  input.placeholder = placeholder;
  input.maxLength = CFG.tuning.maxInputLength;
  input.setAttribute('aria-label', ariaLabel);
  input.tabIndex = tabIndex;
  input.addEventListener('input', () => { onInput(input.value); refreshLabels(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runAll(); } });
  field.append(input);
  return { field, input };
}

function buildRail() {
  const box = $('inputPairsContainer');
  box.innerHTML = '';
  nameInputs = [];
  prizeInputs = [];

  for (let i = 0; i < state.count; i++) {
    const row = document.createElement('div');
    row.className = 'pair';
    row.style.animationDelay = `${Math.min(i * CFG.tuning.pairDelayMs, CFG.tuning.pairDelayCapMs)}ms`;

    // Tab order: all names first (1..N), then all prizes (N+1..2N)
    const { field: nameField, input: nameInput } = makeTextField({
      value: state.names[i], placeholder: `참가자 ${i + 1}`,
      ariaLabel: `${i + 1}번 참가자 이름`, tabIndex: i + 1,
      onInput: (v) => { state.names[i] = v; },
    });
    nameField.dataset.pair = i;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.color = colorFor(i);
    nameField.prepend(swatch);

    const { field: prizeField, input: prizeInput } = makeTextField({
      value: state.prizes[i], placeholder: `당첨 ${i + 1}`,
      ariaLabel: `${i + 1}번 결과 항목`, tabIndex: state.count + i + 1,
      onInput: (v) => { state.prizes[i] = v; },
    });

    row.append(nameField, prizeField);
    box.appendChild(row);
    nameInputs.push(nameInput);
    prizeInputs.push(prizeInput);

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

// One pressed/revealed sync for both top (player) and bottom (prize) chips.
function syncChip(chip, pressed, revealed, chipColour) {
  chip.setAttribute('aria-pressed', String(pressed));
  chip.classList.toggle('revealed', revealed);
  if (chipColour !== undefined) chip.style.setProperty('--chip', chipColour);
}

function syncChips() {
  const sel = state.selection;
  const ownerOf = new Map(); // prizeIndex -> playerIndex
  for (const [p, q] of state.revealed) ownerOf.set(q, p);

  topChips.forEach((chip, i) => {
    syncChip(chip, !!sel && sel.kind === 'player' && sel.index === i, state.revealed.has(i));
    chip.title = state.revealed.has(i)
      ? `${playerName(i)} → ${prizeName(state.revealed.get(i))}`
      : ' 눌러서 결과 확인';
  });
  bottomChips.forEach((chip, j) => {
    const owner = ownerOf.get(j);
    syncChip(chip, !!sel && sel.kind === 'prize' && sel.index === j, owner !== undefined,
      colorFor(owner !== undefined ? owner : j));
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
  if (state.pending) result = '…';
  if (sel.kind === 'player') {
    kindLabel = '참가자';
    name = playerName(sel.index);
    if (!state.pending) result = prizeName(state.revealed.has(sel.index) ? state.revealed.get(sel.index) : traceLogical(sel.index, 'down').endCol);
    hue = traceColorFor(sel.index);
  } else {
    kindLabel = '항목';
    name = prizeName(sel.index);
    // owner of this prize slot; fall back to the slot colour while walking
    const owner = ownerOfSlot(sel.index);
    hue = traceColorFor(owner >= 0 ? owner : sel.index);
    if (!state.pending) result = owner >= 0 ? playerName(owner) : '—';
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
    row.style.animationDelay = `${Math.min(i * CFG.tuning.resultDelayMs, CFG.tuning.resultDelayCapMs)}ms`;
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
  syncCountUI();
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
  state.count = CFG.tuning.initialCount;
  applyCount();
}

function syncCountUI() {
  const shown = $('playerCountDisplay');
  shown.textContent = String(state.count);
  shown.classList.remove('pop');
  void shown.offsetWidth;
  shown.classList.add('pop');
  $('decreaseBtn').disabled = state.count <= CFG.minPlayers;
  $('increaseBtn').disabled = state.count >= CFG.maxPlayers;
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
  syncCountUI();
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
