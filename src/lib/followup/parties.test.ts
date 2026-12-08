import { describe, expect, it } from "vitest";
import { buildMessage, gapCount, itemStates, PARTIES, planAndSchedule, strengthOf, type PartyReport } from "./parties";
import { normalizeText } from "../text/normalize";

const health = PARTIES.find((p) => p.key === "health")!;

describe("followup parties", () => {
  it("strength levels", () => {
    expect(strengthOf(0, 0)).toBe("none");
    expect(strengthOf(0, 3)).toBe("pending");
    expect(strengthOf(1, 0)).toBe("weak");
    expect(strengthOf(2, 0)).toBe("ok");
  });
  it("detects plan and schedule per party", () => {
    const hay = ["الخطط/خطة الصحة المدرسية 1448", "الموجه الصحي/صور"].map(normalizeText);
    expect(planAndSchedule(health, hay)).toEqual({ files: 2, plan: true, schedule: false });
    expect(planAndSchedule(health, ["المعلمات/نورة/استراتيجيات"].map(normalizeText)).files).toBe(0);
  });
  it("builds a message listing the gaps", () => {
    const r: PartyReport = {
      party: health,
      indicators: [{ code: "3-2-1-3", text: "يظهر المتعلمون التزاما بالممارسات الصحية", strength: "none", external: [], practices: ["خطة معتمدة لتعزيز الممارسات الصحية"], responsible: "الموجه الصحي",
        items: itemStates(["الحالات الصحية", "الموجه الصحي", "متابعة مقصف المدرسة"], [], ["الصحه/الموجه الصحي 1448"].map(normalizeText)) }],
      records: [{ title: "الموجه الصحي", status: "not_checked", hasFiles: false }],
      plan: { files: 0, plan: false, schedule: false },
      committees: [],
    };
    expect(gapCount(r)).toBe(4);
    const m = buildMessage(r, "متوسطة الأبناء", "الثلاثاء");
    expect(m).toContain("خطة الصحة المدرسية للعام 1448");
    expect(m).toContain("جدول زمني");
    expect(m).toContain("المؤشر 3-2-1-3");
    expect(m).toContain("- متابعة مقصف المدرسة");
    expect(m).not.toContain("- الموجه الصحي\n"); // موجود في المجلدات: لا يُطلب
    expect(m).toContain("سجل المتابعة");
    expect(m).toContain("تسمية الملف");
    expect(m).toContain("«الموجه الصحي»");
  });
});

describe("teacher needs", () => {
  it("lists names, or marks a general gap when most teachers lack it", async () => {
    const { teacherNeeds } = await import("./parties");
    const m = { codes: ["2-1-1-3", "2-1-1-4"], rows: [
      { teacher: "أ", has: [true, false] }, { teacher: "ب", has: [false, false] }, { teacher: "ج", has: [true, false] },
    ] };
    const n = teacherNeeds(m);
    expect(n[0]).toMatchObject({ code: "2-1-1-3", lacking: ["ب"], general: false });
    expect(n[1]).toMatchObject({ code: "2-1-1-4", general: true });
  });
});

describe("coverage", () => {
  it("every official indicator belongs to a party", () => {
    const all = ["1-1-1-1","1-1-1-2","1-2-1-1","1-2-1-2","1-2-1-3","1-2-1-4","1-2-1-5","1-3-1-1","1-3-1-2","1-3-1-3",
      "1-4-1-1","1-4-1-2","1-4-1-3","1-4-1-4","1-4-1-5","1-4-1-6","1-4-1-7","1-5-1-1","1-5-1-2",
      ...[1,2,3,4,5,6,7,8,9].map((i) => `2-1-1-${i}`), ...[1,2,3,4].map((i) => `2-2-1-${i}`),
      ...[1,2,3,4,5,6].map((i) => `3-1-1-${i}`), ...[1,2,3,4,5,6,7].map((i) => `3-2-1-${i}`),
      "4-1-1-1","4-1-1-2","4-1-1-3","4-1-1-4","4-2-1-1","4-2-1-2","4-2-1-3"];
    const owned = new Set(PARTIES.flatMap((p) => p.codes));
    expect(all.filter((c) => !owned.has(c))).toEqual([]);
  });
  it("matches evidence items by meaningful words only", () => {
    const hay = ["الامن والسلامه/خطه الاخلاء 1448", "المعلمات/نوره/عينه"].map(normalizeText);
    const st = itemStates(["خطة الإخلاء", "عينة من مشاريع البحث والابتكار"], [], hay);
    expect(st.map((x) => x.state)).toEqual(["drive", "missing"]);
  });
});

it("prints a sample", async () => {
  const { buildMessage: b, itemStates: s, mergeItems: mi, PARTIES: P } = await import("./parties");
  const { SCHOOL_GUIDE: G } = await import("./school-guide");
  const g = G["3-2-1-3"];
  const m = b({ party: P[0], indicators: [{ code: "3-2-1-3", text: "يظهر المتعلمون التزامًا بالممارسات الصحية السليمة.", strength: "none", external: [], practices: g.practices, responsible: g.responsible, items: s(mi(g.records, ["الحالات الصحية", "الأنشطة والبرامج", "الموجه الصحي", "متابعة مقصف المدرسة"]), [], []) }],
    records: [{ title: "الموجه الصحي", status: "not_checked", hasFiles: false }], plan: { files: 0, plan: false, schedule: false }, committees: [] }, "متوسطة الأبناء", "الثلاثاء 15 ديسمبر");
  if (process.env.SHOW) console.log(m);
});
