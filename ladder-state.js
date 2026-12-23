const state = {
  count: CFG.tuning.initialCount,
  names: [],
  prizes: [],
  bridges: [],
  selection: null,          // { kind: 'player' | 'prize', index }
  hover: null,              // { kind, index }
  revealed: new Map(),      // playerIndex -> prizeIndex (owner of that slot)
  running: false,
  pending: false,           // a single trace is still walking
};

/* ── shared mutable state (single source of truth) ─────────── */

const canvas = $('ladderCanvas');
const ctx = canvas.getContext('2d');

let topChips = [], bottomChips = [];
let nameInputs = [], prizeInputs = [];
let geom = null;
let anim = null;            // { kind:'one'|'all', t0, dur, stagger }
let bridgeBornAt = 0;
let raf = null;
