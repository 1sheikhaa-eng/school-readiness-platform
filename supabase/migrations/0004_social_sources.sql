-- قنوات التواصل (قناة تلجرام عامة، ومحادثات واتساب المصدَّرة إلى Drive) كمصادر للشواهد
create table if not exists social_sources (
  id uuid primary key default gen_random_uuid(),
  root_id uuid not null references drive_roots(id) on delete cascade,
  kind text not null check (kind in ('telegram', 'whatsapp')),
  ref text not null,
  title text,
  state jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'active', 'done', 'failed')),
  status_detail text,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  unique (kind, ref)
);
alter table social_sources enable row level security;
drop policy if exists social_read on social_sources;
create policy social_read on social_sources for select using (has_role(r_reviewers()));
drop trigger if exists social_sources_audit on social_sources;
create trigger social_sources_audit after insert or update or delete on social_sources for each row execute function audit_trigger();
