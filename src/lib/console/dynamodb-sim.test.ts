import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  activateTables,
  createInitialDynamoState,
  createTable,
  DEFAULT_CREATE_TABLE,
  deleteTable,
  dynamoLabTasks,
  dynamoProjectResources,
  efficiency,
  parseItemJson,
  putItem,
  rcuAtScale,
  readItems,
  updatePitr,
  type CreateTableInput,
  type DynamoResult,
  type DynamoState,
  type Item,
  type ReadRequest,
} from "./dynamodb-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: DynamoResult): DynamoState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const orders: CreateTableInput = {
  ...DEFAULT_CREATE_TABLE,
  name: "Orders",
  partitionKey: { name: "customerId", type: "S" },
  sortKey: { name: "orderDate", type: "S" },
};

const order = (customerId: string, orderDate: string, item = "Croissant", total = 4.5): Item => ({
  customerId: { S: customerId },
  orderDate: { S: orderDate },
  item: { S: item },
  total: { N: String(total) },
});

const done = (state: DynamoState) => Object.fromEntries(dynamoLabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: DynamoState, id: string) => dynamoLabTasks(state).find((task) => task.id === id)?.hint;

const query = (partitionValue: string, extra: Partial<ReadRequest> = {}): ReadRequest => ({
  mode: "query",
  partitionValue,
  sortCondition: null,
  filters: [],
  ...extra,
});
const scan: ReadRequest = { mode: "scan", partitionValue: "", sortCondition: null, filters: [] };

function withOrders(): DynamoState {
  let state = unwrap(createTable(createInitialDynamoState(), orders, now));
  state = activateTables(state);
  state = unwrap(putItem(state, "Orders", order("cust-001", "2025-06-01"), "create"));
  state = unwrap(putItem(state, "Orders", order("cust-001", "2025-06-08", "Sourdough loaf", 7.25), "create"));
  return unwrap(putItem(state, "Orders", order("cust-002", "2025-06-03", "Baguette", 3), "create"));
}

describe("tables", () => {
  it("validates names and rejects duplicates", () => {
    const state = createInitialDynamoState();
    expect(createTable(state, { ...orders, name: "Or" }, now)).toEqual({ ok: false, error: expect.stringMatching(/between 3 and 255/) });
    expect(createTable(state, { ...orders, name: "My Orders" }, now).ok).toBe(false);
    expect(createTable(state, { ...orders, partitionKey: { name: "", type: "S" } }, now)).toEqual({
      ok: false,
      error: "Enter a partition key name.",
    });
    const created = unwrap(createTable(state, orders, now));
    expect(created.tables[0].status).toBe("CREATING");
    expect(activateTables(created).tables[0].status).toBe("ACTIVE");
    expect(createTable(created, orders, now)).toEqual({ ok: false, error: "Table already exists: Orders" });
  });

  it("hints at the right key design and capacity", () => {
    const swapped = unwrap(
      createTable(createInitialDynamoState(), { ...orders, partitionKey: { name: "orderDate", type: "S" }, sortKey: { name: "customerId", type: "S" } }, now),
    );
    expect(done(swapped)["create-table"]).toBe(false);
    expect(plainGuideText(hint(swapped, "create-table") ?? "")).toMatch(/customerId should be the partition key/);

    const number = unwrap(createTable(createInitialDynamoState(), { ...orders, sortKey: { name: "orderDate", type: "N" } }, now));
    expect(plainGuideText(hint(number, "create-table") ?? "")).toMatch(/ISO 8601 strings/);

    const provisioned = unwrap(createTable(createInitialDynamoState(), { ...orders, settings: "customize", capacityMode: "provisioned" }, now));
    expect(plainGuideText(hint(provisioned, "create-table") ?? "")).toMatch(/on-demand/);

    const fixed = unwrap(createTable(unwrap(deleteTable(provisioned, "Orders")), orders, now));
    expect(done(fixed)["create-table"]).toBe(true);
  });
});

describe("items", () => {
  it("needs both keys and refuses to overwrite on create", () => {
    const state = activateTables(unwrap(createTable(createInitialDynamoState(), orders, now)));
    expect(putItem(state, "Orders", { orderDate: { S: "2025-06-01" } }, "create")).toEqual({
      ok: false,
      error: "One or more parameter values were invalid: Missing the key customerId in the item",
    });
    expect(putItem(state, "Orders", { customerId: { S: "" }, orderDate: { S: "2025-06-01" } }, "create")).toEqual({
      ok: false,
      error: expect.stringMatching(/cannot contain an empty string value/),
    });
    expect(putItem(state, "Orders", { customerId: { S: "cust-001" }, orderDate: { N: "20250601" } }, "create")).toEqual({
      ok: false,
      error: expect.stringMatching(/Type mismatch for key orderDate expected: S actual: N/),
    });
    const once = unwrap(putItem(state, "Orders", order("cust-001", "2025-06-01"), "create"));
    expect(putItem(once, "Orders", order("cust-001", "2025-06-01"), "create")).toEqual({ ok: false, error: "The conditional request failed" });
  });

  it("needs two orders for one customer", () => {
    let state = activateTables(unwrap(createTable(createInitialDynamoState(), orders, now)));
    for (const id of ["cust-001", "cust-002", "cust-003"]) {
      state = unwrap(putItem(state, "Orders", order(id, "2025-06-01"), "create"));
    }
    expect(done(state)["add-items"]).toBe(false);
    expect(plainGuideText(hint(state, "add-items") ?? "")).toMatch(/second order for one customer/);
    expect(done(withOrders())["add-items"]).toBe(true);
  });

  it("parses DynamoDB JSON and plain JSON", () => {
    expect(parseItemJson('{"customerId": {"S": "cust-001"}, "total": {"N": "4.5"}}', true)).toEqual({
      ok: true,
      item: { customerId: { S: "cust-001" }, total: { N: "4.5" } },
    });
    expect(parseItemJson('{"customerId": "cust-001", "items": ["Croissant"], "paid": true}', false)).toEqual({
      ok: true,
      item: { customerId: { S: "cust-001" }, items: { L: [{ S: "Croissant" }] }, paid: { BOOL: true } },
    });
    expect(parseItemJson('{"total": {"N": "abc"}}', true).ok).toBe(false);
    expect(parseItemJson("{not json", true).ok).toBe(false);
  });
});

describe("query and scan", () => {
  it("reads one partition with a query and every item with a scan", () => {
    let state = withOrders();
    state = unwrap(readItems(state, "Orders", query("cust-001")));
    const queryRun = state.runs[0];
    expect(queryRun).toMatchObject({ mode: "query", returned: 2, scanned: 2, rcu: 0.5 });
    expect(done(state)["query-items"]).toBe(true);

    state = unwrap(readItems(state, "Orders", { ...scan, filters: [{ attribute: "item", type: "S", condition: "=", value: "Baguette" }] }));
    const scanRun = state.runs[1];
    expect(scanRun).toMatchObject({ mode: "scan", returned: 1, scanned: 3 });
    expect(efficiency(scanRun)).toBe(33);
    expect(done(state)["scan-items"]).toBe(true);
    expect(rcuAtScale(state.tables[0], scanRun)).toBeGreaterThan(rcuAtScale(state.tables[0], queryRun) * 100);
  });

  it("supports sort key conditions and rejects bad requests", () => {
    const state = withOrders();
    const between = unwrap(readItems(state, "Orders", query("cust-001", { sortCondition: { operator: "between", value: "2025-06-01", value2: "2025-06-05" } })));
    expect(between.runs[0].returned).toBe(1);
    const prefix = unwrap(readItems(state, "Orders", query("cust-001", { sortCondition: { operator: "begins_with", value: "2025-06", value2: "" } })));
    expect(prefix.runs[0].returned).toBe(2);
    expect(readItems(state, "Orders", query(" ")).ok).toBe(false);
    expect(readItems(state, "Orders", query("cust-001", { sortCondition: { operator: "between", value: "2025-07-01", value2: "2025-06-01" } }))).toEqual({
      ok: false,
      error: expect.stringMatching(/BETWEEN operator requires upper bound/),
    });
    expect(readItems(state, "Orders", query("cust-001", { filters: [{ attribute: "orderDate", type: "S", condition: "=", value: "x" }] }))).toEqual({
      ok: false,
      error: expect.stringMatching(/non-primary key attributes/),
    });
  });

  it("hints when a query returns one item", () => {
    const state = unwrap(readItems(withOrders(), "Orders", query("cust-002")));
    expect(done(state)["query-items"]).toBe(false);
    expect(plainGuideText(hint(state, "query-items") ?? "")).toMatch(/like cust-001/);
  });
});

describe("point-in-time recovery", () => {
  it("accepts 1 to 35 days and finishes the lab", () => {
    let state = withOrders();
    expect(updatePitr(state, "Orders", { enabled: true, recoveryPeriodDays: 40 }, now).ok).toBe(false);
    state = unwrap(updatePitr(state, "Orders", { enabled: true, recoveryPeriodDays: 35 }, now));
    expect(done(state)["enable-pitr"]).toBe(true);
    state = unwrap(readItems(state, "Orders", query("cust-001")));
    state = unwrap(readItems(state, "Orders", scan));
    expect(Object.values(done(state)).every(Boolean)).toBe(true);
    expect(dynamoProjectResources(state).find((item) => item.label === "Point-in-time recovery")?.value).toBe("On, 35-day recovery period");
  });
});
