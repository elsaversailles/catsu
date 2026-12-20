import { hintMatching, hintEquals } from "@/lib/labs/guide-text-matchers";
import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  appendFunctions,
  assignDataRole,
  createApimService,
  createContainer,
  createCosmosAccount,
  createFunction,
  createFunctionApp,
  createInitialServerlessState,
  deleteCosmosAccount,
  deleteFunction,
  findAccount,
  findApim,
  findContainer,
  findFunctionApp,
  functionCode,
  importFunctionAppApi,
  missingOperations,
  RESOURCE_GROUP,
  saveAppSettings,
  sendTestRequest,
  serverlessApiAzureProjectResources,
  serverlessApiAzureTasks,
  setSystemIdentity,
  validateCreateApim,
  validateCreateCosmos,
  validateCreateFunctionApp,
  validateImportApi,
  validateNewContainer,
  validateNewFunction,
  type AuthLevel,
  type CapacityMode,
  type HostingPlan,
  type HttpMethod,
  type ServerlessState,
  type SimResult,
} from "./serverless-api-azure-sim";

const NOW = "2025-10-06T15:00:00.000Z";

function must(result: SimResult): ServerlessState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const task = (state: ServerlessState, id: string) => serverlessApiAzureTasks(state).find((item) => item.id === id)!;

function withCosmos(mode: CapacityMode = "serverless", partitionKey = "/category"): ServerlessState {
  let state = must(
    createCosmosAccount(
      createInitialServerlessState(),
      { resourceGroup: RESOURCE_GROUP, name: "cosmos-products-api", location: "eastus", capacityMode: mode, freeTier: false },
      NOW,
    ),
  );
  state = must(createContainer(state, "cosmos-products-api", { databaseMode: "new", databaseId: "ShopDB", containerId: "products", partitionKey }, NOW));
  return state;
}

function withApp(state: ServerlessState, options: { plan?: HostingPlan; identity?: boolean; role?: boolean; setting?: string | null } = {}): ServerlessState {
  const { plan = "flex", identity = true, role = true, setting = "https://cosmos-products-api.documents.azure.com:443/" } = options;
  let next = must(
    createFunctionApp(state, { plan, resourceGroup: RESOURCE_GROUP, name: "func-products-api", version: "22", region: "eastus", identity }, NOW),
  );
  if (role) {
    next = must(assignDataRole(next, "cosmos-products-api", { role: "Cosmos DB Built-in Data Contributor", functionApp: "func-products-api" }, NOW));
  }
  if (setting !== null) {
    const app = findFunctionApp(next, "func-products-api")!;
    next = must(saveAppSettings(next, app.name, [...app.appSettings, { name: "COSMOS_ENDPOINT", value: setting }], NOW));
  }
  return next;
}

const CRUD_FUNCTIONS: Array<[string, HttpMethod, string]> = [
  ["createProduct", "POST", "products"],
  ["getProduct", "GET", "products/{id}"],
  ["updateProduct", "PUT", "products/{id}"],
  ["deleteProduct", "DELETE", "products/{id}"],
];

function withFunctions(state: ServerlessState, which = CRUD_FUNCTIONS, authLevel: AuthLevel = "function"): ServerlessState {
  return which.reduce(
    (next, [name, method, route]) => must(createFunction(next, "func-products-api", { name, authLevel, route, methods: [method] }, NOW)),
    state,
  );
}

function withApi(state: ServerlessState, tier: "Consumption" | "Developer" = "Consumption"): ServerlessState {
  let next = must(
    createApimService(
      state,
      { resourceGroup: RESOURCE_GROUP, region: "eastus", name: "apim-products-vince", organization: "Small Shop", adminEmail: "me@example.com", tier },
      NOW,
    ),
  );
  const app = findFunctionApp(next, "func-products-api")!;
  next = must(
    importFunctionAppApi(
      next,
      "apim-products-vince",
      {
        functionApp: app.name,
        functions: app.functions.map((fn) => fn.name),
        displayName: "Products API",
        name: "products-api",
        suffix: "products-api",
        products: ["Starter"],
      },
      NOW,
    ),
  );
  return next;
}

function send(state: ServerlessState, operation: string, options: { id?: string; body?: string; key?: string } = {}) {
  const key = options.key ?? findApim(state, "apim-products-vince")!.subscriptionKey;
  return sendTestRequest(state, "apim-products-vince", "products-api", {
    operationId: operation,
    params: { id: options.id ?? "p-1001" },
    subscriptionKey: key,
    body: options.body ?? JSON.stringify({ id: "p-1001", name: "Trail mug", category: "kitchen", price: 14 }),
  });
}

const fullLab = () => withApi(withFunctions(withApp(withCosmos())));

describe("serverless API (Azure) simulator", () => {
  it("starts with no tasks done and five tasks in the contract order", () => {
    const tasks = serverlessApiAzureTasks(createInitialServerlessState());
    expect(tasks.map((item) => item.id)).toEqual(["create-cosmos", "create-function-app", "add-functions", "import-api", "test-crud"]);
    expect(tasks.map((item) => item.title)).toEqual([
      "Create the products container",
      "Create the function app",
      "Add the CRUD functions",
      "Publish the API in API Management",
      "Test every CRUD operation",
    ]);
    expect(tasks.every((item) => !item.done && item.hint === null)).toBe(true);
  });

  describe("Cosmos DB", () => {
    it("validates the account name and resource group", () => {
      const state = createInitialServerlessState();
      const base = { resourceGroup: RESOURCE_GROUP, name: "", location: "eastus" as const, capacityMode: "serverless" as const, freeTier: false };
      expect(validateCreateCosmos(state, base).name).toBe("The value must not be empty.");
      expect(validateCreateCosmos(state, { ...base, name: "Products_DB" }).name).toMatch(/only lowercase letters/);
      expect(validateCreateCosmos(state, { ...base, name: "products" }).name).toMatch(/already in use/);
      expect(validateCreateCosmos(state, { ...base, resourceGroup: "" }).resourceGroup).toBe("Select a resource group.");
      expect(validateCreateCosmos(state, { ...base, name: "cosmos-products-api" })).toEqual({ resourceGroup: null, name: null });
    });

    it("creates a serverless account and the products container, which completes task 1", () => {
      const state = withCosmos();
      const account = findAccount(state, "cosmos-products-api")!;
      expect(account.endpoint).toBe("https://cosmos-products-api.documents.azure.com:443/");
      expect(findContainer(account, "ShopDB", "products")?.partitionKey).toBe("/category");
      expect(task(state, "create-cosmos").done).toBe(true);
    });

    it("validates new containers", () => {
      const account = findAccount(withCosmos(), "cosmos-products-api")!;
      expect(validateNewContainer(account, { databaseMode: "new", databaseId: "ShopDB", containerId: "x", partitionKey: "/a" }).database).toMatch(/already exists/);
      expect(validateNewContainer(account, { databaseMode: "existing", databaseId: "ShopDB", containerId: "products", partitionKey: "/a" }).container).toMatch(
        /already exists/,
      );
      expect(validateNewContainer(account, { databaseMode: "existing", databaseId: "ShopDB", containerId: "orders", partitionKey: "category" }).partitionKey).toMatch(
        /must start with a forward slash/,
      );
    });

    it("hints when the account is provisioned and lets the learner delete it", () => {
      const state = withCosmos("provisioned");
      const item = task(state, "create-cosmos");
      expect(item.done).toBe(false);
      expect(plainGuideText(item.hint ?? "")).toMatch(/spiky, low traffic, so serverless/);
      const deleted = must(deleteCosmosAccount(state, "cosmos-products-api", NOW));
      expect(deleted.accounts).toHaveLength(0);
    });

    it("hints when the partition key is wrong", () => {
      const item = task(withCosmos("serverless", "/id"), "create-cosmos");
      expect(item.done).toBe(false);
      expect(plainGuideText(item.hint ?? "")).toMatch(/partitioned by \/id/);
    });
  });

  describe("Function App", () => {
    it("rejects names that are taken globally", () => {
      const state = createInitialServerlessState();
      const input = { plan: "flex" as const, resourceGroup: RESOURCE_GROUP, name: "func-api", version: "22" as const, region: "eastus" as const, identity: true };
      expect(validateCreateFunctionApp(state, input).name).toMatch(/'func-api' is not available/);
      expect(validateCreateFunctionApp(state, { ...input, name: "-bad" }).name).toMatch(/only letters, numbers and hyphens/);
      expect(validateCreateFunctionApp(state, { ...input, name: "func-products-api" }).name).toBeNull();
    });

    it("completes task 2 with a pay-per-use plan, identity, the data contributor role and the endpoint setting", () => {
      const state = withApp(withCosmos());
      expect(task(state, "create-function-app")).toMatchObject({ done: true, hint: null });
      const app = findFunctionApp(state, "func-products-api")!;
      expect(app.identity.principalId).toMatch(/^[0-9a-f-]{36}$/);
      expect(app.hostname).toBe("func-products-api.azurewebsites.net");
    });

    it("accepts the endpoint without the port or trailing slash", () => {
      const state = withApp(withCosmos(), { setting: "https://cosmos-products-api.documents.azure.com" });
      expect(task(state, "create-function-app").done).toBe(true);
    });

    it("explains each missing piece of task 2", () => {
      expect(plainGuideText(task(withApp(withCosmos(), { plan: "premium" }), "create-function-app").hint ?? "")).toMatch(/Functions Premium plan.*billing all day/);
      expect(plainGuideText(task(withApp(withCosmos(), { identity: false, role: false }), "create-function-app").hint ?? "")).toMatch(/Turn on the system-assigned managed identity/);
      expect(plainGuideText(task(withApp(withCosmos(), { role: false }), "create-function-app").hint ?? "")).toMatch(/no data role/);
      expect(plainGuideText(task(withApp(withCosmos(), { setting: null }), "create-function-app").hint ?? "")).toMatch(/Add the app setting COSMOS_ENDPOINT/);
      expect(plainGuideText(task(withApp(withCosmos(), { setting: "https://wrong.documents.azure.com" }), "create-function-app").hint ?? "")).toMatch(/COSMOS_ENDPOINT is 'https:\/\/wrong/);
      const reader = must(
        assignDataRole(withApp(withCosmos(), { role: false }), "cosmos-products-api", { role: "Cosmos DB Built-in Data Reader", functionApp: "func-products-api" }, NOW),
      );
      expect(plainGuideText(task(reader, "create-function-app").hint ?? "")).toMatch(/Data Reader can only read/);
    });

    it("can't assign a data role without a managed identity, and turning it on creates a principal", () => {
      const state = withApp(withCosmos(), { identity: false, role: false });
      const result = assignDataRole(state, "cosmos-products-api", { role: "Cosmos DB Built-in Data Contributor", functionApp: "func-products-api" }, NOW);
      expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/no system-assigned managed identity/) });
      const on = must(setSystemIdentity(state, "func-products-api", true, NOW));
      expect(findFunctionApp(on, "func-products-api")!.identity.enabled).toBe(true);
      const assigned = must(assignDataRole(on, "cosmos-products-api", { role: "Cosmos DB Built-in Data Contributor", functionApp: "func-products-api" }, NOW));
      expect(task(assigned, "create-function-app").done).toBe(true);
      // Turning the identity off and on again creates a new principal, so the old assignment no longer applies.
      const cycled = must(setSystemIdentity(must(setSystemIdentity(assigned, "func-products-api", false, NOW)), "func-products-api", true, NOW));
      expect(task(cycled, "create-function-app").done).toBe(false);
    });

    it("validates app setting names", () => {
      const state = withApp(withCosmos(), { setting: null });
      expect(saveAppSettings(state, "func-products-api", [{ name: "COSMOS-ENDPOINT", value: "x" }], NOW)).toMatchObject({ ok: false });
      expect(saveAppSettings(state, "func-products-api", [{ name: "A", value: "1" }, { name: "a", value: "2" }], NOW)).toMatchObject({
        ok: false,
        error: expect.stringMatching(/must be unique/),
      });
    });
  });

  describe("functions", () => {
    it("validates new functions", () => {
      const state = withFunctions(withApp(withCosmos()), [CRUD_FUNCTIONS[0]]);
      const app = findFunctionApp(state, "func-products-api")!;
      const input = { name: "getProduct", authLevel: "function" as const, route: "products/{id}", methods: ["GET" as const] };
      expect(validateNewFunction(app, input)).toEqual({ name: null, route: null, methods: null });
      expect(validateNewFunction(app, { ...input, name: "createProduct" }).name).toMatch(/already exists/);
      expect(validateNewFunction(app, { ...input, route: "/products/{id}" }).route).toMatch(/Don't start the route with '\/'/);
      expect(validateNewFunction(app, { ...input, route: "api/products/{id}" }).route).toMatch(/Don't include 'api\/'/);
      expect(validateNewFunction(app, { ...input, route: "products", methods: ["POST"] }).route).toMatch(/createProduct already handles POST/);
      expect(validateNewFunction(app, { ...input, methods: [] }).methods).toBe("Select at least one HTTP method.");
    });

    it("completes task 3 when all four CRUD functions exist with the Function level", () => {
      const partial = withFunctions(withApp(withCosmos()), CRUD_FUNCTIONS.slice(0, 2));
      expect(task(partial, "add-functions")).toMatchObject({ done: false, hint: hintEquals("Still missing: PUT products/{id}, DELETE products/{id}.") });
      const state = withFunctions(partial, CRUD_FUNCTIONS.slice(2));
      expect(task(state, "add-functions").done).toBe(true);
    });

    it("accepts any route parameter name", () => {
      const state = withFunctions(withApp(withCosmos()), [
        ["createProduct", "POST", "products"],
        ["getProduct", "GET", "products/{productId}"],
        ["updateProduct", "PUT", "products/{productId}"],
        ["deleteProduct", "DELETE", "products/{productId}/"],
      ]);
      expect(task(state, "add-functions").done).toBe(true);
    });

    it("rejects anonymous functions and lets the learner delete them", () => {
      const state = withFunctions(withApp(withCosmos()), CRUD_FUNCTIONS, "anonymous");
      expect(plainGuideText(task(state, "add-functions").hint ?? "")).toMatch(/Anonymous authorization level.*skip API Management/);
      const fixed = CRUD_FUNCTIONS.reduce((next, [name]) => must(deleteFunction(next, "func-products-api", name, NOW)), state);
      expect(task(withFunctions(fixed), "add-functions").done).toBe(true);
    });

    it("generates read-only Node.js code from the settings", () => {
      const app = findFunctionApp(withFunctions(withApp(withCosmos())), "func-products-api")!;
      const code = functionCode(app.functions[1]);
      expect(code).toContain("app.http('getProduct', {");
      expect(code).toContain("methods: ['GET'],");
      expect(code).toContain("route: 'products/{id}',");
      expect(code).toContain("process.env.COSMOS_ENDPOINT");
      expect(code).toContain("new DefaultAzureCredential()");
    });
  });

  describe("API Management", () => {
    it("validates the service", () => {
      const state = createInitialServerlessState();
      const input = { resourceGroup: RESOURCE_GROUP, region: "eastus" as const, name: "apim-products", organization: "", adminEmail: "me", tier: "Consumption" as const };
      const errors = validateCreateApim(state, input);
      expect(errors.name).toMatch(/already in use/);
      expect(errors.organization).toBe("The value must not be empty.");
      expect(errors.adminEmail).toBe("Enter a valid email address.");
    });

    it("imports the function app as an API with one operation per function", () => {
      const state = fullLab();
      const service = findApim(state, "apim-products-vince")!;
      expect(service.gatewayUrl).toBe("https://apim-products-vince.azure-api.net");
      expect(service.apis[0].operations.map((op) => `${op.method} ${op.urlTemplate}`)).toEqual([
        "POST /products",
        "GET /products/{id}",
        "PUT /products/{id}",
        "DELETE /products/{id}",
      ]);
      expect(task(state, "import-api").done).toBe(true);
      expect(validateImportApi(state, service, { functionApp: "func-products-api", functions: ["createProduct"], displayName: "Products API", name: "products-api", suffix: "products-api", products: [] })).toMatchObject({
        name: expect.stringMatching(/already exists/),
        suffix: expect.stringMatching(/already uses/),
      });
    });

    it("shows missing operations and adds them with Import again", () => {
      let state = withApi(withFunctions(withApp(withCosmos()), CRUD_FUNCTIONS.slice(0, 2)));
      const api = findApim(state, "apim-products-vince")!.apis[0];
      expect(missingOperations(state, api).map((item) => item.method)).toEqual(["PUT", "DELETE"]);
      expect(plainGuideText(task(state, "import-api").hint ?? "")).toMatch(/no working operation for PUT products\/\{id\}, DELETE products\/\{id\}.*Import/);
      state = withFunctions(state, CRUD_FUNCTIONS.slice(2));
      expect(task(state, "import-api").done).toBe(false);
      const app = findFunctionApp(state, "func-products-api")!;
      state = must(appendFunctions(state, "apim-products-vince", "products-api", app.name, app.functions.map((fn) => fn.name), NOW));
      expect(findApim(state, "apim-products-vince")!.apis[0].operations).toHaveLength(4);
      expect(task(state, "import-api").done).toBe(true);
      expect(appendFunctions(state, "apim-products-vince", "products-api", app.name, ["createProduct"], NOW)).toMatchObject({ ok: false });
    });

    it("needs the Consumption tier", () => {
      const state = withApi(withFunctions(withApp(withCosmos())), "Developer");
      expect(task(state, "import-api")).toMatchObject({ done: false, hint: hintMatching(/Developer tier, which bills every hour/) });
    });
  });

  describe("Test console", () => {
    it("runs create, read, update and delete through the gateway, the function and Cosmos DB", () => {
      let state = fullLab();
      const post = send(state, "createproduct");
      expect(post.response.status).toBe(201);
      expect(post.response.requestUrl).toBe("https://apim-products-vince.azure-api.net/products-api/products");
      expect(post.response.trace.map((step) => step.source)).toContain("cosmos-db");
      state = post.state;
      const items = () => findContainer(findAccount(state, "cosmos-products-api")!, "ShopDB", "products")!.items;
      expect(items()).toHaveLength(1);

      expect(send(state, "createproduct").response.status).toBe(409);

      const get = send(state, "getproduct");
      expect(get.response).toMatchObject({ status: 200, requestUrl: "https://apim-products-vince.azure-api.net/products-api/products/p-1001" });
      expect(JSON.parse(get.response.body)).toMatchObject({ id: "p-1001", category: "kitchen" });
      state = get.state;

      const put = send(state, "updateproduct", { body: JSON.stringify({ name: "Trail mug", category: "kitchen", price: 12 }) });
      expect(put.response.status).toBe(200);
      state = put.state;
      expect(items()[0].price).toBe(12);

      const del = send(state, "deleteproduct");
      expect(del.response).toMatchObject({ status: 204, body: "" });
      state = del.state;
      expect(items()).toHaveLength(0);
      expect(send(state, "getproduct").response.status).toBe(404);

      expect(task(state, "test-crud").done).toBe(true);
      expect(serverlessApiAzureTasks(state).every((item) => item.done)).toBe(true);
    });

    it("returns 500 Forbidden when the identity has no data role", () => {
      const state = withApi(withFunctions(withApp(withCosmos(), { role: false })));
      const result = send(state, "createproduct");
      expect(result.response.status).toBe(500);
      expect(result.response.body).toMatch(/"error": "Forbidden"/);
      expect(result.response.body).toMatch(/Request blocked by Auth cosmos-products-api/);
      expect(result.response.body).toMatch(/items\/create/);
      expect(plainGuideText(task(result.state, "test-crud").hint ?? "")).toMatch(/Cosmos DB blocked the function/);
    });

    it("lets the Data Reader role read but not write", () => {
      let state = withApi(withFunctions(withApp(withCosmos(), { role: false })));
      state = must(assignDataRole(state, "cosmos-products-api", { role: "Cosmos DB Built-in Data Reader", functionApp: "func-products-api" }, NOW));
      expect(send(state, "getproduct").response.status).toBe(404);
      expect(send(state, "createproduct").response.status).toBe(500);
    });

    it("explains missing settings, identity and keys", () => {
      expect(send(withApi(withFunctions(withApp(withCosmos(), { setting: null }))), "createproduct").response.body).toMatch(/COSMOS_ENDPOINT is not set/);
      expect(send(withApi(withFunctions(withApp(withCosmos(), { setting: "https://nope.documents.azure.com" }))), "createproduct").response.body).toMatch(
        /ENOTFOUND/,
      );
      let noIdentity = fullLab();
      noIdentity = must(setSystemIdentity(noIdentity, "func-products-api", false, NOW));
      expect(send(noIdentity, "createproduct").response.body).toMatch(/No managed identity endpoint found/);
      const missingKey = send(fullLab(), "createproduct", { key: "" });
      expect(missingKey.response.status).toBe(401);
      expect(missingKey.response.body).toMatch(/missing subscription key/);
      expect(send(fullLab(), "createproduct", { key: "abc" }).response.body).toMatch(/invalid subscription key/);
    });

    it("validates request bodies and the partition key", () => {
      const state = fullLab();
      expect(send(state, "createproduct", { body: "not json" }).response.status).toBe(400);
      expect(send(state, "createproduct", { body: JSON.stringify({ id: "p-2" }) }).response.body).toMatch(/needs a category/);
      const created = send(state, "createproduct").state;
      expect(send(created, "updateproduct", { body: JSON.stringify({ category: "outdoor" }) }).response.body).toMatch(/category can't change/);
    });

    it("returns 404 when the function behind an operation was deleted", () => {
      const state = must(deleteFunction(fullLab(), "func-products-api", "createProduct", NOW));
      expect(send(state, "createproduct").response.status).toBe(404);
    });
  });

  it("describes what the learner built", () => {
    let state = fullLab();
    for (const [operation, body] of [
      ["createproduct", undefined],
      ["getproduct", undefined],
      ["updateproduct", JSON.stringify({ category: "kitchen", price: 12 })],
      ["deleteproduct", undefined],
    ] as const) {
      state = send(state, operation, { body }).state;
    }
    const resources = serverlessApiAzureProjectResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.length).toBeLessThanOrEqual(7);
    const value = (label: string) => resources.find((item) => item.label === label)?.value;
    expect(value("Cosmos DB account")).toMatch(/cosmos-products-api .*Serverless/);
    expect(value("Container")).toBe("ShopDB/products, partition key /category");
    expect(value("Function app")).toMatch(/func-products-api \(Flex Consumption, Node.js 22\)/);
    expect(value("Identity and access")).toMatch(/Cosmos DB Built-in Data Contributor/);
    expect(value("API Management")).toBe("apim-products-vince (Consumption tier)");
    expect(value("API URL")).toMatch(/^https:\/\/apim-products-vince\.azure-api\.net\/products-api/);
    expect(value("Tests")).toBe("POST, GET, PUT, DELETE succeeded through API Management");
  });
});
