'use client';

import { useMemo, useState } from 'react';
import { getSimulatedMuleForensics, MuleSessionForensics } from '@/lib/simulatedMuleTransactions';

export interface BiometricVector {
  avgHoldTime: number;
  avgFlightTime: number;
  wpm: number;
  holdTimeVariance: number;
  flightTimeVariance: number;
}

export interface SessionAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionVector: BiometricVector;
  baselineVector?: BiometricVector | null;
  score: number;
  band: 'match' | 'rushed' | 'anomaly';
  isAgentAttack?: boolean;
  sessionId?: string;
  createdAt?: string;
  initialTab?: 'visual' | 'mule' | 'math' | 'telemetry';
  telemetry?: {
    ip?: string;
    city?: string;
    country?: string;
    deviceFingerprint?: string;
    userAgentHash?: string;
    isTrusted?: boolean;
    agentEngine?: string;
  };
}

// ── Fixed normalisation bounds matching biometrics2.ts engine ───────────────
const BOUNDS = [
  { key: 'avgHoldTime',        name: 'Hold Time',       unit: 'ms',   min: 40,  max: 250, weight: 1.5, desc: 'Dwell time key remains depressed' },
  { key: 'avgFlightTime',      name: 'Flight Time',     unit: 'ms',   min: 20,  max: 400, weight: 1.2, desc: 'Transition interval between consecutive keystrokes' },
  { key: 'wpm',                name: 'Typing Velocity', unit: 'wpm',  min: 15,  max: 150, weight: 1.8, desc: 'Overall words typed per minute' },
  { key: 'holdTimeVariance',   name: 'Hold Variance',   unit: 'ms',   min: 0,   max: 120, weight: 0.8, desc: 'Motor variability in press duration' },
  { key: 'flightTimeVariance', name: 'Flight Variance', unit: 'ms',   min: 0,   max: 200, weight: 0.7, desc: 'Rhythmic cognitive pauses between character pairs' },
] as const;

const WEIGHT_SUM = 6.0;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

// ── 5D Spider / Radar Chart Component ─────────────────────────────────────────
function RadarChart5D({
  baseNorm,
  liveNorm,
  band,
}: {
  baseNorm: number[];
  liveNorm: number[];
  band: 'match' | 'rushed' | 'anomaly';
}) {
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 100;
  const numAxes = 5;

  const getPolygonCoords = (values: number[]) => {
    return values.map((val, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
      const r = Math.max(0.08, Math.min(1, val)) * radius;
      const x = cx + r * Math.cos(angle);
      const y = cy + r * Math.sin(angle);
      return { x, y, angle };
    });
  };

  const baseCoords = getPolygonCoords(baseNorm);
  const liveCoords = getPolygonCoords(liveNorm);

  const basePointsStr = baseCoords.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const livePointsStr = liveCoords.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const liveColor = band === 'match' ? '#059669' : band === 'rushed' ? '#B45309' : '#B91C1C';
  const liveFill  = band === 'match' ? 'rgba(5, 150, 105, 0.16)' : band === 'rushed' ? 'rgba(180, 83, 9, 0.16)' : 'rgba(185, 28, 28, 0.18)';

  const webLevels = [0.2, 0.4, 0.6, 0.8, 1.0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: 'visible' }}>
        <defs>
          <radialGradient id="radarAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(29, 78, 216, 0.06)" />
            <stop offset="100%" stopColor="rgba(29, 78, 216, 0)" />
          </radialGradient>
        </defs>

        {/* Ambient center aura */}
        <circle cx={cx} cy={cy} r={radius + 15} fill="url(#radarAura)" />

        {/* Concentric polygon web rings */}
        {webLevels.map((lvl, idx) => {
          const ringCoords = Array.from({ length: numAxes }).map((_, i) => {
            const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
            const r = lvl * radius;
            return `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`;
          }).join(' ');

          return (
            <polygon
              key={idx}
              points={ringCoords}
              fill={idx === webLevels.length - 1 ? '#f8fafc' : 'none'}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray={idx < 4 ? '3,3' : 'none'}
            />
          );
        })}

        {/* Axis Lines from Center to Vertices */}
        {Array.from({ length: numAxes }).map((_, i) => {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
          const x2 = cx + radius * Math.cos(angle);
          const y2 = cy + radius * Math.sin(angle);
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={x2}
              y2={y2}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
          );
        })}

        {/* Axis Labels */}
        {BOUNDS.map((b, i) => {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
          const labelDist = radius + 24;
          const lx = cx + labelDist * Math.cos(angle);
          const ly = cy + labelDist * Math.sin(angle);

          const textAnchor =
            Math.abs(Math.cos(angle)) < 0.25
              ? 'middle'
              : Math.cos(angle) > 0
              ? 'start'
              : 'end';

          return (
            <text
              key={b.key}
              x={lx}
              y={ly}
              textAnchor={textAnchor}
              dominantBaseline="middle"
              fill="#475569"
              fontSize="10.5"
              fontFamily="var(--font-mono), monospace"
              fontWeight="500"
            >
              {b.name}
            </text>
          );
        })}

        {/* Baseline Profile Polygon (Royal Blue Outline) */}
        <polygon
          points={basePointsStr}
          fill="rgba(29, 78, 216, 0.08)"
          stroke="#1D4ED8"
          strokeWidth="1.75"
          strokeDasharray="4,3"
        />

        {/* Baseline Vertex Dots */}
        {baseCoords.map((pt, i) => (
          <circle
            key={`b-${i}`}
            cx={pt.x}
            cy={pt.y}
            r="3.5"
            fill="#1D4ED8"
          />
        ))}

        {/* Live Session Polygon */}
        <polygon
          points={livePointsStr}
          fill={liveFill}
          stroke={liveColor}
          strokeWidth="2.25"
        />

        {/* Live Vertex Dots */}
        {liveCoords.map((pt, i) => (
          <circle
            key={`l-${i}`}
            cx={pt.x}
            cy={pt.y}
            r="4"
            fill={liveColor}
            stroke="#ffffff"
            strokeWidth="1.5"
          />
        ))}
      </svg>

      {/* Legend */}
      <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.8rem', fontSize: '0.75rem', fontFamily: 'var(--font-mono), monospace' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#1D4ED8', border: '1px dashed #1D4ED8' }} />
          <span style={{ color: '#1D4ED8', fontWeight: 500 }}>Enrolled Baseline Profile</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: liveColor }} />
          <span style={{ color: liveColor, fontWeight: 500 }}>Current Session Vectors</span>
        </div>
      </div>
    </div>
  );
}

export default function SessionAnalysisModal({
  isOpen,
  onClose,
  sessionVector,
  baselineVector,
  score,
  band,
  isAgentAttack = false,
  sessionId,
  createdAt,
  initialTab,
  telemetry,
}: SessionAnalysisModalProps) {
  const isMuleDetected = band === 'anomaly' || isAgentAttack;
  const [activeTab, setActiveTab] = useState<'visual' | 'mule' | 'math' | 'telemetry'>(
    initialTab || (isMuleDetected ? 'mule' : 'visual')
  );

  // Fallback default baseline if null
  const effectiveBase: BiometricVector = useMemo(() => {
    if (baselineVector) return baselineVector;
    try {
      const stored = localStorage.getItem('finomaly_baseline_v5') || localStorage.getItem('finomaly_baseline_v4');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
          const sessions = parsed.sessions as BiometricVector[];
          return {
            avgHoldTime: sessions.reduce((s, x) => s + x.avgHoldTime, 0) / sessions.length,
            avgFlightTime: sessions.reduce((s, x) => s + x.avgFlightTime, 0) / sessions.length,
            wpm: sessions.reduce((s, x) => s + x.wpm, 0) / sessions.length,
            holdTimeVariance: sessions.reduce((s, x) => s + x.holdTimeVariance, 0) / sessions.length,
            flightTimeVariance: sessions.reduce((s, x) => s + x.flightTimeVariance, 0) / sessions.length,
          };
        }
      }
    } catch {}
    // Standard baseline fallback
    return {
      avgHoldTime: 110,
      avgFlightTime: 145,
      wpm: 52,
      holdTimeVariance: 24,
      flightTimeVariance: 38,
    };
  }, [baselineVector]);

  // Simulated Mule Forensics
  const muleForensics: MuleSessionForensics = useMemo(() => {
    return getSimulatedMuleForensics(sessionId || 'sess_demo', createdAt);
  }, [sessionId, createdAt]);

  // ── Exact Deterministic Calculations ─────────────────────────────────────────
  const calculations = useMemo(() => {
    const baseNorm = BOUNDS.map(b => {
      const val = effectiveBase[b.key as keyof BiometricVector] ?? 0;
      return clamp01((val - b.min) / (b.max - b.min));
    });

    const liveNorm = BOUNDS.map(b => {
      const val = sessionVector[b.key as keyof BiometricVector] ?? 0;
      return clamp01((val - b.min) / (b.max - b.min));
    });

    let weightedDot = 0;
    let baseWeightedMagSq = 0;
    let liveWeightedMagSq = 0;

    BOUNDS.forEach((b, i) => {
      weightedDot += b.weight * baseNorm[i] * liveNorm[i];
      baseWeightedMagSq += b.weight * baseNorm[i] ** 2;
      liveWeightedMagSq += b.weight * liveNorm[i] ** 2;
    });

    const baseMag = Math.sqrt(baseWeightedMagSq);
    const liveMag = Math.sqrt(liveWeightedMagSq);
    const computedCosine = baseMag > 0 && liveMag > 0 ? clamp01(weightedDot / (baseMag * liveMag)) : 0;

    const featureDiffs = BOUNDS.map((b, i) => {
      const diff = liveNorm[i] - baseNorm[i];
      const diffSq = diff ** 2;
      const weightedDiffSq = b.weight * diffSq;
      return {
        key: b.key,
        name: b.name,
        unit: b.unit,
        desc: b.desc,
        weight: b.weight,
        baseRaw: effectiveBase[b.key as keyof BiometricVector] ?? 0,
        liveRaw: sessionVector[b.key as keyof BiometricVector] ?? 0,
        min: b.min,
        max: b.max,
        baseNormVal: baseNorm[i],
        liveNormVal: liveNorm[i],
        diff,
        diffSq,
        weightedDiffSq,
      };
    });

    const sumWeightedDiffSq = featureDiffs.reduce((acc, f) => acc + f.weightedDiffSq, 0);
    const computedPenalty = clamp01(Math.sqrt(sumWeightedDiffSq / WEIGHT_SUM));
    const hybridScore = clamp01(computedCosine * (1 - computedPenalty) ** 2);

    return {
      baseNorm,
      liveNorm,
      weightedDot,
      baseMag,
      liveMag,
      computedCosine,
      featureDiffs,
      sumWeightedDiffSq,
      computedPenalty,
      hybridScore,
    };
  }, [effectiveBase, sessionVector]);

  if (!isOpen) return null;

  const bandColor = band === 'match' ? 'var(--green)' : band === 'rushed' ? 'var(--warning)' : 'var(--danger)';
  const bandBadgeBg = band === 'match' ? 'var(--green-light)' : band === 'rushed' ? 'var(--warning-light)' : 'var(--danger-light)';
  const bandBorder = band === 'match' ? '#a7f3d0' : band === 'rushed' ? '#fde68a' : '#fecaca';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100002,
        background: 'rgba(11, 21, 38, 0.55)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 1040,
          maxHeight: '92vh',
          background: '#ffffff',
          border: '1px solid var(--border)',
          borderRadius: 12,
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.16)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          fontFamily: 'var(--font-sans)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.75rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.08rem', fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>
                {isMuleDetected ? 'Mule Account Forensics & 5D Vector Analysis' : 'Session Analysis & 5D Vector Comparison'}
              </span>
              <span
                className="chip"
                style={{
                  background: bandBadgeBg,
                  border: `1px solid ${bandBorder}`,
                  color: bandColor,
                  fontWeight: 600,
                }}
              >
                {isAgentAttack ? 'SYNTHETIC BOT ATTACK' : isMuleDetected ? 'MULE RISK DETECTED' : band.toUpperCase()} · {(score * 100).toFixed(1)}% MATCH
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Session: <span className="mono-id" style={{ color: 'var(--text)' }}>{sessionId || 'sess_live'}</span> · Recorded at:{' '}
              {createdAt ? new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : new Date().toLocaleTimeString()}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary small"
          >
            Close
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          style={{
            padding: '0 1.75rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            gap: '1.25rem',
            background: '#ffffff',
            overflowX: 'auto',
          }}
        >
          {[
            { id: 'visual', label: '5D Vector Comparison' },
            ...(isMuleDetected ? [{ id: 'mule', label: 'Mule Account & Transaction Trail' }] : []),
            { id: 'math', label: 'Mathematical Breakdown' },
            { id: 'telemetry', label: 'Device & Network Signals' },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              style={{
                padding: '0.85rem 0.4rem',
                background: 'transparent',
                border: 'none',
                borderBottom: activeTab === t.id ? `2px solid ${t.id === 'mule' ? 'var(--danger)' : 'var(--accent)'}` : '2px solid transparent',
                color: activeTab === t.id ? (t.id === 'mule' ? 'var(--danger)' : 'var(--accent)') : 'var(--text-muted)',
                cursor: 'pointer',
                fontSize: '0.84rem',
                fontWeight: activeTab === t.id ? 600 : 500,
                fontFamily: 'var(--font-sans)',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem 1.75rem', background: 'var(--surface)' }}>
          {/* ════ TAB 1: 5D VECTOR COMPARISON ════ */}
          {activeTab === 'visual' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Radar + Summary Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem', alignItems: 'stretch' }}>
                <div
                  className="panel"
                  style={{
                    padding: '1.4rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#ffffff',
                  }}
                >
                  <p className="eyebrow" style={{ marginBottom: '0.8rem', color: 'var(--text-muted)' }}>
                    5-Dimensional Neuromuscular Radar
                  </p>
                  <RadarChart5D
                    baseNorm={calculations.baseNorm}
                    liveNorm={calculations.liveNorm}
                    band={band}
                  />
                </div>

                {/* Score Synthesis Card */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div
                    className="panel"
                    style={{
                      padding: '1.4rem',
                      background: '#ffffff',
                      borderLeft: `4px solid ${bandColor}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <span className="eyebrow" style={{ color: 'var(--text-muted)' }}>
                        Neuromuscular Match Score
                      </span>
                      <span
                        className="chip"
                        style={{
                          background: bandBadgeBg,
                          border: `1px solid ${bandBorder}`,
                          color: bandColor,
                          fontWeight: 600,
                          fontSize: '0.7rem',
                        }}
                      >
                        {isAgentAttack ? 'SYNTHETIC BOT INJECTION' : band === 'match' ? 'VERIFIED HUMAN' : 'ANOMALY / MULE RISK'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <strong style={{ fontSize: '2.75rem', fontWeight: 600, color: bandColor, lineHeight: 1 }} className="num-tabular">
                        {(score * 100).toFixed(1)}%
                      </strong>
                      <span className="small text-muted">
                        Biometric Confidence vs Baseline
                      </span>
                    </div>

                    <p style={{ margin: '0.9rem 0 0', fontSize: '0.84rem', color: 'var(--text-body)', lineHeight: 1.6 }}>
                      {band === 'match'
                        ? 'Current keystroke telemetry closely matches the enrolled baseline profile. Hold durations and flight transitions align with authentic human muscle-memory.'
                        : band === 'rushed'
                        ? 'Minor pacing acceleration or cognitive pressure detected. Typing velocity is elevated while variance remains borderline acceptable.'
                        : 'Significant neuromuscular vector collapse. Keystroke flight times or hold durations fall outside the user\'s biological baseline profile, consistent with unauthorized mule account takeovers or automated bot scripts.'}
                    </p>
                  </div>

                  {/* High level metrics strip */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                    <div className="panel" style={{ padding: '0.85rem', textAlign: 'center', background: '#ffffff' }}>
                      <span className="small text-muted" style={{ display: 'block', fontSize: '0.7rem' }}>COSINE ALIGN</span>
                      <strong style={{ fontSize: '1.15rem', color: 'var(--accent)' }} className="num-tabular">
                        {(calculations.computedCosine * 100).toFixed(1)}%
                      </strong>
                    </div>
                    <div className="panel" style={{ padding: '0.85rem', textAlign: 'center', background: '#ffffff' }}>
                      <span className="small text-muted" style={{ display: 'block', fontSize: '0.7rem' }}>EUCLID PENALTY</span>
                      <strong style={{ fontSize: '1.15rem', color: calculations.computedPenalty > 0.35 ? 'var(--danger)' : 'var(--warning)' }} className="num-tabular">
                        {(calculations.computedPenalty * 100).toFixed(1)}%
                      </strong>
                    </div>
                    <div className="panel" style={{ padding: '0.85rem', textAlign: 'center', background: '#ffffff' }}>
                      <span className="small text-muted" style={{ display: 'block', fontSize: '0.7rem' }}>TOTAL WEIGHT</span>
                      <strong style={{ fontSize: '1.15rem', color: 'var(--text)' }} className="num-tabular">
                        6.0x
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Side-by-Side Dual Delta Comparison Bars for All 5 Components */}
              <div className="panel" style={{ padding: '1.4rem', background: '#ffffff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3 style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text)', marginBottom: '3px' }}>
                      5D Component Deviation vs Enrolled Baseline
                    </h3>
                    <p className="small text-muted">
                      Shows exact numerical changes and relative % shift for each of the five biometric dimensions.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  {calculations.featureDiffs.map(f => {
                    const pctDelta = f.baseRaw > 0 ? ((f.liveRaw - f.baseRaw) / f.baseRaw) * 100 : 0;
                    const isSevere = Math.abs(f.diff) > 0.25;

                    return (
                      <div
                        key={f.key}
                        style={{
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          padding: '1rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: 8 }}>
                          <div>
                            <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)' }}>
                              {f.name}
                            </span>
                            <span className="small text-muted" style={{ marginLeft: 8, fontSize: '0.73rem' }}>
                              ({f.desc} · weight {f.weight}x)
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: 'var(--font-mono)' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--accent)' }}>
                              Baseline: <strong>{Math.round(f.baseRaw)} {f.unit}</strong>
                            </span>
                            <span style={{ color: 'var(--text-muted)' }}>→</span>
                            <span style={{ fontSize: '0.78rem', color: isSevere ? 'var(--danger)' : 'var(--text)' }}>
                              Session: <strong>{Math.round(f.liveRaw)} {f.unit}</strong>
                            </span>
                            <span
                              className="chip"
                              style={{
                                fontSize: '0.7rem',
                                padding: '2px 7px',
                                background: isSevere ? 'var(--danger-light)' : 'var(--green-light)',
                                color: isSevere ? 'var(--danger)' : 'var(--green-dark)',
                                borderColor: isSevere ? '#fecaca' : '#a7f3d0',
                                fontWeight: 600,
                              }}
                            >
                              {pctDelta >= 0 ? `+${pctDelta.toFixed(0)}%` : `${pctDelta.toFixed(0)}%`}
                            </span>
                          </div>
                        </div>

                        {/* Comparative Dual Track */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {/* Baseline track */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="small text-muted" style={{ width: 62, fontSize: '0.7rem', fontFamily: 'var(--font-mono)' }}>BASELINE</span>
                            <div style={{ flex: 1, height: 7, background: '#e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${Math.max(4, f.baseNormVal * 100)}%`,
                                  height: '100%',
                                  background: 'var(--accent)',
                                  borderRadius: 3,
                                }}
                              />
                            </div>
                            <span className="small num-tabular" style={{ color: 'var(--accent)', width: 40, textAlign: 'right', fontSize: '0.72rem' }}>
                              {(f.baseNormVal * 100).toFixed(0)}%
                            </span>
                          </div>

                          {/* Session track */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="small text-muted" style={{ width: 62, fontSize: '0.7rem', fontFamily: 'var(--font-mono)' }}>SESSION</span>
                            <div style={{ flex: 1, height: 7, background: '#e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${Math.max(4, f.liveNormVal * 100)}%`,
                                  height: '100%',
                                  background: isSevere ? 'var(--danger)' : bandColor,
                                  borderRadius: 3,
                                }}
                              />
                            </div>
                            <span className="small num-tabular" style={{ color: isSevere ? 'var(--danger)' : bandColor, width: 40, textAlign: 'right', fontSize: '0.72rem' }}>
                              {(f.liveNormVal * 100).toFixed(0)}%
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ════ TAB 2: MULE ACCOUNT & TRANSACTION FORENSICS ════ */}
          {activeTab === 'mule' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Alert Banner */}
              <div
                style={{
                  background: 'var(--danger-light)',
                  border: '1px solid #fecaca',
                  borderRadius: 8,
                  padding: '1.15rem 1.4rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ color: 'var(--danger)', fontSize: '1.02rem', fontWeight: 600 }}>
                    Mule Account Takeover Pattern Flagged in Real-Time
                  </strong>
                  <span className="chip chip-danger" style={{ fontWeight: 600 }}>
                    RISK SCORE {muleForensics.riskScore}/100
                  </span>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-body)', lineHeight: 1.55 }}>
                  Finomaly detected that the neuromuscular keystroke pattern for this session does not match account owner <strong>{muleForensics.accountHolder}</strong>.
                  Within {muleForensics.burstDurationSeconds} seconds of this login, <strong>₹{muleForensics.totalOutflowAttempted.toLocaleString()}</strong> in rapid outflows were attempted across UPI and ATM rails.
                  Finomaly&apos;s pre-dispatch circuit-breaker engaged, <strong>quarantining 100% of the funds</strong> before cashout.
                </p>
              </div>

              {/* Velocity Summary Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <div className="panel" style={{ padding: '1rem', background: '#ffffff' }}>
                  <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>VICTIM INWARD DEPOSIT</span>
                  <strong style={{ fontSize: '1.45rem', color: 'var(--text)' }} className="num-tabular">
                    ₹{muleForensics.totalInflow.toLocaleString()}
                  </strong>
                  <span className="small text-muted" style={{ display: 'block', marginTop: 4 }}>
                    IMPS credit prior to login
                  </span>
                </div>

                <div className="panel" style={{ padding: '1rem', background: '#ffffff' }}>
                  <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>RAPID OUTFLOW ATTEMPTS</span>
                  <strong style={{ fontSize: '1.45rem', color: 'var(--danger)' }} className="num-tabular">
                    ₹{muleForensics.totalOutflowAttempted.toLocaleString()}
                  </strong>
                  <span className="small text-muted" style={{ display: 'block', marginTop: 4 }}>
                    3 transactions in {muleForensics.burstDurationSeconds}s window
                  </span>
                </div>

                <div className="panel" style={{ padding: '1rem', background: '#ffffff', borderLeft: '3px solid var(--green)' }}>
                  <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>FUNDS BLOCKED &amp; PROTECTED</span>
                  <strong style={{ fontSize: '1.45rem', color: 'var(--green-dark)' }} className="num-tabular">
                    ₹{muleForensics.totalFundsBlockedOrHeld.toLocaleString()}
                  </strong>
                  <span className="small text-muted" style={{ display: 'block', marginTop: 4 }}>
                    100% of attempted fraud preserved
                  </span>
                </div>

                <div className="panel" style={{ padding: '1rem', background: '#ffffff' }}>
                  <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>BURST DWELL TIME</span>
                  <strong style={{ fontSize: '1.45rem', color: 'var(--warning)' }} className="num-tabular">
                    {muleForensics.burstDurationSeconds} sec
                  </strong>
                  <span className="small text-muted" style={{ display: 'block', marginTop: 4 }}>
                    Robotic drain velocity pattern
                  </span>
                </div>
              </div>

              {/* Simulated Transaction History Table */}
              <div className="panel" style={{ padding: '1.25rem', background: '#ffffff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)', marginBottom: '3px' }}>
                      Simulated Banking Rail &amp; Transaction Velocity Trail
                    </h3>
                    <p className="small text-muted">
                      Simulated real-time UPI/IMPS transaction feed demonstrating Finomaly&apos;s active gateway defense.
                    </p>
                  </div>
                  <span className="chip chip-neutral" style={{ fontSize: '0.7rem' }}>
                    Simulated Banking Telemetry
                  </span>
                </div>

                <div className="table-wrapper">
                  <table className="fin-table">
                    <thead>
                      <tr>
                        <th>Time (Offset)</th>
                        <th>Type &amp; Rail</th>
                        <th>Counterparty / VPA</th>
                        <th>Amount</th>
                        <th>Finomaly Action</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {muleForensics.transactions.map(tx => {
                        const isCredit = tx.direction === 'CR';
                        return (
                          <tr key={tx.id}>
                            <td>
                              <span className="num-tabular" style={{ fontWeight: 600, display: 'block' }}>
                                {tx.timestampFull}
                              </span>
                              <span className="small text-muted" style={{ fontSize: '0.7rem' }}>
                                {tx.timestampOffset}
                              </span>
                            </td>
                            <td>
                              <span style={{ fontWeight: 550, color: 'var(--text)' }}>
                                {tx.typeLabel}
                              </span>
                              <span className="mono-id" style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                                {tx.id}
                              </span>
                            </td>
                            <td>
                              <div style={{ fontWeight: 500, color: 'var(--text)' }}>
                                {tx.counterparty}
                              </div>
                              <span className="small text-muted" style={{ fontSize: '0.7rem' }}>
                                {tx.counterpartyBank}
                              </span>
                            </td>
                            <td>
                              <strong
                                className="num-tabular"
                                style={{
                                  fontSize: '0.92rem',
                                  color: isCredit ? 'var(--green-dark)' : 'var(--danger)',
                                }}
                              >
                                {isCredit ? '+' : '-'} ₹{tx.amount.toLocaleString()}
                              </strong>
                            </td>
                            <td style={{ maxWidth: 280 }}>
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.4, display: 'block' }}>
                                {tx.finomalyAction}
                              </span>
                            </td>
                            <td>
                              {tx.status === 'BLOCKED' && (
                                <span className="chip chip-danger" style={{ fontWeight: 600 }}>
                                  BLOCKED
                                </span>
                              )}
                              {tx.status === 'HELD_ESCROW' && (
                                <span className="chip chip-warning" style={{ fontWeight: 600 }}>
                                  HELD IN ESCROW
                                </span>
                              )}
                              {tx.status === 'GATEWAY_REJECTED' && (
                                <span className="chip chip-danger" style={{ fontWeight: 600 }}>
                                  REJECTED
                                </span>
                              )}
                              {tx.status === 'CREDITED' && (
                                <span className="chip chip-neutral">
                                  Credited
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Automated Banking Safeguards Executed */}
              <div className="panel" style={{ padding: '1.15rem 1.4rem', background: '#ffffff' }}>
                <h3 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.8rem' }}>
                  Autonomous Banking Mitigation Protocols Executed
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
                  {muleForensics.mitigationsExecuted.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '9px 12px',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 6,
                        fontSize: '0.8rem',
                        color: 'var(--text)',
                      }}
                    >
                      <span style={{ color: 'var(--green)', fontWeight: 600 }}>✓</span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ════ TAB 3: MATHEMATICAL BREAKDOWN ════ */}
          {activeTab === 'math' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  background: 'var(--accent-light)',
                  border: '1px solid var(--accent-border)',
                  borderRadius: 8,
                  padding: '1rem 1.25rem',
                  fontSize: '0.84rem',
                  color: 'var(--text)',
                  lineHeight: 1.6,
                }}
              >
                <strong style={{ color: 'var(--accent)' }}>DETERMINISTIC FORMULATION:</strong> All calculations
                are computed directly by Finomaly&apos;s hybrid metric: <code>Cosine × (1 − Euclidean_Penalty)²</code>.
                No black-box heuristics are used.
              </div>

              <div className="panel" style={{ padding: '1.4rem', background: '#ffffff' }}>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)', marginBottom: '1rem' }}>
                  Mathematical Pipeline
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.82rem' }}>
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--accent)', marginBottom: 4 }}>
                      Step 1: Weighted Cosine Angle Similarity
                    </div>
                    <p className="text-muted" style={{ marginBottom: 6 }}>
                      Measures directional alignment of the 5-dimensional keystroke profile, ignoring proportional speed shifts.
                    </p>
                    <div className="mono-id" style={{ color: 'var(--text)' }}>
                      Cosine = (∑ w_i × B_i × S_i) / (||B_w|| × ||S_w||) = <strong style={{ color: 'var(--accent)' }}>{(calculations.computedCosine * 100).toFixed(2)}%</strong>
                    </div>
                  </div>

                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--warning)', marginBottom: 4 }}>
                      Step 2: Weighted Normalized Euclidean Penalty
                    </div>
                    <p className="text-muted" style={{ marginBottom: 6 }}>
                      Penalizes severe single-component discrepancies (e.g. sub-human flight time or 4x hold variance).
                    </p>
                    <div className="mono-id" style={{ color: 'var(--text)' }}>
                      Penalty = √( (1 / ∑w_i) × ∑ w_i × (S_i − B_i)² ) = <strong style={{ color: 'var(--warning)' }}>{(calculations.computedPenalty * 100).toFixed(2)}%</strong>
                    </div>
                  </div>

                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <div style={{ fontWeight: 600, color: bandColor, marginBottom: 4 }}>
                      Step 3: Quadratic Hybrid Score Synthesis
                    </div>
                    <p className="text-muted" style={{ marginBottom: 6 }}>
                      Applies a quadratic dampening factor to ensure severe single-feature anomalies drop the score below the 65% verification threshold.
                    </p>
                    <div className="mono-id" style={{ color: 'var(--text)' }}>
                      Final Score = Cosine × (1 − Penalty)² = {(calculations.computedCosine).toFixed(4)} × {(1 - calculations.computedPenalty).toFixed(4)}² = <strong style={{ color: bandColor, fontSize: '1.08rem' }}>{(score * 100).toFixed(1)}%</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ════ TAB 4: TELEMETRY & HARDWARE ════ */}
          {activeTab === 'telemetry' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="panel" style={{ padding: '1.4rem', background: '#ffffff' }}>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text)', marginBottom: '1rem' }}>
                  Client Telemetry &amp; Environmental Verification
                </h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>IP &amp; GEOLOCATION</span>
                    <strong style={{ color: 'var(--text)' }}>{telemetry?.ip || '49.36.128.214'}</strong>
                    <span className="small text-muted" style={{ display: 'block', marginTop: 2 }}>
                      {telemetry?.city || 'New Delhi'}, {telemetry?.country || 'IN'}
                    </span>
                  </div>

                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>DEVICE FINGERPRINT</span>
                    <strong className="mono-id" style={{ color: 'var(--text)' }}>
                      {telemetry?.deviceFingerprint || 'fp_4D19B277'}
                    </strong>
                    <span className="small text-muted" style={{ display: 'block', marginTop: 2 }}>
                      Hardware canvas &amp; WebGL hash
                    </span>
                  </div>

                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>DOM INTEGRITY SIGNAL</span>
                    <strong style={{ color: isAgentAttack ? 'var(--danger)' : 'var(--green-dark)' }}>
                      {isAgentAttack ? 'isTrusted: false (Synthetic Bot Injection)' : 'isTrusted: true (Native Keyboard)'}
                    </strong>
                    <span className="small text-muted" style={{ display: 'block', marginTop: 2 }}>
                      W3C InputEvent dispatch validation
                    </span>
                  </div>

                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '1rem' }}>
                    <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>SECURITY ENGINE</span>
                    <strong style={{ color: 'var(--accent)' }}>Finomaly-Biometric-Engine/v2</strong>
                    <span className="small text-muted" style={{ display: 'block', marginTop: 2 }}>
                      Real-time behavioral telemetry
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '0.9rem 1.75rem',
            borderTop: '1px solid var(--border)',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div className="small text-muted">
            {isMuleDetected ? (
              <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                Mule risk detected: Outbound transaction rails automatically quarantined.
              </span>
            ) : (
              <span>Session verified against baseline 5D vector profile.</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-primary small"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
