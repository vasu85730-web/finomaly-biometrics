'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import RhythmStrip from '@/components/RhythmStrip';
import LiveTranslationPanel from '@/components/LiveTranslationPanel';
import { IGNORED_KEYS, KeystrokeEvent, FlightEvent } from '@/app/demo/biometrics2';

function Playground() {
  const [text, setText] = useState('');
  const [keystrokes, setKeystrokes] = useState<KeystrokeEvent[]>([]);
  const [flights, setFlights] = useState<FlightEvent[]>([]);
  const [durationMs, setDurationMs] = useState(0);

  const downMap = useRef(new Map<string, number>());
  const startTime = useRef(0);
  const lastUpTime = useRef<number | null>(null);
  const lastKey = useRef<string | null>(null);

  const reset = () => {
    setText('');
    setKeystrokes([]);
    setFlights([]);
    downMap.current.clear();
    startTime.current = 0;
    lastUpTime.current = null;
    lastKey.current = null;
    setDurationMs(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.repeat || IGNORED_KEYS.has(e.key)) return;
    const now = performance.now();
    if (!startTime.current) startTime.current = now;
    downMap.current.set(e.key, now);

    if (lastUpTime.current !== null) {
      setFlights(prev => [
        ...prev,
        {
          fromKey: lastKey.current || '',
          toKey: e.key,
          flightTime: Math.max(1, now - (lastUpTime.current ?? now)),
          isTrusted: e.isTrusted,
        },
      ]);
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (IGNORED_KEYS.has(e.key)) return;
    const now = performance.now();
    const downTime = downMap.current.get(e.key);
    if (downTime !== undefined) {
      setKeystrokes(prev => [
        ...prev,
        {
          key: e.key,
          downTime,
          upTime: now,
          holdTime: Math.max(1, now - downTime),
          isTrusted: e.isTrusted,
        },
      ]);
      downMap.current.delete(e.key);
    }
    lastUpTime.current = now;
    lastKey.current = e.key;
    setDurationMs(now);
  };

  return (
    <div className="playground">
      <div className="playground-heading">
        <span className="eyebrow">
          <span className="status-dot" /> Live Keystroke Telemetry Preview
        </span>
        <button type="button" className="btn btn-text small" onClick={reset}>
          Reset
        </button>
      </div>
      <h2>Every typist has a measurable cadence.</h2>
      <p className="text-muted">
        Type any sentence naturally below to watch dwell and inter-key flight timings compute locally.
      </p>
      <label className="sr-only" htmlFor="playground-input">
        Try typing a sentence to see your key timings
      </label>
      <textarea
        id="playground-input"
        value={text}
        rows={3}
        maxLength={500}
        placeholder="My passwords can be copied. My rhythm is harder to imitate."
        onChange={e => setText(e.target.value)}
        onPaste={e => e.preventDefault()}
        spellCheck={false}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
      />
      <RhythmStrip
        keystrokes={keystrokes}
        flights={flights}
        textLength={text.length}
        durationMs={startTime.current ? durationMs - startTime.current : 0}
      />
      <LiveTranslationPanel
        keystrokes={keystrokes}
        flights={flights}
        textLength={text.length}
        durationMs={startTime.current ? durationMs - startTime.current : 0}
      />
      <div className="playground-bottom">
        <span className="micro text-muted">
          Only numerical timing deltas Δt are calculated. Typed text is never stored.
        </span>
        <Link href="/demo">Build 3-passage baseline →</Link>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main id="main-content">
      {/* Split Institutional Hero */}
      <section className="hero-section">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="status-dot" /> Continuous Behavioral Identity
            </span>
            <h1>Verify the person behind the session, before funds move.</h1>
            <p className="hero-description">
              Passwords and 6-digit OTPs authenticate a login once, then go blind. Finomaly continuously models microsecond typing cadence and digraph timing to catch rented mule accounts at the keyboard.
            </p>
            <div className="button-row">
              <Link className="btn btn-primary btn-large" href="/demo">
                Open Typing Lab →
              </Link>
              <Link className="btn btn-secondary btn-large" href="/challenge">
                Run Two-Person Test
              </Link>
            </div>
            <dl className="hero-specs">
              <div>
                <dt>Inference Latency</dt>
                <dd className="num-tabular">&lt; 1.0 ms</dd>
              </div>
              <div>
                <dt>Signal Space</dt>
                <dd className="num-tabular">5D + 50 Digraphs</dd>
              </div>
              <div>
                <dt>Text / PII Logged</dt>
                <dd className="num-tabular">0 bytes</dd>
              </div>
            </dl>
          </div>

          <Playground />
        </div>
      </section>

      {/* Main Content */}
      <div className="container home-main">
        {/* Method Section */}
        <section className="method-section" id="how-it-works">
          <div className="method-intro">
            <span className="eyebrow">02 / Deterministic Verification</span>
            <h2>
              A familiar keyboard.
              <br />
              A different kind of check.
            </h2>
            <p className="text-muted">
              Three enrollment sessions establish a personal centroid. Every subsequent check measures exact mathematical alignment.
            </p>
          </div>
          <div className="method-list">
            <div className="method-row">
              <span className="method-number">01</span>
              <div>
                <h3>5D Bounded Calibration</h3>
                <p className="text-muted">
                  Type three short passages at your normal pace. Finomaly extracts average hold dwell (1.5×), flight latency (1.2×), typing speed (1.8×), and variance stability (0.8×, 0.7×).
                </p>
              </div>
            </div>
            <div className="method-row">
              <span className="method-number">02</span>
              <div>
                <h3>Weighted Cosine × Quadratic Penalty</h3>
                <p className="text-muted">
                  Compares directional rhythm symmetry alongside Euclidean distance dampening so proportional speedups remain accepted while foreign motor patterns drop sharply.
                </p>
              </div>
            </div>
            <div className="method-row">
              <span className="method-number">03</span>
              <div>
                <h3>Explainable Pre-Dispatch Gate</h3>
                <p className="text-muted">
                  Inspect exact feature deltas, 5D radar polygons, and simulated mule transaction intercepts directly in the Audit Log without black-box guesswork.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Two-Person Challenge Banner */}
        <section className="challenge-banner">
          <div>
            <span className="eyebrow">Live Two-Person Handoff Test</span>
            <h2>
              Hand the keyboard
              <br />
              to someone else.
            </h2>
            <p>
              Same device. Same passphrase. Different hands. See whether Finomaly detects when an enrolled account quietly changes operators.
            </p>
          </div>
          <div className="challenge-banner-side">
            <div className="duo-keys" aria-hidden="true">
              <span>A</span>
              <span>B</span>
            </div>
            <Link className="btn btn-light btn-large" href="/challenge">
              Launch Two-Person Test →
            </Link>
            <span className="micro">
              Person A enrolls · Person B challenges · Instant 5D overlay
            </span>
          </div>
        </section>

        {/* Honest Specification / FAQ */}
        <section className="notes-section" id="faq">
          <div>
            <span className="eyebrow">03 / Technical Notes</span>
            <h2>Architecture &amp; privacy guarantees.</h2>
          </div>
          <div>
            <details className="faq-disclosure" open>
              <summary>
                What actually gets measured?
                <span aria-hidden="true">+</span>
              </summary>
              <p className="faq-body">
                Average key hold time, inter-key flight latency, words per minute, and the standard deviation of hold and flight timings, alongside Top-50 digraph transition averages and DOM event authenticity (isTrusted).
              </p>
            </details>
            <details className="faq-disclosure">
              <summary>
                Does Finomaly store passwords or typed text?
                <span aria-hidden="true">+</span>
              </summary>
              <p className="faq-body">
                No. Typed sentences and credentials are stripped immediately. Only numerical timing metrics and anonymized 5D vector snapshots are saved to browser storage and the audit endpoint.
              </p>
            </details>
            <details className="faq-disclosure">
              <summary>
                How do the score bands classify sessions?
                <span aria-hidden="true">+</span>
              </summary>
              <p className="faq-body">
                85% and above indicates a verified identity match; 65% to 84% signals mild variation (fatigue or rush, suitable for a step-up challenge); below 65% triggers an anomaly / mule handoff alert.
              </p>
            </details>
            <details className="faq-disclosure">
              <summary>
                What happens when a mule or anomaly is flagged?
                <span aria-hidden="true">+</span>
              </summary>
              <p className="faq-body">
                Flagged sessions in the Audit Log unlock both the full 5D Visual Vector Analysis and a simulated Banking Transaction Trail demonstrating real-time outbound payment quarantine prior to clearing.
              </p>
            </details>
          </div>
        </section>
      </div>
    </main>
  );
}
