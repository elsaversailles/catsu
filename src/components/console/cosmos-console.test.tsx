import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CosmosConsole } from "./cosmos-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const commands = () => within(screen.getByRole("toolbar", { name: "Commands" }));
const nav = () => within(screen.getByRole("navigation", { name: "bakery-orders-db navigation" }));

async function startCreate(user: User) {
  await user.click(commands().getByRole("button", { name: "Create" }));
  expect(screen.getByRole("heading", { name: "Which API best suits your workload?" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Create Azure Cosmos DB for MongoDB account" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Create Azure Cosmos DB for NoSQL account" }));
  expect(screen.getByRole("heading", { name: "Create Azure Cosmos DB Account - Azure Cosmos DB for NoSQL" })).toBeInTheDocument();
}

async function reviewAndCreate(user: User) {
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
}

async function newContainer(user: User, partitionKey: string, existingDatabase = false) {
  const panel = within(screen.getByRole("dialog", { name: "New Container" }));
  if (existingDatabase) {
    await user.click(panel.getByRole("radio", { name: "Use existing" }));
  } else {
    await user.type(panel.getByLabelText("New database id"), "BakeryDB");
  }
  await user.type(panel.getByLabelText("Container id"), "Orders");
  const key = panel.getByLabelText("Partition key");
  await user.clear(key);
  await user.type(key, partitionKey);
  await user.click(panel.getByRole("button", { name: "OK" }));
}

async function writeItem(user: User, json: string) {
  const editor = screen.getByLabelText("Item editor");
  await user.clear(editor);
  await user.click(editor);
  await user.paste(json);
  await user.click(screen.getByRole("button", { name: "Save" }));
}

async function runQuery(user: User, text: string) {
  const editor = screen.getByLabelText("Query 1 text");
  await user.clear(editor);
  await user.click(editor);
  await user.paste(text);
  await user.click(screen.getByRole("button", { name: "Execute Query" }));
}

describe("CosmosConsole", () => {
  it("walks through the Cosmos DB lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CosmosConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Azure Cosmos DB" })).toBeInTheDocument();
    expect(screen.getByText("No Azure Cosmos DB accounts to display")).toBeInTheDocument();

    // First try: a taken name, then the default Provisioned throughput capacity mode.
    await startCreate(user);
    await user.type(screen.getByLabelText("Resource Group"), "rg-bakery");
    await user.type(screen.getByLabelText("Account Name"), "bakery");
    expect(screen.getByText("The account name 'bakery' is already in use.")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Account Name"));
    await user.type(screen.getByLabelText("Account Name"), "bakery-orders-db");
    expect(screen.getByRole("radio", { name: /^Provisioned throughput/ })).toBeChecked();
    await reviewAndCreate(user);
    expect(screen.getByText("Provisioned throughput")).toBeInTheDocument();
    expect(guide().getByText(/can't be switched to serverless/)).toBeInTheDocument();

    await user.click(commands().getByRole("button", { name: "Delete Account" }));
    const confirm = within(screen.getByRole("dialog"));
    await user.type(confirm.getByRole("textbox"), "bakery-orders-db");
    await user.click(confirm.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Deleted Azure Cosmos DB account 'bakery-orders-db'.")).toBeInTheDocument();

    // The serverless account, in the existing resource group.
    await startCreate(user);
    expect(screen.getByLabelText("Resource Group")).toHaveValue("rg-bakery");
    await user.type(screen.getByLabelText("Account Name"), "bakery-orders-db");
    await user.click(screen.getByRole("radio", { name: /^Serverless/ }));
    await user.click(screen.getByRole("tab", { name: "Backup Policy" }));
    expect(screen.getByRole("radio", { name: /^Periodic/ })).toBeChecked();
    await reviewAndCreate(user);
    expect(screen.getByText("Serverless")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // A container: a key without "/", then the wrong key, then the right one.
    await user.click(commands().getByRole("button", { name: "Add Container" }));
    expect(screen.getByText(/serverless account, so you don't set throughput/)).toBeInTheDocument();
    await newContainer(user, "customerId");
    expect(screen.getByText(/must start with a forward slash/)).toBeInTheDocument();
    const panel = within(screen.getByRole("dialog", { name: "New Container" }));
    await user.clear(panel.getByLabelText("Partition key"));
    await user.type(panel.getByLabelText("Partition key"), "/orderDate");
    await user.click(panel.getByRole("button", { name: "OK" }));
    expect(screen.getByText("Successfully created container Orders")).toBeInTheDocument();
    expect(guide().getByText(/partition key can't be changed/)).toBeInTheDocument();

    const tree = () => within(screen.getByRole("navigation", { name: "Data Explorer resources" }));
    await user.click(tree().getByRole("button", { name: "Settings" }));
    await user.click(screen.getByRole("tab", { name: "Partition Keys" }));
    expect(within(screen.getByRole("main")).getByText("/orderDate")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Container" }));
    const deleteDialog = within(screen.getByRole("dialog", { name: "Delete Container" }));
    await user.type(deleteDialog.getByRole("textbox"), "Orders");
    await user.click(deleteDialog.getByRole("button", { name: "OK" }));
    expect(screen.getByText("Successfully deleted container Orders")).toBeInTheDocument();

    await user.click(commands().getByRole("button", { name: "New Container" }));
    await newContainer(user, "/customerId", true);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // Items, with invalid JSON and a duplicate id in the same partition.
    await user.click(tree().getByRole("button", { name: "Items" }));
    await user.click(screen.getByRole("button", { name: "New Item" }));
    expect(screen.getByLabelText("Item editor")).toHaveValue('{\n    "id": "replace_with_new_document_id"\n}');
    await writeItem(user, '{"id": "1", "customerId": "cust-001", "orderDate": "2025-06-01", "item": "Croissant", "total": 3.5}');
    const saved = (screen.getByLabelText("Item editor") as HTMLTextAreaElement).value;
    for (const property of ["_rid", "_self", "_etag", "_attachments", "_ts"]) {
      expect(saved).toContain(`"${property}"`);
    }
    expect(screen.getByRole("button", { name: "Update" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "New Item" }));
    await writeItem(user, '{"id": "2", "customerId": ');
    expect(screen.getByText("Create item failed")).toBeInTheDocument();
    expect(screen.getByText(/^Invalid JSON/)).toBeInTheDocument();
    await writeItem(user, '{"id": "1", "customerId": "cust-001", "item": "Sourdough loaf"}');
    expect(screen.getByText("Entity with the specified id already exists in the system.")).toBeInTheDocument();
    await writeItem(user, '{"id": "2", "customerId": "cust-001", "orderDate": "2025-06-08", "item": "Sourdough loaf", "total": 7.25}');
    await user.click(screen.getByRole("button", { name: "New Item" }));
    await writeItem(user, '{"id": "3", "customerId": "cust-002", "orderDate": "2025-06-03", "item": "Baguette", "total": 4}');
    const items = within(screen.getByRole("table", { name: "Items in Orders" }));
    expect(items.getAllByText("cust-001")).toHaveLength(2);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // Queries: a cross-partition one, then one customer's partition.
    await user.click(commands().getByRole("button", { name: "New SQL Query" }));
    expect(screen.getByLabelText("Query 1 text")).toHaveValue("SELECT * FROM c");
    await runQuery(user, "SELECT c.id FROM c");
    expect(screen.getByText("Syntax error, incorrect syntax near 'c'.")).toBeInTheDocument();
    await runQuery(user, "SELECT * FROM c");
    expect(screen.getByText("Results 1 - 3")).toBeInTheDocument();
    expect(guide().getByText(/read every partition/)).toBeInTheDocument();
    await runQuery(user, 'SELECT * FROM c WHERE c.customerId = "cust-001"');
    expect(screen.getByText("Results 1 - 2")).toBeInTheDocument();
    expect(completedCount()).toBe(3);
    expect(guide().getByText(/Open the Query Stats tab/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Query Stats" }));
    const stats = within(screen.getByRole("table", { name: "Query Stats" }));
    expect(stats.getByRole("rowheader", { name: "Request Charge" })).toBeInTheDocument();
    expect(stats.getByText("1 - 2")).toBeInTheDocument();
    expect(screen.getByText(/scoped to one partition/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // Continuous backup.
    await user.click(nav().getByRole("button", { name: "Backup & Restore" }));
    expect(screen.getByText("240 Minute(s)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change backup policy mode" }));
    const change = within(screen.getByRole("dialog", { name: "Change backup policy" }));
    expect(change.getByText(/can't switch the account back to periodic/)).toBeInTheDocument();
    await user.click(change.getByRole("radio", { name: /^Continuous \(7 days\)/ }));
    await user.click(change.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully updated the backup policy of bakery-orders-db to Continuous (7 days).")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change backup policy mode" })).not.toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "nosql-database-azure", labNumber: 4, provider: "azure" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.find((item) => item.label === "Backup policy")?.value).toBe("Continuous (7 days)");
      expect(project.resources.find((item) => item.label === "Database and container")?.value).toBe("BakeryDB / Orders, partition key /customerId");
    });
  });
});
