import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  cosmosLabTasks,
  cosmosProjectResources,
  createAccount,
  createContainer,
  createInitialCosmosState,
  deleteAccount,
  deleteContainer,
  findContainer,
  migrateToContinuous,
  parseQuery,
  runQuery,
  saveItem,
  viewQueryStats,
  withSystemProperties,
  type CosmosResult,
  type CosmosState,
  type CreateAccountInput,
} from "./cosmos-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: CosmosResult): CosmosState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const account: CreateAccountInput = {
  resourceGroup: "rg-bakery",
  newResourceGroup: true,
  name: "bakery-orders-db",
  location: "eastus",
  capacityMode: "serverless",
  freeTier: false,
  backup: "periodic",
};

const container = { databaseMode: "new" as const, databaseId: "BakeryDB", containerId: "Orders", partitionKey: "/customerId" };

const done = (state: CosmosState) => Object.fromEntries(cosmosLabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: CosmosState, id: string) => cosmosLabTasks(state).find((task) => task.id === id)?.hint;

const save = (state: CosmosState, body: object) =>
  saveItem(state, "bakery-orders-db", "BakeryDB", "Orders", JSON.stringify(body), { kind: "new" }, now);

function withItems(): CosmosState {
  let state = unwrap(createAccount(createInitialCosmosState(), account, now));
  state = unwrap(createContainer(state, "bakery-orders-db", container, now));
  state = unwrap(save(state, { id: "1", customerId: "cust-001", orderDate: "2025-06-08", item: "Croissant" }));
  state = unwrap(save(state, { id: "2", customerId: "cust-001", orderDate: "2025-06-01", item: "Sourdough loaf" }));
  return unwrap(save(state, { id: "3", customerId: "cust-002", orderDate: "2025-06-03", item: "Baguette" }));
}

describe("accounts", () => {
  it("validates names, including globally taken ones", () => {
    const state = createInitialCosmosState();
    expect(createAccount(state, { ...account, name: "Bakery_DB" }, now)).toEqual({ ok: false, error: expect.stringMatching(/lowercase letters/) });
    expect(createAccount(state, { ...account, name: "bakery" }, now)).toEqual({ ok: false, error: "The account name 'bakery' is already in use." });
    expect(createAccount(state, { ...account, resourceGroup: "" }, now).ok).toBe(false);
  });

  it("wants serverless and hints when provisioned was chosen", () => {
    const provisioned = unwrap(createAccount(createInitialCosmosState(), { ...account, capacityMode: "provisioned", freeTier: true }, now));
    expect(provisioned.accounts[0].freeTier).toBe(true);
    expect(done(provisioned)["create-account"]).toBe(false);
    expect(plainGuideText(hint(provisioned, "create-account") ?? "")).toMatch(/can't be switched to serverless/);
    const recreated = unwrap(createAccount(unwrap(deleteAccount(provisioned, "bakery-orders-db")), { ...account, newResourceGroup: false }, now));
    expect(done(recreated)["create-account"]).toBe(true);
    expect(recreated.accounts[0].freeTier).toBe(false);
  });
});

describe("containers and items", () => {
  it("needs /customerId as the partition key", () => {
    let state = unwrap(createAccount(createInitialCosmosState(), account, now));
    expect(createContainer(state, "bakery-orders-db", { ...container, partitionKey: "customerId" }, now)).toEqual({
      ok: false,
      error: expect.stringMatching(/must start with a forward slash/),
    });
    state = unwrap(createContainer(state, "bakery-orders-db", { ...container, partitionKey: "/orderDate" }, now));
    expect(done(state)["create-container"]).toBe(false);
    expect(plainGuideText(hint(state, "create-container") ?? "")).toMatch(/can't be changed/);
    expect(createContainer(state, "bakery-orders-db", { ...container, databaseMode: "existing" }, now)).toEqual({
      ok: false,
      error: "Resource with specified id or name already exists.",
    });
    state = unwrap(deleteContainer(state, "bakery-orders-db", "BakeryDB", "Orders", now));
    state = unwrap(createContainer(state, "bakery-orders-db", { ...container, databaseMode: "existing" }, now));
    expect(done(state)["create-container"]).toBe(true);
  });

  it("validates items like Data Explorer", () => {
    let state = unwrap(createAccount(createInitialCosmosState(), account, now));
    state = unwrap(createContainer(state, "bakery-orders-db", container, now));
    expect(saveItem(state, "bakery-orders-db", "BakeryDB", "Orders", "{ nope", { kind: "new" }, now).ok).toBe(false);
    expect(save(state, { customerId: "cust-001" })).toEqual({
      ok: false,
      error: "The input content is invalid because the required properties - 'id; ' - are missing",
    });
    state = unwrap(save(state, { id: "1", customerId: "cust-001" }));
    expect(save(state, { id: "1", customerId: "cust-001" })).toEqual({ ok: false, error: "Entity with the specified id already exists in the system." });
    // The same id in another partition is fine.
    state = unwrap(save(state, { id: "1", customerId: "cust-002" }));
    state = unwrap(save(state, { id: "9", item: "Muffin" }));
    expect(done(state)["add-items"]).toBe(false);
    expect(plainGuideText(hint(state, "add-items") ?? "")).toMatch(/have no customerId/);

    const saved = findContainer(state.accounts[0], "BakeryDB", "Orders")!;
    const shown = withSystemProperties(saved, "abc", saved.items[0]);
    expect(Object.keys(shown)).toEqual(expect.arrayContaining(["_rid", "_self", "_etag", "_attachments", "_ts"]));
    expect(done(withItems())["add-items"]).toBe(true);
  });
});

describe("queries", () => {
  it("parses the supported SQL and rejects the rest", () => {
    expect(parseQuery("SELECT * FROM c WHERE c.customerId = 'cust-001' AND c.item = \"Croissant\" ORDER BY c.orderDate DESC").ok).toBe(true);
    expect(parseQuery("SELECT c.id FROM c")).toEqual({ ok: false, error: "Syntax error, incorrect syntax near 'c'." });
    expect(parseQuery("SELECT * FROM c WHERE")).toEqual({ ok: false, error: "Syntax error, unexpected end-of-file." });
    expect(parseQuery("SELECT * FROM c WHERE o.customerId = 'x'")).toEqual({ ok: false, error: "Identifier 'o' could not be resolved." });
  });

  it("charges fewer RUs for a single-partition query", () => {
    let state = withItems();
    state = unwrap(runQuery(state, "bakery-orders-db", "BakeryDB", "Orders", "SELECT * FROM c"));
    expect(plainGuideText(hint(state, "query-items") ?? "")).toMatch(/read every partition/);
    state = unwrap(runQuery(state, "bakery-orders-db", "BakeryDB", "Orders", "SELECT * FROM c WHERE c.customerId = 'cust-001' ORDER BY c.orderDate"));
    const [cross, single] = state.queries;
    expect(cross.stats).toMatchObject({ outputCount: 3, crossPartition: true });
    expect(single.stats).toMatchObject({ outputCount: 2, crossPartition: false });
    expect(single.results.map((item) => item.orderDate)).toEqual(["2025-06-01", "2025-06-08"]);
    expect(single.stats.requestCharge).toBeLessThan(cross.stats.requestCharge);
    // The task also needs the learner to look at the request charge.
    expect(done(state)["query-items"]).toBe(false);
    expect(plainGuideText(hint(state, "query-items") ?? "")).toMatch(/Query Stats/);
    state = viewQueryStats(state, 1);
    expect(done(state)["query-items"]).toBe(true);
    expect(cosmosProjectResources(state).find((item) => item.label === "Query")?.value).toMatch(/2 items, [\d.]+ RUs \(single partition\)/);
  });
});

describe("backup", () => {
  it("migrates periodic to continuous once", () => {
    let state = withItems();
    expect(done(state)["continuous-backup"]).toBe(false);
    state = unwrap(migrateToContinuous(state, "bakery-orders-db", "Continuous7Days", now));
    expect(done(state)["continuous-backup"]).toBe(true);
    expect(migrateToContinuous(state, "bakery-orders-db", "Continuous30Days", now).ok).toBe(false);
    const atCreation = unwrap(createAccount(createInitialCosmosState(), { ...account, backup: "Continuous30Days" }, now));
    expect(done(atCreation)["continuous-backup"]).toBe(true);
    expect(cosmosProjectResources(state).find((item) => item.label === "Backup policy")?.value).toBe("Continuous (7 days)");
  });
});
