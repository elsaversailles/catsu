import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";
import { FilePipelineAwsConsole } from "./file-pipeline-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const UPLOADS = "invoices-ana-uploads";
const PROCESSED = "invoices-ana-processed";
const PATTERN = `{"source": ["aws.s3"], "detail-type": ["Object Created"], "detail": {"bucket": {"name": ["${UPLOADS}"]}}}`;

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const search = () => screen.getByRole("combobox", { name: "Search services" });
/** Form errors are also copied into a hidden live region, so the same text can appear twice. */
const shows = (text: RegExp) => expect(screen.getAllByText(text)[0]).toBeInTheDocument();

/** Opens a service from the console's search bar, like a learner would. */
async function openService(user: User, query: string, name: RegExp) {
  await user.clear(search());
  await user.type(search(), query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  await user.click(match!);
}

/** Opens a Cloudscape select by its label and picks an option. */
async function choose(user: User, label: string, option: RegExp) {
  const triggers = screen.getAllByRole("button", { name: new RegExp(`^${label}`) }).filter((element) => element.getAttribute("aria-haspopup") === "listbox");
  await user.click(triggers[0]);
  await user.click(screen.getAllByRole("option", { name: option })[0]);
}

async function setNumber(user: User, label: string, value: string) {
  const field = screen.getByRole("spinbutton", { name: label });
  await user.clear(field);
  await user.type(field, value);
}

async function createBucket(user: User, name: string) {
  await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Bucket name" }), name);
  await user.click(screen.getByRole("button", { name: "Create bucket" }));
}

async function uploadSamples(user: User) {
  await user.click(screen.getByRole("button", { name: UPLOADS }));
  await user.click(screen.getAllByRole("button", { name: "Upload" })[0]);
  await user.click(screen.getByRole("checkbox", { name: /invoice-1001\.csv/ }));
  await user.click(screen.getByRole("checkbox", { name: /invoice-1002\.csv/ }));
  await user.click(screen.getByRole("button", { name: "Upload" }));
  expect(screen.getByRole("status")).toHaveTextContent(/Upload succeeded: 2 file\(s\)/);
  await user.click(screen.getByRole("button", { name: "Process pending events (simulated)" }));
}

describe("FilePipelineAwsConsole", () => {
  it("starts on the buckets page with the tour targets", () => {
    renderConsole(<FilePipelineAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Buckets" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Create bucket" }).length).toBeGreaterThan(0);
    expect(nav("Amazon S3").getByRole("link", { name: "General purpose buckets" })).toBeInTheDocument();
  });

  it("walks through the whole file pipeline lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="file-pipeline" provider="aws" tour={false} console={FilePipelineAwsConsole} />);
    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();

    // Task 1: two buckets. A taken name teaches that names are global.
    await openService(user, "s3", /Amazon S3/);
    expect(screen.getByRole("heading", { level: 1, name: "Buckets" })).toBeInTheDocument();
    await createBucket(user, "invoices");
    shows(/already exists in another account/);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await createBucket(user, UPLOADS);
    expect(screen.getByRole("status")).toHaveTextContent(`Successfully created bucket "${UPLOADS}".`);
    await createBucket(user, PROCESSED);
    expect(guide().getByText(/^Open invoices-ana-uploads, go to Properties/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: UPLOADS }));
    await user.click(screen.getByRole("tab", { name: "Properties" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("radio", { name: "On" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("On")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // Task 2: the DLQ first, then the queue. A 30-second visibility timeout is accepted with a warning.
    await openService(user, "sqs", /Simple Queue Service/);
    await user.click(nav("Amazon SQS").getByRole("link", { name: "Queues" }));
    await user.click(screen.getAllByRole("button", { name: "Create queue" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "invoice-jobs-dlq");
    await user.click(screen.getByRole("button", { name: "Create queue" }));
    expect(screen.getByRole("status")).toHaveTextContent("Queue invoice-jobs-dlq created successfully.");
    await user.click(nav("Amazon SQS").getByRole("link", { name: "Queues" }));
    await user.click(screen.getAllByRole("button", { name: "Create queue" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "invoice-jobs");
    await user.click(screen.getByRole("radio", { name: "Enabled" }));
    await choose(user, "Choose queue", /invoice-jobs-dlq/);
    await setNumber(user, "Maximum receives", "3");
    await user.click(screen.getByRole("button", { name: "Create queue" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/6 x 30 = 180 seconds/);
    expect(guide().getByText(/set it to at least 180 seconds/)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    await setNumber(user, "Visibility timeout", "180");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Queue invoice-jobs edited successfully.");
    expect(screen.getByText("3 minutes")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Task 3: a rule without a bucket filter is accepted, but the guide flags it.
    await openService(user, "eventbridge", /Amazon EventBridge/);
    await user.click(nav("Amazon EventBridge").getByRole("link", { name: "Rules" }));
    await user.click(screen.getAllByRole("button", { name: "Create rule" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "invoice-uploads");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    shows(/Choose the AWS service that sends the events/);
    await choose(user, "AWS service", /Simple Storage Service/);
    await choose(user, "Event type", /Amazon S3 Event Notification/);
    await user.click(screen.getByRole("button", { name: "Test pattern" }));
    expect(screen.getByText("Sample event matched the event pattern.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await choose(user, "Select a target", /SQS queue/);
    await choose(user, "Queue", /^invoice-jobs(?!-dlq)/);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Create rule" }));
    expect(screen.getByRole("status")).toHaveTextContent("Rule invoice-uploads was created successfully.");
    expect(guide().getByText(/also matches Object Deleted events/)).toBeInTheDocument();
    // Edit the pattern in the JSON editor to add the bucket filter.
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    const editor = screen.getByRole("textbox", { name: "Event pattern" });
    await user.clear(editor);
    await user.click(editor);
    await user.paste(PATTERN);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Update rule" }));
    expect(screen.getByRole("status")).toHaveTextContent("Rule invoice-uploads was updated.");
    await user.click(screen.getByRole("tab", { name: "Targets" }));
    expect(screen.getByText("Allows this rule")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // Task 4: the default basic role can't poll SQS.
    await openService(user, "lambda", /^Lambda/);
    await user.click(nav("Lambda").getByRole("link", { name: "Functions" }));
    await user.click(screen.getAllByRole("button", { name: "Create function" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Function name" }), "invoice-processor");
    await choose(user, "Runtime", /^Python 3\.13/);
    await user.click(screen.getByRole("button", { name: "Create function" }));
    expect(screen.getByRole("status")).toHaveTextContent(/Successfully created the function invoice-processor/);
    await user.click(screen.getByRole("button", { name: "Add trigger" }));
    await choose(user, "Select a source", /^SQS/);
    await choose(user, "SQS queue", /:invoice-jobs(?!-dlq)/);
    await user.click(screen.getByRole("checkbox", { name: /Report batch item failures/ }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    shows(/does not have permissions to call ReceiveMessage on SQS/);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    // A role with SQS access only: the trigger works, but processing fails with AccessDenied.
    await user.click(screen.getByRole("tab", { name: "Configuration" }));
    await user.click(screen.getAllByRole("button", { name: "Edit" }).find((button) => !button.hasAttribute("disabled") && button.getAttribute("aria-disabled") !== "true")!);
    await choose(user, "Existing role", /^lambda-sqs-basic-role/);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getAllByRole("button", { name: "Add trigger" })[0]);
    await choose(user, "Select a source", /^SQS/);
    await choose(user, "SQS queue", /:invoice-jobs(?!-dlq)/);
    await user.click(screen.getByRole("checkbox", { name: /Report batch item failures/ }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("status")).toHaveTextContent(/The trigger invoice-jobs was successfully added/);
    expect(guide().getByText(/choose invoice-processor-role/)).toBeInTheDocument();

    // Task 5, first try: upload and process. The function can't read the bucket.
    await openService(user, "s3", /Amazon S3/);
    await user.click(nav("Amazon S3").getByRole("link", { name: "General purpose buckets" }));
    await uploadSamples(user);
    await openService(user, "lambda", /^Lambda/);
    await user.click(screen.getByRole("button", { name: "invoice-processor" }));
    await user.click(screen.getByRole("tab", { name: "Monitor" }));
    expect(screen.getAllByText(/\(AccessDenied\) when calling the GetObject operation/)[0]).toBeInTheDocument();
    // Fix the role.
    await user.click(screen.getByRole("tab", { name: "Configuration" }));
    await user.click(screen.getAllByRole("button", { name: "Edit" }).find((button) => button.getAttribute("aria-disabled") !== "true" && !button.hasAttribute("disabled"))!);
    await choose(user, "Existing role", /^invoice-processor-role(?!-)/);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Successfully updated the function invoice-processor.");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // Task 5 again: the good file is processed and the broken one ends up in the DLQ.
    await openService(user, "s3", /Amazon S3/);
    await user.click(nav("Amazon S3").getByRole("link", { name: "General purpose buckets" }));
    await uploadSamples(user);
    expect(screen.getByRole("status")).toHaveTextContent(/SQS moved invoice-1002.csv to invoice-jobs-dlq after 3 receives/);
    await user.click(nav("Amazon S3").getByRole("link", { name: "General purpose buckets" }));
    await user.click(screen.getByRole("button", { name: PROCESSED }));
    await user.click(screen.getByRole("button", { name: "processed/invoice-1001.json" }));
    const objectDialog = within(screen.getByRole("dialog", { name: "processed/invoice-1001.json" }));
    expect((objectDialog.getByRole("textbox", { name: "Object contents" }) as HTMLTextAreaElement).value).toContain('"total": 1106');
    await user.click(objectDialog.getByRole("button", { name: "Close" }));

    await openService(user, "sqs", /Simple Queue Service/);
    await user.click(screen.getByRole("button", { name: "invoice-jobs-dlq" }));
    await user.click(screen.getByRole("button", { name: "Send and receive messages" }));
    await user.click(screen.getByRole("button", { name: "Poll for messages" }));
    const messages = within(screen.getByRole("table", { name: "Messages" }));
    expect(messages.getAllByText("invoice-1002.csv").length).toBeGreaterThan(0);
    await user.click(messages.getAllByRole("button")[messages.getAllByRole("button").length - 1]);
    expect((within(screen.getByRole("dialog")).getByRole("textbox", { name: "Body" }) as HTMLTextAreaElement).value).toContain('"key": "invoice-1002.csv"');
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }));
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "file-pipeline-aws", labId: "file-pipeline", provider: "aws", serviceName: "Amazon EventBridge" });
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources).toHaveLength(6);
      expect(project.resources.find((item) => item.label === "Dead-letter queue")?.value).toBe("invoice-jobs-dlq, maximum receives 3");
      expect(project.resources.find((item) => item.label === "SQS queue")?.value).toBe("invoice-jobs, Standard, visibility timeout 180 seconds");
      expect(project.resources.find((item) => item.label === "Lambda function")?.value).toMatch(/batch size 10, reports batch item failures/);
    });
  }, 120_000);
});
