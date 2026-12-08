import { describe, expect, it } from "vitest";
import { buildMessage, gapCount, PARTIES, planAndSchedule, strengthOf, type PartyReport } from "./parties";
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
      indicators: [{ code: "3-2-1-3", text: "يظهر المتعلمون التزاما بالممارسات الصحية", strength: "none", external: [] }],
      records: [{ title: "الموجه الصحي", status: "not_checked", hasFiles: false }],
      plan: { files: 0, plan: false, schedule: false },
      committees: [],
    };
    expect(gapCount(r)).toBe(4);
    const m = buildMessage(r, "متوسطة الأبناء", "الثلاثاء");
    expect(m).toContain("خطة الجهة");
    expect(m).toContain("الجدول الزمني");
    expect(m).toContain("3-2-1-3");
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
