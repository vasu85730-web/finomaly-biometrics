-- ============================================================
-- Finomaly — Continuous Behavioral Identity Audit Logs Table
-- Run this in the Supabase SQL editor (or via supabase db push)
-- ============================================================

create table if not exists public.audit_logs (
  id              uuid primary key default gen_random_uuid(),
  user_id         text            not null default 'demo_user',
  session_id      text            not null default 'session_' || extract(epoch from now())::bigint,
  score           numeric(5,4)    not null,   -- 0.0000 – 1.0000
  band            text            not null check (band in ('match', 'rushed', 'anomaly')),
  session_type    text            not null default 'verification',
  is_agent_attack boolean         not null default false,

  -- 5D biometric snapshot (zero typed text / zero PII)
  biometric_snapshot jsonb,
  features        jsonb,

  -- Telemetry dossier snapshot (null for verified match events)
  dossier_json    jsonb,

  created_at      timestamptz     not null default now()
);

create index if not exists idx_audit_logs_band       on public.audit_logs (band);
create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_user_id    on public.audit_logs (user_id);

alter table public.audit_logs enable row level security;

create policy "Service role can insert audit logs"
  on public.audit_logs for insert
  using (true)
  with check (true);

create policy "Service role can read audit logs"
  on public.audit_logs for select
  using (true);
