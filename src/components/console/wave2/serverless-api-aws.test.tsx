import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";
import { ServerlessApiAwsConsole } from "./serverless-api-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
/** Text on screen, skipping the hidden copies Cloudscape keeps for screen reader announcements. */
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];

/** Opens a service from the console's search bar, like a learner would. */
async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

/** Opens a Cloudscape select by its label and picks an option. */
async function choose(user: User, label: string, option: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) {
  await user.click(scope.getByRole("button", { name: new RegExp(`^${label.replace(/[*()]/g, "\\$&")}`) }));
  await user.click(scope.getByRole("option", { name: option }));
}

async function createResource(user: User, name: string) {
  await user.click(screen.getByRole("button", { name: "Create resource" }));
  // user-event reads "{" as the start of a key name, so it's doubled to type it.
  await user.type(screen.getByRole("textbox", { name: "Resource name" }), name.replace(/[{[]/g, "$&$&"));
  await user.click(screen.getByRole("button", { name: "Create resource" }));
}

async function createMethod(user: User, resourcePath: string, method: string) {
  await user.click(screen.getByRole("button", { name: `Resource ${resourcePath}` }));
  await user.click(screen.getAllByRole("button", { name: "Create method" })[0]);
  await choose(user, "Method type", method);
  await user.click(screen.getByRole("switch", { name: /Lambda proxy integration/ }));
  await choose(user, "Lambda function", /products-api/);
  await user.click(screen.getByRole("button", { name: "Create method" }));
  expect(shown(`Successfully created method '${method}' in '${resourcePath}'.`)).toBeInTheDocument();
}

async function deploy(user: User, stage: "new" | "prod") {
  await user.click(screen.getByRole("button", { name: "Deploy API" }));
  if (stage === "new") {
    await choose(user, "Stage", "*New stage*", dialog());
    await user.type(dialog().getByRole("textbox", { name: "Stage name" }), "prod");
  } else {
    await choose(user, "Stage", "prod", dialog());
  }
  await user.click(dialog().getByRole("button", { name: "Deploy" }));
  expect(shown("Successfully created deployment for products-api. This deployment is active for prod.")).toBeInTheDocument();
}

async function runTest(user: User, method: string, path: string, input: { id?: string; body?: string }) {
  await user.click(screen.getByRole("button", { name: `${method} ${path}` }));
  await user.click(screen.getByRole("tab", { name: "Test" }));
  if (input.id) {
    await user.type(screen.getByRole("textbox", { name: "{id}" }), input.id);
  }
  if (input.body) {
    await user.click(screen.getByRole("textbox", { name: /^Request body/ }));
    await user.paste(input.body);
  }
  await user.click(screen.getByRole("button", { name: "Test" }));
}

const textValue = (name: string) => (screen.getByRole("textbox", { name }) as HTMLTextAreaElement).value;
const responseBody = () => textValue("Response body");

async function editRole(user: User, role: string) {
  await user.click(screen.getByRole("tab", { name: "Configuration" }));
  await user.click(screen.getByRole("tab", { name: "Permissions" }));
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await choose(user, "Existing role", new RegExp(`^${role}`));
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(shown("Successfully updated the function products-api.")).toBeInTheDocument();
}

describe("ServerlessApiAwsConsole", () => {
  it("starts on DynamoDB Tables when rendered on its own", () => {
    renderConsole(<ServerlessApiAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: /Tables/ })).toBeInTheDocument();
    expect(nav("DynamoDB").getByRole("link", { name: "Tables" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Create table" }).length).toBeGreaterThan(0);
  });

  it("walks through the serverless API lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="serverless-api" provider="aws" tour={false} console={ServerlessApiAwsConsole} />);

    // 1. The Products table, from DynamoDB.
    await openService(user, "dynamodb", /DynamoDB/);
    await user.click(nav("DynamoDB").getByRole("link", { name: "Tables" }));
    await user.click(screen.getAllByRole("button", { name: "Create table" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Table name" }), "Products");
    await user.type(screen.getByRole("textbox", { name: "Partition key" }), "productId");
    await user.click(screen.getByRole("button", { name: "Create table" }));
    expect(shown("The Products table was created successfully.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Products" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. The function, first with the default basic-permissions role.
    await openService(user, "lambda", /Lambda/);
    await user.click(nav("Lambda").getByRole("link", { name: "Functions" }));
    await user.click(screen.getAllByRole("button", { name: "Create function" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Function name" }), "products-api");
    expect(screen.getByRole("button", { name: /^Runtime/ })).toHaveTextContent("Node.js 22.x");
    await user.click(screen.getByRole("radio", { name: "arm64" }));
    await user.click(screen.getByRole("button", { name: "Change default execution role" }));
    expect(screen.getByRole("radio", { name: "Create a new role with basic Lambda permissions" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create function" }));
    expect(shown(/Successfully created the function products-api/)).toBeInTheDocument();
    expect(textValue("index.mjs")).toContain("process.env.TABLE_NAME");

    await user.click(screen.getByRole("tab", { name: "Configuration" }));
    await user.click(screen.getByRole("tab", { name: "Environment variables" }));
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    await user.click(screen.getByRole("button", { name: "Add environment variable" }));
    await user.type(screen.getByRole("textbox", { name: "Key 1" }), "TABLE_NAME");
    await user.type(screen.getByRole("textbox", { name: "Value 1" }), "Products");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("rowheader", { name: "TABLE_NAME" })).toBeInTheDocument();
    expect(guide().getByText(/only lets the function write logs/)).toBeInTheDocument();
    expect(completedCount()).toBe(1);

    // 3. The REST API, from API Gateway.
    await openService(user, "api gateway", /API Gateway/);
    await user.click(nav("API Gateway").getByRole("link", { name: "APIs" }));
    await user.click(screen.getAllByRole("button", { name: "Create API" })[0]);
    await user.click(screen.getByRole("button", { name: "Build REST API" }));
    await user.type(screen.getByRole("textbox", { name: "API name" }), "products-api");
    expect(screen.getByRole("button", { name: /^API endpoint type/ })).toHaveTextContent("Regional");
    await user.click(screen.getByRole("button", { name: "Create API" }));
    expect(shown(/Successfully created REST API 'products-api \([a-z0-9]{10}\)'/)).toBeInTheDocument();
    expect(nav("API Gateway").getByRole("link", { name: "Resources" })).toBeInTheDocument();

    await createResource(user, "products");
    expect(shown("Successfully created resource '/products'.")).toBeInTheDocument();
    await createResource(user, "{id}");
    expect(shown("Successfully created resource '/products/{id}'.")).toBeInTheDocument();
    await createMethod(user, "/products", "POST");
    await createMethod(user, "/products", "GET");
    await createMethod(user, "/products/{id}", "GET");
    await createMethod(user, "/products/{id}", "PUT");

    // 4. Deploying before the last method leaves the stage out of date.
    await deploy(user, "new");
    expect(shown(/^https:\/\/[a-z0-9]{10}\.execute-api\.us-east-1\.amazonaws\.com\/prod$/)).toBeInTheDocument();
    await user.click(nav("API Gateway").getByRole("link", { name: "Resources" }));
    await createMethod(user, "/products/{id}", "DELETE");
    await user.click(nav("API Gateway").getByRole("link", { name: "Stages" }));
    expect(shown("This stage is out of date")).toBeInTheDocument();
    await user.click(nav("API Gateway").getByRole("link", { name: "Resources" }));
    await deploy(user, "prod");
    expect(screen.queryByText("This stage is out of date")).toBeNull();
    expect(screen.getByRole("table", { name: "Deployed methods" })).toHaveTextContent("DELETE /products/{id}");

    // The basic role can't touch the table: POST returns 502 with AccessDeniedException.
    await user.click(nav("API Gateway").getByRole("link", { name: "Resources" }));
    await runTest(user, "POST", "/products", { body: '{"productId": "p-100", "name": "Mug", "price": 12}' });
    expect(shown("502 Bad Gateway")).toBeInTheDocument();
    expect(responseBody()).toMatch(/AccessDeniedException/);
    expect(responseBody()).toMatch(/not authorized to perform: dynamodb:PutItem/);

    // Fix the role: AdminRole works but isn't least privilege, the table role is.
    await openService(user, "lambda", /Lambda/);
    await user.click(screen.getByRole("button", { name: "products-api" }));
    await editRole(user, "AdminRole");
    expect(guide().getByText(/Least privilege means only what the function needs/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await choose(user, "Existing role", /^products-api-dynamodb-role/);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("rowheader", { name: "dynamodb:PutItem" })).toBeInTheDocument();
    await answerQuestions(user, 3);
    expect(completedCount()).toBe(4);

    // 5. Test every method against the deployed API.
    await openService(user, "api gateway", /API Gateway/);
    await user.click(screen.getByRole("button", { name: "products-api" }));
    await runTest(user, "POST", "/products", { body: '{"productId": "p-100", "name": "Mug", "price": 12}' });
    expect(shown("201 Created")).toBeInTheDocument();
    expect(textValue("Logs")).toContain("Method completed with status: 201");
    await runTest(user, "GET", "/products/{id}", { id: "p-100" });
    expect(shown("200 OK")).toBeInTheDocument();
    expect(responseBody()).toMatch(/"name": "Mug"/);
    await runTest(user, "PUT", "/products/{id}", { id: "p-100", body: '{"price": 15}' });
    expect(shown("200 OK")).toBeInTheDocument();
    expect(responseBody()).toMatch(/"price": 15/);

    // The item is in the table.
    await openService(user, "dynamodb", /DynamoDB/);
    await user.click(nav("DynamoDB").getByRole("link", { name: "Explore items" }));
    const items = within(screen.getByRole("table", { name: "Items returned" }));
    expect(items.getByRole("rowheader", { name: "p-100" })).toBeInTheDocument();
    expect(items.getByText("15")).toBeInTheDocument();

    await openService(user, "api gateway", /API Gateway/);
    await user.click(screen.getByRole("button", { name: "products-api" }));
    await runTest(user, "DELETE", "/products/{id}", { id: "p-100" });
    expect(shown("204 No Content")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("serverless-api");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((row) => [row.label, row.value]));
    expect(resources["DynamoDB table"]).toBe("Products (partition key productId, on-demand)");
    expect(resources["Lambda function"]).toBe("products-api (Node.js 22.x, arm64)");
    expect(resources["Execution role"]).toMatch(/^products-api-dynamodb-role/);
    expect(resources["Stage"]).toMatch(/^prod: https:\/\/[a-z0-9]{10}\.execute-api\.us-east-1\.amazonaws\.com\/prod$/);
    expect(resources["Routes"]).toMatch(/^5 methods/);
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual(["create-table", "create-function", "create-api", "deploy-api", "test-crud"]);
  }, 120_000);
});
