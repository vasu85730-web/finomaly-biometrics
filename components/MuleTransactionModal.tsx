'use client';

import { useMemo } from 'react';
import { getSimulatedMuleForensics } from '@/lib/simulatedMuleTransactions';

export interface MuleTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId?: string;
  score?: number;
  createdAt?: string;
  accountHolder?: string;
  onOpenAnalysis?: () => void;
}

export default function MuleTransactionModal({
  isOpen,
  onClose,
  sessionId = 'sess_mule_detected',
  score = 0.38,
  createdAt,
  accountHolder,
  onOpenAnalysis,
}: MuleTransactionModalProps) {
  const forensics = useMemo(() => {
    return getSimulatedMuleForensics(sessionId, createdAt);
  }, [sessionId, createdAt]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100003,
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
          maxWidth: 980,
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
            borderBottom: '1px solid #fecaca',
            background: 'var(--danger-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--danger)', letterSpacing: '-0.02em' }}>
                Mule Account Detected — Intercepted Transaction Trail
              </span>
              <span
                className="chip chip-danger"
                style={{ fontWeight: 600, fontSize: '0.72rem' }}
              >
                CRITICAL FRAUD ALERT · {(score * 100).toFixed(1)}% MATCH
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-body)' }}>
              Session: <span className="mono-id" style={{ color: 'var(--text)' }}>{sessionId}</span> · Account: <strong>{accountHolder || forensics.accountHolder}</strong> ({forensics.accountNumber})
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

        {/* Modal Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem 1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', background: 'var(--surface)' }}>
          {/* Executive Alert Banner */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: '1.15rem 1.4rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span className="eyebrow" style={{ color: 'var(--danger)' }}>
                Autonomous Fraud Intercept Summary
              </span>
              <span className="small text-muted">
                Pre-Dispatch Circuit Breaker
              </span>
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-body)', lineHeight: 1.6, margin: 0 }}>
              Finomaly detected an anomalous neuromuscular typing mismatch during this session.
              Following the anomalous login, <strong>₹{forensics.totalOutflowAttempted.toLocaleString()}</strong> in rapid layering transfers were attempted within {forensics.burstDurationSeconds} seconds.
              Finomaly&apos;s pre-dispatch gate intervened immediately, <strong>holding 100% of outbound transactions</strong> prior to clearing.
            </p>
          </div>

          {/* Velocity Metrics Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
            <div className="panel" style={{ padding: '1rem', background: '#ffffff' }}>
              <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>VICTIM INWARD DEPOSIT</span>
              <strong style={{ fontSize: '1.45rem', color: 'var(--text)' }} className="num-tabular">
                ₹{forensics.totalInflow.toLocaleString()}
              </strong>
              <span className="small text-muted" style={{ display: 'block', marginTop: 4, fontSize: '0.72rem' }}>
                Lump-sum IMPS credit prior to login
              </span>
            </div>

            <div className="panel" style={{ padding: '1rem', background: '#ffffff', borderLeft: '3px solid var(--danger)' }}>
              <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>RAPID OUTFLOW ATTEMPTS</span>
              <strong style={{ fontSize: '1.45rem', color: 'var(--danger)' }} className="num-tabular">
                ₹{forensics.totalOutflowAttempted.toLocaleString()}
              </strong>
              <span className="small text-muted" style={{ display: 'block', marginTop: 4, fontSize: '0.72rem' }}>
                3 rapid siphoning attempts in {forensics.burstDurationSeconds}s
              </span>
            </div>

            <div className="panel" style={{ padding: '1rem', background: '#ffffff', borderLeft: '3px solid var(--green)' }}>
              <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>FUNDS INTERCEPTED &amp; SAVED</span>
              <strong style={{ fontSize: '1.45rem', color: 'var(--green-dark)' }} className="num-tabular">
                ₹{forensics.totalFundsBlockedOrHeld.toLocaleString()}
              </strong>
              <span className="small text-muted" style={{ display: 'block', marginTop: 4, fontSize: '0.72rem' }}>
                100% of customer funds preserved
              </span>
            </div>

            <div className="panel" style={{ padding: '1rem', background: '#ffffff' }}>
              <span className="small text-muted" style={{ display: 'block', marginBottom: 4 }}>DRAIN VELOCITY WINDOW</span>
              <strong style={{ fontSize: '1.45rem', color: 'var(--warning)' }} className="num-tabular">
                {forensics.burstDurationSeconds} sec
              </strong>
              <span className="small text-muted" style={{ display: 'block', marginTop: 4, fontSize: '0.72rem' }}>
                Zero dwell time after deposit
              </span>
            </div>
          </div>

          {/* Transaction History Table */}
          <div className="panel" style={{ padding: '1.25rem', background: '#ffffff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3 style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text)', marginBottom: '3px' }}>
                  Banking Rails &amp; Real-Time Transaction Trail
                </h3>
                <p className="small text-muted">
                  Simulated banking telemetry showing incoming deposit followed by blocked layering attempts.
                </p>
              </div>
              <span className="chip chip-neutral" style={{ fontSize: '0.72rem' }}>
                Simulated Banking Telemetry
              </span>
            </div>

            <div className="table-wrapper">
              <table className="fin-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Rail &amp; Type</th>
                    <th>Beneficiary / Counterparty</th>
                    <th>Amount</th>
                    <th>Finomaly Action</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {forensics.transactions.map(tx => {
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

          {/* Autonomous Safeguards Executed */}
          <div className="panel" style={{ padding: '1.15rem 1.4rem', background: '#ffffff' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.8rem' }}>
              Autonomous Mitigation Checklist
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
              {forensics.mitigationsExecuted.map((item, idx) => (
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
          {onOpenAnalysis && (
            <button
              type="button"
              className="btn btn-secondary small"
              onClick={() => {
                onClose();
                onOpenAnalysis();
              }}
            >
              Compare 5D Vector Biometrics →
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary small"
            onClick={onClose}
            style={{ marginLeft: 'auto' }}
          >
            Close Forensics
          </button>
        </div>
      </div>
    </div>
  );
}
