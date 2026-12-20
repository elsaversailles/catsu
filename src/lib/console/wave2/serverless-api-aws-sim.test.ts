import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ROLE,
  basicRoleName,
  createFunction,
  createInitialServerlessState,
  createResource,
  createRestApi,
  createTable,
  deleteMethod,
  deleteResource,
  deleteTable,
  deployApi,
  findApi,
  findFunction,
  findResourceByPath,
  findTable,
  invokeUrl,
  LAB_ROLE,
  NEW_STAGE,
  putMethod,
  roleAccess,
  findRole,
  serverlessApiAwsResources,
  serverlessApiAwsTasks,
  setEnvironment,
  stageIsCurrent,
  testMethod,
  updateBasicSettings,
  updateIntegration,
  type CreateTableInput,
  type HttpMethod,
  type Integration,
  type ServerlessState,
  type SimResult,
  type TestResult,
} from "./serverless-api-aws-sim";

const NOW = "2026-03-01T10:00:00.000Z";

function must(result: SimResult): ServerlessState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

const TABLE: CreateTableInput = {
  name: "Products",
  partitionKey: { name: "productId", type: "S" },
  sortKey: { name: "", type: "S" },
  capacityMode: "on-demand",
  readCapacity: 5,
  writeCapacity: 5,
};

const PROXY: Integration = { type: "LAMBDA", proxy: true, functionName: "products-api" };

const done = (state: ServerlessState) => Object.fromEntries(serverlessApiAwsTasks(state).map((task) => [task.id, task.done]));
const hint = (state: ServerlessState, id: string) => serverlessApiAwsTasks(state).find((task) => task.id === id)?.hint ?? "";

function withFunction(roleName = LAB_ROLE, env = [{ key: "TABLE_NAME", value: "Products" }]): ServerlessState {
  let state = must(createTable(createInitialServerlessState(), TABLE, NOW));
  state = must(createFunction(state, { name: "products-api", runtime: "nodejs22.x", architecture: "arm64", role: { mode: "existing", roleName } }, NOW));
  return must(setEnvironment(state, "products-api", env, NOW));
}

function withApi(state: ServerlessState, methods = true): { state: ServerlessState; apiId: string } {
  let next = must(createRestApi(state, { name: "products-api", description: "", endpointType: "REGIONAL" }, NOW));
  const api = next.apis[next.apis.length - 1];
  next = must(createResource(next, api.id, { parentId: api.resources[0].id, pathPart: "products" }));
  const products = findResourceByPath(findApi(next, api.id)!, "/products")!;
  next = must(createResource(next, api.id, { parentId: products.id, pathPart: "{id}" }));
  const item = findResourceByPath(findApi(next, api.id)!, "/products/{id}")!;
  if (methods) {
    for (const method of ["POST", "GET"] as HttpMethod[]) next = must(putMethod(next, api.id, products.id, { httpMethod: method, integration: PROXY }));
    for (const method of ["GET", "PUT", "DELETE"] as HttpMethod[]) next = must(putMethod(next, api.id, item.id, { httpMethod: method, integration: PROXY }));
  }
  return { state: next, apiId: api.id };
}

function test(state: ServerlessState, apiId: string, path: string, method: HttpMethod, body = "", pathValue = ""): { state: ServerlessState; result: TestResult } {
  const api = findApi(state, apiId)!;
  const next = must(testMethod(state, apiId, findResourceByPath(api, path)!.id, method, { pathValue, query: "", headers: "", body }, NOW));
  return { state: next, result: next.tests[next.tests.length - 1] };
}

const deployProd = (state: ServerlessState, apiId: string) => {
  const api = findApi(state, apiId)!;
  const stage = api.stages.some((entry) => entry.name === "prod") ? "prod" : NEW_STAGE;
  return must(deployApi(state, apiId, { stage, stageName: "prod", description: "" }, NOW));
};

describe("DynamoDB table", () => {
  it("creates the Products table and completes the task", () => {
    const state = must(createTable(createInitialServerlessState(), TABLE, NOW));
    expect(findTable(state, "Products")?.partitionKey).toEqual({ name: "productId", type: "S" });
    expect(done(state)["create-table"]).toBe(true);
  });

  it("explains a wrong key or capacity and rejects duplicates and bad names", () => {
    const wrongKey = must(createTable(createInitialServerlessState(), { ...TABLE, partitionKey: { name: "id", type: "S" } }, NOW));
    expect(done(wrongKey)["create-table"]).toBe(false);
    expect(plainGuideText(hint(wrongKey, "create-table") ?? "")).toMatch(/looks items up by productId/);
    const provisioned = must(createTable(createInitialServerlessState(), { ...TABLE, capacityMode: "provisioned" }, NOW));
    expect(plainGuideText(hint(provisioned, "create-table") ?? "")).toMatch(/On-demand/);
    const lower = must(createTable(createInitialServerlessState(), { ...TABLE, name: "products" }, NOW));
    expect(plainGuideText(hint(lower, "create-table") ?? "")).toMatch(/case sensitive/);
    expect(createTable(wrongKey, TABLE, NOW)).toEqual({ ok: false, error: "Table already exists: Products" });
    expect(createTable(createInitialServerlessState(), { ...TABLE, name: "ab" }, NOW).ok).toBe(false);
    expect(findTable(must(deleteTable(wrongKey, "Products")), "Products")).toBeUndefined();
  });
});

describe("Lambda function", () => {
  it("completes with the least-privilege role and TABLE_NAME", () => {
    const state = withFunction();
    expect(done(state)["create-function"]).toBe(true);
    expect(roleAccess(findRole(state, LAB_ROLE))).toBe("least-privilege");
  });

  it("creates a basic role that has no table access, and the hint explains it", () => {
    const created = must(
      createFunction(must(createTable(createInitialServerlessState(), TABLE, NOW)), { name: "products-api", runtime: "nodejs22.x", architecture: "x86_64", role: { mode: "new" } }, NOW),
    );
    const fn = findFunction(created, "products-api")!;
    expect(fn.roleName).toBe(basicRoleName("products-api"));
    expect(roleAccess(findRole(created, fn.roleName))).toBe("none");
    const withEnv = must(setEnvironment(created, "products-api", [{ key: "TABLE_NAME", value: "Products" }], NOW));
    expect(done(withEnv)["create-function"]).toBe(false);
    expect(plainGuideText(hint(withEnv, "create-function") ?? "")).toMatch(/only lets the function write logs/);
  });

  it("does not accept AdminRole: it works but is not least privilege", () => {
    const state = withFunction(ADMIN_ROLE);
    expect(roleAccess(findRole(state, ADMIN_ROLE))).toBe("too-broad");
    expect(done(state)["create-function"]).toBe(false);
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/Least privilege/);
    const fixed = must(updateBasicSettings(state, "products-api", { description: "", memoryMb: 128, timeoutSeconds: 3, roleName: LAB_ROLE }, NOW));
    expect(done(fixed)["create-function"]).toBe(true);
  });

  it("requires TABLE_NAME = Products and validates variables and names", () => {
    expect(plainGuideText(hint(withFunction(LAB_ROLE, []), "create-function") ?? "")).toMatch(/add TABLE_NAME/);
    expect(plainGuideText(hint(withFunction(LAB_ROLE, [{ key: "TABLE_NAME", value: "products" }]), "create-function") ?? "")).toMatch(/case sensitive/);
    const state = withFunction();
    expect(setEnvironment(state, "products-api", [{ key: "1bad", value: "x" }], NOW).ok).toBe(false);
    expect(setEnvironment(state, "products-api", [{ key: "AWS_REGION", value: "x" }], NOW).ok).toBe(false);
    expect(createFunction(state, { name: "products-api", runtime: "nodejs22.x", architecture: "x86_64", role: { mode: "new" } }, NOW)).toEqual({
      ok: false,
      error: "Function already exist: products-api",
    });
    expect(createFunction(state, { name: "bad name", runtime: "nodejs22.x", architecture: "x86_64", role: { mode: "new" } }, NOW).ok).toBe(false);
  });
});

describe("REST API", () => {
  it("builds resources and five proxy methods, completing the task", () => {
    const { state, apiId } = withApi(withFunction());
    expect(done(state)["create-api"]).toBe(true);
    expect(findResourceByPath(findApi(state, apiId)!, "/products/{id}")?.methods).toHaveLength(3);
  });

  it("teaches path rules, duplicates and integration mistakes", () => {
    const { state, apiId } = withApi(withFunction(), false);
    const api = findApi(state, apiId)!;
    const products = findResourceByPath(api, "/products")!;
    expect(createResource(state, apiId, { parentId: api.resources[0].id, pathPart: "products" })).toEqual({
      ok: false,
      error: "Another resource with the same parent already has this name: products",
    });
    expect(createResource(state, apiId, { parentId: products.id, pathPart: "{productId}" }).ok).toBe(false);
    expect(createResource(state, apiId, { parentId: products.id, pathPart: "bad path" }).ok).toBe(false);
    let next = must(putMethod(state, apiId, products.id, { httpMethod: "POST", integration: { ...PROXY, proxy: false } }));
    expect(putMethod(next, apiId, products.id, { httpMethod: "POST", integration: PROXY })).toEqual({ ok: false, error: "Method already exists for this resource" });
    expect(putMethod(next, apiId, products.id, { httpMethod: "GET", integration: { ...PROXY, functionName: "missing" } }).ok).toBe(false);
    expect(plainGuideText(hint(next, "create-api") ?? "")).toMatch(/POST \/products has Lambda proxy integration turned off/);
    next = must(updateIntegration(next, apiId, products.id, "POST", PROXY));
    expect(plainGuideText(hint(next, "create-api") ?? "")).toMatch(/Still to create: GET \/products/);
    next = must(deleteMethod(next, apiId, products.id, "POST"));
    expect(findResourceByPath(findApi(next, apiId)!, "/products")?.methods).toHaveLength(0);
    next = must(deleteResource(next, apiId, products.id));
    expect(findApi(next, apiId)!.resources).toHaveLength(1);
  });

  it("flags an edge-optimized API", () => {
    const state = must(createRestApi(withFunction(), { name: "products-api", description: "", endpointType: "EDGE" }, NOW));
    expect(plainGuideText(hint(state, "create-api") ?? "")).toMatch(/Regional/);
  });
});

describe("Deploy", () => {
  it("deploys to prod with an invoke URL and completes the task", () => {
    const { state, apiId } = withApi(withFunction());
    const deployed = deployProd(state, apiId);
    const api = findApi(deployed, apiId)!;
    expect(invokeUrl(api, "prod")).toMatch(/^https:\/\/[a-z0-9]{10}\.execute-api\.us-east-1\.amazonaws\.com\/prod$/);
    expect(stageIsCurrent(api, "prod")).toBe(true);
    expect(done(deployed)["deploy-api"]).toBe(true);
  });

  it("refuses an empty API and leaves an early deployment stale until redeployed", () => {
    const { state, apiId } = withApi(withFunction(), false);
    expect(deployApi(state, apiId, { stage: NEW_STAGE, stageName: "prod", description: "" }, NOW).ok).toBe(false);
    const products = findResourceByPath(findApi(state, apiId)!, "/products")!;
    let early = must(putMethod(state, apiId, products.id, { httpMethod: "POST", integration: PROXY }));
    early = deployProd(early, apiId);
    expect(done(early)["deploy-api"]).toBe(false);
    const full = withApi(withFunction());
    let stale = deployProd(must(deleteMethod(full.state, full.apiId, findResourceByPath(findApi(full.state, full.apiId)!, "/products")!.id, "GET")), full.apiId);
    stale = must(putMethod(stale, full.apiId, findResourceByPath(findApi(stale, full.apiId)!, "/products")!.id, { httpMethod: "GET", integration: PROXY }));
    expect(stageIsCurrent(findApi(stale, full.apiId)!, "prod")).toBe(false);
    expect(done(stale)["deploy-api"]).toBe(false);
    expect(plainGuideText(hint(stale, "deploy-api") ?? "")).toMatch(/out of date/);
    expect(deployApi(stale, full.apiId, { stage: NEW_STAGE, stageName: "prod", description: "" }, NOW).ok).toBe(false);
    expect(done(deployProd(stale, full.apiId))["deploy-api"]).toBe(true);
  });
});

describe("Testing CRUD", () => {
  it("creates, reads, updates and deletes a product and completes the lab", () => {
    const { state, apiId } = withApi(withFunction());
    let next = deployProd(state, apiId);
    let run = test(next, apiId, "/products", "POST", '{"productId": "p-100", "name": "Mug", "price": 12}');
    expect(run.result.status).toBe(201);
    expect(findTable(run.state, "Products")?.items).toEqual([{ productId: "p-100", name: "Mug", price: 12 }]);
    run = test(run.state, apiId, "/products", "POST", '{"productId": "p-100"}');
    expect(run.result.status).toBe(409);
    run = test(run.state, apiId, "/products/{id}", "GET", "", "p-100");
    expect(run.result.status).toBe(200);
    expect(JSON.parse(run.result.body).name).toBe("Mug");
    run = test(run.state, apiId, "/products/{id}", "PUT", '{"price": 15}', "p-100");
    expect(run.result.status).toBe(200);
    expect(JSON.parse(run.result.body)).toEqual({ productId: "p-100", name: "Mug", price: 15 });
    run = test(run.state, apiId, "/products", "GET");
    expect(JSON.parse(run.result.body)).toHaveLength(1);
    expect(done(run.state)["test-crud"]).toBe(false);
    run = test(run.state, apiId, "/products/{id}", "DELETE", "", "p-100");
    expect(run.result.status).toBe(204);
    expect(run.result.logs.at(-1)).toMatch(/Method completed with status: 204/);
    expect(findTable(run.state, "Products")?.items).toEqual([]);
    next = run.state;
    expect(serverlessApiAwsTasks(next).every((task) => task.done)).toBe(true);
    const resources = serverlessApiAwsResources(next);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.find((row) => row.label === "Routes")?.value).toMatch(/^5 methods/);
  });

  it("returns 502 with AccessDeniedException when the role has no table access", () => {
    const { state, apiId } = withApi(withFunction(ADMIN_ROLE));
    // Switch to a basic-permissions role created by the console.
    let next = must(createFunction(state, { name: "helper", runtime: "nodejs22.x", architecture: "x86_64", role: { mode: "new" } }, NOW));
    next = must(updateBasicSettings(next, "products-api", { description: "", memoryMb: 128, timeoutSeconds: 3, roleName: basicRoleName("helper") }, NOW));
    next = deployProd(next, apiId);
    const run = test(next, apiId, "/products", "POST", '{"productId": "p-1"}');
    expect(run.result.status).toBe(502);
    expect(JSON.parse(run.result.body).error).toBe("AccessDeniedException");
    expect(run.result.body).toMatch(/not authorized to perform: dynamodb:PutItem/);
    expect(run.result.counts).toBe(false);
    expect(plainGuideText(hint(run.state, "test-crud") ?? "")).toMatch(/products-api-dynamodb-role/);
  });

  it("explains a missing TABLE_NAME, missing path values, non-proxy and undeployed tests", () => {
    const { state, apiId } = withApi(withFunction(LAB_ROLE, []));
    let run = test(state, apiId, "/products", "GET");
    expect(run.result.status).toBe(502);
    expect(run.result.body).toMatch(/ValidationException/);
    const api = findApi(state, apiId)!;
    expect(testMethod(state, apiId, findResourceByPath(api, "/products/{id}")!.id, "GET", { pathValue: "", query: "", headers: "", body: "" }, NOW).ok).toBe(false);
    // Fixed variable, but not deployed: success that doesn't count.
    const fixed = must(setEnvironment(state, "products-api", [{ key: "TABLE_NAME", value: "Products" }], NOW));
    run = test(fixed, apiId, "/products", "POST", '{"productId": "p-2"}');
    expect(run.result.status).toBe(201);
    expect(run.result.counts).toBe(false);
    expect(plainGuideText(hint(run.state, "test-crud") ?? "")).toMatch(/Deploy the API to prod/);
    // Non-proxy integration: API Gateway returns 200 with the function's raw return value.
    const products = findResourceByPath(api, "/products")!;
    const noProxy = must(updateIntegration(fixed, apiId, products.id, "GET", { ...PROXY, proxy: false }));
    run = test(noProxy, apiId, "/products", "GET");
    expect(run.result.status).toBe(200);
    expect(run.result.body).toMatch(/statusCode/);
  });
});
