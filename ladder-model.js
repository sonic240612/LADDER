/* ── model: pure ladder logic (depends only on config + state) ── */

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
      if (Math.random() < CFG.tuning.bridgeProbability) {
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
