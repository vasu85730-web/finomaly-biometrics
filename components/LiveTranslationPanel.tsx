'use client';

import React, { useEffect, useState } from 'react';
import { KeystrokeEvent, FlightEvent, extractRawVector, normaliseVector, RawVector, hybridSimilarity } from '@/app/demo/biometrics2';

interface LiveTranslationProps {
  keystrokes: KeystrokeEvent[];
  flights: FlightEvent[];
  textLength: number;
  durationMs: number;
  baselineRaw?: RawVector | null;
  className?: string;
}

export default function LiveTranslationPanel({
  keystrokes,
  flights,
  textLength,
  durationMs,
  baselineRaw,
  className = '',
}: LiveTranslationProps) {
  const [pulseStage, setPulseStage] = useState<number | null>(null);

  const lastKey = keystrokes.length > 0 ? keystrokes[keystrokes.length - 1] : null;
  const lastFlight = flights.length > 0 ? flights[flights.length - 1] : null;

  const rawVector = extractRawVector({
    keystrokes,
    flights,
    charCount: textLength,
    totalDurationMs: durationMs,
  });
  const normVector = normaliseVector(rawVector);

  let currentScore: number | null = null;
  if (baselineRaw && keystrokes.length >= 4) {
    const baseNorm = normaliseVector(baselineRaw);
    currentScore = Math.max(0, Math.min(1, hybridSimilarity(baseNorm, normVector)));
  }

  const sigHash = keystrokes.length > 0
    ? `SIG-${Math.round(rawVector.avgHoldTime).toString(16).padStart(2, '0')}${Math.round(rawVector.avgFlightTime).toString(16).padStart(2, '0')}-${Math.round(rawVector.wpm).toString(16).padStart(2, '0')}`.toUpperCase()
    : '—';

  useEffect(() => {
    if (keystrokes.length === 0) return;
    setPulseStage(1);
    const timers: NodeJS.Timeout[] = [];
    for (let i = 2; i <= 7; i++) {
      timers.push(setTimeout(() => setPulseStage(i), (i - 1) * 55));
    }
    timers.push(setTimeout(() => setPulseStage(null), 7 * 55 + 90));
    return () => timers.forEach(t => clearTimeout(t));
  }, [keystrokes.length]);

  const stages = [
    {
      id: 1,
      title: 'Key Event',
      badge: 'Timing',
      val: lastKey ? `Event #${keystrokes.length}` : 'Idle',
      sub: lastKey ? `at ${Math.round(lastKey.downTime % 10000)}ms` : 'Waiting for input',
    },
    {
      id: 2,
      title: 'Hold Time',
      badge: 'Dwell',
      val: lastKey ? `${Math.round(lastKey.holdTime)} ms` : '—',
      sub: rawVector.avgHoldTime > 0 ? `avg ${Math.round(rawVector.avgHoldTime)}ms` : 'key down to up',
    },
    {
      id: 3,
      title: 'Flight Time',
      badge: 'Gap',
      val: lastFlight ? `${Math.round(lastFlight.flightTime)} ms` : '—',
      sub: rawVector.avgFlightTime > 0 ? `avg ${Math.round(rawVector.avgFlightTime)}ms` : 'inter-key pause',
    },
    {
      id: 4,
      title: 'Velocity',
      badge: 'Pace',
      val: rawVector.wpm > 0 ? `${Math.round(rawVector.wpm)} wpm` : '—',
      sub: textLength > 0 ? `${textLength} chars` : 'rolling rate',
    },
    {
      id: 5,
      title: 'Normalized 5D',
      badge: 'Vector',
      val: keystrokes.length >= 2 ? `[${normVector.map(v => v.toFixed(2)).join(', ')}]` : '[0, 0, 0, 0, 0]',
      sub: 'unit hypercube',
    },
    {
      id: 6,
      title: 'Signature',
      badge: 'Centroid',
      val: sigHash,
      sub: keystrokes.length >= 4 ? 'neuromuscular token' : 'collecting stream',
    },
    {
      id: 7,
      title: 'Match Score',
      badge: 'Engine',
      val: currentScore !== null ? `${(currentScore * 100).toFixed(1)}%` : keystrokes.length >= 2 ? 'Ready' : '—',
      sub: currentScore !== null ? (currentScore >= 0.85 ? 'Verified match' : currentScore >= 0.65 ? 'Drift detected' : 'Anomaly') : 'cosine × penalty',
    },
  ];

  return (
    <div
      className={`live-translation-panel ${className}`}
      style={{
        background: '#ffffff',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '14px 16px',
        marginTop: 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: keystrokes.length > 0 ? 'var(--green)' : '#cbd5e1',
              transition: 'background 0.2s',
            }}
          />
          <span className="eyebrow" style={{ margin: 0, fontSize: '0.68rem' }}>
            Live Signal Pipeline
          </span>
        </div>
        <span className="chip chip-neutral" style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
          Zero character logging
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))',
          gap: 8,
        }}
      >
        {stages.map(st => {
          const isPulsing = pulseStage === st.id;
          return (
            <div
              key={st.id}
              style={{
                background: isPulsing ? 'var(--accent-light)' : 'var(--surface)',
                border: isPulsing ? '1px solid var(--accent-border)' : '1px solid var(--border)',
                borderRadius: 6,
                padding: '9px 10px',
                transition: 'background 0.15s ease, border-color 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  0{st.id}
                </span>
                <span
                  style={{
                    fontSize: '0.58rem',
                    textTransform: 'uppercase',
                    color: isPulsing ? 'var(--accent)' : 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.04em',
                  }}
                >
                  {st.badge}
                </span>
              </div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text)', marginBottom: 2 }}>
                {st.title}
              </div>
              <div
                style={{
                  fontSize: st.id === 5 ? '0.68rem' : '0.84rem',
                  fontWeight: 500,
                  fontFamily: 'var(--font-mono)',
                  color: isPulsing ? 'var(--accent)' : st.id === 7 && currentScore !== null ? 'var(--green-dark)' : 'var(--text)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {st.val}
              </div>
              <div
                style={{
                  fontSize: '0.62rem',
                  color: 'var(--text-muted)',
                  marginTop: 2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {st.sub}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
