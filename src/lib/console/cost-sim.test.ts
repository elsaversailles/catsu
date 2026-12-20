import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addLock,
  alertStatuses,
  assignTags,
  costBreakdown,
  costLabTasks,
  costTagKeys,
  createBudget,
  createInitialCostState,
  deleteLock,
  deleteResource,
  forecastMonth,
  LAB_STORAGE,
  listKeys,
  monthToDate,
  RESOURCE_GROUP,
  setAnalysis,
  setTags,
  updateBudget,
  validateBudgetName,
  type BudgetInput,
  type CostResult,
  type CostState,
} from "./cost-sim";

const now = "2026-06-21T10:00:00.000Z";

function unwrap(result: CostResult): CostState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const input = (overrides: Partial<BudgetInput> = {}): BudgetInput => ({
  name: "team-monthly",
  scope: "subscription",
  resetPeriod: "Monthly",
  startDate: "2026-06-01",
  endDate: "2028-05-31",
  amount: "50",
  conditions: [],
  emails: [],
  language: "Default",
  ...overrides,
});

const done = (state: CostState) => Object.fromEntries(costLabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: CostState, id: string) => costLabTasks(state).find((task) => task.id === id)?.hint;
const names = (state: CostState) => state.resources.map((resource) => resource.name);

describe("simulated costs", () => {
  it("fit a $50 monthly budget", () => {
    const state = createInitialCostState();
    expect(monthToDate(state)).toBeGreaterThan(31);
    expect(monthToDate(state)).toBeLessThan(33);
    expect(forecastMonth(state)).toBeGreaterThan(44);
    expect(forecastMonth(state)).toBeLessThan(47);
    expect(costBreakdown(state).total).toBeCloseTo(monthToDate(state), 1);
  });
});

describe("budgets", () => {
  it("validates the name, amount and alerts", () => {
    const state = createInitialCostState();
    expect(validateBudgetName(state, "")).toBe("Budget name is required.");
    expect(validateBudgetName(state, "team budget")).toMatch(/letters, numbers, underscores, and hyphens/);
    expect(createBudget(state, input({ amount: "0" }), now)).toEqual({ ok: false, error: "Amount must be greater than 0." });
    expect(createBudget(state, input({ endDate: "2026-05-01" }), now).ok).toBe(false);
    expect(createBudget(state, input({ conditions: [{ type: "Actual", percent: 80 }] }), now)).toMatchObject({
      ok: false,
      error: expect.stringContaining("at least one alert recipient"),
    });
    const created = unwrap(createBudget(state, input(), now));
    expect(validateBudgetName(created, "TEAM-monthly")).toMatch(/already exists/);
    expect(done(created)).toMatchObject({ "create-budget": true, "budget-alerts": false });
  });

  it("needs an early actual alert and a forecasted alert", () => {
    const emails = ["team@example.com"];
    let state = unwrap(createBudget(createInitialCostState(), input({ conditions: [{ type: "Actual", percent: 80 }], emails }), now));
    expect(plainGuideText(hint(state, "budget-alerts") ?? "")).toMatch(/only have Actual alerts/);
    state = unwrap(
      updateBudget(state, "team-monthly", input({ conditions: [{ type: "Actual", percent: 100 }, { type: "Forecasted", percent: 100 }], emails })),
    );
    expect(plainGuideText(hint(state, "budget-alerts") ?? "")).toMatch(/90% of the budget or lower/);
    state = unwrap(
      updateBudget(state, "team-monthly", input({ conditions: [{ type: "Actual", percent: 50 }, { type: "Forecasted", percent: 100 }], emails })),
    );
    expect(done(state)["budget-alerts"]).toBe(true);
    const statuses = alertStatuses(state);
    expect(statuses[0]).toMatchObject({ triggered: true, amount: 25 });
    expect(statuses[0].date).toMatch(/^2026-06-\d\d$/);
    expect(statuses[1].triggered).toBe(false);
  });
});

describe("tags", () => {
  it("explains that resource group tags aren't inherited", () => {
    let state = unwrap(setTags(createInitialCostState(), RESOURCE_GROUP, [{ name: "Project", value: "portfolio" }]));
    expect(done(state)["tag-resources"]).toBe(false);
    expect(plainGuideText(hint(state, "tag-resources") ?? "")).toMatch(/aren't inherited/);
    expect(costTagKeys(state)).toEqual([]);
    state = unwrap(setTags(state, LAB_STORAGE, [{ name: "Project", value: "portfolio" }]));
    expect(plainGuideText(hint(state, "tag-resources") ?? "")).toMatch(/1 of 4/);
    state = unwrap(assignTags(state, names(state), [{ name: "project", value: "portfolio" }]));
    expect(done(state)["tag-resources"]).toBe(true);
    expect(costTagKeys(state)).toEqual(["project"]);
  });

  it("rejects invalid tag names", () => {
    const state = createInitialCostState();
    expect(setTags(state, LAB_STORAGE, [{ name: "cost/center", value: "1" }]).ok).toBe(false);
    expect(setTags(state, LAB_STORAGE, [{ name: "azureTeam", value: "1" }]).ok).toBe(false);
    expect(setTags(state, LAB_STORAGE, [{ name: "Project", value: "a" }, { name: "project", value: "b" }])).toMatchObject({
      ok: false,
      error: expect.stringContaining("aren't case-sensitive"),
    });
  });
});

describe("locks", () => {
  it("blocks delete with the portal error, and read-only blocks writes", () => {
    let state = createInitialCostState();
    expect(deleteResource(state, LAB_STORAGE)).toMatchObject({ ok: false, error: expect.stringContaining("Nothing stopped this delete") });
    state = unwrap(addLock(state, LAB_STORAGE, { name: "keep-storage", level: "ReadOnly", notes: "" }));
    expect(done(state)["resource-lock"]).toBe(false);
    expect(plainGuideText(hint(state, "resource-lock") ?? "")).toMatch(/Read-only lock also blocks changes/);
    expect(setTags(state, LAB_STORAGE, [{ name: "Project", value: "x" }])).toMatchObject({
      ok: false,
      error: expect.stringContaining("cannot perform write operation"),
    });
    expect(listKeys(state, LAB_STORAGE)).toMatchObject({ ok: false, error: expect.stringContaining("listKeys/action") });
    state = unwrap(deleteLock(state, LAB_STORAGE, "keep-storage"));
    expect(addLock(state, LAB_STORAGE, { name: "", level: "CanNotDelete", notes: "" }).ok).toBe(false);
    state = unwrap(addLock(state, LAB_STORAGE, { name: "keep-storage", level: "CanNotDelete", notes: "Website files" }));
    expect(addLock(state, LAB_STORAGE, { name: "Keep-Storage", level: "CanNotDelete", notes: "" }).ok).toBe(false);
    expect(done(state)["resource-lock"]).toBe(true);
    const result = deleteResource(state, LAB_STORAGE);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("cannot perform delete operation because following scope(s) are locked") });
    expect(listKeys(state, LAB_STORAGE).ok).toBe(true);
  });

  it("counts a resource group delete lock", () => {
    const state = unwrap(addLock(createInitialCostState(), RESOURCE_GROUP, { name: "rg-lock", level: "CanNotDelete", notes: "" }));
    expect(done(state)["resource-lock"]).toBe(true);
  });
});

describe("cost analysis", () => {
  it("groups by a tag only after resources carry it", () => {
    let state = createInitialCostState();
    const byTag = { view: "accumulated" as const, range: "this-month" as const, groupBy: "tag:Project" as const };
    expect(setAnalysis(state, byTag).ok).toBe(false);
    state = unwrap(assignTags(state, names(state).slice(0, 3), [{ name: "Project", value: "portfolio" }]));
    state = unwrap(setAnalysis(state, byTag));
    expect(done(state)["cost-by-tag"]).toBe(true);
    expect(costBreakdown(state).groups.map((group) => group.name)).toEqual(["portfolio", "Untagged"]);
    const service = costBreakdown(state, { ...byTag, view: "service" });
    expect(service.groups[0].name).toBe("Azure Cosmos DB");
  });
});
