import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DynamoDbConsole } from "./dynamodb-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: "DynamoDB navigation" }));

async function createTable(user: User, partitionKey: string, sortKey: string) {
  await user.click(nav().getByRole("link", { name: "Tables" }));
  await user.click(screen.getAllByRole("button", { name: "Create table" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Table name" }), "Orders");
  await user.type(screen.getByRole("textbox", { name: "Partition key" }), partitionKey);
  await user.type(screen.getByRole("textbox", { name: "Sort key - optional" }), sortKey);
  await user.click(screen.getByRole("button", { name: "Create table" }));
}

async function createItem(user: User, customerId: string, orderDate: string, item: string) {
  await user.click(screen.getByRole("button", { name: "Create item" }));
  await user.type(screen.getByRole("textbox", { name: "customerId value" }), customerId);
  await user.type(screen.getByRole("textbox", { name: "orderDate value" }), orderDate);
  await user.click(screen.getByRole("button", { name: "Add new attribute" }));
  await user.click(screen.getByRole("menuitem", { name: "String" }));
  await user.type(screen.getByRole("textbox", { name: "Attribute 3 name" }), "item");
  await user.type(screen.getByRole("textbox", { name: "Attribute 3 value" }), item);
  await user.click(screen.getByRole("button", { name: "Create item" }));
}

describe("DynamoDbConsole", () => {
  it("walks through the NoSQL lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<DynamoDbConsole />);
    expect(screen.getByRole("heading", { level: 1, name: /Dashboard/ })).toBeInTheDocument();

    // A table with the keys swapped, which the guide flags. Then delete it.
    await createTable(user, "orderDate", "customerId");
    expect(screen.getByText(/Creating the Orders table/)).toBeInTheDocument();
    expect(screen.getByText("Creating")).toBeInTheDocument();
    expect(guide().getByText(/customerId should be the partition key/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Select Orders" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.type(dialog.getByRole("textbox"), "confirm");
    await user.click(dialog.getByRole("button", { name: "Delete" }));
    expect(screen.getByText("The Orders table was deleted.")).toBeInTheDocument();

    // The real table, after trying a duplicate name.
    await createTable(user, "customerId", "orderDate");
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.getByText("Active")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Create table" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Table name" }), "Orders");
    await user.type(screen.getByRole("textbox", { name: "Partition key" }), "customerId");
    await user.click(screen.getByRole("button", { name: "Create table" }));
    expect(screen.getByText("Table already exists: Orders")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Items, including a duplicate primary key and one added in the JSON view.
    await user.click(nav().getByRole("link", { name: "Explore items" }));
    await createItem(user, "cust-001", "2025-06-01", "Croissant");
    expect(screen.getByText("The item has been saved successfully.")).toBeInTheDocument();
    await createItem(user, "cust-001", "2025-06-01", "Croissant");
    expect(screen.getByText("The conditional request failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await createItem(user, "cust-002", "2025-06-03", "Baguette");

    await user.click(screen.getByRole("button", { name: "Create item" }));
    await user.click(screen.getByRole("button", { name: "JSON view" }));
    const editor = screen.getByRole("textbox", { name: "Item JSON" });
    await user.clear(editor);
    await user.click(editor);
    await user.paste('{"customerId": {"S": "cust-001"}, "total": {"N": "7.25"}}');
    await user.click(screen.getByRole("button", { name: "Create item" }));
    // Cloudscape's Form also copies its error into a hidden live region.
    expect(screen.getAllByText(/Missing the key orderDate in the item/)[0]).toBeVisible();
    await user.clear(editor);
    await user.click(editor);
    await user.paste('{"customerId": {"S": "cust-001"}, "orderDate": {"S": "2025-06-08"}, "item": {"S": "Sourdough loaf"}}');
    await user.click(screen.getByRole("button", { name: "Create item" }));
    expect(within(screen.getByRole("table", { name: "Items returned" })).getByText("Sourdough loaf")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Query one customer's orders.
    await user.click(screen.getByRole("button", { name: "Query" }));
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(screen.getByText(/Enter a value for the partition key customerId/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "customerId (Partition key)" }), "cust-001");
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(screen.getByText(/Items returned: 2 · Items scanned: 2 · Efficiency: 100% · RCUs consumed: 0.5/)).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Scan the whole table with a filter.
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByRole("textbox", { name: "Filter 1 attribute name" }), "item");
    await user.type(screen.getByRole("textbox", { name: "Filter 1 value" }), "Baguette");
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(screen.getByText(/Items returned: 1 · Items scanned: 3 · Efficiency: 33%/)).toBeInTheDocument();
    expect(screen.getByText(/this scan would read all of them/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // Point-in-time recovery.
    await user.click(nav().getByRole("link", { name: "Tables" }));
    await user.click(screen.getByRole("button", { name: "Orders" }));
    await user.click(screen.getByRole("tab", { name: "Backups" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("checkbox", { name: /Turn on point-in-time recovery/ }));
    expect(screen.getByRole("spinbutton", { name: "Backup recovery period" })).toHaveValue(35);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("35 days")).toBeInTheDocument();
    expect(screen.getByText("Earliest restorable time")).toBeInTheDocument();
    await answerQuestions(user, 1);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "nosql-database-aws", labNumber: 4, provider: "aws", serviceName: "Amazon DynamoDB" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.find((item) => item.label === "Point-in-time recovery")?.value).toBe("On, 35-day recovery period");
    });
  });
});
