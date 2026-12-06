-- =====================================================================
-- الصلاحيات (RLS) والحوكمة والسجل الرقابي
-- =====================================================================

-- سبب التغيير يُرسل مع كل تعديل جوهري ويُنسخ للسجل الرقابي
alter table assessments    add column change_reason text;
alter table evidence_links add column change_reason text;
alter table gaps           add column change_reason text;
alter table tasks          add column change_reason text;
alter table role_assignments add column change_reason text;

-- ---------------------------------------------------------------------
-- دوال الصلاحيات
-- ---------------------------------------------------------------------
create or replace function public.has_role(roles app_role[], target_school uuid default null)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from role_assignments ra
    join profiles p on p.id = ra.user_id and p.is_active
    where ra.user_id = auth.uid()
      and ra.role = any(roles)
      and ra.valid_from <= now()
      and (ra.valid_until is null or ra.valid_until > now())
      and (
        ra.school_id is null                     -- صلاحية على مستوى المجمع
        or (target_school is not null and ra.school_id = target_school)
      )
  );
$$;

-- له أي دور على أي مدرسة (لقراءة البيانات العامة كالمعايير)
create or replace function public.has_any_scope(roles app_role[])
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from role_assignments ra
    join profiles p on p.id = ra.user_id and p.is_active
    where ra.user_id = auth.uid()
      and ra.role = any(roles)
      and ra.valid_from <= now()
      and (ra.valid_until is null or ra.valid_until > now())
  );
$$;

-- مجموعات الأدوار
create or replace function public.r_internal() returns app_role[] language sql immutable as $$
  select array['complex_principal','school_principal','quality_lead','team_head','domain_lead',
               'team_member','teacher','internal_reviewer','advisor']::app_role[];
$$;
create or replace function public.r_approvers() returns app_role[] language sql immutable as $$
  select array['complex_principal','school_principal','quality_lead']::app_role[];
$$;
create or replace function public.r_reviewers() returns app_role[] language sql immutable as $$
  select array['complex_principal','school_principal','quality_lead','team_head','domain_lead','internal_reviewer']::app_role[];
$$;
create or replace function public.r_preparers() returns app_role[] language sql immutable as $$
  select array['complex_principal','school_principal','quality_lead','team_head','domain_lead','team_member','teacher']::app_role[];
$$;
create or replace function public.r_managers() returns app_role[] language sql immutable as $$
  select array['complex_principal','quality_lead']::app_role[];
$$;

-- قراءة بيانات مدرسة: الأدوار الداخلية لتلك المدرسة أو على مستوى المجمع.
-- البيانات على مستوى المجمع (school_id null) يقرؤها كل الداخليين.
create or replace function public.can_read_school(target_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case when target_school is null then has_any_scope(r_internal())
              else has_role(r_internal(), target_school) end;
$$;

-- ---------------------------------------------------------------------
-- السجل الرقابي العام
-- ---------------------------------------------------------------------
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_id text := coalesce(v_new->>'id', v_old->>'id');
begin
  -- لا نسجل النصوص المستخرجة الكاملة ولا الرموز المشفرة
  v_old := v_old - 'page_texts' - 'search_text' - 'refresh_token_enc';
  v_new := v_new - 'page_texts' - 'search_text' - 'refresh_token_enc';
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  insert into audit_log(actor_id, table_name, record_id, action, old_values, new_values, reason)
  values (auth.uid(), tg_table_name, v_id, lower(tg_op), v_old, v_new,
          -- السبب يُحتسب فقط إذا أُرسل في هذه العملية (لا يُعاد استخدام سبب قديم)
          case when (v_new->>'change_reason') is distinct from (v_old->>'change_reason') then v_new->>'change_reason' end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['schools','stages','academic_years','evaluation_cycles','profiles','role_assignments',
    'standards_frameworks','standard_nodes','indicator_requirements','indicator_owners','drive_connections','drive_roots',
    'documents','evidence_links','assessments','official_results','gaps','tasks','scoring_configs']
  loop
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_trigger()', t);
  end loop;
end $$;

-- السجل لا يعدل ولا يحذف
create or replace function public.audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'السجل الرقابي غير قابل للتعديل أو الحذف'; end $$;
create trigger audit_log_immutable before update or delete on audit_log
  for each row execute function audit_immutable();

-- ---------------------------------------------------------------------
-- قواعد الحوكمة على الشواهد
-- ---------------------------------------------------------------------
create or replace function public.evidence_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.prepared_by := coalesce(auth.uid(), new.prepared_by);
    new.status := 'draft'; new.reviewed_by := null; new.approved_by := null;
    return new;
  end if;

  -- أي تعديل جوهري بعد الاعتماد يعيد الشاهد للمراجعة ويتطلب سببا
  if old.status = 'approved' and (
      new.classification is distinct from old.classification or new.pages is distinct from old.pages
      or new.version_id is distinct from old.version_id or new.requirement_ids is distinct from old.requirement_ids
      or new.node_id is distinct from old.node_id) then
    if coalesce(trim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason then
      raise exception 'تعديل شاهد معتمد يتطلب ذكر سبب جديد للتغيير';
    end if;
    if new.status = 'approved' then new.status := 'in_review'; end if;
    new.approved_by := null;
  end if;

  if new.status = 'reviewed' and old.status is distinct from 'reviewed' then
    if auth.uid() is not null and not has_role(r_reviewers(), new.school_id) then
      raise exception 'لا تملكين صلاحية مراجعة الشواهد لهذه المدرسة';
    end if;
    new.reviewed_by := auth.uid();
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    if auth.uid() is null or not has_role(r_approvers(), new.school_id) then
      raise exception 'اعتماد الشاهد مقصور على المديرة أو مسؤولة التقويم';
    end if;
    if new.reviewed_by is null then
      raise exception 'لا يعتمد الشاهد قبل مراجعته';
    end if;
    if new.classification in ('duplicate','unrelated','unverifiable','outdated') then
      raise exception 'لا يمكن اعتماد شاهد مصنف مكررا أو غير مرتبط أو متعذر التحقق أو قديما';
    end if;
    new.approved_by := auth.uid();
    new.needs_rereview := false;
  end if;

  if new.status in ('returned','rejected') and coalesce(trim(new.review_note), '') = '' then
    raise exception 'إعادة الشاهد أو رفضه تتطلب ملاحظة توضح السبب';
  end if;
  return new;
end $$;
create trigger evidence_guard before insert or update on evidence_links
  for each row execute function evidence_guard();

-- ---------------------------------------------------------------------
-- قواعد الحوكمة على الأحكام
-- ---------------------------------------------------------------------
create or replace function public.assessment_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_supporting int;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.prepared_by := coalesce(auth.uid(), new.prepared_by);
    new.status := 'draft'; new.approved_by := null; new.approved_at := null;
    return new;
  end if;

  -- تغيير الدرجة أو الحالة يتطلب مبررا موثقا، ويلغي الاعتماد السابق
  if (new.practice_level is distinct from old.practice_level
      or new.impact_level is distinct from old.impact_level
      or new.state is distinct from old.state
      or new.impact_applicable is distinct from old.impact_applicable) then
    if old.status = 'approved' or old.practice_level is not null then
      if coalesce(trim(new.change_reason), '') = '' or new.change_reason is not distinct from old.change_reason then
        raise exception 'تعديل الحكم يتطلب مبررا موثقا جديدا لهذا التعديل';
      end if;
    end if;
    if old.status = 'approved' and new.status = 'approved' then
      new.status := 'in_review'; new.approved_by := null; new.approved_at := null;
    end if;
  end if;

  if new.status = 'approved' and old.status is distinct from 'approved' then
    if auth.uid() is null or not has_role(r_approvers(), new.school_id) then
      raise exception 'اعتماد الحكم مقصور على المديرة أو مسؤولة التقويم (لا يكفي الدور التقني)';
    end if;
    if new.state in ('estimated','proven_zero') then
      select count(*) into v_supporting from evidence_links e
       where e.node_id = new.node_id and e.school_id = new.school_id
         and e.status = 'approved' and not e.needs_rereview
         and e.classification in ('primary_strong','supporting','partially_accepted');
      if v_supporting = 0 then
        raise exception 'لا يعتمد حكم على مؤشر دون شاهد معتمد واحد على الأقل يدعمه';
      end if;
    end if;
    new.approved_by := auth.uid();
    new.approved_at := now();
    new.last_reviewed_at := now();
    new.needs_review := false;
  end if;
  return new;
end $$;
create trigger assessment_guard before insert or update on assessments
  for each row execute function assessment_guard();

-- تعديل الدور التقني لا يمنح صلاحيات تربوية: منع إسناد أدوار تربوية من قبل tech_admin
create or replace function public.role_assignment_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;  -- خدمة النظام/التهيئة
  if not has_role(r_managers()) then
    if has_role(array['tech_admin']::app_role[]) then
      if tg_op <> 'DELETE' and new.role <> 'tech_admin' and new.role <> 'teacher' and new.role <> 'team_member' then
        raise exception 'مسؤول النظام التقني لا يسند أدوارا قيادية أو اعتمادية';
      end if;
    else
      raise exception 'لا تملك صلاحية إدارة الأدوار';
    end if;
  end if;
  if tg_op <> 'DELETE' then
    new.delegated_by := auth.uid();
  end if;
  return coalesce(new, old);
end $$;
create trigger role_assignment_guard before insert or update or delete on role_assignments
  for each row execute function role_assignment_guard();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger gaps_touch before update on gaps for each row execute function touch_updated_at();
create trigger tasks_touch before update on tasks for each row execute function touch_updated_at();

-- ملف شخصي تلقائي لكل مستخدم جديد
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------
-- تفعيل RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['schools','stages','academic_years','evaluation_cycles','profiles','role_assignments',
    'standards_frameworks','standard_nodes','node_relations','indicator_requirements','indicator_owners',
    'drive_connections','drive_roots','documents','document_versions','evidence_links','assessments',
    'official_results','gaps','tasks','alerts','scoring_configs','audit_log']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- الهيكل المؤسسي
create policy schools_read on schools for select using (can_read_school(id) or has_any_scope(array['tech_admin']::app_role[]));
create policy schools_write on schools for all using (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]))
  with check (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]));
create policy stages_read on stages for select using (can_read_school(school_id) or has_any_scope(array['tech_admin']::app_role[]));
create policy stages_write on stages for all using (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]))
  with check (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]));
create policy years_read on academic_years for select using (auth.uid() is not null);
create policy years_write on academic_years for all using (has_role(r_managers())) with check (has_role(r_managers()));
create policy cycles_read on evaluation_cycles for select using (auth.uid() is not null);
create policy cycles_write on evaluation_cycles for all using (has_role(r_managers())) with check (has_role(r_managers()));

-- المستخدمون
create policy profiles_read on profiles for select using (
  id = auth.uid() or has_any_scope(r_internal()) or has_any_scope(array['tech_admin']::app_role[]));
create policy profiles_self_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin on profiles for update using (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]));
create policy roles_read on role_assignments for select using (
  user_id = auth.uid() or has_role(r_managers()) or has_role(array['tech_admin']::app_role[]) or has_role(r_approvers(), school_id));
create policy roles_write on role_assignments for all using (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]))
  with check (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]));

-- المعايير: يقرؤها كل الداخليين؛ يكتبها مسؤولة التقويم ومديرة المجمع فقط
create policy fw_read on standards_frameworks for select using (has_any_scope(r_internal()));
create policy fw_write on standards_frameworks for all using (has_role(r_managers())) with check (has_role(r_managers()));
create policy nodes_read on standard_nodes for select using (has_any_scope(r_internal()));
create policy nodes_write on standard_nodes for all using (has_role(r_managers())) with check (has_role(r_managers()));
create policy rel_read on node_relations for select using (has_any_scope(r_internal()));
create policy rel_write on node_relations for all using (has_role(r_managers())) with check (has_role(r_managers()));
create policy req_read on indicator_requirements for select using (has_any_scope(r_internal()));
create policy req_write on indicator_requirements for all using (has_role(r_managers())) with check (has_role(r_managers()));
create policy owners_read on indicator_owners for select using (can_read_school(school_id));
create policy owners_write on indicator_owners for all using (has_role(r_approvers(), school_id)) with check (has_role(r_approvers(), school_id));

-- Drive: لا تُقرأ الرموز المشفرة من الواجهة إطلاقا (الوصول عبر الخادم بمفتاح الخدمة)
create policy drive_conn_read on drive_connections for select using (
  owner_id = auth.uid() or has_role(r_managers()) or has_role(array['tech_admin']::app_role[]));
-- منح الأعمدة صراحة (المنح على مستوى الجدول يتجاوز سحب عمود واحد)
revoke all on drive_connections from anon, authenticated;
grant select (id, owner_id, google_email, scopes, created_at, revoked_at) on drive_connections to authenticated;
create policy drive_roots_read on drive_roots for select using (
  can_read_school(school_id) or has_role(array['tech_admin']::app_role[]));
create policy drive_roots_write on drive_roots for all using (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]))
  with check (has_role(r_managers()) or has_role(array['tech_admin']::app_role[]));

-- الوثائق: عزل حسب المدرسة
create policy docs_read on documents for select using (can_read_school(school_id));
create policy docs_update on documents for update using (has_role(r_reviewers(), school_id) or (school_id is null and has_role(r_reviewers())));
create policy versions_read on document_versions for select using (
  exists (select 1 from documents d where d.id = document_id and can_read_school(d.school_id)));

-- الشواهد
create policy ev_read on evidence_links for select using (can_read_school(school_id));
create policy ev_insert on evidence_links for insert with check (has_role(r_preparers(), school_id));
create policy ev_update on evidence_links for update using (
  has_role(r_reviewers(), school_id) or (prepared_by = auth.uid() and status in ('draft','returned')));
create policy ev_delete on evidence_links for delete using (
  has_role(r_approvers(), school_id) or (prepared_by = auth.uid() and status = 'draft'));

-- الأحكام
create policy as_read on assessments for select using (can_read_school(school_id));
create policy as_insert on assessments for insert with check (has_role(r_reviewers(), school_id));
create policy as_update on assessments for update using (has_role(r_reviewers(), school_id));

create policy off_read on official_results for select using (can_read_school(school_id));
create policy off_write on official_results for all using (has_role(r_approvers(), school_id)) with check (has_role(r_approvers(), school_id));

-- الفجوات والمهام
create policy gaps_read on gaps for select using (can_read_school(school_id));
create policy gaps_write on gaps for insert with check (has_role(r_reviewers(), school_id));
create policy gaps_update on gaps for update using (has_role(r_reviewers(), school_id) or owner_id = auth.uid());
create policy tasks_read on tasks for select using (owner_id = auth.uid() or can_read_school(school_id));
create policy tasks_insert on tasks for insert with check (has_role(r_reviewers(), school_id));
create policy tasks_update on tasks for update using (has_role(r_reviewers(), school_id) or owner_id = auth.uid());

-- التنبيهات وإعدادات الأوزان والسجل
create policy alerts_read on alerts for select using (can_read_school(school_id));
create policy alerts_update on alerts for update using (has_role(r_reviewers(), school_id) or (school_id is null and has_role(r_reviewers())));
create policy scoring_read on scoring_configs for select using (has_any_scope(r_internal()));
create policy scoring_write on scoring_configs for all using (has_role(r_managers())) with check (has_role(r_managers()));
create policy audit_read on audit_log for select using (has_role(r_approvers()) );
