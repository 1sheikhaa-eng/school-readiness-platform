-- =====================================================================
-- الملف الإداري: السجلات المرجعية، اللجان والمجالس، الاجتماعات والقرارات
-- =====================================================================

create table committees (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  kind text not null default 'committee' check (kind in ('committee', 'council', 'team')),
  purpose text,
  duties text,
  chair_title text,              -- صفة الرئيسة كما في الدليل التنظيمي
  secretary_title text,          -- صفة المقررة
  formation_ref text,            -- رابط قرار التشكيل
  formation_document_id uuid references documents(id) on delete set null,
  plan_ref text,                 -- رابط خطة اللجنة
  plan_document_id uuid references documents(id) on delete set null,
  meetings_plan text,            -- الخطة الزمنية للاجتماعات
  related_codes text[] not null default '{}',
  provenance provenance not null default 'school_defined',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

create table committee_members (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references committees(id) on delete cascade,
  full_name text not null,
  title text,                    -- الصفة الوظيفية
  member_role text not null default 'member' check (member_role in ('chair', 'secretary', 'member')),
  sort_order int not null default 0
);
create index on committee_members(committee_id);

create table committee_meetings (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references committees(id) on delete cascade,
  meeting_no int,
  held_on date,
  place text,
  agenda text,
  discussion text,
  recommendations text,
  attendees text[] not null default '{}',
  absentees text[] not null default '{}',
  minutes_ref text,
  minutes_document_id uuid references documents(id) on delete set null,
  status text not null default 'planned' check (status in ('planned', 'held', 'cancelled')),
  created_at timestamptz not null default now()
);
create index on committee_meetings(committee_id);

create table meeting_decisions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references committee_meetings(id) on delete cascade,
  decision text not null,
  owner_name text,
  due_on date,
  done_note text,
  status text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  created_at timestamptz not null default now()
);
create index on meeting_decisions(meeting_id);

create table admin_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  folder_no int not null,
  folder_title text not null,
  title text not null,
  owner_suggested text,
  components text,
  for_evaluation text,
  owner_name text,
  status text not null default 'not_checked'
    check (status in ('not_checked', 'present', 'missing', 'needs_update', 'conditional', 'confidential')),
  location_ref text,
  document_id uuid references documents(id) on delete set null,
  last_updated date,
  action_needed text,
  source text not null default 'دليل ملفات المدرسة والتقويم الذاتي – مدرسة الأبناء',
  sort_order int not null default 0,
  unique (school_id, title)
);

-- الصلاحيات: يقرأ الداخليون مدرستهم، ويكتب المراجعون والمعتمدون
do $$
declare t text;
begin
  foreach t in array array['committees','admin_records'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (can_read_school(school_id))', t || '_read', t);
    execute format('create policy %I on %I for all using (has_role(r_reviewers(), school_id)) with check (has_role(r_reviewers(), school_id))', t || '_write', t);
  end loop;
end $$;

alter table committee_members enable row level security;
create policy cm_read on committee_members for select using (exists (select 1 from committees c where c.id = committee_id and can_read_school(c.school_id)));
create policy cm_write on committee_members for all
  using (exists (select 1 from committees c where c.id = committee_id and has_role(r_reviewers(), c.school_id)))
  with check (exists (select 1 from committees c where c.id = committee_id and has_role(r_reviewers(), c.school_id)));

alter table committee_meetings enable row level security;
create policy mt_read on committee_meetings for select using (exists (select 1 from committees c where c.id = committee_id and can_read_school(c.school_id)));
create policy mt_write on committee_meetings for all
  using (exists (select 1 from committees c where c.id = committee_id and has_role(r_reviewers(), c.school_id)))
  with check (exists (select 1 from committees c where c.id = committee_id and has_role(r_reviewers(), c.school_id)));

alter table meeting_decisions enable row level security;
create policy md_read on meeting_decisions for select using (exists (
  select 1 from committee_meetings m join committees c on c.id = m.committee_id where m.id = meeting_id and can_read_school(c.school_id)));
create policy md_write on meeting_decisions for all
  using (exists (select 1 from committee_meetings m join committees c on c.id = m.committee_id where m.id = meeting_id and has_role(r_reviewers(), c.school_id)))
  with check (exists (select 1 from committee_meetings m join committees c on c.id = m.committee_id where m.id = meeting_id and has_role(r_reviewers(), c.school_id)));

-- السجل الرقابي
do $$
declare t text;
begin
  foreach t in array array['committees','committee_members','committee_meetings','meeting_decisions','admin_records'] loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_trigger()', t || '_audit', t);
  end loop;
end $$;
