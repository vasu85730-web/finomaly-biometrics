'use client';

import React from 'react';
import { RawVector, NormVector, FeatureDelta } from '@/app/demo/biometrics2';

interface RadarChartProps {
  baselineRaw?: RawVector | null;
  liveRaw?: RawVector | null;
  baselineNorm: NormVector;
  liveNorm: NormVector;
  featureDeltas?: FeatureDelta[];
}

export default function RadarChart({
  baselineNorm,
  liveNorm,
}: RadarChartProps) {
  const labels = ['Hold time', 'Flight time', 'Speed', 'Hold var', 'Flight var'];
  const n = labels.length;

  const getCoord = (idx: number, val: number) => {
    const angle = (2 * Math.PI / n) * idx - Math.PI / 2;
    const r = 100 * Math.max(0.08, Math.min(1, val));
    return {
      x: 160 + r * Math.cos(angle),
      y: 160 + r * Math.sin(angle),
    };
  };

  const basePoints = baselineNorm
    .map((v, i) => {
      const { x, y } = getCoord(i, v);
      return `${x},${y}`;
    })
    .join(' ');

  const livePoints = liveNorm
    .map((v, i) => {
      const { x, y } = getCoord(i, v);
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', margin: '16px 0' }}>
      <svg
        width="100%"
        height="auto"
        viewBox="0 0 320 320"
        style={{ overflow: 'visible', maxWidth: 340 }}
      >
        {/* Concentric grid rings */}
        {[0.25, 0.5, 0.75, 1].map((scale) => {
          const ringPoints = Array.from({ length: n })
            .map((_, i) => {
              const angle = (2 * Math.PI / n) * i - Math.PI / 2;
              const r = 100 * scale;
              return `${160 + r * Math.cos(angle)},${160 + r * Math.sin(angle)}`;
            })
            .join(' ');
          return (
            <polygon
              key={scale}
              points={ringPoints}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="1"
            />
          );
        })}

        {/* Axis radial spokes */}
        {Array.from({ length: n }).map((_, i) => {
          const angle = (2 * Math.PI / n) * i - Math.PI / 2;
          const x = 160 + 100 * Math.cos(angle);
          const y = 160 + 100 * Math.sin(angle);
          return (
            <line
              key={i}
              x1={160}
              y1={160}
              x2={x}
              y2={y}
              stroke="#E2E8F0"
              strokeWidth="1"
            />
          );
        })}

        {/* Baseline polygon (Royal Blue) */}
        <polygon
          points={basePoints}
          fill="rgba(29, 78, 216, 0.08)"
          stroke="#1D4ED8"
          strokeWidth="1.75"
        />

        {/* Live attempt polygon (Calm Emerald Green) */}
        <polygon
          points={livePoints}
          fill="rgba(5, 150, 105, 0.14)"
          stroke="#059669"
          strokeWidth="2"
        />

        {/* Axis labels */}
        {labels.map((lbl, i) => {
          const angle = (2 * Math.PI / n) * i - Math.PI / 2;
          const x = 160 + 122 * Math.cos(angle);
          const y = 160 + 122 * Math.sin(angle);
          return (
            <text
              key={lbl}
              x={x}
              y={y}
              fontSize="11"
              fill="#475569"
              textAnchor="middle"
              dominantBaseline="central"
              style={{ fontFamily: 'var(--font-mono)', fontWeight: 500 }}
            >
              {lbl}
            </text>
          );
        })}
      </svg>

      {/* Legend */}
      <div style={{ display: 'flex', gap: '24px', marginTop: '12px', fontSize: '0.8125rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <span style={{ width: '12px', height: '2px', background: '#1D4ED8', display: 'inline-block' }} />
          <span className="text-muted">Enrolled baseline</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <span style={{ width: '12px', height: '2px', background: '#059669', display: 'inline-block' }} />
          <span style={{ color: 'var(--text)', fontWeight: 500 }}>Live attempt</span>
        </div>
      </div>
    </div>
  );
}
