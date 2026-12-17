export interface AuditLogItem {
  id: string;
  user_id: string;
  session_id: string;
  score: number;
  band: 'match' | 'rushed' | 'anomaly';
  is_agent_attack?: boolean;
  session_type?: 'enrollment' | 'verification' | 'mule_attack' | 'bot_synthetic';
  biometric_snapshot: {
    wpm: number;
    avgHoldTime: number;
    avgFlightTime: number;
    holdTimeVariance: number;
    flightTimeVariance: number;
  };
  features?: {
    liveVector?: number[];
  };
  dossier_json?: any;
  created_at: string;
}

// In-memory buffer for real recorded sessions (no hardcoded fake sessions)
export const memoryAuditLogs: AuditLogItem[] = [];

export function recordAuditLogInMemory(record: any) {
  // Prevent duplicate session_id insertions
  const existingIndex = memoryAuditLogs.findIndex(
    l => l.session_id === record.session_id || l.id === record.id
  );
  if (existingIndex >= 0) {
    memoryAuditLogs[existingIndex] = record;
  } else {
    memoryAuditLogs.unshift(record);
  }
  if (memoryAuditLogs.length > 100) memoryAuditLogs.pop();
}
