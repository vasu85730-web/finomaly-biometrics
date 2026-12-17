import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { memoryAuditLogs } from '@/lib/auditLogStore';

export async function GET(req: NextRequest) {
  // If Supabase is connected, query the live table
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && data && data.length > 0) {
        return NextResponse.json({
          source: 'supabase',
          total: data.length,
          logs: data,
        });
      }
    } catch (err) {
      console.warn('[AuditLogs API] Supabase query failed, using memory fallback', err);
    }
  }

  // Fallback: return in-memory / demo audit logs
  return NextResponse.json({
    source: supabase ? 'supabase_empty' : 'local_storage_and_memory',
    supabaseConnected: Boolean(supabase),
    total: memoryAuditLogs.length,
    logs: memoryAuditLogs,
  });
}
