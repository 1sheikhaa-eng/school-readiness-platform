-- =====================================================================
-- منصة الجاهزية للاعتماد المدرسي — المخطط الأساسي (المرحلة الأولى)
-- Postgres / Supabase. كل الجداول محمية بسياسات RLS (انظر 0002).
-- مبدأ حاكم: لا يحتوي هذا الملف على أي معايير أو رموز أو أوزان رسمية.
-- تُستورد المعايير من الوثائق الرسمية عبر واجهة الاستيراد مع ذكر المصدر والصفحة.
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------
-- الأنواع
-- ---------------------------------------------------------------------
create type app_role as enum (
  'complex_principal',   -- مديرة المجمع
  'school_principal',    -- مديرة المدرسة
  'quality_lead',        -- مسؤولة التقويم والجودة
  'team_head',           -- رئيسة فريق التقويم
  'domain_lead',         -- مسؤولة المجال
  'team_member',         -- عضو فريق التقويم
  'teacher',             -- المعلمة
  'internal_reviewer',   -- المراجع الداخلي
  'advisor',             -- المشرف التربوي / المستشار المصرح له
  'external_evaluator',  -- المقيّم الخارجي
  'tech_admin'           -- مسؤول النظام التقني (بلا صلاحيات تربوية)
);

create type node_level as enum ('domain', 'standard', 'indicator');

create type framework_status as enum ('draft', 'active', 'archived');

-- مصدر البند: رسمي من الوثيقة، أو مقترح من المنصة (يجب تمييزه دائما)
create type provenance as enum ('official', 'platform_suggested', 'school_defined');

create type document_status as enum (
  'pending_extraction', 'extracted', 'needs_ocr', 'unsupported',
  'inaccessible',   -- تعذر الوصول: غير قابل للتحقق، لا يُعد مفقودا ولا مكتملا
  'deleted', 'extraction_failed'
);

create type evidence_class as enum (
  'primary_strong',      -- شاهد أساسي قوي
  'supporting',          -- شاهد داعم
  'partially_accepted',  -- مقبول جزئيا
  'needs_completion',    -- يحتاج إلى استكمال
  'insufficient',        -- غير كاف
  'duplicate',           -- مكرر
  'contradictory',       -- متعارض مع بيانات أخرى
  'outdated',            -- قديم أو خارج النطاق الزمني
  'unrelated',           -- غير مرتبط بالمؤشر
  'unverifiable'         -- يتعذر التحقق منه
);

create type workflow_status as enum ('draft', 'in_review', 'reviewed', 'approved', 'returned', 'rejected');

-- حالات التقويم المنفصلة (لا تُدمج ولا تُستبعد بما يرفع النتيجة)
create type assessment_state as enum (
  'not_evaluated',         -- لم يتم التقويم
  'insufficient_evidence', -- أدلة غير كافية
  'data_unavailable',      -- بيانات غير متاحة
  'proven_zero',           -- صفر مثبت بالأدلة
  'estimated',             -- نتيجة تقديرية داخلية
  'not_applicable'         -- غير منطبق
);

create type requirement_dimension as enum (
  'planning', 'implementation', 'coverage', 'measurement', 'impact', 'compliance', 'other'
);

create type gap_type as enum (
  'practice', 'documentation', 'data', 'organizational', 'planning', 'execution',
  'follow_up', 'impact_measurement', 'resources', 'compliance', 'inclusion', 'consistency'
);

create type gap_status as enum ('open', 'in_progress', 'resolved_pending_verification', 'verified_closed', 'cancelled');

create type task_status as enum ('todo', 'in_progress', 'blocked', 'done_pending_evidence', 'done', 'cancelled');

create type alert_status as enum ('open', 'acknowledged', 'resolved');

-- ---------------------------------------------------------------------
-- الهيكل المؤسسي
-- ---------------------------------------------------------------------
create table schools (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_en text,
  license_no text,
  curricula text[] not null default '{}',
  languages text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table stages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name_ar text not null,
  name_en text,
  track text,           -- المسار
  department text,      -- القسم (بنين/بنات/دولي...)
  grades text[] not null default '{}',
  sort_order int not null default 0
);
create index on stages(school_id);

create table academic_years (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,   -- مثل 1447-1448 أو 2026-2027
  starts_on date not null,
  ends_on date not null,
  check (ends_on > starts_on)
);

create table evaluation_cycles (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references academic_years(id),
  name text not null,
  framework_id uuid,  -- يُربط لاحقا بإصدار المعايير المعتمد للدورة
  visit_date date,    -- موعد الزيارة الخارجية إن عُرف
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index one_current_cycle on evaluation_cycles(is_current) where is_current;

-- ---------------------------------------------------------------------
-- المستخدمون والأدوار
-- ---------------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  role app_role not null,
  school_id uuid references schools(id) on delete cascade, -- null = كل المجمع
  domain_node_id uuid,                                     -- تقييد بمجال (اختياري)
  valid_from timestamptz not null default now(),
  valid_until timestamptz,                                 -- للتفويض المؤقت
  delegated_by uuid references profiles(id),
  reason text,
  created_at timestamptz not null default now()
);
create index on role_assignments(user_id);

-- ---------------------------------------------------------------------
-- محرك المعايير (مرن، بإصدارات، غير مثبت برمجيا)
-- ---------------------------------------------------------------------
create table standards_frameworks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  issuer text not null,                 -- الجهة المصدرة كما في الوثيقة
  version_label text not null,
  approved_on date,
  source_title text not null,           -- عنوان الوثيقة المرجعية
  source_url text,
  source_document_id uuid,              -- نسخة الوثيقة في المستودع إن رُفعت
  status framework_status not null default 'draft',
  notes text,
  imported_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
alter table evaluation_cycles
  add constraint evaluation_cycles_framework_fk foreign key (framework_id) references standards_frameworks(id);

create table standard_nodes (
  id uuid primary key default gen_random_uuid(),
  framework_id uuid not null references standards_frameworks(id) on delete cascade,
  parent_id uuid references standard_nodes(id) on delete cascade,
  level node_level not null,
  official_code text,                   -- الرمز كما ورد حرفيا، ولا يُخترع
  official_text text not null,          -- النص الرسمي دون تحريف
  operational_interpretation text,      -- تفسير إجرائي (داخلي، مميز عن الرسمي)
  interpretation_provenance provenance not null default 'platform_suggested',
  source_page text,                     -- رقم الصفحة في الوثيقة المرجعية
  provenance provenance not null default 'official',
  applies_to_stages text[] not null default '{}',  -- كما ورد في المرجع
  verification_tools text[] not null default '{}',
  potential_evidence text[] not null default '{}',
  judgment_criteria text,
  official_weight numeric,              -- فقط إذا كان منشورا رسميا
  official_weight_source text,          -- مرجع الوزن (إلزامي إن وُجد وزن)
  is_critical boolean not null default false,  -- سلامة/حماية/امتثال: يمنع المتوسطات من إخفاء الفجوة
  verification_note text,               -- تنبيه "يلزم التحقق من المرجع"
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (official_weight is null or official_weight_source is not null),
  check (provenance <> 'official' or source_page is not null),
  check ((level = 'domain') = (parent_id is null))
);
create index on standard_nodes(framework_id);
create index on standard_nodes(parent_id);
alter table role_assignments
  add constraint role_assignments_domain_fk foreign key (domain_node_id) references standard_nodes(id) on delete set null;

create table node_relations (
  from_node_id uuid not null references standard_nodes(id) on delete cascade,
  to_node_id uuid not null references standard_nodes(id) on delete cascade,
  note text,
  primary key (from_node_id, to_node_id)
);

-- متطلبات الإثبات لكل مؤشر (أساس درجة اكتمال الشواهد)
create table indicator_requirements (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null references standard_nodes(id) on delete cascade,
  description text not null,
  dimension requirement_dimension not null default 'other',
  provenance provenance not null default 'platform_suggested',
  source_page text,
  internal_weight numeric not null default 1 check (internal_weight > 0),
  sort_order int not null default 0,
  check (provenance <> 'official' or source_page is not null)
);
create index on indicator_requirements(node_id);

create table indicator_owners (
  node_id uuid not null references standard_nodes(id) on delete cascade,
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  primary key (node_id, school_id)
);

-- ---------------------------------------------------------------------
-- Google Drive
-- ---------------------------------------------------------------------
create table drive_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  google_email text not null,
  refresh_token_enc text not null,  -- مشفر بـ AES-256-GCM من التطبيق، لا يُقرأ من الواجهة
  scopes text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table drive_roots (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references drive_connections(id) on delete cascade,
  folder_id text not null,
  folder_name text,
  school_id uuid references schools(id),  -- null = مستوى المجمع؛ لا يُعمَّم على المدارس
  stage_id uuid references stages(id),
  last_synced_at timestamptz,
  last_sync_summary jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (connection_id, folder_id)
);

create table documents (
  id uuid primary key default gen_random_uuid(),
  root_id uuid not null references drive_roots(id) on delete cascade,
  school_id uuid references schools(id),
  drive_file_id text not null,
  name text not null,
  mime_type text not null,
  folder_path text,
  web_view_link text,
  drive_md5 text,
  drive_modified_at timestamptz,
  drive_created_at timestamptz,
  size_bytes bigint,
  status document_status not null default 'pending_extraction',
  status_detail text,
  current_version_id uuid,
  duplicate_of uuid references documents(id),
  duplicate_kind text check (duplicate_kind in ('exact_bytes', 'exact_text', 'near_text')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (root_id, drive_file_id)
);
create index on documents(school_id);
create index on documents(status);

create table document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  drive_modified_at timestamptz,
  drive_md5 text,
  content_hash text,             -- sha256 للنص بعد التطبيع
  simhash text,                  -- بصمة 64 بت (hex) لكشف التشابه
  page_texts text[] not null default '{}',  -- نص كل صفحة/ورقة/شريحة
  page_count int not null default 0,
  word_count int not null default 0,
  language text,                 -- ar / en / mixed
  extraction_method text,
  extraction_confidence numeric check (extraction_confidence between 0 and 1),
  search_text text,              -- نص مطبّع للبحث
  created_at timestamptz not null default now()
);
create index on document_versions(document_id);
create index on document_versions(content_hash);
create index document_versions_search_trgm on document_versions using gin (search_text gin_trgm_ops);
alter table documents
  add constraint documents_current_version_fk foreign key (current_version_id) references document_versions(id) on delete set null;

-- ---------------------------------------------------------------------
-- الشواهد: ربط وثيقة (بنسخة محددة) بمؤشر لمدرسة محددة
-- ---------------------------------------------------------------------
create table evidence_links (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  version_id uuid not null references document_versions(id),  -- النسخة التي بُني عليها الحكم
  node_id uuid not null references standard_nodes(id) on delete cascade,
  school_id uuid not null references schools(id),
  stage_id uuid references stages(id),
  cycle_id uuid references evaluation_cycles(id),
  pages int[] not null default '{}',
  excerpt text,
  requirement_ids uuid[] not null default '{}',
  classification evidence_class not null default 'needs_completion',
  -- بطاقة الشاهد
  proves text,
  does_not_prove text,
  why_selected text,
  weaknesses text,
  needed_to_complete text,
  evidence_date date,            -- تاريخ الممارسة التي يثبتها الشاهد
  -- معايير الجودة (0..4 لكل معيار؛ null = لم يُقيَّم)
  q_authenticity smallint check (q_authenticity between 0 and 4),
  q_relevance smallint check (q_relevance between 0 and 4),
  q_completeness smallint check (q_completeness between 0 and 4),
  q_recency smallint check (q_recency between 0 and 4),
  q_coverage smallint check (q_coverage between 0 and 4),
  q_content smallint check (q_content between 0 and 4),
  q_source_clarity smallint check (q_source_clarity between 0 and 4),
  q_implementation smallint check (q_implementation between 0 and 4),
  q_impact smallint check (q_impact between 0 and 4),
  q_consistency smallint check (q_consistency between 0 and 4),
  -- سير العمل: فصل الإعداد عن المراجعة عن الاعتماد
  status workflow_status not null default 'draft',
  prepared_by uuid references profiles(id),
  reviewed_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  review_note text,
  needs_rereview boolean not null default false,  -- تتغير الوثيقة بعد الاعتماد
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> prepared_by),
  check (reviewed_by is null or reviewed_by <> prepared_by)
);
create index on evidence_links(node_id, school_id);
create index on evidence_links(document_id);

-- ---------------------------------------------------------------------
-- الأحكام (بطاقة التحكيم) والنتائج الرسمية
-- ---------------------------------------------------------------------
create table assessments (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null references standard_nodes(id) on delete cascade,
  school_id uuid not null references schools(id),
  stage_id uuid references stages(id),
  cycle_id uuid not null references evaluation_cycles(id),
  state assessment_state not null default 'not_evaluated',
  -- تقدير الممارسة والأثر على سلم 0..4 مع مبرر إلزامي عند الإدخال
  practice_level smallint check (practice_level between 0 and 4),
  practice_rationale text,
  impact_applicable boolean not null default true,
  impact_level smallint check (impact_level between 0 and 4),
  impact_rationale text,
  critical_judgment text,      -- الحكم النقدي
  contradictions text,
  expected_practice text,
  verification_questions text,
  -- لقطة محسوبة (يعاد حسابها من الخادم؛ لا تُعدل يدويا)
  computed jsonb,
  computed_at timestamptz,
  needs_review boolean not null default false,
  last_reviewed_at timestamptz,
  status workflow_status not null default 'draft',
  prepared_by uuid references profiles(id),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> prepared_by),
  check (practice_level is null or coalesce(length(trim(practice_rationale)), 0) > 0),
  check (impact_level is null or coalesce(length(trim(impact_rationale)), 0) > 0),
  check (state <> 'proven_zero' or practice_level = 0)
);
create unique index assessments_unique on assessments(node_id, school_id, cycle_id, coalesce(stage_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- النتائج الرسمية الواردة من الهيئة: تُحفظ منفصلة ولا تُخلط بالتقديرات الداخلية
create table official_results (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id),
  cycle_id uuid references evaluation_cycles(id),
  node_id uuid references standard_nodes(id),
  result_text text not null,       -- كما وردت حرفيا
  result_value numeric,
  issued_on date,
  source_description text not null,
  source_document_id uuid references documents(id),
  entered_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- الفجوات والمهام
-- ---------------------------------------------------------------------
create table gaps (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null references standard_nodes(id),
  school_id uuid not null references schools(id),
  stage_id uuid references stages(id),
  cycle_id uuid references evaluation_cycles(id),
  assessment_id uuid references assessments(id) on delete set null,
  gap_type gap_type not null,
  title text not null,
  what_is_missing text not null,
  why_it_matters text not null,
  root_cause_confirmed text,     -- سبب مثبت (بدليل)
  root_cause_hypothesis text,    -- فرضية تحتاج تحقق
  remediation text,
  resources_needed text,
  expected_output text,
  completion_evidence text,      -- الشاهد الذي يثبت الإنجاز
  impact_verification text,      -- كيف نتحقق من الأثر
  severity smallint not null default 2 check (severity between 1 and 4),
  urgency smallint not null default 2 check (urgency between 1 and 4),
  impact smallint not null default 2 check (impact between 1 and 4),
  owner_id uuid references profiles(id),
  due_date date,
  status gap_status not null default 'open',
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on gaps(school_id, status);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  gap_id uuid references gaps(id) on delete set null,
  node_id uuid references standard_nodes(id),
  school_id uuid references schools(id),
  owner_id uuid references profiles(id),
  due_date date,
  status task_status not null default 'todo',
  expected_evidence text,
  evidence_document_id uuid references documents(id),
  completed_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- لا تُغلق المهمة بلا شاهد إنجاز
  check (status <> 'done' or evidence_document_id is not null)
);
create index on tasks(owner_id, status);

-- ---------------------------------------------------------------------
-- التنبيهات (مع منع التكرار) والسجل الرقابي
-- ---------------------------------------------------------------------
create table alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  school_id uuid references schools(id),
  node_id uuid references standard_nodes(id),
  document_id uuid references documents(id) on delete cascade,
  message text not null,
  action_required text not null,
  dedupe_key text not null unique,
  status alert_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- إعدادات الأوزان الداخلية (ليست أوزانا رسمية) — قابلة للتعديل ومؤرخة
create table scoring_configs (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  config jsonb not null,
  is_active boolean not null default false,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create unique index one_active_scoring on scoring_configs(is_active) where is_active;

create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  table_name text not null,
  record_id text,
  action text not null,
  old_values jsonb,
  new_values jsonb,
  reason text
);
create index on audit_log(table_name, record_id);
create index on audit_log(at desc);
