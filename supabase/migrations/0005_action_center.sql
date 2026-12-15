-- مركز النواقص والإنجاز: نماذج بسيطة تُسند لمنسوبات المدرسة برابط خاص (دون حساب)،
-- وتُفحص إجاباتها آليا بصرامة قبل قبولها، ثم تراجعها المسؤولة وتقبلها أو تعيدها.
-- آمن لإعادة التشغيل.

create table if not exists action_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  node_codes text[] not null default '{}',
  template_key text not null,
  title text not null,
  guidance text,                       -- ما المطلوب فعليا، يظهر للمكلفة أعلى النموذج
  assignee_name text not null,
  assignee_title text,
  assignee_phone text,
  due_on date,
  token text not null unique,          -- رابط النموذج السري (يولده الخادم)
  status text not null default 'assigned'
    check (status in ('assigned', 'opened', 'submitted', 'returned', 'accepted', 'cancelled')),
  responses jsonb not null default '{}'::jsonb,
  check_result jsonb,                  -- نتيجة الفحص الآلي لآخر محاولة
  attempts int not null default 0,     -- محاولات الإرسال المرفوضة آليا والمقبولة
  opened_at timestamptz,
  submitted_at timestamptz,
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists action_items_school_status on action_items(school_id, status);

alter table action_items enable row level security;
drop policy if exists action_items_read on action_items;
create policy action_items_read on action_items for select using (can_read_school(school_id));
drop policy if exists action_items_write on action_items;
create policy action_items_write on action_items for all
  using (has_role(r_reviewers(), school_id)) with check (has_role(r_reviewers(), school_id));

drop trigger if exists action_items_audit on action_items;
create trigger action_items_audit after insert or update or delete on action_items
  for each row execute function audit_trigger();
