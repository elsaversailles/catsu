import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FilePipelineAzureConsole } from "./file-pipeline-azure";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const PREFIX = "/blobServices/default/containers/uploads/";
const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const main = () => within(screen.getByRole("main"));
const dialog = (name?: string) => within(screen.getByRole("dialog", name ? { name } : undefined));

/** Goes to the console's Home through the breadcrumb, then opens a service tile. */
async function openService(user: User, label: string) {
  await user.click(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("button", { name: "Home" }));
  await user.click(main().getByRole("button", { name: label }));
}

async function reviewAndCreate(user: User) {
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
}

async function assignRole(user: User, role: string) {
  await user.click(nav().getByRole("button", { name: "Access control (IAM)" }));
  await user.click(screen.getByRole("button", { name: "+ Add" }));
  await user.click(screen.getByRole("menuitem", { name: "Add role assignment" }));
  expect(screen.getByRole("heading", { level: 1, name: "Add role assignment" })).toBeInTheDocument();
  await user.click(screen.getByRole("radio", { name: `Select ${role}` }));
  await user.click(screen.getByRole("button", { name: "Next" }));
  await user.click(screen.getByRole("button", { name: "+ Select members" }));
  await user.click(dialog("Select managed identities").getByRole("checkbox", { name: /func-invoicelab/ }));
  await user.click(dialog("Select managed identities").getByRole("button", { name: "Select" }));
  await user.click(screen.getByRole("button", { name: "Review + assign" }));
  expect(screen.getByText(/\(Function App, [0-9a-f-]{36}\)/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Review + assign" }));
  expect(screen.getByText(new RegExp(`func-invoicelab was added as ${role}`))).toBeInTheDocument();
}

describe("FilePipelineAzureConsole", () => {
  it("walks through the file pipeline lab and saves the project", { timeout: 120_000 }, async () => {
    const user = userEvent.setup();
    renderConsole(<FilePipelineAzureConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Storage accounts" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();

    // Task 1: storage account and containers. A taken name is rejected.
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Storage account name"), "invoices");
    expect(screen.getByText(/The storage account named invoices is already taken/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Storage account name"));
    await user.type(screen.getByLabelText("Storage account name"), "stinvoicelab");
    await user.selectOptions(screen.getByLabelText("Redundancy"), "LRS");
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "stinvoicelab" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Containers" }));
    for (const name of ["uploads", "processed"]) {
      await user.click(screen.getByRole("button", { name: "+ Container" }));
      await user.type(dialog("New container").getByLabelText("Name"), name);
      await user.click(dialog("New container").getByRole("button", { name: "Create" }));
      expect(screen.getByText(`Successfully created storage container '${name}'.`)).toBeInTheDocument();
    }
    expect(within(screen.getByRole("table", { name: "Containers" })).getAllByText("Private")).toHaveLength(2);
    await answerQuestions(user, 1);

    // Task 2: Service Bus namespace and queue.
    await openService(user, "Service Bus");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Namespace name"), "sb-invoices");
    expect(screen.getByText(/sb-invoices.servicebus.windows.net is already in use/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Namespace name"));
    await user.type(screen.getByLabelText("Namespace name"), "sb-invoicelab");
    await user.selectOptions(screen.getByLabelText("Pricing tier"), "Basic");
    await reviewAndCreate(user);
    await user.click(nav().getByRole("button", { name: "Queues" }));
    await user.click(screen.getByRole("button", { name: "+ Queue" }));
    const queuePanel = dialog("Create queue");
    expect(queuePanel.getByLabelText("Max delivery count")).toHaveValue("10");
    await user.type(queuePanel.getByLabelText("Name"), "invoice-jobs");
    await user.clear(queuePanel.getByLabelText("Max delivery count"));
    await user.type(queuePanel.getByLabelText("Max delivery count"), "3");
    expect(queuePanel.getByLabelText("Lock duration")).toHaveValue("60");
    await user.click(queuePanel.getByRole("checkbox", { name: /Enable dead lettering on message expiration/ }));
    expect(queuePanel.getByRole("checkbox", { name: /Enable sessions/ })).toBeDisabled();
    await user.click(queuePanel.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created queue 'invoice-jobs'.")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Task 3: the event subscription. Event Grid's own page points to the storage account.
    await openService(user, "Event Grid");
    expect(screen.getByText(/Event subscriptions for storage events start on the storage account/)).toBeInTheDocument();
    await openService(user, "Storage accounts");
    await user.click(screen.getByRole("button", { name: "stinvoicelab" }));
    await user.click(nav().getByRole("button", { name: "Events" }));
    await user.click(screen.getByRole("button", { name: "+ Event Subscription" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Fix these before you create the subscription")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "invoice-uploads");
    await user.type(screen.getByLabelText("System Topic Name"), "stinvoicelab-topic");
    await user.click(screen.getByRole("checkbox", { name: "Blob Deleted" }));
    await user.selectOptions(screen.getByLabelText("Endpoint Type"), "ServiceBusQueue");
    await user.click(screen.getByRole("button", { name: "Configure an endpoint" }));
    expect(dialog("Select Service Bus Queue").getByLabelText("Service Bus Queue")).toHaveValue("invoice-jobs");
    await user.click(dialog("Select Service Bus Queue").getByRole("button", { name: "Confirm Selection" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created event subscription 'invoice-uploads'.")).toBeInTheDocument();
    // Without a subject filter the function's own writes would loop back.
    expect(guide().getByText(/endless loop/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "invoice-uploads" }));
    await user.click(screen.getByRole("checkbox", { name: /Enable subject filtering/ }));
    await user.type(screen.getByLabelText("Subject Begins With"), PREFIX);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully updated event subscription 'invoice-uploads'.")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Task 4: the function app, the Service Bus trigger, the identity and its roles.
    await openService(user, "Function App");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("radio", { name: /Functions Premium/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Select" }));
    await user.type(screen.getByLabelText("Function App name"), "func-invoices");
    expect(screen.getByText(/The app name func-invoices is not available/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Function App name"));
    await user.type(screen.getByLabelText("Function App name"), "func-invoicelab");
    await user.selectOptions(screen.getByLabelText("Runtime stack"), "Node.js");
    await reviewAndCreate(user);
    await user.click(nav().getByRole("button", { name: "Functions" }));
    await user.click(screen.getByRole("button", { name: "Create function" }));
    await user.click(dialog("Create function").getByRole("radio", { name: /Azure Service Bus Queue trigger/ }));
    await user.click(dialog("Create function").getByRole("button", { name: "Next" }));
    const fnPanel = dialog("Create function");
    await user.clear(fnPanel.getByLabelText("Function name"));
    await user.type(fnPanel.getByLabelText("Function name"), "ProcessInvoice");
    await user.selectOptions(fnPanel.getByLabelText("Service Bus connection"), "sb-invoicelab");
    await user.clear(fnPanel.getByLabelText("Queue name"));
    await user.type(fnPanel.getByLabelText("Queue name"), "invoice-jobs");
    await user.click(fnPanel.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created function 'ProcessInvoice'.")).toBeInTheDocument();
    expect(screen.getByText("sbinvoicelab_SERVICEBUS__fullyQualifiedNamespace")).toBeInTheDocument();
    expect(guide().getByText(/Turn on the system-assigned identity/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Identity" }));
    await user.click(screen.getByRole("radio", { name: "On" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("System assigned managed identity turned on for 'func-invoicelab'.")).toBeInTheDocument();
    await openService(user, "Service Bus");
    await user.click(screen.getByRole("button", { name: "sb-invoicelab" }));
    await assignRole(user, "Azure Service Bus Data Receiver");
    await openService(user, "Storage accounts");
    await user.click(screen.getByRole("button", { name: "stinvoicelab" }));
    await assignRole(user, "Storage Blob Data Contributor");
    await answerQuestions(user, 1);

    // Task 5: upload a good and a bad invoice, then trace them.
    await user.click(nav().getByRole("button", { name: "Containers" }));
    await user.click(screen.getByRole("button", { name: "uploads" }));
    await user.click(screen.getByRole("button", { name: "Upload" }));
    await user.click(dialog("Upload blob").getByRole("checkbox", { name: /invoice-1001.csv/ }));
    await user.click(dialog("Upload blob").getByRole("checkbox", { name: /invoice-1002.csv/ }));
    await user.click(dialog("Upload blob").getByRole("button", { name: "Upload" }));
    expect(screen.getByText("Successfully uploaded 2 blobs to uploads.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Process pending events (simulated)" }));
    const lastRun = () => within(screen.getByRole("list", { name: "Last run" }));
    expect(lastRun().getByText("ProcessInvoice: processed uploads/invoice-1001.csv and wrote processed/invoice-1001.json.")).toBeInTheDocument();
    expect(lastRun().getByText(/invoice-1002.csv failed on delivery 1 of 3/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Process pending events (simulated)" }));
    expect(lastRun().getByText(/processed\/invoice-1001.json was filtered out by invoice-uploads/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Process pending events (simulated)" }));
    expect(lastRun().getByText(/moved to the dead-letter queue/)).toBeInTheDocument();
    await user.click(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("button", { name: "stinvoicelab" }));
    await user.click(screen.getByRole("button", { name: "processed" }));
    await user.click(screen.getByRole("button", { name: "invoice-1001.json" }));
    expect((dialog("invoice-1001.json").getByLabelText("Blob content") as HTMLTextAreaElement).value).toContain('"total": 193.49');
    await user.click(dialog("invoice-1001.json").getByRole("button", { name: "Close" }));

    await openService(user, "Service Bus");
    await user.click(screen.getByRole("button", { name: "sb-invoicelab" }));
    await user.click(screen.getByRole("button", { name: "invoice-jobs" }));
    await user.click(nav().getByRole("button", { name: "Service Bus Explorer" }));
    await user.click(screen.getByRole("tab", { name: "Dead-letter" }));
    await user.click(screen.getByRole("button", { name: "Peek from start" }));
    const dead = within(screen.getByRole("table", { name: "Dead-letter messages" }));
    expect(dead.getByText("uploads/invoice-1002.csv")).toBeInTheDocument();
    expect(dead.getByText("MaxDeliveryCountExceeded")).toBeInTheDocument();
    await user.click(dead.getAllByRole("button")[0]);
    expect(dialog().getByText("Message could not be consumed after 3 delivery attempts.")).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));

    await openService(user, "Function App");
    await user.click(screen.getByRole("button", { name: "func-invoicelab" }));
    await user.click(screen.getByRole("button", { name: "ProcessInvoice" }));
    await user.click(screen.getByRole("tab", { name: "Invocations" }));
    const invocations = within(screen.getByRole("table", { name: "Invocations" }));
    expect(invocations.getAllByText("Error")).toHaveLength(3);
    expect(invocations.getAllByText("Success", { selector: "td *" })).toHaveLength(1);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "file-pipeline-azure", provider: "azure" });
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.find((item) => item.label === "Service Bus queue")?.value).toMatch(/sb-invoicelab\/invoice-jobs \(Basic tier\): max delivery count 3/);
      expect(project.resources.find((item) => item.label === "Event subscription")?.value).toContain(`subject begins with ${PREFIX}`);
      expect(project.resources.find((item) => item.label === "Pipeline results")?.value).toBe(
        "1 summary written to processed; 1 message dead-lettered (MaxDeliveryCountExceeded)",
      );
    });
  });
});
