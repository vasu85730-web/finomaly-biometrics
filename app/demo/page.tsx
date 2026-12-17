'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import RhythmStrip from '@/components/RhythmStrip';
import LiveTranslationPanel from '@/components/LiveTranslationPanel';
import RadarChart from '@/components/RadarChart';
import SessionAnalysisModal from '@/components/SessionAnalysisModal';
import MuleTransactionModal from '@/components/MuleTransactionModal';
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
  Band,
} from './biometrics2';

const STORAGE_KEY = 'finomaly_baseline_v5';
const FALLBACK_KEY = 'finomaly_baseline_v4';

const PASSAGES = [
  'The internet was originally developed as a decentralized communication network. Over several decades it evolved from a small academic experiment into a global infrastructure connecting billions of people across every nation on the planet.',
  'Machine learning enables computers to learn patterns from data without being explicitly programmed. Algorithms trained on large datasets can recognize images, translate languages, and detect fraud in financial transactions.',
  'Behavioral biometrics studies uniquely identifying patterns in human activity. Unlike physical biometrics such as fingerprints, behavioral signals like typing rhythm evolve continuously and remain uniquely your own.',
];

const VERIFY_PASSPHRASE = 'behavioral authentication protects accounts where passwords cannot reach';

interface AuthResult {
  similarity: number;
  liveVector: RawVector;
  liveNorm: NormVector;
  baselineNorm: NormVector;
  featureDeltas: FeatureDelta[];
  isAgentAttack?: boolean;
}

export default function DemoPage() {
  const [phase, setPhase] = useState<'enroll' | 'verify' | 'result'>('enroll');
  const [baselineSessions, setBaselineSessions] = useState<RawVector[]>([]);
  const [passageIndex, setPassageIndex] = useState(0); // 0, 1, 2
  const [typedText, setTypedText] = useState('');
  const [pasteDetected, setPasteDetected] = useState(false);
  const [consentChecked, setConsentChecked] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [authResult, setAuthResult] = useState<AuthResult | null>(null);
  const [selectedSignalIdx, setSelectedSignalIdx] = useState(0);
  const [showRadar, setShowRadar] = useState(true);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showMuleModal, setShowMuleModal] = useState(false);
  const [lastSessionId, setLastSessionId] = useState('sess_live');

  // Keystroke telemetry tracking
  const [, setLastTick] = useState(0);
  const downMap = useRef(new Map<string, number>());
  const keystrokesRef = useRef<KeystrokeEvent[]>([]);
  const flightsRef = useRef<FlightEvent[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const lastUpTimeRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Check saved baseline on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.sessions) && parsed.sessions.length >= 1) {
          setBaselineSessions(parsed.sessions);
          setPhase('verify');
        }
      }
    } catch {}
  }, []);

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
  const canSavePassage = wc >= 20 && keystrokesRef.current.length >= 20 && consentChecked;
  const canVerify = typedText.trim().length >= 20 && keystrokesRef.current.length >= 8;

  // Save baseline passage
  const handleSavePassage = async () => {
    if (!canSavePassage) return;
    const duration = startTimeRef.current ? performance.now() - startTimeRef.current : 3000;
    const vector = extractRawVector({
      keystrokes: keystrokesRef.current,
      flights: flightsRef.current,
      totalDurationMs: duration,
      charCount: typedText.length,
    });

    const newSessions = [...baselineSessions, vector];
    setBaselineSessions(newSessions);

    // Compute realistic progressive match score for enrollment session
    const baselineAnchor = baselineSessions.length > 0 ? averageRawVectors(baselineSessions) : vector;
    const enrollScore = passageIndex === 0
      ? 1.0
      : hybridSimilarity(normaliseVector(baselineAnchor), normaliseVector(vector));

    const enrollRecord = {
      id: `audit_enroll_${Date.now()}_p${passageIndex + 1}`,
      user_id: 'demo_user',
      session_id: `sess_enroll_passage_${passageIndex + 1}`,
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

    // Store in browser client audit logs cache
    try {
      const stored = localStorage.getItem('finomaly_audit_logs_v5');
      const list = stored ? JSON.parse(stored) : [];
      localStorage.setItem('finomaly_audit_logs_v5', JSON.stringify([enrollRecord, ...list].slice(0, 50)));
    } catch {}

    // Send to backend endpoint
    try {
      await fetch('/api/enroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: 'demo_user',
          sessionId: `sess_enroll_passage_${passageIndex + 1}`,
          passageIndex,
          score: enrollScore,
          vector: enrollRecord.biometric_snapshot,
        }),
      });
    } catch (err) {
      console.warn('Failed to record enrollment session in backend', err);
    }

    if (passageIndex < 2) {
      setPassageIndex(i => i + 1);
      resetTypingState();
    } else {
      // Completed all 3 baseline sessions!
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 5, sessions: newSessions }));
      } catch {}
      setPhase('verify');
      resetTypingState();
    }
  };

  // Run verification
  const handleVerify = async () => {
    if (!canVerify) return;
    setIsVerifying(true);

    const duration = startTimeRef.current ? performance.now() - startTimeRef.current : 3000;
    const liveVector = extractRawVector({
      keystrokes: keystrokesRef.current,
      flights: flightsRef.current,
      totalDurationMs: duration,
      charCount: typedText.length,
    });

    const baselineRaw = averageRawVectors(baselineSessions);
    const baselineNorm = normaliseVector(baselineRaw);
    const liveNorm = normaliseVector(liveVector);
    const similarity = hybridSimilarity(baselineNorm, liveNorm);
    const featureDeltas = computeFeatureDeltas(baselineRaw, liveVector);
    const band = scoreToBand(similarity);
    const currentSessionId = `sess_verify_${Date.now().toString().slice(-6)}`;
    setLastSessionId(currentSessionId);

    const verifyRecord = {
      id: `audit_verify_${Date.now()}`,
      user_id: 'demo_user',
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

    // Store in browser client audit logs cache
    try {
      const stored = localStorage.getItem('finomaly_audit_logs_v5');
      const list = stored ? JSON.parse(stored) : [];
      localStorage.setItem('finomaly_audit_logs_v5', JSON.stringify([verifyRecord, ...list].slice(0, 50)));
    } catch {}

    // Call server verify endpoint
    try {
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
      if (res.ok) {
        await res.json();
      }
    } catch (e) {
      console.warn('API verify request failed', e);
    }

    setAuthResult({
      similarity,
      liveVector,
      liveNorm,
      baselineNorm,
      featureDeltas,
      isAgentAttack: false,
    });
    setIsVerifying(false);
    setPhase('result');
  };

  const handleResetProfile = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(FALLBACK_KEY);
    } catch {}
    setBaselineSessions([]);
    setPassageIndex(0);
    setAuthResult(null);
    setPhase('enroll');
    resetTypingState();
  };

  const baselineRaw = useMemo(
    () => (baselineSessions.length > 0 ? averageRawVectors(baselineSessions) : null),
    [baselineSessions]
  );

  const stepNumber = phase === 'enroll' ? 0 : phase === 'verify' ? 1 : 2;
  const currentPassageText = phase === 'enroll' ? PASSAGES[passageIndex] : VERIFY_PASSPHRASE;
  const band = authResult ? scoreToBand(authResult.similarity) : 'match';
  const selectedFeature = authResult ? authResult.featureDeltas[selectedSignalIdx] : null;

  return (
    <>
      <main id="main-content" className="container lab-main">
        {/* Page Heading */}
        <div className="page-heading">
          <div>
            <span className="eyebrow">Workspace / typing lab</span>
            <h1>
              Your rhythm.
              <br />
              <span className="serif-word">Under the microscope.</span>
            </h1>
            <p className="text-muted">Build a profile, type again, and look at the differences.</p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Link className="btn btn-secondary" href="/challenge">
              Test with a friend →
            </Link>
          </div>
        </div>

        {/* Stepper */}
        <ol className="lab-stepper" aria-label="Verification progress">
          {['Build your profile', 'Type a fresh sample', 'Explore the result'].map((label, idx) => (
            <li
              key={label}
              className={idx === stepNumber ? 'current' : idx < stepNumber ? 'complete' : ''}
              aria-current={idx === stepNumber ? 'step' : undefined}
            >
              <span>{idx < stepNumber ? '✓' : `0${idx + 1}`}</span>
              {label}
            </li>
          ))}
        </ol>

        {/* Main Grid: Typing Panel + Aside (Steps 0 and 1) */}
        {phase !== 'result' && (
          <div className="lab-grid">
            <section className="panel typing-panel">
              <div className="section-topline">
                <span className="eyebrow">
                  {phase === 'enroll'
                    ? `Baseline / passage ${passageIndex + 1} of 3`
                    : 'Verification / fresh sample'}
                </span>
                <span className="chip chip-neutral">
                  {phase === 'enroll' ? 'Learning your timing' : 'Comparing against profile'}
                </span>
              </div>

              <h2>{phase === 'enroll' ? 'Make yourself comfortable.' : 'Type the verification phrase.'}</h2>
              <p className="text-muted small">
                {phase === 'enroll'
                  ? 'Type at your usual pace. This is not a speed test.'
                  : 'Type this single sentence to authenticate against your enrolled baseline.'}
              </p>

              {/* Passage indicator dots */}
              {phase === 'enroll' && (
                <div className="passage-dots" aria-label={`Passage ${passageIndex + 1} of 3`}>
                  {[0, 1, 2].map(i => (
                    <span key={i} className={i <= passageIndex ? 'filled' : ''} />
                  ))}
                </div>
              )}

              {/* Reference text box */}
              <div className="passage-box">
                <span className="eyebrow">Text to type</span>
                <p>{currentPassageText}</p>
              </div>

              {/* Textarea */}
              <label className="input-label" htmlFor="typing-input">
                Your typing area{' '}
                <span className="text-muted">
                  {phase === 'enroll' ? '20 words minimum' : 'Natural cadence'}
                </span>
              </label>

              <textarea
                id="typing-input"
                ref={textareaRef}
                rows={phase === 'enroll' ? 5 : 3}
                placeholder="Start here. Keep it natural."
                value={typedText}
                onChange={e => setTypedText(e.target.value)}
                onKeyDown={handleKeyDown}
                onKeyUp={handleKeyUp}
                onPaste={handlePaste}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                disabled={isVerifying}
              />

              {pasteDetected && (
                <div style={{ color: 'var(--danger)', fontSize: '0.8125rem', marginTop: 8 }}>
                  Zero-telemetry event detected: paste intercepted. Please type manually so timing can be analyzed.
                </div>
              )}

              {phase === 'enroll' && (
                <label className="consent-line">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={e => setConsentChecked(e.target.checked)}
                  />
                  <span>
                    I agree to save my numeric typing profile in this browser and send timing metrics to the configured demo backend.
                  </span>
                </label>
              )}

              {/* Typing Actions */}
              <div className="typing-actions">
                <div className="small text-muted" aria-live="polite">
                  {phase === 'enroll' ? (
                    <>
                      {wc} / 20 words
                      <div className="input-progress">
                        <span style={{ width: `${Math.min(100, (wc / 20) * 100)}%` }} />
                      </div>
                    </>
                  ) : (
                    <span>{typedText.length} characters captured</span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {phase === 'enroll' ? (
                    <button
                      className="btn btn-primary"
                      disabled={!canSavePassage}
                      onClick={handleSavePassage}
                    >
                      {passageIndex < 2 ? 'Save & next passage →' : 'Complete profile & continue →'}
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary"
                      disabled={!canVerify || isVerifying}
                      onClick={() => handleVerify()}
                    >
                      {isVerifying ? 'Analyzing rhythm...' : 'Analyze sample →'}
                    </button>
                  )}
                </div>
              </div>

              {phase === 'verify' && (
                <div style={{ marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn-text small"
                    onClick={handleResetProfile}
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Reset and re-enroll baseline profile
                  </button>
                </div>
              )}
            </section>

            {/* Aside: Rhythm Strip + Live Translation Pipeline + Note */}
            <aside className="lab-aside">
              <RhythmStrip
                keystrokes={keystrokesRef.current}
                flights={flightsRef.current}
                textLength={typedText.length}
                durationMs={startTimeRef.current ? Math.max(0, performance.now() - startTimeRef.current) : 0}
              />

              {/* LIVE TRANSLATION PIPELINE */}
              <LiveTranslationPanel
                keystrokes={keystrokesRef.current}
                flights={flightsRef.current}
                textLength={typedText.length}
                durationMs={startTimeRef.current ? Math.max(0, performance.now() - startTimeRef.current) : 0}
                baselineRaw={baselineRaw}
              />

              <div className="aside-note">
                <span className="eyebrow">A useful detail</span>
                <h3>
                  {phase === 'enroll'
                    ? 'Consistency takes a few samples.'
                    : 'Real-time biometric comparison.'}
                </h3>
                <p className="small text-muted">
                  {phase === 'enroll'
                    ? 'We average three passages so a single pause has less influence. Pause if you need to; don’t try to perform.'
                    : 'The hybrid similarity engine uses 5D cosine correlation weighted by an Euclidean distance penalty.'}
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* Step 2: Result Layout */}
        {phase === 'result' && authResult && (
          <div className="result-layout">
            {/* Left: Result Summary */}
            <section className={`result-summary panel result-${band}`}>
              <div className="section-topline">
                <span className="eyebrow">Verification result</span>
                <span
                  className={`chip ${
                    band === 'match'
                      ? 'chip-success'
                      : band === 'rushed'
                      ? 'chip-warning'
                      : 'chip-danger'
                  }`}
                >
                  {band === 'match'
                    ? 'Identity match'
                    : band === 'rushed'
                    ? 'Rushed state'
                    : 'Anomaly detected'}
                </span>
              </div>

              <div className="score-display">
                <strong>{Math.round(authResult.similarity * 100)}%</strong>
                <span>similarity score</span>
              </div>

              <div className="score-track" aria-hidden="true">
                <div
                  className="score-fill"
                  style={{ width: `${Math.round(authResult.similarity * 100)}%` }}
                />
                <span className="threshold-marker" style={{ left: '65%' }}>
                  <small>65%</small>
                </span>
                <span className="threshold-marker" style={{ left: '85%' }}>
                  <small>85%</small>
                </span>
              </div>

              <div className="score-labels" aria-hidden="true">
                <span>Anomaly (&lt;65%)</span>
                <span>Rushed (65–84%)</span>
                <span>Match (85%+)</span>
              </div>

              <h2>
                {band === 'match'
                  ? 'Your typing rhythm matched your baseline.'
                  : band === 'rushed'
                  ? 'Your cadence showed noticeable variation.'
                  : 'Behavioral signature deviated significantly.'}
              </h2>

              <p className="text-muted small">
                {band === 'match'
                  ? 'Hold times and inter-key transitions aligned closely with your 3-passage profile.'
                  : band === 'rushed'
                  ? 'Key flight timings or hold variations differed from your typical resting baseline.'
                  : 'Neuromuscular timings diverged sharply from the enrolled model, indicating a different typist or automated injection.'}
              </p>

              {authResult.isAgentAttack && (
                <div
                  style={{
                    background: 'var(--danger-light)',
                    border: '1px solid var(--danger)',
                    padding: '12px 14px',
                    borderRadius: 6,
                    color: 'var(--danger)',
                    fontSize: '0.82rem',
                    marginTop: 14,
                  }}
                >
                  <strong>AI Agent Telemetry Intercepted:</strong> Credential injection with synthetic micro-intervals was detected and rejected by the 5D engine.
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                <button
                  type="button"
                  className="btn btn-secondary small"
                  onClick={() => setShowAnalysisModal(true)}
                >
                  Open 5D Visual Analysis
                </button>
                {band === 'anomaly' && (
                  <button
                    type="button"
                    className="btn small"
                    style={{
                      background: 'var(--danger)',
                      color: '#fff',
                      borderColor: 'var(--danger)',
                    }}
                    onClick={() => setShowMuleModal(true)}
                  >
                    View Intercepted Mule Transactions
                  </button>
                )}
              </div>
            </section>

            {/* Right: Signal Explorer */}
            <section className="signal-explorer panel">
              <div className="section-topline">
                <span className="eyebrow">5D Feature breakdown</span>
                <span className="small text-muted">Cosine × Euclidean model</span>
              </div>

              <div className="signal-tabs">
                {authResult.featureDeltas.map((f, idx) => (
                  <button
                    key={f.name}
                    type="button"
                    className={selectedSignalIdx === idx ? 'selected' : ''}
                    onClick={() => setSelectedSignalIdx(idx)}
                  >
                    <span>{f.name}</span>
                    <strong>{f.unit === 'wpm' ? Math.round(f.rawLive) : Math.round(f.rawLive)} {f.unit}</strong>
                  </button>
                ))}
              </div>

              {selectedFeature && (
                <div className="signal-detail">
                  <div>
                    <div>
                      <span className="eyebrow">Selected signal</span>
                      <h3>{selectedFeature.name}</h3>
                      <p className="text-muted small">
                        Baseline: <strong>{Math.round(selectedFeature.rawBaseline)} {selectedFeature.unit}</strong> | Sample: <strong>{Math.round(selectedFeature.rawLive)} {selectedFeature.unit}</strong>
                      </p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span className="eyebrow">Delta</span>
                      <h3 style={{ color: selectedFeature.isAnomaly ? 'var(--danger)' : 'var(--text)' }}>
                        {selectedFeature.delta > 0 ? `+${(selectedFeature.delta * 100).toFixed(1)}%` : `${(selectedFeature.delta * 100).toFixed(1)}%`}
                      </h3>
                    </div>
                  </div>

                  <div className="comparison-bars" style={{ marginTop: 16 }}>
                    <div className="comparison-row">
                      <span>Baseline</span>
                      <div>
                        <span
                          style={{
                            width: `${Math.min(100, (authResult.baselineNorm[selectedSignalIdx] || 0) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="num-tabular">
                        {Math.round(selectedFeature.rawBaseline)} {selectedFeature.unit}
                      </span>
                    </div>

                    <div className="comparison-row">
                      <span>Live sample</span>
                      <div>
                        <span
                          style={{
                            width: `${Math.min(100, (authResult.liveNorm[selectedSignalIdx] || 0) * 100)}%`,
                            background: selectedFeature.isAnomaly ? 'var(--danger)' : 'var(--accent)',
                          }}
                        />
                      </div>
                      <span className="num-tabular">
                        {Math.round(selectedFeature.rawLive)} {selectedFeature.unit}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Toggle 5D Radar */}
              <div style={{ marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-text technical-toggle"
                  onClick={() => setShowRadar(!showRadar)}
                  aria-expanded={showRadar}
                >
                  {showRadar ? 'Hide' : 'Show'} full 5D vector radar polygon {showRadar ? '↑' : '+'}
                </button>

                {showRadar && (
                  <RadarChart
                    baselineRaw={baselineRaw}
                    liveRaw={authResult.liveVector}
                    baselineNorm={authResult.baselineNorm}
                    liveNorm={authResult.liveNorm}
                    featureDeltas={authResult.featureDeltas}
                  />
                )}
              </div>

              {/* Live Translation Pipeline View in Results */}
              <LiveTranslationPanel
                keystrokes={keystrokesRef.current}
                flights={flightsRef.current}
                textLength={typedText.length}
                durationMs={startTimeRef.current ? Math.max(0, performance.now() - startTimeRef.current) : 0}
                baselineRaw={baselineRaw}
              />

              {/* Actions */}
              <div className="result-actions" style={{ marginTop: 24 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setAuthResult(null);
                    setPhase('verify');
                    resetTypingState();
                  }}
                >
                  Try another sample →
                </button>
                <Link href="/challenge" className="btn btn-secondary">
                  Hand it to a friend →
                </Link>
                <Link href="/audit" className="text-link">
                  Open server audit log →
                </Link>
              </div>
            </section>
          </div>
        )}
      </main>



      {/* 5D Visual Session Analysis Modal */}
      {authResult && (
        <SessionAnalysisModal
          isOpen={showAnalysisModal}
          onClose={() => setShowAnalysisModal(false)}
          sessionId={lastSessionId}
          score={authResult.similarity}
          band={band}
          isAgentAttack={authResult.isAgentAttack}
          sessionVector={authResult.liveVector}
          baselineVector={baselineRaw}
          initialTab="visual"
        />
      )}

      {/* Mule Transaction History Modal */}
      {authResult && band === 'anomaly' && (
        <MuleTransactionModal
          isOpen={showMuleModal}
          onClose={() => setShowMuleModal(false)}
          sessionId={lastSessionId}
          score={authResult.similarity}
          onOpenAnalysis={() => {
            setShowMuleModal(false);
            setShowAnalysisModal(true);
          }}
        />
      )}
    </>
  );
}
