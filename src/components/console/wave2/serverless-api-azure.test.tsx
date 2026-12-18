import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ServerlessApiAzureConsole } from "./serverless-api-azure";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const dialog = () => within(screen.getByRole("dialog"));

async function openService(user: User, service: "Azure Cosmos DB" | "Function App" | "API Management services") {
  await user.click(nav().getByRole("button", { name: "Home" }));
  await user.click(nav().getByRole("button", { name: service }));
}

async function createFunction(user: User, name: string, route: string, method: string) {
  await user.click(screen.getByRole("button", { name: "Create function" }));
  await user.type(dialog().getByLabelText("Function name"), name);
  await user.type(dialog().getByLabelText("Route template"), route.replace(/[{[]/g, (char) => char + char));
  await user.click(dialog().getByRole("checkbox", { name: method }));
  await user.click(dialog().getByRole("button", { name: "Create" }));
  expect(screen.getByText(`Successfully created function '${name}'.`)).toBeInTheDocument();
}

async function sendTest(user: User, operation: RegExp, status: string) {
  await user.click(screen.getByRole("button", { name: operation }));
  await user.click(screen.getByRole("button", { name: "Send" }));
  expect(screen.getByLabelText("Response message")).toHaveTextContent(`HTTP/1.1 ${status}`);
}

describe("ServerlessApiAzureConsole", () => {
  it("walks through the serverless REST API lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<ServerlessApiAzureConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Azure Cosmos DB" })).toBeInTheDocument();

    // 1. Cosmos DB account (serverless) and the products container.
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("button", { name: "Create Azure Cosmos DB for NoSQL account" }));
    expect(screen.getByRole("tab", { name: "Global Distribution" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation failed. Required information is missing or not valid.")).toBeInTheDocument();
    expect(screen.getByText(/Basics > Account Name: The value must not be empty/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Basics" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-products-api");
    await user.type(screen.getByLabelText("Account Name"), "cosmos-products-api");
    await user.click(screen.getByRole("radio", { name: /^Serverless/ }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(screen.getByRole("heading", { level: 1, name: "cosmos-products-api" })).toBeInTheDocument();
    expect(screen.getByText("https://cosmos-products-api.documents.azure.com:443/")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Data Explorer" }));
    await user.click(screen.getAllByRole("button", { name: "New Container" })[0]);
    await user.type(dialog().getByLabelText("New database id"), "ShopDB");
    await user.type(dialog().getByLabelText("Container id"), "products");
    await user.type(dialog().getByLabelText("Partition key"), "category");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(dialog().getByText(/must start with a forward slash/)).toBeInTheDocument();
    await user.clear(dialog().getByLabelText("Partition key"));
    await user.type(dialog().getByLabelText("Partition key"), "/category");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(screen.getByText("Successfully created container 'products' in database 'ShopDB'.")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // 2. Function app with a managed identity, the endpoint setting and the data role.
    await openService(user, "Function App");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("radio", { name: /Flex Consumption/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create Function App (Flex Consumption)" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-products-api");
    await user.type(screen.getByLabelText("Function App name"), "func-api");
    expect(screen.getByText(/'func-api' is not available/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Function App name"));
    await user.type(screen.getByLabelText("Function App name"), "func-products-api");
    expect(screen.getByLabelText("Version")).toHaveValue("22");
    await user.click(screen.getByRole("tab", { name: "Identity" }));
    await user.click(screen.getByRole("radio", { name: "On" }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(screen.getByRole("heading", { level: 1, name: "func-products-api" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Identity" }));
    expect(screen.getByText("Object (principal) ID")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Environment variables" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(dialog().getByLabelText("Name"), "COSMOS_ENDPOINT");
    await user.type(dialog().getByLabelText("Value"), "https://cosmos-products-api.documents.azure.com:443/");
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText("Successfully updated application settings for func-products-api.")).toBeInTheDocument();
    expect(guide().getByText(/no data role on cosmos-products-api/)).toBeInTheDocument();

    await openService(user, "Azure Cosmos DB");
    await user.click(screen.getByRole("button", { name: "cosmos-products-api" }));
    await user.click(nav().getByRole("button", { name: "Data plane role assignments (simulated)" }));
    await user.click(screen.getByRole("button", { name: "+ Add role assignment" }));
    await user.selectOptions(dialog().getByLabelText("Role"), "Cosmos DB Built-in Data Contributor");
    await user.selectOptions(dialog().getByLabelText("Members"), "func-products-api");
    expect(dialog().getByText(/az cosmosdb sql role assignment create/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Review + assign" }));
    expect(screen.getByText("Successfully assigned Cosmos DB Built-in Data Contributor to func-products-api on cosmos-products-api.")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Data plane role assignments" })).getByText("Cosmos DB Built-in Data Contributor")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Three of the CRUD functions (the fourth comes after the first import).
    await openService(user, "Function App");
    await user.click(screen.getByRole("button", { name: "func-products-api" }));
    await user.click(nav().getByRole("button", { name: "Functions" }));
    await user.click(screen.getByRole("button", { name: "Create function" }));
    await user.type(dialog().getByLabelText("Function name"), "createProduct");
    await user.type(dialog().getByLabelText("Route template"), "/products");
    await user.click(dialog().getByRole("checkbox", { name: "POST" }));
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(dialog().getByText(/Don't start the route with '\/'/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    await createFunction(user, "createProduct", "products", "POST");
    await createFunction(user, "getProduct", "products/{id}", "GET");
    await createFunction(user, "updateProduct", "products/{id}", "PUT");
    expect(guide().getByText("Still missing: DELETE products/{id}.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "getProduct" }));
    expect((screen.getByLabelText("src/functions/getProduct.js") as HTMLTextAreaElement).value).toContain("route: 'products/{id}'");

    // 4. API Management (Consumption) and the import.
    await openService(user, "API Management services");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-products-api");
    await user.type(screen.getByLabelText("Resource name"), "apim-products");
    expect(screen.getByText(/'apim-products' is already in use/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Resource name"), "-vince");
    await user.type(screen.getByLabelText("Organization name"), "Small Shop");
    await user.type(screen.getByLabelText("Administrator email"), "me@example.com");
    expect(screen.getByLabelText("Pricing tier")).toHaveValue("Developer");
    await user.selectOptions(screen.getByLabelText("Pricing tier"), "Consumption");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    await user.click(nav().getByRole("button", { name: "APIs" }));
    expect(screen.getByRole("button", { name: "+ Add API" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Function App" }));
    expect(dialog().getByLabelText("Function App")).toHaveValue("func-products-api");
    await user.type(dialog().getByLabelText("Display name"), "Products API");
    expect(dialog().getByLabelText("API URL suffix")).toHaveValue("products-api");
    await user.click(dialog().getByRole("checkbox", { name: "Starter" }));
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created API 'Products API'.")).toBeInTheDocument();
    expect(screen.getByText(/has no working operation for DELETE products\/\{id\}/)).toBeInTheDocument();

    await openService(user, "Function App");
    await user.click(screen.getByRole("button", { name: "func-products-api" }));
    await user.click(nav().getByRole("button", { name: "Functions" }));
    await createFunction(user, "deleteProduct", "products/{id}", "DELETE");
    await answerQuestions(user, 1);

    await openService(user, "API Management services");
    await user.click(screen.getByRole("button", { name: "apim-products-vince" }));
    await user.click(nav().getByRole("button", { name: "APIs" }));
    await user.click(screen.getByRole("button", { name: "Import" }));
    await user.click(screen.getByRole("menuitem", { name: "Function App" }));
    await user.click(dialog().getByRole("button", { name: "Import" }));
    expect(screen.getByText("Successfully imported 4 functions into the API.")).toBeInTheDocument();
    expect(screen.queryByText("Missing operations")).not.toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Test every operation from the Test tab.
    await user.click(screen.getByRole("tab", { name: "Test" }));
    await user.click(screen.getByRole("button", { name: /createProduct/ }));
    expect(screen.getByLabelText("Ocp-Apim-Subscription-Key")).not.toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByLabelText("Response message")).toHaveTextContent("HTTP/1.1 201 Created");
    await user.click(screen.getByRole("tab", { name: "Trace" }));
    expect(within(screen.getByRole("list", { name: "Trace" })).getByText(/request charge/)).toBeInTheDocument();
    await sendTest(user, /getProduct/, "200 OK");
    await sendTest(user, /updateProduct/, "200 OK");
    expect(screen.getByLabelText("Response message")).toHaveTextContent('"price": 12');
    await sendTest(user, /deleteProduct/, "204 No Content");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "serverless-api-azure", labId: "serverless-api", labNumber: 7, provider: "azure", serviceName: "Azure API Management" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(value("Cosmos DB account")).toMatch(/cosmos-products-api .*Serverless/);
      expect(value("Container")).toBe("ShopDB/products, partition key /category");
      expect(value("API URL")).toMatch(/^https:\/\/apim-products-vince\.azure-api\.net\/products-api/);
      expect(value("Tests")).toBe("POST, GET, PUT, DELETE succeeded through API Management");
    });
  });

  it("returns 500 Forbidden from the Test tab until the function app has a data role", async () => {
    const user = userEvent.setup();
    renderConsole(<ServerlessApiAzureConsole />);
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("button", { name: "Create Azure Cosmos DB for NoSQL account" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-products-api");
    await user.type(screen.getByLabelText("Account Name"), "cosmos-products-api");
    await user.click(screen.getByRole("radio", { name: /^Provisioned throughput/ }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(guide().getByText(/spiky, low traffic, so serverless/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    await user.click(nav().getByRole("button", { name: "Data Explorer" }));
    await user.click(screen.getAllByRole("button", { name: "New Container" })[0]);
    await user.type(dialog().getByLabelText("New database id"), "ShopDB");
    await user.type(dialog().getByLabelText("Container id"), "products");
    await user.type(dialog().getByLabelText("Partition key"), "/category");
    await user.click(dialog().getByRole("button", { name: "OK" }));

    await openService(user, "Function App");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("button", { name: "Select" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-products-api");
    await user.type(screen.getByLabelText("Function App name"), "func-products-api");
    await user.click(screen.getByRole("tab", { name: "Identity" }));
    await user.click(screen.getByRole("radio", { name: "On" }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    await user.click(nav().getByRole("button", { name: "Environment variables" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(dialog().getByLabelText("Name"), "COSMOS_ENDPOINT");
    await user.type(dialog().getByLabelText("Value"), "https://cosmos-products-api.documents.azure.com:443/");
    await user.click(dialog().getByRole("button", { name: "Apply" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await user.click(nav().getByRole("button", { name: "Functions" }));
    await createFunction(user, "createProduct", "products", "POST");

    await openService(user, "API Management services");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-products-api");
    await user.type(screen.getByLabelText("Resource name"), "apim-products-test");
    await user.type(screen.getByLabelText("Organization name"), "Small Shop");
    await user.type(screen.getByLabelText("Administrator email"), "me@example.com");
    await user.selectOptions(screen.getByLabelText("Pricing tier"), "Consumption");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    await user.click(nav().getByRole("button", { name: "APIs" }));
    await user.click(screen.getByRole("button", { name: "Function App" }));
    await user.type(dialog().getByLabelText("Display name"), "Products API");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("tab", { name: "Test" }));
    await sendTest(user, /createProduct/, "500 Internal Server Error");
    expect(screen.getByLabelText("Response message")).toHaveTextContent(/"error": "Forbidden"/);
    expect(screen.getByLabelText("Response message")).toHaveTextContent(/Request blocked by Auth cosmos-products-api/);
    expect(completedCount()).toBe(0);
  });
});
