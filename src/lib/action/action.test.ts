import { describe, expect, it } from "vitest";
import { analyzeIndicator, checkEvidence, planMissing, type AnalyzeContext, type EvidenceFact } from "./analyze";
import { renderDocx } from "./docx";
import { FORM_TEMPLATES } from "./forms";
import { buildPlan, PLAN_SPECS, yearMonths } from "./plans";
import { checkSubmission } from "./strict";
import { normalizeText } from "../text/normalize";

const ctx: AnalyzeContext = { schoolWords: ["الابناء"], staffNames: [normalizeText("نوره العتيبي")], yearStart: "2026-08-23", yearMarkers: ["1448", "2026"] };
const ev = (o: Partial<EvidenceFact>): EvidenceFact => ({
  id: "e1", documentId: "d1", docName: "ملف", status: "approved", classification: "primary_strong", quality: [], evidenceDate: "2026-10-01",
  docDate: null, duplicate: false, wordCount: 300, isImage: false, text: "", ...o,
});
const generic = normalizeText("خطة الصحة المدرسية تهدف الى تعزيز الصحة العامة لدى الطلاب ونشر الوعي الصحي ".repeat(20));
const specific = normalizeText("خطة الصحة المدرسية لمتوسطة الأبناء 1448 الموجهة نورة العتيبي تشخيص الواقع 12 حالة سكري 30 سمنة الأهداف مؤشر نسبة الجدول الزمني المسؤولة المتابعة والتقويم الصف الأول المتوسط");

describe("فحص الشواهد", () => {
  it("يرفض الخطة العامة المنسوخة التي لا تخص المدرسة حتى لو اعتُمدت", () => {
    const c = checkEvidence(ev({ docName: "خطة الصحة المدرسية.pdf", text: generic }), ctx);
    expect(c.verdict).toBe("rejected");
    expect(c.reasons[0]).toMatch(/منسوخ/);
  });
  it("يقبل الخطة الخاصة بالمدرسة المكتملة العناصر", () => {
    expect(checkEvidence(ev({ docName: "خطة الصحة.pdf", text: specific }), ctx).verdict).toBe("strong");
  });
  it("يرفض المكرر والقديم، ولا يحتسب غير المعتمد", () => {
    expect(checkEvidence(ev({ duplicate: true, text: specific }), ctx).verdict).toBe("rejected");
    expect(checkEvidence(ev({ evidenceDate: "2025-01-01", text: specific }), ctx).verdict).toBe("rejected");
    expect(checkEvidence(ev({ status: "draft", text: specific }), ctx).verdict).toBe("pending");
  });
  it("يكشف عناصر الخطة الناقصة", () => {
    expect(planMissing(normalizeText("اهداف الخطة"))).toContain("المسؤولة عن التنفيذ");
  });
});

describe("الحكم على المؤشر", () => {
  it("ناقص بلا شواهد، ويحتاج دعما بشاهد قوي واحد، ومكتمل بشاهدين يغطيان الممارسات", () => {
    const base = { code: "3-2-1-3", text: "x", isCritical: false, practices: ["خطة معتمدة لتعزيز الممارسات الصحية"], acceptedForms: 0 };
    expect(analyzeIndicator({ ...base, evidence: [] }, ctx).level).toBe("missing");
    expect(analyzeIndicator({ ...base, evidence: [ev({ text: specific })] }, ctx).level).toBe("needs_support");
    const two = [ev({ text: `${specific} الممارسات الصحيه معتمده` }), ev({ id: "e2", documentId: "d2", text: `${specific} الممارسات الصحيه` })];
    expect(analyzeIndicator({ ...base, evidence: two }, ctx).level).toBe("solid");
  });
});

describe("الفحص الصارم للنماذج", () => {
  const t = FORM_TEMPLATES.practice_report;
  const good = {
    program: "برنامج غسل اليدين", done_on: "2026-11-10", target_group: "الصف الأول المتوسط شعبة 2", beneficiaries: "28",
    what_done: "نفذنا حصة تطبيقية في الصف الأول المتوسط شعبة 2 لمدة 30 دقيقة عن غسل اليدين بالطريقة الصحيحة مع عرض عملي ومسابقة قصيرة",
    result: "ارتفعت نسبة الإجابات الصحيحة من 40% في القبلي إلى 85% في البعدي", executor: "نورة العتيبي",
    evidence_link: "https://drive.google.com/file/d/abc",
  };
  const c = { yearStart: "2026-08-23", today: "2026-12-15", others: [] };
  it("يقبل إجابة محددة كاملة", () => expect(checkSubmission(t, good, c).ok).toBe(true));
  it("يرفض العام والفارغ والتاريخ المستقبلي والقديم والرابط الناقص", () => {
    const r = checkSubmission(t, { ...good, what_done: "تم", result: "تحقيق الأهداف المرجوة بشكل ممتاز وفق الخطة", done_on: "2027-01-01", evidence_link: "مرفق" }, c);
    const f = r.errors.map((e) => e.field);
    expect(f).toEqual(expect.arrayContaining(["what_done", "result", "done_on", "evidence_link"]));
    expect(checkSubmission(t, { ...good, done_on: "2025-05-01" }, c).ok).toBe(false);
  });
  it("يرفض المنسوخ من نموذج آخر والرابط المكرر", () => {
    const r = checkSubmission(t, good, { ...c, others: [good.what_done], usedLinks: [good.evidence_link] });
    expect(r.errors.map((e) => e.field)).toEqual(expect.arrayContaining(["what_done", "evidence_link"]));
  });
  it("يرفض الجزء الأكبر من الكل", () => {
    const h = FORM_TEMPLATES.health_baseline;
    const r = checkSubmission(h, { total_students: "100", chronic_cases: "150" }, c);
    expect(r.errors.find((e) => e.field === "chronic_cases")?.message).toMatch(/أكبر/);
  });
});

describe("توليد الخطة", () => {
  const data = {
    schoolName: "متوسطة الأبناء", yearLabel: "1448", yearStart: "2026-08-23", yearEnd: "2027-06-24",
    committee: { name: "لجنة الصحة", members: [{ full_name: "نورة العتيبي", title: "الموجهة الصحية", member_role: "chair" }] },
    baseline: { total_students: "400", chronic_cases: "12", chronic_types: "سكري 4 وربو 8", bmi_screened: "380", overweight: "57", underweight: "10", health_absence: "35", clinic_visits: "90", vaccination: "مكتملة", canteen: "مطابق جزئيا", top_issues: "x", data_source: "نظام نور" },
    baselineBy: "نورة العتيبي", baselineOn: "2026-11-01", evidence: [], results: [], generatedOn: "2026-12-15",
  };
  it("يحسب المستهدفات من خط الأساس ويسند للعضوة الفعلية", () => {
    const m = buildPlan(PLAN_SPECS.health_plan, data);
    const txt = JSON.stringify(m.blocks);
    expect(txt).toContain("15%"); // 57 من 380
    expect(txt).toContain("نورة العتيبي (الموجهة الصحية)");
    expect(m.banner).toMatch(/مسودة للاعتماد/);
  });
  it("بلا بيانات تشخيص: مسودة واضحة لا تخترع أرقاما", () => {
    const m = buildPlan(PLAN_SPECS.counsel_plan, { ...data, baseline: null, committee: null });
    expect(m.banner).toMatch(/لم تُستكمل/);
    expect(JSON.stringify(m.blocks)).toContain("يُستكمل");
  });
  it("أشهر العام والتحويل إلى Word", async () => {
    expect(yearMonths("2026-08-23", "2027-06-24").length).toBe(11);
    const buf = await renderDocx(buildPlan(PLAN_SPECS.health_plan, data));
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    // رأس الصفحة (الديباجة والشعار) موجود في الوثيقة
    const zip = buf.toString("latin1");
    expect(zip).toContain("word/header1.xml");
    expect(zip).toMatch(/word\/media\/[^"]+\.jpe?g/);
  });
  it("الخطة بالهيكل الجديد: أهداف ذكية ومصفوفة مؤشرات وجانت ومسؤوليات ومخاطر", () => {
    const m = buildPlan(PLAN_SPECS.health_plan, data);
    const heads = m.blocks.filter((b) => b.kind === "h").map((b) => (b as { text: string }).text).join("|");
    for (const h of ["الأهداف الذكية", "مصفوفة مؤشرات الأداء", "خطة العمل التفصيلية", "المخطط الزمني", "RACI", "المخاطر"]) expect(heads).toContain(h);
    expect(m.blocks.some((b) => b.kind === "gantt")).toBe(true);
    expect(m.landscape).toBe(true);
  });
});
