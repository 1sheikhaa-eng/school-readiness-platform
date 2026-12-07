# دليل الإعداد والنشر والربط مع Google Drive

يستغرق الإعداد نحو 45 دقيقة، ويحتاج ثلاثة حسابات مجانية: Supabase (قاعدة البيانات)، وVercel (الاستضافة)، وGoogle Cloud (ربط Drive).

## 1) قاعدة البيانات (Supabase)

1. أنشئي مشروعا جديدا في https://supabase.com واختاري منطقة قريبة (مثل Frankfurt أو أقرب منطقة متاحة للمملكة)، وكلمة مرور قوية لقاعدة البيانات.
2. من SQL Editor نفذي الملفين بالترتيب:
   - `supabase/migrations/0001_core_schema.sql`
   - `supabase/migrations/0002_security_rls_audit.sql`
3. من Authentication → Sign In / Providers: أبقي Email مفعلا وعطلي «Allow new users to sign up» حتى لا ينشئ أحد حسابا دون دعوة.
4. من Authentication → URL Configuration: اجعلي Site URL رابط المنصة، وأضيفي `https://<رابط-المنصة>/auth/callback` إلى Redirect URLs.
5. أنشئي حسابك من Authentication → Users → Add user، ثم نفذي `supabase/bootstrap-first-admin.sql` بعد وضع بريدك فيه.
6. من Project Settings → API انسخي: Project URL، وPublishable key، وSecret key.

## 2) الاستضافة (Vercel)

1. من https://vercel.com/new استوردي المستودع `school-readiness-platform`.
2. أضيفي متغيرات البيئة الموجودة في `.env.example`:
   - `NEXT_PUBLIC_SUPABASE_URL` و`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` و`SUPABASE_SECRET_KEY` من الخطوة السابقة.
   - `APP_BASE_URL`: رابط المنصة النهائي (مثل `https://xxx.vercel.app`).
   - `TOKEN_ENCRYPTION_KEY`: الناتج من `openssl rand -base64 32`.
   - `CRON_SECRET`: الناتج من `openssl rand -hex 24`.
   - `GOOGLE_CLIENT_ID` و`GOOGLE_CLIENT_SECRET` من الخطوة التالية.
3. انشري المشروع. تعمل المزامنة الدورية يوميا الساعة 2 فجرا بتوقيت UTC (الخامسة صباحا بتوقيت السعودية) عبر `vercel.json`. الخطة المجانية تسمح بمزامنة واحدة يوميا؛ ويمكن دائما الضغط على «مزامنة الآن» من صفحة ربط Drive.

## 3) ربط Google Drive (OAuth بصلاحية قراءة فقط)

> معرّف العميل (Client ID) الحالي مضمّن في الكود لأنه عام؛ يكفي ضبط `GOOGLE_CLIENT_SECRET` في Vercel. يمكن تجاوزه بضبط `GOOGLE_CLIENT_ID`.


1. في https://console.cloud.google.com أنشئي مشروعا، ثم فعّلي **Google Drive API** من APIs & Services → Library.
2. من OAuth consent screen:
   - إذا كان المجمع يستخدم **Google Workspace** فاختاري نوع **Internal**. هذا الخيار يقصر الدخول على حسابات المجمع ولا يحتاج مراجعة من Google.
   - إذا كانت الحسابات شخصية (gmail.com) فاختاري External وأضيفي الحساب المستخدم في Test users. صلاحية `drive.readonly` مصنفة لدى Google صلاحية مقيدة، والنشر الكامل لتطبيق External يتطلب مراجعة أمنية من Google، لذلك يُنصح بحساب Workspace.
   - الصلاحيات المطلوبة: `.../auth/drive.readonly` و`openid` و`email` فقط.
3. من Credentials → Create credentials → OAuth client ID → Web application:
   - Authorized redirect URI: `https://<رابط-المنصة>/api/drive/callback`
4. انسخي Client ID وClient secret إلى Vercel، ثم أعيدي النشر.
5. في المنصة: من **ربط Google Drive** اضغطي «ربط حساب Google»، ثم أضيفي رابط كل مجلد شواهد وحددي المدرسة التي يخصها.

### توصيات الأمان للمجلدات
- استخدمي حسابا مؤسسيا مخصصا للشواهد، وشاركي معه المجلدات المعتمدة فقط بصلاحية «عارض».
- لا تجعلي أي مجلد «لكل من لديه الرابط».
- اجعلي لكل مدرسة مجلدا مستقلا، لأن المنصة لا تحتسب شاهد مدرسة لمدرسة أخرى.

## 4) أول استخدام

1. **الهيكل والمستخدمون**: أضيفي المدارس كما في تراخيصها، ثم المراحل، ثم العام والدورة الحالية وموعد الزيارة.
2. **مكتبة المعايير**: نزّلي القالب، وعبّئيه من الوثيقة الرسمية المعتمدة (النص حرفيا مع رقم الصفحة)، ثم استورديه واعتمديه، واربطيه بالدورة من صفحة الهيكل.
3. **ربط Drive**: أضيفي المجلدات واضغطي «مزامنة الآن».
4. ادعي الفريق من صفحة الهيكل والمستخدمون، وأسندي لكل منهم الدور والنطاق المناسبين.

## التشغيل المحلي للمطورين

```bash
npm install
npm run db:local          # Supabase محلي (يتطلب Docker)
cp .env.example .env.local  # واملئي القيم المحلية التي يطبعها الأمر السابق
npm run seed:local        # بيانات اختبار وهمية (محلي فقط)
npm run dev
npm test                  # اختبارات المحركات
npm run test:db           # اختبارات الحوكمة على Postgres
```
