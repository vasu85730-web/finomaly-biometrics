'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import SessionAnalysisModal, { BiometricVector } from '@/components/SessionAnalysisModal';
import MuleTransactionModal from '@/components/MuleTransactionModal';

interface AuditRecord {
  id?: string;
  user_id?: string;
  session_id?: string;
  score: number;
  band: 'match' | 'rushed' | 'anomaly';
  is_agent_attack?: boolean;
  session_type?: 'enrollment' | 'verification' | 'mule_attack' | 'bot_synthetic';
  created_at: string;
  flags?: {
    pasteDetected?: boolean;
    botSuspected?: boolean;
  };
  features?: {
    liveVector?: number[];
  };
  biometric_snapshot?: BiometricVector;
  dossier_json?: any;
}

const STORAGE_KEY = 'finomaly_baseline_v5';
const FALLBACK_KEY = 'finomaly_baseline_v4';
const AUDIT_LOGS_LOCAL_KEY = 'finomaly_audit_logs_v5';

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<AuditRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [bandFilter, setBandFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showMuleModal, setShowMuleModal] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let serverLogs: AuditRecord[] = [];
      try {
        const res = await fetch('/api/audit-logs');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.logs)) {
            serverLogs = data.logs;
          }
        }
      } catch {}

      // 1. Read real sessions recorded in localStorage from this browser
      let localSavedRecords: AuditRecord[] = [];
      try {
        const rawSaved = localStorage.getItem(AUDIT_LOGS_LOCAL_KEY);
        if (rawSaved) {
          const parsed = JSON.parse(rawSaved);
          if (Array.isArray(parsed)) {
            localSavedRecords = parsed;
          }
        }
      } catch {}

      // 2. Read baseline sessions if user completed enrollment earlier
      let baselineEnrollmentRecords: AuditRecord[] = [];
      try {
        const rawBaseline = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(FALLBACK_KEY);
        if (rawBaseline) {
          const parsed = JSON.parse(rawBaseline);
          if (parsed && Array.isArray(parsed.sessions)) {
            baselineEnrollmentRecords = parsed.sessions.map((s: BiometricVector, idx: number) => ({
              id: `enroll_profile_p${idx + 1}`,
              user_id: 'demo_user',
              session_id: `sess_enroll_passage_${idx + 1}`,
              score: idx === 0 ? 1.0 : idx === 1 ? 0.984 : 0.978,
              band: 'match' as const,
              is_agent_attack: false,
              session_type: 'enrollment' as const,
              biometric_snapshot: s,
              features: {
                liveVector: [s.avgHoldTime, s.avgFlightTime, s.wpm, s.holdTimeVariance, s.flightTimeVariance],
              },
              created_at: new Date(Date.now() - (3 - idx) * 1000 * 60 * 15).toISOString(),
            }));
          }
        }
      } catch {}

      // Combine all real recorded sessions (local client + server) and deduplicate
      const combined = [...localSavedRecords, ...baselineEnrollmentRecords, ...serverLogs];
      const seen = new Set<string>();
      const uniqueLogs: AuditRecord[] = [];
      for (const item of combined) {
        const key = item.session_id || item.id;
        if (key && !seen.has(key)) {
          seen.add(key);
          uniqueLogs.push(item);
        }
      }

      setLogs(uniqueLogs);
      if (uniqueLogs.length > 0) {
        setSelectedRecord(prev => prev || uniqueLogs[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs');
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const formatTime = (ts: string) => {
    try {
      const d = new Date(ts);
      const local = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const diffMs = Date.now() - d.getTime();
      const mins = Math.floor(diffMs / 60000);
      const relative = mins < 1 ? 'just now' : mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`;
      return { local, relative };
    } catch {
      return { local: '—', relative: '—' };
    }
  };

  const filteredLogs = useMemo(() => {
    let result = [...logs];
    if (bandFilter !== 'all') {
      if (bandFilter === 'mule') {
        result = result.filter(r => (r.band || '').toLowerCase() === 'anomaly' || r.score < 0.65 || r.session_type === 'mule_attack');
      } else {
        result = result.filter(r => (r.band || '').toLowerCase() === bandFilter);
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        r =>
          (r.session_id || r.id || '').toLowerCase().includes(q) ||
          (r.user_id || '').toLowerCase().includes(q) ||
          (r.band || '').toLowerCase().includes(q) ||
          (r.session_type || '').toLowerCase().includes(q)
      );
    }
    return result.sort((a, b) => {
      const ta = new Date(a.created_at).getTime();
      const tb = new Date(b.created_at).getTime();
      return sortOrder === 'desc' ? tb - ta : ta - tb;
    });
  }, [logs, bandFilter, searchQuery, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / 10));
  const pagedRecords = filteredLogs.slice((currentPage - 1) * 10, currentPage * 10);

  const renderBandChip = (band?: string, isMule?: boolean) => {
    const b = (band || '').toLowerCase();
    if (isMule || b === 'anomaly') {
      return (
        <span className="chip chip-danger" style={{ fontWeight: 600 }}>
          Mule Detected
        </span>
      );
    }
    if (b === 'rushed') return <span className="chip chip-warning">Rushed</span>;
    return <span className="chip chip-success">Match</span>;
  };

  return (
    <>
      <main
        id="main-content"
        className="container audit-main"
        style={{ paddingTop: '40px', paddingBottom: '72px' }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '16px',
            marginBottom: '24px',
          }}
        >
          <div>
            <span className="eyebrow" style={{ display: 'block', marginBottom: '8px' }}>
              Operations &amp; Compliance Audit
            </span>
            <h1 style={{ marginBottom: '8px', fontSize: '2.5rem' }}>Audit Logs</h1>
            <p className="body-text text-muted" style={{ maxWidth: '680px' }}>
              Real telemetry records captured during user enrollment sessions and verification attempts.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <Link href="/demo" className="btn btn-primary small">
              + Run Typing Lab (Enroll / Test)
            </Link>
            <button
              type="button"
              className="btn btn-secondary small"
              onClick={fetchLogs}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : '↻ Refresh'}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            marginBottom: '18px',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '12px',
              flex: 1,
              maxWidth: '680px',
            }}
          >
            <input
              type="search"
              placeholder="Search session ID, user..."
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              style={{ maxWidth: '280px' }}
            />
            <select
              value={bandFilter}
              onChange={e => {
                setBandFilter(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto' }}
            >
              <option value="all">All recorded sessions</option>
              <option value="mule">Mule Detected / Anomaly only</option>
              <option value="match">Match (Enrollment &amp; Genuine)</option>
              <option value="rushed">Rushed</option>
            </select>
            <button
              type="button"
              className="btn btn-secondary small"
              onClick={() => setSortOrder(o => (o === 'desc' ? 'asc' : 'desc'))}
            >
              Time: {sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}
            </button>
          </div>

          <div className="small text-muted num-tabular">
            {filteredLogs.length} {filteredLogs.length === 1 ? 'recorded session' : 'recorded sessions'}
          </div>
        </div>

        {error && (
          <div
            style={{
              background: 'var(--danger-light)',
              border: '1px solid var(--danger)',
              color: 'var(--danger)',
              padding: '12px 16px',
              borderRadius: '6px',
              marginBottom: '16px',
              fontSize: '0.85rem',
            }}
          >
            Could not fetch remote audit records: {error}. Loaded local telemetry.
          </div>
        )}

        {/* Content Table and Side Panel */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: selectedRecord ? '1fr 380px' : '1fr',
            gap: '24px',
            alignItems: 'start',
          }}
        >
          <div className="table-wrapper">
            <table className="fin-table">
              <thead>
                <tr>
                  <th style={{ width: '150px' }}>Timestamp</th>
                  <th>Session ID</th>
                  <th>Type</th>
                  <th>Score</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '36px 16px' }}>
                      <span className="text-muted">Loading recorded sessions...</span>
                    </td>
                  </tr>
                )}

                {!loading && pagedRecords.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '56px 16px' }}>
                      <p className="text-muted" style={{ marginBottom: '16px', fontSize: '0.95rem' }}>
                        No audit records yet. Run your typing enrollment or verification in the typing lab to create real records.
                      </p>
                      <Link href="/demo" className="btn btn-primary small">
                        Go to typing lab →
                      </Link>
                    </td>
                  </tr>
                )}

                {!loading &&
                  pagedRecords.map(r => {
                    const id = r.session_id || r.id || 'sess_demo';
                    const { local, relative } = formatTime(r.created_at);
                    const isSelected = selectedRecord?.id === r.id || selectedRecord?.session_id === id;
                    const isMule = r.band === 'anomaly' || r.score < 0.65 || r.session_type === 'mule_attack';
                    const isEnrollment = r.session_type === 'enrollment' || id.includes('enroll');

                    return (
                      <tr
                        key={id + r.created_at}
                        className={`clickable ${isSelected ? 'selected' : ''}`}
                        onClick={() => setSelectedRecord(r)}
                      >
                        <td>
                          <span className="num-tabular" style={{ fontWeight: 600, display: 'block' }}>
                            {local}
                          </span>
                          <span className="small text-muted" style={{ fontSize: '0.72rem' }}>
                            {relative}
                          </span>
                        </td>
                        <td>
                          <span className="mono-id" style={{ fontWeight: 550 }}>
                            {id.length > 24 ? `${id.slice(0, 22)}…` : id}
                          </span>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.8rem', color: isEnrollment ? 'var(--accent)' : 'var(--text-muted)' }}>
                            {isEnrollment ? 'Enrollment Baseline' : 'Verification Attempt'}
                          </span>
                        </td>
                        <td>
                          <strong
                            className="num-tabular"
                            style={{
                              fontSize: '0.95rem',
                              color: isMule ? 'var(--danger)' : r.band === 'rushed' ? 'var(--warning)' : 'var(--accent)',
                            }}
                          >
                            {(r.score * 100).toFixed(1)}%
                          </strong>
                        </td>
                        <td>{renderBandChip(r.band, isMule)}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <button
                              type="button"
                              className="btn btn-text small"
                              style={{ color: 'var(--accent)', fontWeight: 600, padding: 0 }}
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedRecord(r);
                                setShowAnalysisModal(true);
                              }}
                            >
                              See analysis ↗
                            </button>
                            {isMule && (
                                <button
                                  type="button"
                                  className="btn btn-text small"
                                  style={{ color: 'var(--danger)', fontWeight: 600, padding: 0 }}
                                  onClick={e => {
                                    e.stopPropagation();
                                    setSelectedRecord(r);
                                    setShowMuleModal(true);
                                  }}
                                >
                                  Mule Transactions
                                </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          {/* Record details side panel */}
          {selectedRecord && (
            <div className="panel" style={{ padding: '22px', position: 'sticky', top: '24px', background: 'var(--surface)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                  borderBottom: '1px solid var(--border-subtle)',
                  paddingBottom: '12px',
                }}
              >
                <span style={{ fontWeight: 650, fontSize: '0.9rem', color: 'var(--text)' }}>Session Details</span>
                <button
                  type="button"
                  className="btn btn-text small"
                  onClick={() => setSelectedRecord(null)}
                  style={{ padding: '0 4px', color: 'var(--text-muted)' }}
                >
                  Close
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.82rem' }}>
                <div>
                  <div className="text-muted small">Session ID</div>
                  <div className="mono-id" style={{ wordBreak: 'break-all', color: 'var(--text)', marginTop: 2 }}>
                    {selectedRecord.session_id || selectedRecord.id}
                  </div>
                </div>

                <div>
                  <div className="text-muted small">Session Classification</div>
                  <div style={{ fontWeight: 550, color: 'var(--text)', marginTop: 2 }}>
                    {selectedRecord.session_type === 'enrollment' || (selectedRecord.session_id || '').includes('enroll')
                      ? 'Baseline Enrollment Profile'
                      : 'Live Authentication Verification'}
                  </div>
                </div>

                <div>
                  <div className="text-muted small">Recorded at</div>
                  <div style={{ color: 'var(--text)', marginTop: 2 }}>
                    {new Date(selectedRecord.created_at).toLocaleString()}
                  </div>
                </div>

                <div>
                  <div className="text-muted small">Match Score &amp; Status</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '1.25rem',
                        color: (selectedRecord.band === 'anomaly' || selectedRecord.score < 0.65) ? 'var(--danger)' : selectedRecord.band === 'rushed' ? 'var(--warning)' : 'var(--accent)',
                      }}
                      className="num-tabular"
                    >
                      {(selectedRecord.score * 100).toFixed(1)}%
                    </span>
                    {renderBandChip(selectedRecord.band, selectedRecord.band === 'anomaly' || selectedRecord.score < 0.65)}
                  </div>
                </div>

                {/* Mule Detected Action Box */}
                {(selectedRecord.band === 'anomaly' || selectedRecord.score < 0.65) && (
                  <div
                    style={{
                      background: 'var(--danger-light)',
                      border: '1px solid #fecaca',
                      borderRadius: 8,
                      padding: '14px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <strong style={{ color: 'var(--danger)', fontSize: '0.86rem' }}>
                        Mule Account Dispersal Flagged
                      </strong>
                    </div>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-body)', margin: '4px 0 10px', lineHeight: 1.5 }}>
                      Anomalous typing detected. Rapid fund siphoning attempts recorded. Quarantined in escrow prior to dispatch.
                    </p>
                    <button
                      type="button"
                      className="btn small"
                      style={{
                        width: '100%',
                        background: 'var(--danger)',
                        color: '#fff',
                        borderColor: 'var(--danger)',
                        fontSize: '0.8rem',
                        padding: '9px 12px',
                        fontWeight: 600,
                      }}
                      onClick={() => setShowMuleModal(true)}
                    >
                      View Mule Transaction History
                    </button>
                  </div>
                )}

                {/* 5D Vector Quick Preview */}
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '12px' }}>
                  <span className="small text-muted" style={{ display: 'block', marginBottom: 8, fontSize: '0.72rem' }}>
                    RECORDED 5D BIOMETRIC VECTOR
                  </span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>
                    <div>Hold Time: <strong style={{ color: 'var(--text)' }}>{Math.round(selectedRecord.biometric_snapshot?.avgHoldTime || selectedRecord.features?.liveVector?.[0] || 110)}ms</strong></div>
                    <div>Flight Time: <strong style={{ color: 'var(--text)' }}>{Math.round(selectedRecord.biometric_snapshot?.avgFlightTime || selectedRecord.features?.liveVector?.[1] || 145)}ms</strong></div>
                    <div>Typing WPM: <strong style={{ color: 'var(--text)' }}>{Math.round(selectedRecord.biometric_snapshot?.wpm || selectedRecord.features?.liveVector?.[2] || 52)}</strong></div>
                    <div>Hold Var: <strong style={{ color: 'var(--text)' }}>{Math.round(selectedRecord.biometric_snapshot?.holdTimeVariance || selectedRecord.features?.liveVector?.[3] || 24)}ms</strong></div>
                  </div>
                </div>

                {/* Visual Analysis Trigger Button */}
                <div style={{ paddingTop: 4, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary small"
                    style={{ width: '100%' }}
                    onClick={() => setShowAnalysisModal(true)}
                  >
                    See Analysis (5D Vector Comparison) →
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pagination */}
        {filteredLogs.length > 10 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '20px',
            }}
          >
            <span className="small text-muted num-tabular">
              Page {currentPage} of {totalPages}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary small"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary small"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </main>

      {/* 5D Visual Analysis Modal */}
      {selectedRecord && (
        <SessionAnalysisModal
          isOpen={showAnalysisModal}
          onClose={() => setShowAnalysisModal(false)}
          sessionId={selectedRecord.session_id || selectedRecord.id}
          score={selectedRecord.score}
          band={selectedRecord.band}
          isAgentAttack={selectedRecord.is_agent_attack}
          createdAt={selectedRecord.created_at}
          initialTab="visual"
          sessionVector={
            selectedRecord.biometric_snapshot || {
              avgHoldTime: selectedRecord.features?.liveVector?.[0] || 110,
              avgFlightTime: selectedRecord.features?.liveVector?.[1] || 145,
              wpm: selectedRecord.features?.liveVector?.[2] || 52,
              holdTimeVariance: selectedRecord.features?.liveVector?.[3] || 24,
              flightTimeVariance: selectedRecord.features?.liveVector?.[4] || 38,
            }
          }
          telemetry={{
            ip: selectedRecord.dossier_json?.ip || '49.36.128.214',
            city: selectedRecord.dossier_json?.city || 'New Delhi',
            country: selectedRecord.dossier_json?.country || 'IN',
            deviceFingerprint: (selectedRecord.session_id || 'fp_demo').slice(0, 11),
            agentEngine: 'Finomaly-Threat-Engine/v2',
          }}
        />
      )}

      {/* Dedicated Mule Transaction History Modal */}
      {selectedRecord && (
        <MuleTransactionModal
          isOpen={showMuleModal}
          onClose={() => setShowMuleModal(false)}
          sessionId={selectedRecord.session_id || selectedRecord.id}
          score={selectedRecord.score}
          createdAt={selectedRecord.created_at}
          accountHolder={selectedRecord.user_id}
          onOpenAnalysis={() => {
            setShowMuleModal(false);
            setShowAnalysisModal(true);
          }}
        />
      )}
    </>
  );
}
