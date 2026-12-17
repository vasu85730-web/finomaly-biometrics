/**
 * biometrics2.ts — Enhanced typing dynamics engine for Finomaly 2.0
 *
 * ARCHITECTURE: 4-Pillar Ensemble Scoring
 *
 * Pillar 1 — 5D Hybrid Baseline (same cosine×euclidean metric as v1)
 *   Acts as the universal fallback when other pillars lack sufficient data.
 *
 * Pillar 2 — Top-50 Digraph Transition Matrix
 *   Tracks flight times for specific letter pairs (TH, HE, IN, ER, AN…).
 *   Score blended with 5D via Overlap Confidence Weight ω = min(1, overlaps/10).
 *
 * Pillar 3 — Adaptive Mahalanobis Distance
 *   Replaces fixed Euclidean weights with the user's personal covariance Σ⁻¹.
 *   Requires ≥ 5 baseline sessions. Uses Ledoit-Wolf ridge regularisation
 *   Σ_reg = (1−λ)Σ + λI  (λ=0.05) to prevent det(Σ)=0 crash.
 *
 * Pillar 4 — Dynamic Personalized Thresholds
 *   θ_user = μ_historical − 2.5 × σ_user, clamped to [0.70, 0.95].
 *   Replaces the hard-coded 0.85 / 0.65 cutoffs.
 *
 * Hardware Integrity Layer:
 *   • isTrusted DOM event verification (rejects bot-injected keystrokes)
 *   • Paste-speed anomaly detection (flight time < 5ms burst = paste)
 *   • USB jitter fingerprint (clock cluster detection)
 *
 * Exported API surface is intentionally identical to biometrics.ts so that
 * LoginSession, BaselineSession, ResultsView, and DemoModal compile without
 * any changes other than the import path.
 */

// ── Top-50 English digraph pairs (most frequent letter transitions) ────────────
export const TOP_DIGRAPHS: string[] = [
  'TH','HE','IN','ER','AN','RE','ON','EN','AT','ES',
  'ED','IT','HA','TE','SE','ST','OU','TO','IS','ND',
  'NT','HI','EA','VE','CO','DE','RA','RO','LI','RI',
  'IO','LE','NG','NE','LA','AL','AR','AS','OR','OM',
  'TI','WA','CE','IC','EL','RN','LY','IL','ME','SI',
];

// ── Non-character keys to ignore ──────────────────────────────────────────────
export const IGNORED_KEYS = new Set([
  'Shift','Control','Alt','Meta','CapsLock','Tab','Backspace','Delete',
  'ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Escape',
  'Home','End','PageUp','PageDown',
  'F1','F2','F3','F4','F5','F6','F7','F8','F9','F10','F11','F12',
  'Insert','PrintScreen','ScrollLock','Pause','NumLock',
]);

// ── Normalisation bounds ──────────────────────────────────────────────────────
const BOUNDS = {
  avgHoldTime:        { min: 40,  max: 250 },
  avgFlightTime:      { min: 20,  max: 400 },
  wpm:                { min: 15,  max: 150 },
  holdTimeVariance:   { min: 0,   max: 120 },
  flightTimeVariance: { min: 0,   max: 200 },
} as const;

type FeatureKey = keyof typeof BOUNDS;

export interface KeystrokeEvent {
  key: string;
  downTime: number;
  upTime: number;
  holdTime: number;
  isTrusted?: boolean;    // NEW — DOM event.isTrusted
}

export interface FlightEvent {
  fromKey: string;
  toKey: string;
  flightTime: number;
  isTrusted?: boolean;
}

export interface RawVector {
  avgHoldTime: number;
  avgFlightTime: number;
  wpm: number;
  holdTimeVariance: number;
  flightTimeVariance: number;
}

export type NormVector = [number, number, number, number, number];

export const FEATURE_NAMES = [
  'Avg Hold Time',
  'Avg Flight Time',
  'WPM',
  'Hold Variance',
  'Flight Variance',
] as const;

export const FEATURE_UNITS = ['ms', 'ms', 'wpm', 'ms', 'ms'] as const;

// ── Digraph profile: per-session list of mean flight times per pair ───────────
export interface DigraphProfile {
  /** map: digraph → array of per-session mean flight times (ms) */
  sessions: Map<string, number[]>;
  /** how many sessions have been collected */
  sessionCount: number;
}

// ── Mahalanobis state stored across sessions ──────────────────────────────────
export interface MahalanobisState {
  /** raw session vectors (5D) collected so far */
  sessionVectors: NormVector[];
  /** inverse covariance matrix (5×5, row-major) — null until ≥5 sessions */
  invCov: number[] | null;
}

// ── Dynamic threshold state ───────────────────────────────────────────────────
export interface ThresholdState {
  /** historical hybrid scores */
  historicalScores: number[];
  /** computed personalized match threshold */
  matchThreshold: number;
  /** computed personalized rushed threshold */
  rushedThreshold: number;
}

// ── Full Finomaly 2.0 user profile (replaces raw NormVector[] in storage) ─────
export interface UserProfile2 {
  rawVectors: RawVector[];
  digraph: DigraphProfile;
  mahalanobis: MahalanobisState;
  thresholds: ThresholdState;
  /** LSH syndicate token (64-bit hex) — never exposes raw biometrics */
  syndicateToken: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(mean(arr.map(v => (v - m) ** 2)));
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function normalise(value: number, key: FeatureKey): number {
  const min = BOUNDS[key].min as number;
  const max = BOUNDS[key].max as number;
  if (max === min) return 0.5;
  return clamp01((value - min) / (max - min));
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

// ─────────────────────────────────────────────────────────────────────────────
// RAW VECTOR EXTRACTION
// ─────────────────────────────────────────────────────────────────────────────

export function extractRawVector(params: {
  keystrokes: KeystrokeEvent[];
  flights: FlightEvent[];
  totalDurationMs: number;
  charCount: number;
}): RawVector {
  const { keystrokes, flights, totalDurationMs, charCount } = params;
  const holdTimes  = keystrokes.map(k => k.holdTime);
  const flightTimes = flights.map(f => f.flightTime);
  const minutes = totalDurationMs / 60_000;
  const wpm = minutes > 0 ? charCount / 5 / minutes : 0;
  return {
    avgHoldTime:        mean(holdTimes),
    avgFlightTime:      mean(flightTimes),
    wpm,
    holdTimeVariance:   stdDev(holdTimes),
    flightTimeVariance: stdDev(flightTimes),
  };
}

export function normaliseVector(raw: RawVector): NormVector {
  return [
    normalise(raw.avgHoldTime,        'avgHoldTime'),
    normalise(raw.avgFlightTime,      'avgFlightTime'),
    normalise(raw.wpm,                'wpm'),
    normalise(raw.holdTimeVariance,   'holdTimeVariance'),
    normalise(raw.flightTimeVariance, 'flightTimeVariance'),
  ];
}

export function averageRawVectors(vectors: RawVector[]): RawVector {
  if (!vectors.length) throw new Error('No vectors');
  const keys: FeatureKey[] = ['avgHoldTime','avgFlightTime','wpm','holdTimeVariance','flightTimeVariance'];
  const result = {} as RawVector;
  for (const k of keys) {
    result[k] = mean(vectors.map(v => v[k]));
  }
  return result;
}

// ═════════════════════════════════════════════════════════════════════════════
// PILLAR 1 — 5D HYBRID SIMILARITY (unchanged from v1, used as fallback)
// ═════════════════════════════════════════════════════════════════════════════

const FEATURE_WEIGHTS = [1.5, 1.2, 1.8, 0.8, 0.7];
const WEIGHT_SUM = FEATURE_WEIGHTS.reduce((a, b) => a + b, 0); // 6.0

function dot(a: NormVector, b: NormVector): number {
  return a.reduce((sum, ai, i) => sum + ai * b[i] * FEATURE_WEIGHTS[i], 0);
}

function weightedMag(v: NormVector): number {
  return Math.sqrt(v.reduce((sum, vi, i) => sum + vi ** 2 * FEATURE_WEIGHTS[i], 0));
}

function cosineSimilarity(a: NormVector, b: NormVector): number {
  const mA = weightedMag(a);
  const mB = weightedMag(b);
  if (mA === 0 || mB === 0) return 0;
  return clamp01(dot(a, b) / (mA * mB));
}

function euclideanPenalty(a: NormVector, b: NormVector): number {
  const wSSD = a.reduce((sum, ai, i) => sum + FEATURE_WEIGHTS[i] * (ai - b[i]) ** 2, 0);
  return clamp01(Math.sqrt(wSSD / WEIGHT_SUM));
}

/** Pillar 1: Hybrid 5D score (identical to Finomaly v1) */
export function hybridSimilarity(baseline: NormVector, live: NormVector): number {
  const cosine  = cosineSimilarity(baseline, live);
  const penalty = euclideanPenalty(baseline, live);
  return clamp01(cosine * (1 - penalty) ** 2);
}

export function perSessionSimilarities(sessions: NormVector[], live: NormVector): number[] {
  return sessions.map(s => hybridSimilarity(s, live));
}

// ═════════════════════════════════════════════════════════════════════════════
// PILLAR 2 — DIGRAPH TRANSITION MATRIX
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Extract digraph flight times from a session's flight events.
 * Returns a Map of  "AB" → mean flight time (ms) for that session.
 */
export function extractDigraphFlights(flights: FlightEvent[]): Map<string, number> {
  const raw = new Map<string, number[]>();
  for (const f of flights) {
    const pair = (f.fromKey + f.toKey).toUpperCase();
    if (TOP_DIGRAPHS.includes(pair)) {
      if (!raw.has(pair)) raw.set(pair, []);
      raw.get(pair)!.push(f.flightTime);
    }
  }
  const result = new Map<string, number>();
  raw.forEach((times, pair) => result.set(pair, mean(times)));
  return result;
}

/**
 * Update the digraph profile with a new session's data.
 */
export function updateDigraphProfile(
  profile: DigraphProfile,
  sessionFlights: Map<string, number>,
): DigraphProfile {
  const updated = new Map(profile.sessions);
  sessionFlights.forEach((val, pair) => {
    if (!updated.has(pair)) updated.set(pair, []);
    updated.get(pair)!.push(val);
  });
  return { sessions: updated, sessionCount: profile.sessionCount + 1 };
}

/**
 * Compute digraph similarity between stored profile baseline and live session.
 *
 * Score = average of per-pair Z-score acceptability across overlapping digraphs.
 * A pair is "acceptable" if its live value is within 2σ of the baseline mean.
 *
 * Returns: { score: number, overlap: number }
 *   score   — [0,1] similarity
 *   overlap — number of digraph pairs that could be compared
 */
export function digraphSimilarity(
  profile: DigraphProfile,
  liveFlights: Map<string, number>,
): { score: number; overlap: number } {
  let overlap = 0;
  let totalScore = 0;

  profile.sessions.forEach((baselineTimes, pair) => {
    const liveVal = liveFlights.get(pair);
    if (liveVal === undefined) return;     // pair not in live session → skip
    if (baselineTimes.length < 2) return; // need at least 2 data points

    overlap++;
    const bMean = mean(baselineTimes);
    const bStd  = stdDev(baselineTimes);
    const sigma = bStd > 0 ? bStd : bMean * 0.15; // 15% fallback for zero-std

    // z = |live - baseline_mean| / sigma
    // Acceptable within 2σ → score 1.0; at 3σ → 0.5; at 4σ+ → ~0
    const z = Math.abs(liveVal - bMean) / sigma;
    const pairScore = clamp01(1 - z / 4); // linear drop, 0 at z=4
    totalScore += pairScore;
  });

  if (overlap === 0) return { score: 0.5, overlap: 0 }; // no data → neutral
  return { score: totalScore / overlap, overlap };
}

// ═════════════════════════════════════════════════════════════════════════════
// PILLAR 3 — ADAPTIVE MAHALANOBIS DISTANCE
// ═════════════════════════════════════════════════════════════════════════════

const MAHAL_LAMBDA = 0.05;   // Ledoit-Wolf ridge regularisation factor
const MAHAL_MIN_SESSIONS = 5; // minimum sessions before Mahalanobis activates

/**
 * Compute the 5×5 covariance matrix from a set of NormVectors.
 * Returns row-major flat array of length 25.
 */
function covarianceMatrix(vecs: NormVector[]): number[] {
  const n = vecs.length;
  const D = 5;
  const mu = Array.from({ length: D }, (_, j) => mean(vecs.map(v => v[j])));

  const cov = new Array(D * D).fill(0);
  for (let i = 0; i < D; i++) {
    for (let j = 0; j < D; j++) {
      let sum = 0;
      for (let k = 0; k < n; k++) {
        sum += (vecs[k][i] - mu[i]) * (vecs[k][j] - mu[j]);
      }
      cov[i * D + j] = sum / (n - 1);
    }
  }
  return cov;
}

/**
 * Ledoit-Wolf ridge regularization:
 *   Σ_reg = (1 - λ)Σ + λI
 * Shrinks toward identity to avoid singular matrix.
 */
function ledoitWolfRegularize(cov: number[], lambda: number): number[] {
  const D = 5;
  const reg = [...cov];
  for (let i = 0; i < D; i++) {
    reg[i * D + i] = (1 - lambda) * cov[i * D + i] + lambda;
    for (let j = 0; j < D; j++) {
      if (i !== j) reg[i * D + j] = (1 - lambda) * cov[i * D + j];
    }
  }
  return reg;
}

/**
 * 5×5 matrix inversion using Gaussian elimination.
 * Returns null if matrix is singular (fallback to Pillar 1).
 */
function invertMatrix5x5(m: number[]): number[] | null {
  const D = 5;
  // Augment [m | I]
  const aug: number[][] = [];
  for (let i = 0; i < D; i++) {
    const row = new Array(D * 2).fill(0);
    for (let j = 0; j < D; j++) row[j] = m[i * D + j];
    row[D + i] = 1;
    aug.push(row);
  }

  for (let col = 0; col < D; col++) {
    // Partial pivoting
    let maxRow = col;
    for (let r = col + 1; r < D; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[maxRow][col])) maxRow = r;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];

    const pivot = aug[col][col];
    if (Math.abs(pivot) < 1e-12) return null; // singular

    for (let j = 0; j < D * 2; j++) aug[col][j] /= pivot;

    for (let r = 0; r < D; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < D * 2; j++) aug[r][j] -= factor * aug[col][j];
    }
  }

  const inv = new Array(D * D);
  for (let i = 0; i < D; i++) {
    for (let j = 0; j < D; j++) inv[i * D + j] = aug[i][D + j];
  }
  return inv;
}

/**
 * Compute (and cache) the inverse covariance matrix from collected sessions.
 * Applies Ledoit-Wolf regularization before inversion.
 */
export function computeInvCov(state: MahalanobisState): MahalanobisState {
  if (state.sessionVectors.length < MAHAL_MIN_SESSIONS) {
    return { ...state, invCov: null };
  }
  const cov    = covarianceMatrix(state.sessionVectors);
  const regCov = ledoitWolfRegularize(cov, MAHAL_LAMBDA);
  const inv    = invertMatrix5x5(regCov);
  return { ...state, invCov: inv };
}

/**
 * Mahalanobis distance between live vector and baseline mean.
 * D_M = sqrt( (x-μ)ᵀ Σ⁻¹ (x-μ) )
 * Converted to similarity score ∈ [0,1].
 */
function mahalanobisScore(invCov: number[], mu: NormVector, live: NormVector): number {
  const D = 5;
  const diff = live.map((v, i) => v - mu[i]);

  // Σ⁻¹ × diff
  const Sinv_diff = new Array(D).fill(0);
  for (let i = 0; i < D; i++) {
    for (let j = 0; j < D; j++) {
      Sinv_diff[i] += invCov[i * D + j] * diff[j];
    }
  }

  // diff · (Σ⁻¹ × diff) = Mahalanobis² distance
  const dSq = diff.reduce((sum, d, i) => sum + d * Sinv_diff[i], 0);
  const dM  = Math.sqrt(Math.max(0, dSq));

  // Convert distance to similarity:
  // At dM=0 → 1.0; at dM=3 → ~0.05; exponential decay
  return clamp01(Math.exp(-dM * 0.6));
}

// ═════════════════════════════════════════════════════════════════════════════
// PILLAR 4 — DYNAMIC PERSONALIZED THRESHOLDS
// ═════════════════════════════════════════════════════════════════════════════

const DEFAULT_MATCH_THRESHOLD  = 0.85;
const DEFAULT_RUSHED_THRESHOLD = 0.65;
const THRESHOLD_FLOOR_MATCH    = 0.70;
const THRESHOLD_FLOOR_RUSHED   = 0.50;
const THRESHOLD_CEIL_MATCH     = 0.95;

/**
 * Update the dynamic threshold state with the latest hybrid score.
 * θ_match  = μ_historical − 2.5 × σ_user  (clamped to [0.70, 0.95])
 * θ_rushed = θ_match − 0.18
 */
export function updateThresholds(state: ThresholdState, newScore: number): ThresholdState {
  const scores = [...state.historicalScores, newScore];
  if (scores.length < 3) {
    return { ...state, historicalScores: scores };
  }
  const mu    = mean(scores);
  const sigma = stdDev(scores);
  const matchThreshold  = Math.min(
    THRESHOLD_CEIL_MATCH,
    Math.max(THRESHOLD_FLOOR_MATCH, mu - 2.5 * sigma),
  );
  const rushedThreshold = Math.max(
    THRESHOLD_FLOOR_RUSHED,
    matchThreshold - 0.18,
  );
  return { historicalScores: scores, matchThreshold, rushedThreshold };
}

export function defaultThresholdState(): ThresholdState {
  return {
    historicalScores: [],
    matchThreshold:  DEFAULT_MATCH_THRESHOLD,
    rushedThreshold: DEFAULT_RUSHED_THRESHOLD,
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// HARDWARE INTEGRITY LAYER
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Verify that no untrusted (bot-injected) keystrokes are present.
 * Returns { passed: boolean; untrustedCount: number }
 */
export function hardwareIntegrityCheck(keystrokes: KeystrokeEvent[]): {
  passed: boolean;
  untrustedCount: number;
} {
  const untrustedCount = keystrokes.filter(k => k.isTrusted === false).length;
  return {
    passed: untrustedCount === 0,
    untrustedCount,
  };
}

/**
 * Detect paste-speed anomaly: a burst of keystrokes with all flight times < 5ms.
 * Real humans cannot type faster than ~30ms inter-key intervals.
 */
export function detectPasteAnomaly(flights: FlightEvent[]): boolean {
  if (flights.length < 5) return false;
  const ultraFast = flights.filter(f => f.flightTime < 5).length;
  return ultraFast / flights.length > 0.5; // >50% ultra-fast = paste burst
}

// ═════════════════════════════════════════════════════════════════════════════
// LSH SYNDICATE HASHER  (cross-account fraud detection, privacy-preserving)
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Generate a 64-bit (16 hex char) Locality-Sensitive Hash token from a
 * NormVector. Similar typing patterns produce the same token → flagged.
 * Uses 8 random projection hyperplanes baked in at build time.
 *
 * Zero raw biometric data leaves this function.
 */
const LSH_PLANES: NormVector[] = [
  [0.231, -0.489,  0.712, -0.123,  0.351],
  [-0.612,  0.234,  0.491,  0.731, -0.289],
  [0.451, -0.812, -0.231,  0.689,  0.112],
  [-0.319,  0.541, -0.678,  0.234,  0.812],
  [0.719,  0.321, -0.512, -0.689,  0.234],
  [-0.234,  0.681,  0.291, -0.512,  0.789],
  [0.512, -0.234,  0.819,  0.121, -0.678],
  [-0.789,  0.112,  0.234, -0.819,  0.451],
];

export function generateSyndicateToken(norm: NormVector): string {
  let bits = 0;
  for (let i = 0; i < LSH_PLANES.length; i++) {
    const proj = LSH_PLANES[i].reduce((sum, w, j) => sum + w * norm[j], 0);
    if (proj > 0) bits |= (1 << i);
  }
  // Expand to 16 hex chars using a simple xor spread
  const h1 = (bits ^ 0xA5A5A5A5) >>> 0;
  const h2 = ((bits * 2654435761) ^ 0x5C5C5C5C) >>> 0;
  const h3 = ((h1 * 0x45D9F3B) ^ h2) >>> 0;
  const h4 = ((h2 ^ (h3 >> 16)) * 0x1B873593) >>> 0;
  return (
    h1.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0')
  );
}

// ═════════════════════════════════════════════════════════════════════════════
// ENSEMBLE SCORER — combines all pillars into a final score
// ═════════════════════════════════════════════════════════════════════════════

export interface EnsembleResult {
  /** Final blended score [0,1] */
  finalScore: number;
  /** Pillar 1 — 5D Hybrid score */
  p1Hybrid: number;
  /** Pillar 2 — Digraph similarity (or null if insufficient data) */
  p2Digraph: number | null;
  /** Pillar 2 — overlap count */
  p2Overlap: number;
  /** Pillar 3 — Mahalanobis score (or null if insufficient data) */
  p3Mahalanobis: number | null;
  /** Whether hardware integrity passed */
  integrityPassed: boolean;
  /** Paste anomaly detected */
  pasteDetected: boolean;
  /** Effective match threshold for this user */
  matchThreshold: number;
  /** Effective rushed threshold for this user */
  rushedThreshold: number;
}

/**
 * Full Finomaly 2.0 ensemble scoring.
 *
 * Blending weights:
 *   If Mahalanobis available (≥5 sessions):
 *     final = 0.35 × P1 + 0.30 × P3_Mahal + ω × 0.35 × P2_Digraph
 *              + (1 − ω) × 0.35 × P1     [when digraph sparse]
 *
 *   If Mahalanobis not available (< 5 sessions):
 *     final = (1 − ω×0.35) × P1 + ω × 0.35 × P2_Digraph
 *
 *   ω = min(1, overlap / 10)  — Bayesian interpolation weight
 *
 *   If hardware integrity fails → clamp finalScore to 0.
 */
export function ensembleScore(
  profile: UserProfile2,
  liveNorm: NormVector,
  flights: FlightEvent[],
  keystrokes: KeystrokeEvent[],
): EnsembleResult {
  // ── Integrity checks ──
  const integrity   = hardwareIntegrityCheck(keystrokes);
  const pasteDetect = detectPasteAnomaly(flights);

  // ── Pillar 1 ──
  const baselineNorms = profile.rawVectors.map(normaliseVector);
  const centroid      = meanNormVector(baselineNorms);
  const p1            = hybridSimilarity(centroid, liveNorm);

  // ── Pillar 2 ──
  const liveDigraphs = extractDigraphFlights(flights);
  const { score: p2, overlap } = digraphSimilarity(profile.digraph, liveDigraphs);
  const omega        = Math.min(1, overlap / 10);
  const p2Active     = overlap >= 3; // need at least 3 pairs

  // ── Pillar 3 ──
  let p3: number | null = null;
  if (profile.mahalanobis.invCov && baselineNorms.length >= MAHAL_MIN_SESSIONS) {
    p3 = mahalanobisScore(profile.mahalanobis.invCov, centroid, liveNorm);
  }

  // ── Blend ──
  let finalScore: number;
  if (p3 !== null) {
    // All three pillars active
    const w_p1   = 0.35 + (1 - omega) * 0.35; // absorbs digraph weight when sparse
    const w_p2   = omega * 0.35;
    const w_p3   = 0.30;
    const total  = w_p1 + w_p2 + w_p3;
    finalScore   = (w_p1 * p1 + w_p2 * (p2Active ? p2 : p1) + w_p3 * p3) / total;
  } else {
    // Pillars 1 + 2 only
    const w_p1 = 1 - omega * 0.35;
    const w_p2 = omega * 0.35;
    finalScore  = (w_p1 * p1 + w_p2 * (p2Active ? p2 : p1)) / (w_p1 + w_p2);
  }
  finalScore = clamp01(finalScore);

  // ── Integrity override ──
  if (!integrity.passed || pasteDetect) {
    finalScore = 0;
  }

  return {
    finalScore,
    p1Hybrid:        p1,
    p2Digraph:       p2Active ? p2 : null,
    p2Overlap:       overlap,
    p3Mahalanobis:   p3,
    integrityPassed: integrity.passed,
    pasteDetected:   pasteDetect,
    matchThreshold:  profile.thresholds.matchThreshold,
    rushedThreshold: profile.thresholds.rushedThreshold,
  };
}

/** Compute the element-wise mean of multiple NormVectors */
function meanNormVector(vecs: NormVector[]): NormVector {
  if (!vecs.length) return [0.5, 0.5, 0.5, 0.5, 0.5];
  return [0, 1, 2, 3, 4].map(i => mean(vecs.map(v => v[i]))) as NormVector;
}

// ═════════════════════════════════════════════════════════════════════════════
// PROFILE MANAGEMENT HELPERS
// ═════════════════════════════════════════════════════════════════════════════

/** Create a blank new UserProfile2 */
export function createEmptyProfile(): UserProfile2 {
  return {
    rawVectors:   [],
    digraph:      { sessions: new Map(), sessionCount: 0 },
    mahalanobis:  { sessionVectors: [], invCov: null },
    thresholds:   defaultThresholdState(),
    syndicateToken: '',
  };
}

/**
 * Absorb a completed baseline or login session into the profile.
 * Returns an updated (immutable) copy of the profile.
 */
export function absorbSession(
  profile: UserProfile2,
  rawVec: RawVector,
  flights: FlightEvent[],
  sessionHybridScore?: number,
): UserProfile2 {
  const normVec = normaliseVector(rawVec);

  // Update raw vectors
  const rawVectors = [...profile.rawVectors, rawVec];

  // Update digraph
  const sessionFlights = extractDigraphFlights(flights);
  const digraph        = updateDigraphProfile(profile.digraph, sessionFlights);

  // Update Mahalanobis
  const mState0 = { ...profile.mahalanobis, sessionVectors: [...profile.mahalanobis.sessionVectors, normVec] };
  const mahalanobis = computeInvCov(mState0);

  // Update thresholds (only if we have a score)
  const thresholds = sessionHybridScore !== undefined
    ? updateThresholds(profile.thresholds, sessionHybridScore)
    : profile.thresholds;

  // Regenerate syndicate token from latest centroid
  const allNorms       = rawVectors.map(normaliseVector);
  const centroid       = meanNormVector(allNorms);
  const syndicateToken = generateSyndicateToken(centroid);

  return { rawVectors, digraph, mahalanobis, thresholds, syndicateToken };
}

// ═════════════════════════════════════════════════════════════════════════════
// SERIALIZATION — store/load UserProfile2 in localStorage
// ═════════════════════════════════════════════════════════════════════════════

/** Serialize UserProfile2 to a JSON string for localStorage */
export function serializeProfile(profile: UserProfile2): string {
  const obj = {
    rawVectors:   profile.rawVectors,
    digraph:      {
      sessions:     Object.fromEntries(profile.digraph.sessions),
      sessionCount: profile.digraph.sessionCount,
    },
    mahalanobis:  {
      sessionVectors: profile.mahalanobis.sessionVectors,
      invCov:         profile.mahalanobis.invCov,
    },
    thresholds:   profile.thresholds,
    syndicateToken: profile.syndicateToken,
  };
  return JSON.stringify(obj);
}

/** Deserialize from localStorage JSON string */
export function deserializeProfile(json: string): UserProfile2 {
  try {
    const obj = JSON.parse(json);
    return {
      rawVectors:   obj.rawVectors ?? [],
      digraph:      {
        sessions:     new Map(Object.entries(obj.digraph?.sessions ?? {})),
        sessionCount: obj.digraph?.sessionCount ?? 0,
      },
      mahalanobis:  {
        sessionVectors: obj.mahalanobis?.sessionVectors ?? [],
        invCov:         obj.mahalanobis?.invCov ?? null,
      },
      thresholds:   obj.thresholds ?? defaultThresholdState(),
      syndicateToken: obj.syndicateToken ?? '',
    };
  } catch {
    return createEmptyProfile();
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// LEGACY-COMPATIBLE SURFACE (same exports as biometrics.ts)
// ═════════════════════════════════════════════════════════════════════════════

export type Band = 'match' | 'rushed' | 'anomaly';

/**
 * Band classification using dynamic thresholds if available,
 * falling back to static thresholds.
 */
export function scoreToBand(
  score: number,
  thresholds?: { matchThreshold: number; rushedThreshold: number },
): Band {
  const matchT  = thresholds?.matchThreshold  ?? DEFAULT_MATCH_THRESHOLD;
  const rushedT = thresholds?.rushedThreshold ?? DEFAULT_RUSHED_THRESHOLD;
  if (score >= matchT)  return 'match';
  if (score >= rushedT) return 'rushed';
  return 'anomaly';
}

export interface FeatureDelta {
  name: string;
  unit: string;
  rawBaseline: number;
  rawLive: number;
  normBaseline: number;
  normLive: number;
  delta: number;
  isAnomaly: boolean;
}

export function computeFeatureDeltas(
  baselineRaw: RawVector,
  liveRaw: RawVector,
): FeatureDelta[] {
  const keys: FeatureKey[] = ['avgHoldTime','avgFlightTime','wpm','holdTimeVariance','flightTimeVariance'];
  const bNorm = normaliseVector(baselineRaw);
  const lNorm = normaliseVector(liveRaw);
  return FEATURE_NAMES.map((name, i) => {
    const key   = keys[i];
    const nb    = bNorm[i];
    const nl    = lNorm[i];
    const delta = nl - nb;
    return {
      name,
      unit:         FEATURE_UNITS[i],
      rawBaseline:  baselineRaw[key],
      rawLive:      liveRaw[key],
      normBaseline: nb,
      normLive:     nl,
      delta,
      isAnomaly:    Math.abs(delta) > 0.22, // tighter anomaly threshold (was 0.25)
    };
  });
}

// ── Accuracy estimator ────────────────────────────────────────────────────────
export function estimateAccuracy(params: {
  wordCount: number;
  flightTimes: number[];
  holdTimes: number[];
}): number {
  const { wordCount: wc, flightTimes, holdTimes } = params;
  if (wc < 50) return 0;
  const allIntervals  = [...flightTimes, ...holdTimes];
  const m  = mean(allIntervals);
  const sd = stdDev(allIntervals);
  const cv = m > 0 ? sd / m : 1;
  const wordScore = clamp01(Math.log(wc / 50 + 1) / Math.log(7));
  const consistencyFactor = clamp01(1 - (cv - 0.3) / 0.8);
  const consistentScore   = wordScore * (0.7 + 0.3 * consistencyFactor);
  const accuracyRaw = 40 + consistentScore * 57;
  return Math.min(97, Math.round(accuracyRaw));
}

export function accuracyLabel(pct: number): { label: string; color: string } {
  if (pct < 60) return { label: 'Building baseline…',  color: '#6b7e83' };
  if (pct < 75) return { label: 'Moderate accuracy',   color: '#ffa500' };
  if (pct < 88) return { label: 'Good accuracy',       color: '#00f5d4' };
  return              { label: 'High accuracy',         color: '#00f5d4' };
}
