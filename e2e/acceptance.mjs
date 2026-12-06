// اختبار قبول شامل عبر المتصفح على البيئة المحلية (بعد seed-local.mjs).
// التشغيل: node e2e/acceptance.mjs <base-url> <good.xlsx> <bad.xlsx> <screens-dir>
import { chromium } from "playwright-core";

const [base = "http://127.0.0.1:3000", good, bad, shots = "/tmp/shots"] = process.argv.slice(2);
const PASSWORD = "Test-Password-12345";
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
async function as(email) {
  const ctx = await browser.newContext({ locale: "ar-SA", viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login") && u.pathname !== "/"), page.click('button:has-text("دخول")')]);
  await page.waitForLoadState("networkidle");
  return { ctx, page };
}
const submit = async (page, form, label) => {
  await form.locator(`button:has-text("${label}")`).click();
  await page.waitForTimeout(1500);
  return (await form.locator('[role="status"]').innerText().catch(() => "")).trim();
};

try {
  // 1) مسؤولة التقويم: لوحة فارغة ترشد للبدء، ثم استيراد المعايير
  let { ctx, page } = await as("lead@test.local");
  check("الصفحة الرئيسة لمسؤولة التقويم هي لوحة القيادة", page.url().endsWith("/dashboard"));
  check("اللوحة الفارغة تعرض خطوات البدء لا أرقاما وهمية", (await page.innerText("body")).includes("لا توجد بيانات بعد"));

  await page.goto(`${base}/standards`);
  const importForm = page.locator("form", { has: page.locator('input[name="file"]') });
  const fill = async (file) => {
    await importForm.locator('input[name="title"]').fill("إطار اختبار");
    await importForm.locator('input[name="issuer"]').fill("جهة اختبار");
    await importForm.locator('input[name="version_label"]').fill("TEST-1");
    await importForm.locator('input[name="source_title"]').fill("وثيقة اختبار");
    await importForm.locator('input[name="file"]').setInputFiles(file);
  };
  await fill(bad);
  let msg = await submit(page, importForm, "تحقق واستيراد");
  check("رفض ملف معايير به بند رسمي بلا صفحة", msg.includes("لم يُستورد شيء") && msg.includes("الصفحة"), msg.slice(0, 120));
  await fill(good);
  msg = await submit(page, importForm, "تحقق واستيراد");
  check("استيراد ملف معايير سليم كمسودة", msg.includes("استُورد 7 بندا"), msg.slice(0, 160));
  await page.reload();
  await page.click('button:has-text("اعتماد للاستخدام")');
  await page.waitForTimeout(1000);
  await Promise.all([page.waitForURL(/\/standards\/[0-9a-f-]+$/), page.click('a:has-text("إطار اختبار")')]);
  await page.waitForLoadState("networkidle");
  check("البند الرسمي بلا رمز يظهر بتنبيه تحقق", (await page.innerText("body")).includes("بلا رمز: يلزم التحقق"));
  await page.screenshot({ path: `${shots}/02-standards.png`, fullPage: true });

  await page.goto(`${base}/settings`);
  const cycleForm = page.locator("form", { has: page.locator('input[name="id"]') }).first();
  await cycleForm.locator('select[name="framework_id"]').selectOption({ label: "إطار اختبار (TEST-1)" });
  msg = await submit(page, cycleForm, "تحديث");
  check("ربط إصدار المعايير بالدورة الحالية", msg.includes("حُدّثت"), msg);
  await ctx.close();

  // 2) عضو فريق مدرسة أ: عزل البيانات وإعداد شاهد
  ({ ctx, page } = await as("member.a@test.local"));
  check("الصفحة الرئيسة لعضو الفريق هي مهامي", page.url().includes("/tasks"));
  await page.goto(`${base}/evidence`);
  let html = await page.innerText("body");
  check("عضو مدرسة أ يرى وثائق مدرسته", html.includes("تقرير برنامج مهارات التفكير"));
  check("عضو مدرسة أ لا يرى وثائق مدرسة ب", !html.includes("خطة الإخلاء (اختبار)"));
  await page.click("text=تقرير برنامج مهارات التفكير (اختبار).pdf");
  await page.waitForLoadState("networkidle");
  check("اقتراح المؤشر ذي الصلة من محتوى الوثيقة", (await page.innerText("body")).includes("TEST-I1"));
  await page.click("a:has-text('TEST-I1')");
  await page.waitForLoadState("networkidle");
  const linkForm = page.locator("form", { has: page.locator('input[name="pages"]') });
  await linkForm.locator('input[name="pages"]').fill("1-2");
  await linkForm.locator('input[name="requirement_ids"]').nth(0).check();
  await linkForm.locator('input[name="requirement_ids"]').nth(1).check();
  await linkForm.locator('select[name="classification"]').selectOption("primary_strong");
  await linkForm.locator('textarea[name="proves"]').fill("وجود خطة للبرنامج وتنفيذ ورش في الصفوف");
  await linkForm.locator('textarea[name="does_not_prove"]').fill("لا يثبت نمو مهارات التفكير لدى الطلبة؛ لا توجد بيانات قياس");
  await Promise.all([page.waitForURL(/\/evidence\/link\//), linkForm.locator('button:has-text("إنشاء الشاهد")').click()]);
  const linkUrl = page.url();
  check("إنشاء الشاهد كمسودة", (await page.innerText("body")).includes("مسودة"));
  check("عضو الفريق لا يرى زر الاعتماد", !(await page.innerText("body")).includes("اعتماد الشاهد"));
  // تقييم جودة الشاهد
  const card = page.locator("form", { has: page.locator('select[name="q_relevance"]') });
  for (const c of ["authenticity", "relevance", "completeness", "recency", "coverage", "content", "implementation"]) await card.locator(`select[name="q_${c}"]`).selectOption("3");
  await card.locator('select[name="q_impact"]').selectOption("0");
  msg = await submit(page, card, "حفظ البطاقة");
  check("حفظ بطاقة الشاهد ومعايير الجودة", msg.includes("حُفظت"), msg);
  const send = page.locator("form", { has: page.locator('button:has-text("إرسال للمراجعة")') });
  await submit(page, send, "إرسال للمراجعة");
  await ctx.close();

  // 3) المراجعة الداخلية لمدرسة أ
  ({ ctx, page } = await as("reviewer.a@test.local"));
  await page.goto(linkUrl);
  check("المراجعة لا ترى زر الاعتماد", !(await page.innerText("body")).includes("اعتماد الشاهد"));
  await submit(page, page.locator("form", { has: page.locator('button:has-text("تأكيد المراجعة")') }), "تأكيد المراجعة");
  await page.reload();
  check("انتقال الشاهد إلى مُراجَع", (await page.innerText("body")).includes("مُراجَع"));
  await ctx.close();

  // 4) مسؤولة التقويم تعتمد الشاهد ثم تُصدر الحكم
  ({ ctx, page } = await as("lead@test.local"));
  await page.goto(linkUrl);
  await submit(page, page.locator("form", { has: page.locator('button:has-text("اعتماد الشاهد")') }), "اعتماد الشاهد");
  await page.reload();
  check("اعتماد الشاهد بعد مراجعته", (await page.innerText("body")).includes("معتمد"));
  await page.click("a:has-text('TEST-I1')");
  await page.waitForLoadState("networkidle");
  const indUrl = page.url();
  const asmt = page.locator("form", { has: page.locator('select[name="state"]') });
  await asmt.locator('select[name="state"]').selectOption("estimated");
  await asmt.locator('select[name="practice_level"]').selectOption("3");
  await asmt.locator('textarea[name="practice_rationale"]').fill("الخطة والتنفيذ موثقان في الشاهد المعتمد ص1-2");
  await asmt.locator('textarea[name="critical_judgment"]').fill("التقرير يثبت التخطيط وتنفيذ بعض الأنشطة، لكنه لا يقدم أدلة على نمو المهارات.");
  msg = await submit(page, asmt, "حفظ الحكم");
  check("حفظ الحكم وإرساله للاعتماد", msg.includes("حُفظ"), msg);
  await page.reload();
  html = await page.innerText("body");
  check("لا اعتماد ذاتي: معدة الحكم لا ترى زر اعتماده", (await page.locator('button:has-text("اعتماد الحكم")').count()) === 0);
  check("بطاقة التحكيم تكشف غياب إثبات الأثر", html.includes("لا يوجد إثبات للأثر"));
  const raw = await page.content();
  check("اقتراح فجوة قياس أثر لا فجوة تخطيط", html.includes("لا يوجد إثبات للأثر: قياس قبلي وبعدي للمهارات") && !html.includes("لا يوجد إثبات كاف للتخطيط"));
  // الاكتمال: متطلبان من ثلاثة (أوزان 1+1 من 4) = 50%
  check("حساب اكتمال الشواهد بالأوزان (50%)", raw.includes(">50%<"));
  await page.screenshot({ path: `${shots}/03-indicator-card.png`, fullPage: true });
  const gapForm = page.locator("form", { has: page.locator('button:has-text("تسجيل هذه الفجوة")') }).filter({ hasText: "قياس قبلي وبعدي" });
  await gapForm.locator('button:has-text("تسجيل هذه الفجوة")').click();
  await page.waitForTimeout(1500);
  await page.reload();
  check("تسجيل الفجوة المقترحة واختفاؤها من المقترحات", (await page.locator("form", { has: page.locator('button:has-text("تسجيل هذه الفجوة")') }).filter({ hasText: "قياس قبلي وبعدي" }).count()) === 0);
  await page.click("a:has-text('لا يوجد إثبات للأثر: قياس قبلي وبعدي للمهارات')");
  await page.waitForLoadState("networkidle");
  const taskForm = page.locator("form", { has: page.locator('button:has-text("إسناد مهمة")') });
  await taskForm.locator('input[name="title"]').fill("تصميم أداة قياس مهارات التفكير وتطبيقها قبليا");
  await taskForm.locator('select[name="owner_id"]').selectOption({ label: "عضو فريق أ (اختبار)" });
  await taskForm.locator('input[name="due_date"]').fill("2026-12-01");
  msg = await submit(page, taskForm, "إسناد مهمة");
  check("تحويل الفجوة إلى مهمة لها مسؤول وموعد", msg.includes("أُسندت"), msg);
  await page.goto(`${base}/tasks`);
  const tform = page.locator("form", { has: page.locator('select[name="status"]') }).first();
  await tform.locator('select[name="status"]').selectOption("done");
  msg = await submit(page, tform, "تحديث");
  check("لا تُغلق مهمة دون وثيقة إنجاز", msg.includes("يتطلب"), msg);
  await ctx.close();

  // 5) مديرة المجمع تعتمد الحكم
  ({ ctx, page } = await as("principal@test.local"));
  await page.goto(indUrl);
  await submit(page, page.locator("form", { has: page.locator('button:has-text("اعتماد الحكم")') }), "اعتماد الحكم");
  await page.reload();
  check("اعتماد الحكم من المديرة", (await page.innerText("body")).includes("معتمد · مديرة المجمع"));
  await page.goto(`${base}/dashboard`);
  html = await page.innerText("body");
  check("لوحة القيادة تعرض «ما الذي يحتاج تدخلي الآن؟» بأسباب وإجراءات", html.includes("ما الذي يحتاج تدخلي الآن") && html.includes("الإجراء:"));
  check("المؤشر الحرج غير المقوّم يظهر أولوية", html.includes("مؤشرا حرجا لم يثبت تقويمه"));
  check("المهمة المتأخرة تظهر في الأولويات", html.includes("مهمة متأخرة"));
  check("المدرسة الأضعف لا تختفي في المتوسط", html.includes("لا يعكس وضع"));
  await page.screenshot({ path: `${shots}/01-dashboard.png`, fullPage: true });
  await page.goto(`${base}/audit`);
  html = await page.innerText("body");
  check("السجل الرقابي يسجل العمليات", html.includes("الأحكام") && html.includes("الشواهد"));
  await ctx.close();

  // 6) المسؤول التقني: لا وصول للأحكام
  ({ ctx, page } = await as("tech@test.local"));
  check("الصفحة الرئيسة للمسؤول التقني هي ربط Drive", page.url().endsWith("/drive"));
  html = await page.innerText("body");
  check("قائمة المسؤول التقني لا تتضمن لوحة القيادة أو المؤشرات", !html.includes("لوحة القيادة") && !html.includes("بطاقات التحكيم"));
  await page.goto(indUrl);
  check("المسؤول التقني لا يرى بطاقة المؤشر", !(await page.innerText("body")).includes("اعتماد الحكم"));
  await ctx.close();

  // 7) عضو مدرسة ب لا يصل لشاهد مدرسة أ برابطه المباشر
  ({ ctx, page } = await as("member.b@test.local"));
  const resp = await page.goto(linkUrl);
  check("منع الوصول المباشر لشاهد مدرسة أخرى", resp.status() === 404 || (await page.innerText("body")).includes("404"));
  // عرض الجوال
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/tasks`);
  await page.screenshot({ path: `${shots}/04-mobile.png`, fullPage: false });
  await ctx.close();
} catch (e) {
  check("تنفيذ السيناريو دون أخطاء", false, String(e).slice(0, 300));
} finally {
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} PASS`);
  process.exit(failed.length ? 1 : 0);
}
