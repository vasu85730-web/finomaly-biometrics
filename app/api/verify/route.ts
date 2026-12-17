/**
 * app/api/verify/route.ts
 *
 * Central verification endpoint.
 * - Accepts a 5D biometric vector + score + band from the client
 * - Generates local behavioral telemetry dossier on Anomaly / Rushed events
 * - Persists verified session records to memory store and Supabase audit_logs
 * - Falls back gracefully when Supabase credentials are not configured
 */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { recordAuditLogInMemory } from '@/lib/auditLogStore';

export interface VerifyPayload {
  userId?: string;
  sessionId?: string;
  score: number; // 0.0 – 1.0
  band: 'match' | 'rushed' | 'anomaly';
  isAgentAttack?: boolean;
  biometricSnapshot: {
    wpm: number;
    avgHoldTime: number;
    avgFlightTime: number;
    holdTimeVariance: number;
    flightTimeVariance: number;
  };
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    '0.0.0.0'
  );
}

function shaShort(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

export async function POST(req: NextRequest) {
  let body: VerifyPayload;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const {
    score,
    band,
    isAgentAttack = false,
    biometricSnapshot,
    userId = 'demo_user',
    sessionId,
  } = body;

  const clientIp = getClientIp(req);
  const userAgent = req.headers.get('user-agent') ?? 'unknown';

  const dossier =
    band === 'anomaly' || band === 'rushed'
      ? {
          ip: clientIp,
          device_fingerprint: `fp_${shaShort(`${clientIp}:${userAgent}`)}`,
          user_agent_hash: `ua_${shaShort(userAgent)}`,
          risk_score: Math.round((1 - Math.max(0, Math.min(1, score))) * 100),
          threat_verdict: band === 'anomaly' ? 'HIGH_RISK' : 'STEP_UP_REQUIRED',
          flight_velocity_ms: Math.round(biometricSnapshot.avgFlightTime ?? 0),
          dom_integrity: isAgentAttack ? 'synthetic_or_untrusted' : 'verified_browser',
          autonomous_mitigations:
            band === 'anomaly'
              ? ['outflow_frozen_pre_dispatch', 'step_up_fido2_required', 'audit_log_flagged']
              : ['step_up_challenge_requested'],
          generated_at: new Date().toISOString(),
        }
      : null;

  const auditRecord = {
    id: `audit_verify_${Date.now()}`,
    user_id: userId,
    session_id: sessionId ?? `session_${Date.now()}`,
    score: parseFloat(Number(score).toFixed(4)),
    band,
    session_type: (band === 'anomaly' ? 'mule_attack' : 'verification') as
      | 'verification'
      | 'mule_attack',
    is_agent_attack: isAgentAttack,
    biometric_snapshot: biometricSnapshot,
    features: {
      liveVector: [
        biometricSnapshot.avgHoldTime,
        biometricSnapshot.avgFlightTime,
        biometricSnapshot.wpm,
        biometricSnapshot.holdTimeVariance,
        biometricSnapshot.flightTimeVariance,
      ],
    },
    dossier_json: dossier,
    created_at: new Date().toISOString(),
  };

  recordAuditLogInMemory(auditRecord);

  if (supabase) {
    supabase
      .from('audit_logs')
      .insert(auditRecord)
      .then(({ error }) => {
        if (error) {
          console.warn('[Finomaly] Supabase insert failed:', error.message);
        }
      });
  }

  return NextResponse.json({
    success: true,
    band,
    score,
    dossier,
    auditLogged: Boolean(supabase),
  });
}
