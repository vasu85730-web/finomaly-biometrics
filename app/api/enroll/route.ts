import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { recordAuditLogInMemory } from '@/lib/auditLogStore';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId = 'demo_user', sessionId, passageIndex = 0, vector, score = 1.0 } = body;

    if (!vector) {
      return NextResponse.json({ error: 'Missing biometric vector' }, { status: 400 });
    }

    const numericScore = typeof score === 'number' ? parseFloat(score.toFixed(4)) : 1.0;
    const sessId = sessionId || `sess_enroll_passage_${passageIndex + 1}_${Date.now().toString().slice(-4)}`;

    const auditRecord = {
      id: `audit_enroll_${Date.now()}_${passageIndex}`,
      user_id: userId,
      session_id: sessId,
      score: numericScore,
      band: 'match' as const,
      session_type: 'enrollment' as const,
      is_agent_attack: false,
      biometric_snapshot: {
        avgHoldTime: Number(vector.avgHoldTime) || 110,
        avgFlightTime: Number(vector.avgFlightTime) || 145,
        wpm: Number(vector.wpm) || 52,
        holdTimeVariance: Number(vector.holdTimeVariance) || 24,
        flightTimeVariance: Number(vector.flightTimeVariance) || 38,
      },
      features: {
        liveVector: [
          Number(vector.avgHoldTime) || 110,
          Number(vector.avgFlightTime) || 145,
          Number(vector.wpm) || 52,
          Number(vector.holdTimeVariance) || 24,
          Number(vector.flightTimeVariance) || 38,
        ],
      },
      created_at: new Date().toISOString(),
    };

    // Save to in-memory store
    recordAuditLogInMemory(auditRecord);

    // Save to Supabase if connected
    if (supabase) {
      supabase
        .from('audit_logs')
        .insert(auditRecord)
        .then(({ error }) => {
          if (error) {
            console.warn('[Enroll API] Supabase insert failed:', error.message);
          }
        });
    }

    return NextResponse.json({
      success: true,
      record: auditRecord,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Internal error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
