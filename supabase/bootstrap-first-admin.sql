-- يُنفذ مرة واحدة في Supabase → SQL Editor بعد إنشاء حسابك الأول من Authentication → Users.
-- استبدلي البريد ببريدك. يمنحك دور مسؤولة التقويم على مستوى المجمع، ومنه تُدار بقية الأدوار من المنصة.
insert into role_assignments (user_id, role, school_id, reason)
select id, 'quality_lead', null, 'تهيئة أول مسؤولة للنظام'
from auth.users where email = 'YOUR-EMAIL@example.com';
