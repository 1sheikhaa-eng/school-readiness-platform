import { describe, expect, it } from "vitest";
import { computePriorities, type PriorityInput } from "./engine";

const base = (): PriorityInput => ({
  today: "2026-12-07",
  visitDate: null,
  gaps: [],
  tasks: [],
  evidenceAwaitingReview: [],
  evidenceAwaitingApproval: [],
  evidenceNeedsRereview: [],
  criticalIndicatorsNotAssessed: [],
  indicatorsWithoutOwner: 0,
  inaccessibleDocuments: 0,
  impactMissingIndicators: 0,
  assessedRatio: 100,
});

const gap = (over: Partial<PriorityInput["gaps"][number]> = {}) => ({
  id: "g",
  title: "فجوة",
  severity: 2,
  urgency: 2,
  impact: 2,
  isCriticalIndicator: false,
  dueDate: null,
  status: "open",
  ownerName: "منى",
  schoolName: "مدرسة أ",
  indicatorLabel: "مؤشر",
  ...over,
});

describe("أولويات التدخل", () => {
  it("لا شيء يُعرض عند عدم وجود مشكلات", () => {
    expect(computePriorities(base())).toEqual([]);
  });

  it("الفجوة الحرجة تتقدم على الفجوة العادية الأشد", () => {
    const p = computePriorities({
      ...base(),
      gaps: [gap({ id: "normal", severity: 3, urgency: 3, impact: 2 }), gap({ id: "crit", isCriticalIndicator: true, severity: 3, urgency: 3, impact: 2 })],
    });
    expect(p[0].key).toBe("gap:crit");
    expect(p[0].why).toContain("مؤشر حرج");
  });

  it("المهام المتأخرة تُجمع في بند واحد وتكشف التركز لدى شخص", () => {
    const tasks = Array.from({ length: 5 }, (_, i) => ({ id: String(i), title: "م", dueDate: "2026-11-01", status: "todo", ownerName: "سارة" }));
    const p = computePriorities({ ...base(), tasks });
    expect(p.filter((x) => x.key === "overdue-tasks")).toHaveLength(1);
    expect(p[0].why).toContain("متركز");
  });

  it("اقتراب الزيارة يرفع أولوية الفجوات", () => {
    const g = [gap({ id: "x" })];
    const far = computePriorities({ ...base(), gaps: g })[0].score;
    const near = computePriorities({ ...base(), gaps: g, visitDate: "2026-12-10" })[0].score;
    expect(near).toBeGreaterThan(far);
  });

  it("كل بند له سبب وإجراء", () => {
    const p = computePriorities({ ...base(), indicatorsWithoutOwner: 4, inaccessibleDocuments: 2, assessedRatio: 30, gaps: [gap({ ownerName: null })] });
    for (const i of p) {
      expect(i.why.length).toBeGreaterThan(5);
      expect(i.action.length).toBeGreaterThan(5);
    }
    expect(p.find((x) => x.key === "gap:g")?.action).toContain("إسناد");
  });
});
