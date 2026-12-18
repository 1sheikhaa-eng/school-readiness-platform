-- اختبارات الحوكمة والصلاحيات على قاعدة البيانات (تشغيل: npm run test:db)
-- كل اختبار يطبع PASS أو يُفشل التشغيل كاملا.
\set ON_ERROR_STOP 1

-- ---------- تهيئة بيانات اختبار (بصلاحية الخدمة، auth.uid() = null) ----------
insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-0000000000a1','lead@test'),       -- مسؤولة التقويم (مستوى المجمع)
 ('00000000-0000-0000-0000-0000000000a2','member_a@test'),   -- عضو فريق مدرسة A
 ('00000000-0000-0000-0000-0000000000a3','reviewer_a@test'), -- مراجع داخلي مدرسة A
 ('00000000-0000-0000-0000-0000000000a4','tech@test'),       -- مسؤول تقني
 ('00000000-0000-0000-0000-0000000000a5','principal_b@test');-- مديرة مدرسة B

insert into schools(id, name_ar) values
 ('00000000-0000-0000-0000-00000000000a','مدرسة أ'),
 ('00000000-0000-0000-0000-00000000000b','مدرسة ب');

insert into role_assignments(user_id, role, school_id) values
 ('00000000-0000-0000-0000-0000000000a1','quality_lead', null),
 ('00000000-0000-0000-0000-0000000000a2','team_member', '00000000-0000-0000-0000-00000000000a'),
 ('00000000-0000-0000-0000-0000000000a3','internal_reviewer', '00000000-0000-0000-0000-00000000000a'),
 ('00000000-0000-0000-0000-0000000000a4','tech_admin', null),
 ('00000000-0000-0000-0000-0000000000a5','school_principal', '00000000-0000-0000-0000-00000000000b');

insert into academic_years(id,label,starts_on,ends_on) values ('00000000-0000-0000-0000-0000000000b1','TEST','2026-08-01','2027-06-30');
insert into standards_frameworks(id,title,issuer,version_label,source_title)
 values ('00000000-0000-0000-0000-0000000000f1','إطار اختبار','جهة اختبار','v-test','وثيقة اختبار');
insert into evaluation_cycles(id,academic_year_id,name,framework_id,is_current)
 values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b1','دورة اختبار','00000000-0000-0000-0000-0000000000f1',true);
insert into standard_nodes(id,framework_id,parent_id,level,official_code,official_text,source_page,provenance) values
 ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000f1',null,'domain','T-D','مجال اختبار','1','official'),
 ('00000000-0000-0000-0000-000000000051','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d1','standard','T-S','معيار اختبار','1','official'),
 ('00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000051','indicator','T-I','مؤشر اختبار','2','official');

insert into drive_connections(id,owner_id,google_email,refresh_token_enc,scopes)
 values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000a1','x@test','SECRET','drive.readonly');
insert into drive_roots(id,connection_id,folder_id,school_id) values
 ('00000000-0000-0000-0000-000000000071','00000000-0000-0000-0000-0000000000e1','FA','00000000-0000-0000-0000-00000000000a'),
 ('00000000-0000-0000-0000-000000000072','00000000-0000-0000-0000-0000000000e1','FB','00000000-0000-0000-0000-00000000000b');
insert into documents(id,root_id,school_id,drive_file_id,name,mime_type,status) values
 ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-000000000071','00000000-0000-0000-0000-00000000000a','1','تقرير أ','application/pdf','extracted'),
 ('00000000-0000-0000-0000-0000000000b0','00000000-0000-0000-0000-000000000072','00000000-0000-0000-0000-00000000000b','2','تقرير ب','application/pdf','extracted');
insert into document_versions(id,document_id,page_texts,page_count) values
 ('00000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000a0','{نص}',1);

create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text,''), false);
end $$;

-- ---------- 1) عزل بيانات المدارس ----------
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
\o
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from documents;
  if n <> 1 then raise exception 'FAIL isolation: member of A sees % documents', n; end if;
  raise notice 'PASS 1: عضو مدرسة أ يرى وثائق مدرسته فقط';
end $$;
reset role;

-- ---------- 2) الرمز المشفر لا يُقرأ من الواجهة ----------
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
\o
set role authenticated;
do $$ begin
  begin
    perform refresh_token_enc from drive_connections;
    raise exception 'FAIL token readable';
  exception when insufficient_privilege then
    raise notice 'PASS 2: رمز Drive المشفر غير قابل للقراءة من الواجهة';
  end;
end $$;
reset role;

-- ---------- 3) فصل الإعداد عن الاعتماد ----------
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
\o
set role authenticated;
insert into evidence_links(id,document_id,version_id,node_id,school_id,classification)
 values ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000a9',
         '00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-00000000000a','primary_strong');
do $$ begin
  begin
    update evidence_links set status='approved' where id='00000000-0000-0000-0000-000000000011';
    raise exception 'FAIL member approved evidence';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 3a: عضو الفريق لا يعتمد الشاهد (%)', sqlerrm;
  end;
end $$;
-- لا يُدرج شاهد لمدرسة أخرى
do $$ begin
  begin
    insert into evidence_links(document_id,version_id,node_id,school_id)
     values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000a9',
             '00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-00000000000b');
    raise exception 'FAIL cross-school insert';
  exception when insufficient_privilege then
    raise notice 'PASS 3b: لا يمكن ربط شاهد بمدرسة خارج الصلاحية';
  end;
end $$;
reset role;

-- لا يعتمد قبل المراجعة
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
\o
set role authenticated;
do $$ begin
  begin
    update evidence_links set status='approved' where id='00000000-0000-0000-0000-000000000011';
    raise exception 'FAIL approved without review';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 3c: لا يعتمد الشاهد قبل مراجعته';
  end;
end $$;
reset role;

-- المراجع يراجع، ثم مسؤولة التقويم تعتمد
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
\o
set role authenticated;
update evidence_links set status='reviewed' where id='00000000-0000-0000-0000-000000000011';
reset role;
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
\o
set role authenticated;
update evidence_links set status='approved' where id='00000000-0000-0000-0000-000000000011';
do $$ declare s text; begin
  select status into s from evidence_links where id='00000000-0000-0000-0000-000000000011';
  if s <> 'approved' then raise exception 'FAIL approve flow'; end if;
  raise notice 'PASS 3d: مسار إعداد ← مراجعة ← اعتماد يعمل';
end $$;

-- ---------- 4) تعديل شاهد معتمد يتطلب سببا ويعيده للمراجعة ----------
do $$ begin
  begin
    update evidence_links set pages='{3}' where id='00000000-0000-0000-0000-000000000011';
    raise exception 'FAIL edit approved evidence w/o reason';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 4a: تعديل شاهد معتمد دون سبب مرفوض';
  end;
end $$;
update evidence_links set pages='{3}', change_reason='تصحيح رقم الصفحة' where id='00000000-0000-0000-0000-000000000011';
do $$ declare s text; begin
  select status into s from evidence_links where id='00000000-0000-0000-0000-000000000011';
  if s <> 'in_review' then raise exception 'FAIL status after edit: %', s; end if;
  raise notice 'PASS 4b: التعديل أعاد الشاهد للمراجعة';
end $$;
reset role;

-- ---------- 5) الأحكام: لا اعتماد دون شاهد معتمد، والتعديل بمبرر ----------
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
\o
set role authenticated;
insert into assessments(id,node_id,school_id,cycle_id,state)
 values ('00000000-0000-0000-0000-0000000000ac','00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000c1','not_evaluated');
update assessments set state='estimated', practice_level=3, practice_rationale='ملاحظات صفية موثقة'
 where id='00000000-0000-0000-0000-0000000000ac';
reset role;
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
\o
set role authenticated;
do $$ begin
  begin
    update assessments set status='approved' where id='00000000-0000-0000-0000-0000000000ac';
    raise exception 'FAIL approved assessment without approved evidence';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 5a: لا يعتمد حكم مؤشر دون شاهد معتمد (الشاهد الوحيد عاد للمراجعة)';
  end;
end $$;
reset role;
-- إعادة المراجعة والاعتماد ثم اعتماد الحكم
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
\o
set role authenticated;
update evidence_links set status='reviewed' where id='00000000-0000-0000-0000-000000000011';
reset role;
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
\o
set role authenticated;
update evidence_links set status='approved' where id='00000000-0000-0000-0000-000000000011';
update assessments set status='approved' where id='00000000-0000-0000-0000-0000000000ac';
do $$ begin
  begin
    update assessments set practice_level=4 where id='00000000-0000-0000-0000-0000000000ac';
    raise exception 'FAIL changed score w/o reason';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 5b: تغيير درجة معتمدة دون مبرر مرفوض';
  end;
end $$;
update assessments set practice_level=4, change_reason='ملاحظات ميدانية إضافية' where id='00000000-0000-0000-0000-0000000000ac';
do $$ declare s text; begin
  select status into s from assessments where id='00000000-0000-0000-0000-0000000000ac';
  if s = 'approved' then raise exception 'FAIL still approved after change'; end if;
  raise notice 'PASS 5c: تغيير الدرجة ألغى الاعتماد السابق (%)', s;
end $$;
do $$ begin
  begin
    update assessments set practice_level=2 where id='00000000-0000-0000-0000-0000000000ac';
    raise exception 'FAIL reused old reason';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 5d: لا يعاد استخدام مبرر سابق لتعديل جديد';
  end;
end $$;
reset role;

-- ---------- 6) المسؤول التقني لا يعتمد ولا يسند أدوارا قيادية ----------
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
\o
set role authenticated;
do $$ declare n int; begin
  update assessments set status='approved' where id='00000000-0000-0000-0000-0000000000ac';
  get diagnostics n = row_count;
  if n > 0 then raise exception 'FAIL tech admin approved'; end if;
  raise notice 'PASS 6a: المسؤول التقني لا يصل إلى الأحكام أصلا';
end $$;
do $$ begin
  begin
    insert into role_assignments(user_id, role) values ('00000000-0000-0000-0000-0000000000a4','quality_lead');
    raise exception 'FAIL tech admin escalated';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 6b: المسؤول التقني لا يمنح نفسه دورا قياديا';
  end;
end $$;
reset role;

-- ---------- 7) المهمة لا تُغلق بلا شاهد إنجاز ----------
do $$ begin
  begin
    insert into tasks(title, status) values ('مهمة', 'done');
    raise exception 'FAIL task done without evidence';
  exception when check_violation then
    raise notice 'PASS 7: لا تغلق مهمة دون شاهد إنجاز';
  end;
end $$;

-- ---------- 8) السجل الرقابي مسجل وغير قابل للتعديل ----------
do $$ declare n int; begin
  select count(*) into n from audit_log where table_name='assessments' and reason='ملاحظات ميدانية إضافية';
  if n = 0 then raise exception 'FAIL audit reason not captured'; end if;
  begin
    delete from audit_log;
    raise exception 'FAIL audit deletable';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 8: السجل الرقابي يحفظ السبب ولا يقبل الحذف';
  end;
end $$;

-- ---------- 9) المعايير الرسمية تتطلب رقم الصفحة، والوزن الرسمي يتطلب مرجعا ----------
do $$ begin
  begin
    insert into standard_nodes(framework_id,parent_id,level,official_text,provenance)
     values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000051','indicator','بلا صفحة','official');
    raise exception 'FAIL official without page';
  exception when check_violation then null; end;
  begin
    insert into standard_nodes(framework_id,parent_id,level,official_text,source_page,official_weight)
     values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000051','indicator','وزن','3',5);
    raise exception 'FAIL weight without source';
  exception when check_violation then null; end;
  raise notice 'PASS 9: لا يدخل بند رسمي دون صفحة ولا وزن دون مرجع';
end $$;

-- ---------- 10) الشاهد الورقي: المراجِعة تضيفه، والاعتماد للمعتمِدات فقط ----------
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
\o
set role authenticated;
do $$ begin
  insert into paper_evidence(id,school_id,node_id,title,location)
   values ('00000000-0000-0000-0000-0000000000e9','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000091','ملف ورقي','مكتب الوكيلة');
  begin
    update paper_evidence set status='approved' where id='00000000-0000-0000-0000-0000000000e9';
    raise exception 'FAIL reviewer approved paper evidence';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    insert into portfolio_links(school_id,section,title,url) values ('00000000-0000-0000-0000-00000000000a','ملفات','رابط','https://x.test');
    raise exception 'FAIL reviewer added portfolio link';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
\o /dev/null
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
\o
set role authenticated;
do $$ declare st text; appr uuid; begin
  update paper_evidence set status='approved' where id='00000000-0000-0000-0000-0000000000e9';
  select status, approved_by into st, appr from paper_evidence where id='00000000-0000-0000-0000-0000000000e9';
  if st <> 'approved' or appr is null then raise exception 'FAIL lead could not approve'; end if;
  insert into portfolio_links(school_id,section,title,url) values ('00000000-0000-0000-0000-00000000000a','ملفات إنجاز المعلمات','سيرة','https://x.test');
  begin
    insert into portfolio_links(school_id,section,title,url) values ('00000000-0000-0000-0000-00000000000a','ملفات','رابط','http://x.test');
    raise exception 'FAIL non-https link';
  exception when check_violation then null; end;
  raise notice 'PASS 10: الشاهد الورقي يعتمده المعتمِد فقط، وروابط الإنجاز للمعتمِدات وبـ https';
end $$;
reset role;

\echo 'ALL DB GOVERNANCE TESTS PASSED'
