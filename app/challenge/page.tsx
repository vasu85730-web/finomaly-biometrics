'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import RhythmStrip from '@/components/RhythmStrip';
import LiveTranslationPanel from '@/components/LiveTranslationPanel';
import RadarChart from '@/components/RadarChart';
import {
  IGNORED_KEYS,
  KeystrokeEvent,
  FlightEvent,
  RawVector,
  NormVector,
  FeatureDelta,
  extractRawVector,
  normaliseVector,
  averageRawVectors,
  hybridSimilarity,
  computeFeatureDeltas,
  scoreToBand,
  wordCount,
} from '@/app/demo/biometrics2';

const PASSAGES = [
  'The internet was originally developed as a decentralized communication network. Over several decades it evolved from a small academic experiment into a global infrastructure connecting billions of people across every nation on the planet.',
  'Machine learning enables computers to learn patterns from data without being explicitly programmed. Algorithms trained on large datasets can recognize images, translate languages, and detect fraud in financial transactions.',
  'Behavioral biometrics studies uniquely identifying patterns in human activity. Unlike physical biometrics such as fingerprints, behavioral signals like typing rhythm evolve continuously and remain uniquely your own.',
];

const PASSPHRASE = 'behavioral authentication protects accounts where passwords cannot reach';

interface ChallengeResult {
  similarity: number;
  liveVector: RawVector;
  liveNorm: NormVector;
  baselineNorm: NormVector;
  featureDeltas: FeatureDelta[];
}

export default function ChallengePage() {
  const [phase, setPhase] = useState<'explain' | 'personA' | 'personB' | 'result'>('explain');
  const [personASessions, setPersonASessions] = useState<RawVector[]>([]);
  const [passageIndex, setPassageIndex] = useState(0);
  const [typedText, setTypedText] = useState('');
  const [pasteDetected, setPasteDetected] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [result, setResult] = useState<ChallengeResult | null>(null);

  const [, setLastTick] = useState(0);
  const downMap = useRef(new Map<string, number>());
  const keystrokesRef = useRef<KeystrokeEvent[]>([]);
  const flightsRef = useRef<FlightEvent[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const lastUpTimeRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Timer during Person B's test
  useEffect(() => {
    if (phase === 'personB') {
      timerRef.current = setInterval(() => {
        setElapsedSeconds(s => s + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [phase]);

  const resetTypingState = () => {
    setTypedText('');
    setPasteDetected(false);
    downMap.current.clear();
    keystrokesRef.current = [];
    flightsRef.current = [];
    lastKeyRef.current = null;
    lastUpTimeRef.current = null;
    startTimeRef.current = null;
    setLastTick(0);
    setTimeout(() => textareaRef.current?.focus(), 80);
  };

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.repeat) return;
    const { key } = e;
    if (IGNORED_KEYS.has(key)) return;

    const now = performance.now();
    if (!startTimeRef.current) startTimeRef.current = now;
    downMap.current.set(key, now);

    if (lastUpTimeRef.current !== null && lastKeyRef.current !== null) {
      const flight = Math.max(1, now - lastUpTimeRef.current);
      flightsRef.current.push({
        fromKey: lastKeyRef.current,
        toKey: key,
        flightTime: flight,
      });
    }
  }, []);

  const handleKeyUp = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const { key } = e;
    if (IGNORED_KEYS.has(key)) return;

    const now = performance.now();
    const downTime = downMap.current.get(key);
    if (downTime !== undefined) {
      const hold = Math.max(1, now - downTime);
      keystrokesRef.current.push({
        key,
        downTime,
        upTime: now,
        holdTime: hold,
      });
      downMap.current.delete(key);
    }
    lastUpTimeRef.current = now;
    lastKeyRef.current = key;
    setLastTick(now);
  }, []);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    e.preventDefault();
    setPasteDetected(true);
  }, []);

  const wc = wordCount(typedText);
  const canSavePassageA = wc >= 20 && keystrokesRef.current.length >= 20;
  const canVerifyB = typedText.trim().length >= 25 && keystrokesRef.current.length >= 10;

  const handleSavePassageA = async () => {
    if (!canSavePassageA) return;
    const duration = startTimeRef.current ? performance.now() - startTimeRef.current : 3000;
    const vector = extractRawVector({
      keystrokes: keystrokesRef.current,
      flights: flightsRef.current,
      totalDurationMs: duration,
      charCount: typedText.length,
    });

    const updated = [...personASessions, vector];
    setPersonASessions(updated);

    const anchor = personASessions.length > 0 ? averageRawVectors(personASessions) : vector;
    const enrollScore = passageIndex === 0 ? 1.0 : hybridSimilarity(normaliseVector(anchor), normaliseVector(vector));
    const enrollRecord = {
      id: `audit_challenge_enroll_${Date.now()}_p${passageIndex + 1}`,
      user_id: 'person_a_challenge',
      session_id: `sess_challenge_pA_passage_${passageIndex + 1}`,
      score: enrollScore,
      band: 'match' as const,
      session_type: 'enrollment' as const,
      biometric_snapshot: {
        avgHoldTime: vector.avgHoldTime,
        avgFlightTime: vector.avgFlightTime,
        wpm: vector.wpm,
        holdTimeVariance: vector.holdTimeVariance,
        flightTimeVariance: vector.flightTimeVariance,
      },
      features: {
        liveVector: [
          vector.avgHoldTime,
          vector.avgFlightTime,
          vector.wpm,
          vector.holdTimeVariance,
          vector.flightTimeVariance,
        ],
      },
      created_at: new Date().toISOString(),
    };

    try {
      const stored = localStorage.getItem('finomaly_audit_logs_v5');
      const list = stored ? JSON.parse(stored) : [];
      localStorage.setItem('finomaly_audit_logs_v5', JSON.stringify([enrollRecord, ...list].slice(0, 50)));
    } catch {}

    try {
      await fetch('/api/enroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: 'person_a_challenge',
          sessionId: `sess_challenge_pA_passage_${passageIndex + 1}`,
          passageIndex,
          score: enrollScore,
          vector: enrollRecord.biometric_snapshot,
        }),
      });
    } catch {}

    if (passageIndex < 2) {
      setPassageIndex(i => i + 1);
      resetTypingState();
    } else {
      setPhase('personB');
      resetTypingState();
    }
  };

  const handleVerifyB = async () => {
    if (!canVerifyB) return;
    setIsVerifying(true);
    if (timerRef.current) clearInterval(timerRef.current);

    const duration = startTimeRef.current ? performance.now() - startTimeRef.current : 3000;
    const liveVector = extractRawVector({
      keystrokes: keystrokesRef.current,
      flights: flightsRef.current,
      totalDurationMs: duration,
      charCount: typedText.length,
    });

    const baseRaw = averageRawVectors(personASessions);
    const baseNorm = normaliseVector(baseRaw);
    const liveNorm = normaliseVector(liveVector);
    const similarity = hybridSimilarity(baseNorm, liveNorm);
    const deltas = computeFeatureDeltas(baseRaw, liveVector);
    const band = scoreToBand(similarity);
    const currentSessionId = `sess_challenge_pB_${Date.now().toString().slice(-4)}`;

    const verifyRecord = {
      id: `audit_verify_${Date.now()}`,
      user_id: 'person_b_guest',
      session_id: currentSessionId,
      score: similarity,
      band,
      session_type: 'verification' as const,
      biometric_snapshot: {
        avgHoldTime: liveVector.avgHoldTime,
        avgFlightTime: liveVector.avgFlightTime,
        wpm: liveVector.wpm,
        holdTimeVariance: liveVector.holdTimeVariance,
        flightTimeVariance: liveVector.flightTimeVariance,
      },
      features: {
        liveVector: [
          liveVector.avgHoldTime,
          liveVector.avgFlightTime,
          liveVector.wpm,
          liveVector.holdTimeVariance,
          liveVector.flightTimeVariance,
        ],
      },
      created_at: new Date().toISOString(),
    };

    try {
      const stored = localStorage.getItem('finomaly_audit_logs_v5');
      const list = stored ? JSON.parse(stored) : [];
      localStorage.setItem('finomaly_audit_logs_v5', JSON.stringify([verifyRecord, ...list].slice(0, 50)));
    } catch {}

    // Also send verification telemetry to audit log
    try {
      await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: 'person_b_guest',
          sessionId: currentSessionId,
          score: similarity,
          band,
          isAgentAttack: false,
          biometricSnapshot: {
            wpm: liveVector.wpm,
            avgHoldTime: liveVector.avgHoldTime,
            avgFlightTime: liveVector.avgFlightTime,
            holdTimeVariance: liveVector.holdTimeVariance,
            flightTimeVariance: liveVector.flightTimeVariance,
          },
        }),
      });
    } catch {}

    setResult({
      similarity,
      liveVector,
      liveNorm,
      baselineNorm: baseNorm,
      featureDeltas: deltas,
    });
    setIsVerifying(false);
    setPhase('result');
  };

  const personARaw = useMemo(
    () => (personASessions.length > 0 ? averageRawVectors(personASessions) : null),
    [personASessions]
  );

  const band = result ? scoreToBand(result.similarity) : 'anomaly';

  return (
    <main
      id="main-content"
      className="container challenge-main"
      style={{ paddingTop: '40px', paddingBottom: '72px', maxWidth: '880px' }}
    >
      <div style={{ marginBottom: '32px' }}>
        <span className="small text-muted" style={{ display: 'block', marginBottom: '8px' }}>
          Two-person challenge
        </span>
        <h1 style={{ marginBottom: '12px' }}>Imposter challenge</h1>
        <p className="body-text text-muted" style={{ maxWidth: '640px' }}>
          Test whether another person typing the exact same text can bypass your behavioral baseline.
        </p>
      </div>

      {/* Live rhythm and translation while typing */}
      {(phase === 'personA' || phase === 'personB') && (
        <div className="challenge-live" style={{ marginBottom: 20 }}>
          <RhythmStrip
            keystrokes={keystrokesRef.current}
            flights={flightsRef.current}
            textLength={typedText.length}
            durationMs={startTimeRef.current ? Math.max(0, performance.now() - startTimeRef.current) : 0}
          />
          <LiveTranslationPanel
            keystrokes={keystrokesRef.current}
            flights={flightsRef.current}
            textLength={typedText.length}
            durationMs={startTimeRef.current ? Math.max(0, performance.now() - startTimeRef.current) : 0}
            baselineRaw={personARaw}
          />
        </div>
      )}

      {/* 1. EXPLAIN PHASE */}
      {phase === 'explain' && (
        <div className="panel" style={{ padding: '28px' }}>
          <h2 style={{ fontSize: '1.25rem', marginBottom: '16px' }}>Instructions</h2>
          <ol style={{ paddingLeft: '20px', lineHeight: 1.8, marginBottom: '24px', fontSize: '0.9375rem' }}>
            <li>
              <strong>Person A enrolls:</strong> Types 3 baseline passages to establish their personal timing signature.
            </li>
            <li>
              <strong>Person B attempts login:</strong> Sits at the keyboard and types the exact passphrase.
            </li>
            <li>
              <strong>Compare results:</strong> The engine checks whether Person B&apos;s cadence diverged from Person A&apos;s baseline.
            </li>
          </ol>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setPhase('personA');
              resetTypingState();
            }}
          >
            Start as Person A →
          </button>
        </div>
      )}

      {/* 2. PERSON A ENROLLMENT */}
      {phase === 'personA' && (
        <div className="panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
            <div>
              <span className="eyebrow">Person A · Passage {passageIndex + 1} of 3</span>
              <h2>Enroll your baseline</h2>
              <p className="small text-muted">Type naturally at your normal speed.</p>
            </div>
            <div className="passage-dots">
              {[0, 1, 2].map(i => (
                <span key={i} className={i <= passageIndex ? 'filled' : ''} />
              ))}
            </div>
          </div>

          <div className="passage-box" style={{ marginBottom: '16px' }}>
            <span className="eyebrow">Text to type</span>
            <p>{PASSAGES[passageIndex]}</p>
          </div>

          <textarea
            ref={textareaRef}
            rows={5}
            placeholder="Start typing passage here..."
            value={typedText}
            onChange={e => setTypedText(e.target.value)}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onPaste={handlePaste}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            style={{ width: '100%', marginBottom: 12 }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="small text-muted">{wc} / 20 words</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canSavePassageA}
              onClick={handleSavePassageA}
            >
              {passageIndex < 2 ? 'Save & next passage →' : 'Hand over to Person B →'}
            </button>
          </div>
        </div>
      )}

      {/* 3. PERSON B ATTEMPT */}
      {phase === 'personB' && (
        <div className="panel" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
            <div>
              <span className="eyebrow" style={{ color: 'var(--danger)' }}>
                Person B · Imposter test
              </span>
              <h2>Now, Person B types</h2>
              <p className="small text-muted">
                Person B takes over the keyboard and types the passphrase below.
              </p>
            </div>
            <div className="chip chip-neutral">{elapsedSeconds}s elapsed</div>
          </div>

          <div className="passage-box" style={{ marginBottom: '16px' }}>
            <span className="eyebrow">Verification passphrase</span>
            <p>{PASSPHRASE}</p>
          </div>

          <textarea
            ref={textareaRef}
            rows={3}
            placeholder="Person B: type the exact passphrase above..."
            value={typedText}
            onChange={e => setTypedText(e.target.value)}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onPaste={handlePaste}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            style={{ width: '100%', marginBottom: 12 }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="small text-muted">{typedText.length} characters</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canVerifyB || isVerifying}
              onClick={handleVerifyB}
            >
              {isVerifying ? 'Evaluating cadence...' : 'Analyze Person B attempt →'}
            </button>
          </div>
        </div>
      )}

      {/* 4. RESULT */}
      {phase === 'result' && result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Verdict card */}
          <div className={`panel result-${band}`} style={{ padding: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span className="eyebrow">Imposter test results</span>
              <span
                className={`chip ${
                  band === 'match'
                    ? 'chip-success'
                    : band === 'rushed'
                    ? 'chip-warning'
                    : 'chip-danger'
                }`}
              >
                {band === 'match' ? 'Matched Person A' : 'Imposter Blocked'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, margin: '12px 0 16px' }}>
              <h1 style={{ fontSize: '3rem', margin: 0 }}>
                {Math.round(result.similarity * 100)}%
              </h1>
              <span className="text-muted">cadence similarity</span>
            </div>

            <p className="body-text text-muted" style={{ marginBottom: 20 }}>
              {band === 'match'
                ? 'Unusual result: Person B had near-identical hold durations and inter-key latency.'
                : 'Imposter successfully stopped! Person B’s neuromuscular typing rhythm diverged decisively from Person A’s enrolled baseline.'}
            </p>

            <div style={{ display: 'flex', gap: 12 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setPhase('personB');
                  setResult(null);
                  resetTypingState();
                }}
              >
                Test another Person B →
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setPhase('explain');
                  setPersonASessions([]);
                  setPassageIndex(0);
                  setResult(null);
                  resetTypingState();
                }}
              >
                Start from scratch
              </button>
              <Link href="/demo" className="btn btn-text">
                Back to typing lab
              </Link>
            </div>
          </div>

          {/* Radar polygon chart */}
          <div className="panel" style={{ padding: '24px' }}>
            <span className="eyebrow">5D Multidimensional Overlay</span>
            <h3 style={{ margin: '8px 0 16px' }}>Person A (Baseline) vs Person B (Live)</h3>
            <RadarChart
              baselineRaw={personARaw}
              liveRaw={result.liveVector}
              baselineNorm={result.baselineNorm}
              liveNorm={result.liveNorm}
              featureDeltas={result.featureDeltas}
            />
          </div>

          {/* Table of signals */}
          <div className="panel" style={{ padding: '20px' }}>
            <div style={{ fontWeight: 600, fontSize: '0.875rem', marginBottom: '12px' }}>
              Signal comparison
            </div>
            <div className="table-wrapper">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th>Signal</th>
                    <th>Person B</th>
                    <th>Person A</th>
                    <th>Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {result.featureDeltas.map(d => {
                    const pct = (100 * d.delta).toFixed(1);
                    return (
                      <tr key={d.name}>
                        <td style={{ fontWeight: 500 }}>{d.name}</td>
                        <td className="num-tabular">
                          {Math.round(d.rawLive)} {d.unit}
                        </td>
                        <td className="num-tabular text-muted">
                          {Math.round(d.rawBaseline)} {d.unit}
                        </td>
                        <td className="num-tabular">
                          <span style={{ color: d.isAnomaly ? 'var(--danger)' : 'var(--text)' }}>
                            {d.delta > 0 ? `+${pct}%` : `${pct}%`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
