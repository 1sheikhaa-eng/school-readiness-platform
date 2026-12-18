-- الشواهد الورقية وروابط ملفات الإنجاز
-- 1) شاهد ورقي: ملف أو مجلد ورقي في المدرسة، يُربط بمؤشر ويُحدد مكانه الفعلي.
--    لا يظهر للمقيّم الخارجي إلا بعد اعتماد قائدة المدرسة أو مسؤولة الجودة.
-- 2) روابط ملفات الإنجاز: روابط تضيفها المسؤولة بأي عدد وتسمية (ملفات إنجاز الطالبات والمعلمات والملفات الإدارية وغيرها)
--    وتظهر في بوابة المقيّم الخارجي.
-- آمن لإعادة التشغيل.

create table if not exists paper_evidence (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  node_id uuid not null references standard_nodes(id) on delete cascade,
  title text not null,
  location text not null,               -- المكان الفعلي: الغرفة، الخزانة، رقم الملف
  owner_name text,                      -- المسؤولة عن الملف
  contents text,                        -- محتويات الملف باختصار
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists paper_evidence_school_node on paper_evidence(school_id, node_id);

alter table paper_evidence enable row level security;
drop policy if exists paper_evidence_read on paper_evidence;
create policy paper_evidence_read on paper_evidence for select using (can_read_school(school_id));
drop policy if exists paper_evidence_write on paper_evidence;
create policy paper_evidence_write on paper_evidence for all
  using (has_role(r_reviewers(), school_id)) with check (has_role(r_reviewers(), school_id));

-- الاعتماد حصرا للمعتمِدات، ويسجل من اعتمد ومتى
create or replace function paper_evidence_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    if auth.uid() is null or not has_role(r_approvers(), new.school_id) then
      raise exception 'اعتماد الشاهد الورقي لقائدة المدرسة أو مسؤولة الجودة';
    end if;
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  if new.status <> 'approved' then
    new.approved_by := null;
    new.approved_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists paper_evidence_guard on paper_evidence;
create trigger paper_evidence_guard before insert or update on paper_evidence
  for each row execute function paper_evidence_guard();
drop trigger if exists paper_evidence_audit on paper_evidence;
create trigger paper_evidence_audit after insert or update or delete on paper_evidence
  for each row execute function audit_trigger();

create table if not exists portfolio_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  section text not null,                -- تسمية القسم بحرية: ملفات إنجاز الطالبات، المعلمات، الإدارية...
  title text not null,
  url text not null check (url ~ '^https://'),
  description text,
  sort_order int not null default 0,
  show_to_evaluator boolean not null default true,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists portfolio_links_school on portfolio_links(school_id, section, sort_order);

alter table portfolio_links enable row level security;
drop policy if exists portfolio_links_read on portfolio_links;
create policy portfolio_links_read on portfolio_links for select using (can_read_school(school_id));
drop policy if exists portfolio_links_write on portfolio_links;
create policy portfolio_links_write on portfolio_links for all
  using (has_role(r_approvers(), school_id)) with check (has_role(r_approvers(), school_id));

drop trigger if exists portfolio_links_audit on portfolio_links;
create trigger portfolio_links_audit after insert or update or delete on portfolio_links
  for each row execute function audit_trigger();
