'use client';

import { KeystrokeEvent, FlightEvent, extractRawVector } from '@/app/demo/biometrics2';

interface Props {
  keystrokes: KeystrokeEvent[];
  flights: FlightEvent[];
  textLength: number;
  durationMs: number;
}

export default function RhythmStrip({
  keystrokes,
  flights,
  textLength,
  durationMs,
}: Props) {
  const metrics = extractRawVector({
    keystrokes,
    flights,
    charCount: textLength,
    totalDurationMs: durationMs,
  });

  const recent = keystrokes.slice(-36);

  return (
    <section className="rhythm-strip" aria-label="Live typing metrics">
      <div className="section-topline">
        <span className="eyebrow">Your rhythm, in real time</span>
        <span className="small text-muted">{keystrokes.length} key releases captured</span>
      </div>

      <div className="rhythm-bars" aria-hidden="true">
        {Array.from({ length: 36 }, (_, idx) => {
          const k = recent[idx];
          return (
            <span
              key={idx}
              className={k ? 'recorded' : ''}
              style={{
                height: k ? `${Math.max(5, Math.min(58, k.holdTime / 4))}px` : '3px',
              }}
            />
          );
        })}
      </div>

      <div className="rhythm-metrics">
        <div>
          <span>Hold time</span>
          <strong>
            {keystrokes.length ? Math.round(metrics.avgHoldTime) : '—'}
            <small>ms</small>
          </strong>
        </div>
        <div>
          <span>Flight time</span>
          <strong>
            {flights.length ? Math.round(metrics.avgFlightTime) : '—'}
            <small>ms</small>
          </strong>
        </div>
        <div>
          <span>Typing speed</span>
          <strong>
            {keystrokes.length ? Math.round(metrics.wpm) : '—'}
            <small>wpm</small>
          </strong>
        </div>
      </div>

      <p className="micro text-muted">
        Each bar is a released key. Taller bars mean longer holds. Only numeric timing metrics are sent for comparison.
      </p>
    </section>
  );
}
