/* ══════════════════════════════════════════════════════════════
   ladder-config.js — constants & pure helpers (no DOM, no state)
   Depends on: nothing. Dependents: every other module.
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
  // All tuned numbers live here — no magic numbers in logic/render code.
  tuning: {
    bridgeProbability: 0.44,
    introMs: 900,
    introDurMs: 300,
    introStaggerMs: 7,
    oneDurMs: 900,
    allDurMs: 1150,
    allStaggerMs: 110,
    padXMin: 24,
    padXMax: 48,
    padXRatio: 0.035,
    padY: 24,
    canvasHeightReserve: 48,
    fitsGapPx: 88,
    chipMaxWidth: 180,
    chipMinWidth: 46,
    chipCompactMaxWidth: 190,
    expandMinPx: 72,
    expandMaxPx: 190,
    expandInsetPx: 6,
    maxInputLength: 18,
    pairDelayMs: 35,
    pairDelayCapMs: 400,
    resultDelayMs: 45,
    resultDelayCapMs: 600,
    traceStrokeWidth: 3.5,
    railStrokeWidth: 2,
    railHotWidth: 2.6,
    rungStrokeWidth: 2.2,
    revealedAlpha: 0.14,
    insetShrink: 0.35,
    dprCap: 2.5,
    hueStep: 137.508,
    pastelSaturation: 52,
    pastelLightUi: 68,
    pastelLightTrace: 58,
    initialCount: 6,
  },
};

/* ── colour ───────────────────────────────────────────────────
   Pastel tones: same hue wheel (golden angle, so neighbours differ),
   soft saturation — light pastel for dots/UI, a deeper pastel for
   canvas traces and text so each player is still distinguishable. */

const pastel = (i, lightness) =>
  `hsl(${((i * CFG.tuning.hueStep) % 360).toFixed(2)} ${CFG.tuning.pastelSaturation}% ${lightness}%)`;
const colorFor = (i) => pastel(i, CFG.tuning.pastelLightUi);
const traceColorFor = (i) => pastel(i, CFG.tuning.pastelLightTrace);

const isDark = () => document.documentElement.dataset.theme === 'dark';
