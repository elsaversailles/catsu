import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  amountUsed,
  applyTagChanges,
  budgetsLabTasks,
  costReport,
  createBudget,
  createInitialBudgetsState,
  forecastMonth,
  monthlyTemplateAlerts,
  monthToDate,
  searchResources,
  setCostTagsActive,
  setReportParameters,
  updateBudget,
  userTagKeys,
  validateBudgetName,
  zeroSpendAlerts,
  type BudgetInput,
  type BudgetsResult,
  type BudgetsState,
} from "./budgets-sim";

const now = "2026-06-21T10:00:00.000Z";

function unwrap(result: BudgetsResult): BudgetsState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const monthly = (overrides: Partial<BudgetInput> = {}): BudgetInput => ({
  name: "Team monthly budget",
  period: "Monthly",
  renewal: "Recurring",
  startMonth: "2026-06",
  amount: "50",
  alerts: [],
  template: null,
  ...overrides,
});

const done = (state: BudgetsState) => Object.fromEntries(budgetsLabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: BudgetsState, id: string) => budgetsLabTasks(state).find((task) => task.id === id)?.hint;
const allIds = (state: BudgetsState) => state.resources.map((resource) => resource.id);

describe("simulated costs", () => {
  it("are deterministic and fit a $50 budget", () => {
    expect(monthToDate()).toBeGreaterThan(31);
    expect(monthToDate()).toBeLessThan(33);
    expect(forecastMonth()).toBeGreaterThan(45);
    expect(forecastMonth()).toBeLessThan(47);
    expect(monthToDate()).toBe(monthToDate());
  });

  it("report totals match the month to date", () => {
    const state = createInitialBudgetsState();
    const report = costReport(state, { dateRange: "month-to-date", granularity: "Monthly", groupBy: "Service", tagKey: null });
    expect(report.total).toBeCloseTo(monthToDate(), 1);
    expect(report.groups[0].name).toBe("DynamoDB");
    const daily = costReport(state, { dateRange: "month-to-date", granularity: "Daily", groupBy: "Service", tagKey: null });
    expect(daily.periods).toHaveLength(21);
  });
});

describe("budgets", () => {
  it("validates names, amounts and alerts", () => {
    const state = createInitialBudgetsState();
    expect(createBudget(state, monthly({ name: " " }), now)).toEqual({ ok: false, error: "Budget name is required." });
    expect(createBudget(state, monthly({ amount: "0" }), now).ok).toBe(false);
    expect(createBudget(state, monthly({ amount: "abc" }), now).ok).toBe(false);
    const badEmail = createBudget(
      state,
      monthly({ alerts: [{ threshold: 80, thresholdType: "PERCENTAGE", trigger: "ACTUAL", emails: ["team-at-example"] }] }),
      now,
    );
    expect(badEmail).toMatchObject({ ok: false, error: expect.stringContaining("isn't a valid email address") });
    const created = unwrap(createBudget(state, monthly(), now));
    expect(validateBudgetName(created, "Team monthly budget")).toMatch(/already exists/);
  });

  it("the monthly template satisfies both budget tasks", () => {
    const state = unwrap(
      createBudget(
        createInitialBudgetsState(),
        monthly({ name: "My Monthly Cost Budget", alerts: monthlyTemplateAlerts(["team@example.com"]), template: "Monthly cost budget" }),
        now,
      ),
    );
    expect(done(state)).toMatchObject({ "create-budget": true, "budget-alerts": true });
    expect(amountUsed(state.budgets[0])).toBe(monthToDate());
  });

  it("hints at a forecasted alert when only actual alerts exist", () => {
    const email = ["team@example.com"];
    let state = unwrap(
      createBudget(
        createInitialBudgetsState(),
        monthly({ alerts: [{ threshold: 80, thresholdType: "PERCENTAGE", trigger: "ACTUAL", emails: email }] }),
        now,
      ),
    );
    expect(done(state)).toMatchObject({ "create-budget": true, "budget-alerts": false });
    expect(plainGuideText(hint(state, "budget-alerts") ?? "")).toMatch(/only have actual alerts/);
    state = unwrap(
      updateBudget(state, "Team monthly budget", monthly({
        alerts: [
          { threshold: 100, thresholdType: "PERCENTAGE", trigger: "ACTUAL", emails: email },
          { threshold: 100, thresholdType: "PERCENTAGE", trigger: "FORECASTED", emails: email },
        ],
      })),
    );
    expect(plainGuideText(hint(state, "budget-alerts") ?? "")).toMatch(/90% or lower/);
    state = unwrap(
      updateBudget(state, "Team monthly budget", monthly({
        alerts: [
          { threshold: 40, thresholdType: "ABSOLUTE_VALUE", trigger: "ACTUAL", emails: email },
          { threshold: 100, thresholdType: "PERCENTAGE", trigger: "FORECASTED", emails: email },
        ],
      })),
    );
    expect(done(state)["budget-alerts"]).toBe(true);
  });

  it("doesn't count a zero spend budget", () => {
    const state = unwrap(
      createBudget(
        createInitialBudgetsState(),
        monthly({ name: "My Zero-Spend Budget", amount: "1", alerts: zeroSpendAlerts(["a@example.com"]), template: "Zero spend budget" }),
        now,
      ),
    );
    expect(done(state)["create-budget"]).toBe(false);
    expect(plainGuideText(hint(state, "create-budget") ?? "")).toMatch(/zero spend budget/);
  });
});

describe("tags and Cost Explorer", () => {
  it("is case-sensitive and needs every resource", () => {
    let state = createInitialBudgetsState();
    state = unwrap(applyTagChanges(state, allIds(state), { set: [{ key: "project", value: "portfolio" }], remove: [] }));
    expect(done(state)["tag-resources"]).toBe(false);
    expect(plainGuideText(hint(state, "tag-resources") ?? "")).toMatch(/case-sensitive/);
    state = unwrap(applyTagChanges(state, allIds(state), { set: [], remove: ["project"] }));
    state = unwrap(applyTagChanges(state, ["orders"], { set: [{ key: "Project", value: "portfolio" }], remove: [] }));
    expect(plainGuideText(hint(state, "tag-resources") ?? "")).toMatch(/1 of 4/);
    state = unwrap(applyTagChanges(state, allIds(state), { set: [{ key: "Project", value: "portfolio" }], remove: [] }));
    expect(done(state)["tag-resources"]).toBe(true);
    // Existing Name tags are kept.
    expect(state.resources[0].tags).toEqual({ Name: "web-server", Project: "portfolio" });
  });

  it("rejects reserved and duplicate tag keys", () => {
    const state = createInitialBudgetsState();
    expect(applyTagChanges(state, ["orders"], { set: [{ key: "aws:team", value: "x" }], remove: [] }).ok).toBe(false);
    expect(
      applyTagChanges(state, ["orders"], { set: [{ key: "Project", value: "a" }, { key: "Project", value: "b" }], remove: [] }),
    ).toMatchObject({ ok: false, error: expect.stringContaining("unique") });
  });

  it("filters Tag Editor searches", () => {
    const state = createInitialBudgetsState();
    expect(searchResources(state, { region: "us-east-1", resourceType: "all", tagKey: "", tagValue: "" })).toHaveLength(4);
    expect(searchResources(state, { region: "us-east-1", resourceType: "AWS::S3::Bucket", tagKey: "", tagValue: "" })).toHaveLength(1);
    expect(searchResources(state, { region: "us-west-2", resourceType: "all", tagKey: "", tagValue: "" })).toHaveLength(0);
    expect(searchResources(state, { region: "us-east-1", resourceType: "all", tagKey: "Name", tagValue: "" })).toHaveLength(2);
  });

  it("groups by an active tag only", () => {
    let state = createInitialBudgetsState();
    expect(setCostTagsActive(state, ["Project"], true, now).ok).toBe(false);
    state = unwrap(applyTagChanges(state, allIds(state), { set: [{ key: "Project", value: "portfolio" }], remove: [] }));
    expect(userTagKeys(state)).toEqual(["Name", "Project"]);
    const params = { dateRange: "month-to-date" as const, granularity: "Monthly" as const, groupBy: "Tag" as const, tagKey: "Project" };
    expect(setReportParameters(state, params)).toMatchObject({ ok: false, error: expect.stringContaining("isn't an active") });
    state = unwrap(setCostTagsActive(state, ["Project"], true, now));
    expect(done(state)["activate-tag"]).toBe(true);
    state = unwrap(setReportParameters(state, params));
    expect(done(state)["cost-by-tag"]).toBe(true);
    const names = costReport(state).groups.map((group) => group.name);
    expect(names).toEqual(["Project: portfolio", "No tag key: Project"]);
  });
});
