import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addRoleAssignment,
  BLOB_CONTRIBUTOR_ROLE,
  BLOB_CREATED,
  createContainer,
  createEventSubscription,
  createFunction,
  createFunctionApp,
  createInitialFilePipelineState,
  createNamespace,
  createQueue,
  createStorageAccount,
  defaultQueueInput,
  defaultSubjectFilter,
  deleteFunction,
  filePipelineAzureResources,
  filePipelineAzureTasks,
  findAccount,
  findApp,
  findContainer,
  findNamespace,
  findQueue,
  loopActive,
  processPendingEvents,
  RECEIVER_ROLE,
  setSystemIdentity,
  subjectMatches,
  SUBJECT_PREFIX,
  summarizeInvoice,
  updateEventSubscriptionFilters,
  updateQueue,
  uploadSampleFiles,
  validateEventSubscription,
  validateNamespaceName,
  validateStorageAccountName,
  type EventSubscriptionInput,
  type FilePipelineState,
  type SimResult,
} from "./file-pipeline-azure-sim";

const NOW = "2025-06-02T09:00:00.000Z";

function ok(result: SimResult): FilePipelineState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function errorOf(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected the action to fail");
  }
  return result.error;
}

const done = (state: FilePipelineState) => Object.fromEntries(filePipelineAzureTasks(state).map((task) => [task.id, task.done]));
const hint = (state: FilePipelineState, id: string) => filePipelineAzureTasks(state).find((task) => task.id === id)!.hint;

const subscriptionInput = (overrides: Partial<EventSubscriptionInput> = {}): EventSubscriptionInput => ({
  name: "invoice-uploads",
  schema: "EventGridSchema",
  systemTopicName: "stinvoicelab-topic",
  eventTypes: [BLOB_CREATED],
  endpoint: { namespace: "sb-invoicelab", queue: "invoice-jobs" },
  subject: { enabled: true, beginsWith: SUBJECT_PREFIX, endsWith: "", caseSensitive: false },
  ...overrides,
});

function withStorage(): FilePipelineState {
  let state = ok(createStorageAccount(createInitialFilePipelineState(), { name: "stinvoicelab", redundancy: "LRS" }, NOW));
  state = ok(createContainer(state, "stinvoicelab", "uploads", NOW));
  return ok(createContainer(state, "stinvoicelab", "processed", NOW));
}

function withQueue(): FilePipelineState {
  const state = ok(createNamespace(withStorage(), { name: "sb-invoicelab", tier: "Basic" }, NOW));
  return ok(createQueue(state, "sb-invoicelab", { ...defaultQueueInput(), name: "invoice-jobs", maxDeliveryCount: 3, deadLetterOnExpiration: true }, NOW));
}

function withFunction(state: FilePipelineState, roles = true): FilePipelineState {
  let next = ok(createFunctionApp(state, { name: "func-invoicelab", plan: "Flex Consumption", runtime: "Node.js", version: "22 LTS" }, NOW));
  next = ok(createFunction(next, "func-invoicelab", { name: "ProcessInvoice", template: "ServiceBusQueueTrigger", namespace: "sb-invoicelab", queue: "invoice-jobs", auth: "identity" }, NOW));
  next = ok(setSystemIdentity(next, "func-invoicelab", true));
  if (roles) {
    next = ok(addRoleAssignment(next, { kind: "namespace", name: "sb-invoicelab" }, RECEIVER_ROLE, "func-invoicelab"));
    next = ok(addRoleAssignment(next, { kind: "storage", name: "stinvoicelab" }, BLOB_CONTRIBUTOR_ROLE, "func-invoicelab"));
  }
  return next;
}

function fullSetup(subject = subscriptionInput().subject): FilePipelineState {
  const state = ok(createEventSubscription(withQueue(), "stinvoicelab", subscriptionInput({ subject }), NOW));
  return withFunction(state);
}

const upload = (state: FilePipelineState, files = ["invoice-1001.csv", "invoice-1002.csv"], overwrite = false) =>
  ok(uploadSampleFiles(state, "stinvoicelab", "uploads", files, overwrite, NOW));
const run = (state: FilePipelineState) => ok(processPendingEvents(state, NOW));
const labQueueOf = (state: FilePipelineState) => findQueue(findNamespace(state, "sb-invoicelab"), "invoice-jobs")!;

describe("storage accounts and containers", () => {
  it("validates globally unique lowercase names", () => {
    const state = createInitialFilePipelineState();
    expect(validateStorageAccountName(state, "")).toMatch(/must not be empty/);
    expect(validateStorageAccountName(state, "St-Invoices")).toMatch(/between 3 and 24 characters/);
    expect(validateStorageAccountName(state, "ab")).toMatch(/between 3 and 24 characters/);
    expect(validateStorageAccountName(state, "invoices")).toMatch(/already taken/);
    expect(validateStorageAccountName(state, "stinvoicelab")).toBeNull();
  });

  it("creates the account and both containers, which completes task 1", () => {
    let state = ok(createStorageAccount(createInitialFilePipelineState(), { name: "stinvoicelab", redundancy: "ZRS" }, NOW));
    expect(findAccount(state, "stinvoicelab")?.redundancy).toBe("ZRS");
    expect(errorOf(createStorageAccount(state, { name: "stinvoicelab", redundancy: "LRS" }, NOW))).toMatch(/already taken/);
    state = ok(createContainer(state, "stinvoicelab", "uploads", NOW));
    expect(done(state)["create-storage"]).toBe(false);
    expect(plainGuideText(hint(state, "create-storage") ?? "")).toMatch(/processed container/);
    expect(errorOf(createContainer(state, "stinvoicelab", "uploads", NOW))).toMatch(/already exists/);
    expect(errorOf(createContainer(state, "stinvoicelab", "Processed--1", NOW))).toMatch(/lowercase letters, numbers, and hyphens/);
    state = ok(createContainer(state, "stinvoicelab", "processed", NOW));
    expect(done(state)["create-storage"]).toBe(true);
  });

  it("refuses to overwrite an existing blob unless asked", () => {
    let state = upload(withStorage(), ["invoice-1001.csv"]);
    expect(errorOf(uploadSampleFiles(state, "stinvoicelab", "uploads", ["invoice-1001.csv"], false, NOW))).toMatch(/already exists/);
    state = upload(state, ["invoice-1001.csv"], true);
    expect(findContainer(findAccount(state, "stinvoicelab"), "uploads")?.blobs).toHaveLength(1);
    expect(errorOf(uploadSampleFiles(state, "stinvoicelab", "uploads", [], false, NOW))).toMatch(/at least one file/);
  });
});

describe("Service Bus", () => {
  it("validates namespace names", () => {
    const state = createInitialFilePipelineState();
    expect(validateNamespaceName(state, "sb-1")).toMatch(/between 6 and 50/);
    expect(validateNamespaceName(state, "1-invoices")).toMatch(/start with a letter/);
    expect(validateNamespaceName(state, "invoices-sb")).toMatch(/-sb or -mgmt/);
    expect(validateNamespaceName(state, "sb-invoices")).toMatch(/already in use/);
    expect(validateNamespaceName(state, "sb-invoicelab")).toBeNull();
  });

  it("creates the queue and completes task 2 only with max delivery count 3", () => {
    let state = ok(createNamespace(withStorage(), { name: "sb-invoicelab", tier: "Basic" }, NOW));
    expect(plainGuideText(hint(state, "create-queue") ?? "")).toMatch(/\+ Queue/);
    expect(errorOf(createQueue(state, "sb-invoicelab", { ...defaultQueueInput(), name: "invoice-jobs", maxDeliveryCount: 0 }, NOW))).toMatch(/between 1 and 2000/);
    state = ok(createQueue(state, "sb-invoicelab", { ...defaultQueueInput(), name: "invoice-jobs" }, NOW));
    expect(labQueueOf(state).maxDeliveryCount).toBe(10);
    expect(done(state)["create-queue"]).toBe(false);
    expect(plainGuideText(hint(state, "create-queue") ?? "")).toMatch(/retried 10 times/);
    expect(errorOf(createQueue(state, "sb-invoicelab", { ...defaultQueueInput(), name: "invoice-jobs" }, NOW))).toMatch(/already exists/);
    state = ok(updateQueue(state, "sb-invoicelab", "invoice-jobs", { maxDeliveryCount: 3, lockDurationSeconds: 60, ttlDays: 14, deadLetterOnExpiration: true }));
    expect(done(state)["create-queue"]).toBe(true);
  });

  it("points out a queue with the wrong name", () => {
    let state = ok(createNamespace(withStorage(), { name: "sb-invoicelab", tier: "Standard" }, NOW));
    state = ok(createQueue(state, "sb-invoicelab", { ...defaultQueueInput(), name: "jobs", maxDeliveryCount: 3 }, NOW));
    expect(done(state)["create-queue"]).toBe(false);
    expect(plainGuideText(hint(state, "create-queue") ?? "")).toMatch(/named jobs/);
  });
});

describe("Event Grid subscription", () => {
  it("validates the form", () => {
    const errors = validateEventSubscription(withQueue(), "stinvoicelab", {
      ...subscriptionInput(),
      name: "",
      systemTopicName: "",
      eventTypes: [],
      endpoint: null,
      subject: { ...defaultSubjectFilter(), enabled: true },
    });
    expect(errors.name).toMatch(/must not be empty/);
    expect(errors.systemTopicName).toMatch(/system topic/);
    expect(errors.eventTypes).toMatch(/at least one event type/);
    expect(errors.endpoint).toMatch(/Configure an endpoint/);
    expect(errors.subject).toMatch(/both empty/);
  });

  it("completes task 3 with Blob Created only and the uploads subject filter", () => {
    const state = ok(createEventSubscription(withQueue(), "stinvoicelab", subscriptionInput(), NOW));
    expect(state.systemTopics[0].name).toBe("stinvoicelab-topic");
    expect(done(state)["create-subscription"]).toBe(true);
  });

  it("teaches about extra event types, missing filters and the trailing slash", () => {
    let state = ok(
      createEventSubscription(withQueue(), "stinvoicelab", subscriptionInput({ eventTypes: [BLOB_CREATED, "Microsoft.Storage.BlobDeleted"], subject: defaultSubjectFilter() }), NOW),
    );
    expect(done(state)["create-subscription"]).toBe(false);
    expect(plainGuideText(hint(state, "create-subscription") ?? "")).toMatch(/also sends Blob Deleted/);
    state = ok(updateEventSubscriptionFilters(state, "invoice-uploads", [BLOB_CREATED], defaultSubjectFilter()));
    expect(plainGuideText(hint(state, "create-subscription") ?? "")).toMatch(/endless loop/);
    state = ok(updateEventSubscriptionFilters(state, "invoice-uploads", [BLOB_CREATED], { ...defaultSubjectFilter(), enabled: true, beginsWith: "/blobServices/default/containers/uploads" }));
    expect(plainGuideText(hint(state, "create-subscription") ?? "")).toMatch(/trailing slash/);
    expect(errorOf(updateEventSubscriptionFilters(state, "invoice-uploads", [], defaultSubjectFilter()))).toMatch(/at least one event type/);
    state = ok(updateEventSubscriptionFilters(state, "invoice-uploads", [BLOB_CREATED], { ...defaultSubjectFilter(), enabled: true, beginsWith: SUBJECT_PREFIX }));
    expect(done(state)["create-subscription"]).toBe(true);
  });

  it("matches subjects like Event Grid", () => {
    const filter = { enabled: true, beginsWith: SUBJECT_PREFIX, endsWith: ".csv", caseSensitive: false };
    expect(subjectMatches(filter, "/blobServices/default/containers/uploads/blobs/a.CSV")).toBe(true);
    expect(subjectMatches(filter, "/blobServices/default/containers/processed/blobs/a.csv")).toBe(false);
    expect(subjectMatches({ ...filter, caseSensitive: true }, "/blobServices/default/containers/uploads/blobs/a.CSV")).toBe(false);
    expect(subjectMatches(defaultSubjectFilter(), "anything")).toBe(true);
  });
});

describe("Function App", () => {
  it("rejects taken names and completes task 4 with the identity and both roles", () => {
    let state = withQueue();
    expect(errorOf(createFunctionApp(state, { name: "func-invoices", plan: "Consumption", runtime: "Python", version: "3.12" }, NOW))).toMatch(/not available/);
    state = ok(createFunctionApp(state, { name: "func-invoicelab", plan: "Consumption", runtime: "Python", version: "3.12" }, NOW));
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/no functions yet/);
    state = ok(createFunction(state, "func-invoicelab", { name: "ProcessInvoice", template: "ServiceBusQueueTrigger", namespace: "sb-invoicelab", queue: "invoice-jobs", auth: "identity" }, NOW));
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/system-assigned identity/);
    expect(errorOf(addRoleAssignment(state, { kind: "namespace", name: "sb-invoicelab" }, RECEIVER_ROLE, "func-invoicelab"))).toMatch(/no managed identity/);
    state = ok(setSystemIdentity(state, "func-invoicelab", true));
    expect(findApp(state, "func-invoicelab")?.identity.principalId).toMatch(/^[0-9a-f-]{36}$/);
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/Azure Service Bus Data Receiver/);
    state = ok(addRoleAssignment(state, { kind: "namespace", name: "sb-invoicelab" }, RECEIVER_ROLE, "func-invoicelab"));
    expect(errorOf(addRoleAssignment(state, { kind: "namespace", name: "sb-invoicelab" }, RECEIVER_ROLE, "func-invoicelab"))).toMatch(/already exists/);
    state = ok(addRoleAssignment(state, { kind: "storage", name: "stinvoicelab" }, "Storage Blob Data Reader", "func-invoicelab"));
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/read uploads but not write/);
    state = ok(addRoleAssignment(state, { kind: "storage", name: "stinvoicelab" }, BLOB_CONTRIBUTOR_ROLE, "func-invoicelab"));
    expect(done(state)["create-function"]).toBe(true);
  });

  it("asks for the Service Bus trigger and identity authentication", () => {
    let state = ok(createFunctionApp(withQueue(), { name: "func-invoicelab", plan: "Consumption", runtime: "Node.js", version: "20 LTS" }, NOW));
    state = ok(createFunction(state, "func-invoicelab", { name: "HttpTrigger1", template: "HttpTrigger", namespace: "", queue: "", auth: "identity" }, NOW));
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/Azure Service Bus Queue trigger template/);
    state = ok(deleteFunction(state, "func-invoicelab", "HttpTrigger1"));
    state = ok(createFunction(state, "func-invoicelab", { name: "ProcessInvoice", template: "ServiceBusQueueTrigger", namespace: "sb-invoicelab", queue: "invoice-jobs", auth: "connectionString" }, NOW));
    expect(plainGuideText(hint(state, "create-function") ?? "")).toMatch(/connection string/);
    expect(errorOf(createFunction(state, "func-invoicelab", { name: "ProcessInvoice", template: "ServiceBusQueueTrigger", namespace: "sb-invoicelab", queue: "invoice-jobs", auth: "identity" }, NOW))).toMatch(/already exists/);
  });

  it("removes role assignments when the identity is turned off", () => {
    let state = withFunction(withQueue());
    state = ok(setSystemIdentity(state, "func-invoicelab", false));
    expect(findNamespace(state, "sb-invoicelab")?.roleAssignments).toHaveLength(0);
  });
});

describe("processing", () => {
  it("parses invoices", () => {
    const good = summarizeInvoice("invoice_id,vendor,description,amount\n1001,Contoso,Paper,48.50\n1001,Contoso,Toner,129.99");
    expect(good).toEqual({ ok: true, summary: { invoiceId: "1001", vendor: "Contoso", lineItems: 2, total: 178.49, currency: "USD" } });
    expect(summarizeInvoice("invoice_id,vendor,description,amount\n1002,Fabrikam,Chair,")).toEqual({ ok: false, error: "Line 2: amount '' is not a number." });
  });

  it("traces the good file to processed and the bad file to the dead-letter queue", () => {
    let state = upload(fullSetup());
    expect(state.pendingEvents).toHaveLength(2);
    state = run(state);
    const output = findContainer(findAccount(state, "stinvoicelab"), "processed")!.blobs[0];
    expect(output.name).toBe("invoice-1001.json");
    expect(JSON.parse(output.content)).toMatchObject({ invoiceId: "1001", lineItems: 3, total: 193.49 });
    expect(labQueueOf(state).active[0]).toMatchObject({ blob: "invoice-1002.csv", deliveryCount: 1 });
    expect(plainGuideText(hint(state, "test-pipeline") ?? "")).toMatch(/failed 1 of 3 deliveries/);
    state = run(run(state));
    const queue = labQueueOf(state);
    expect(queue.active).toHaveLength(0);
    expect(queue.deadLetter[0]).toMatchObject({ blob: "invoice-1002.csv", deliveryCount: 3, deadLetterReason: "MaxDeliveryCountExceeded" });
    expect(state.deliveries.some((item) => item.outcome === "Filtered out" && item.subject.includes("/processed/"))).toBe(true);
    expect(state.loopEvents).toBe(0);
    const invocations = findApp(state, "func-invoicelab")!.invocations;
    expect(invocations.filter((item) => item.status === "Error")).toHaveLength(3);
    expect(invocations.find((item) => item.status === "Error")?.message).toMatch(/InvoiceParseError/);
    expect(Object.values(done(state)).every(Boolean)).toBe(true);
    const resources = filePipelineAzureResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.find((item) => item.label === "Pipeline results")?.value).toBe("1 summary written to processed; 1 message dead-lettered (MaxDeliveryCountExceeded)");
  });

  it("loops without the subject filter and stops once the filter is added", () => {
    let state = run(upload(fullSetup(defaultSubjectFilter()), ["invoice-1001.csv"]));
    state = run(state);
    expect(state.loopEvents).toBe(1);
    expect(loopActive(state)).toBe(true);
    expect(plainGuideText(hint(state, "test-pipeline") ?? "")).toMatch(/Loop/);
    state = ok(updateEventSubscriptionFilters(state, "invoice-uploads", [BLOB_CREATED], { ...defaultSubjectFilter(), enabled: true, beginsWith: SUBJECT_PREFIX }));
    state = run(state);
    expect(loopActive(state)).toBe(false);
  });

  it("leaves messages in the queue when the trigger can't listen", () => {
    let state = ok(createEventSubscription(withQueue(), "stinvoicelab", subscriptionInput(), NOW));
    state = run(upload(withFunction(state, false)));
    expect(labQueueOf(state).active).toHaveLength(2);
    expect(findApp(state, "func-invoicelab")?.hostError).toMatch(/'Listen' claim\(s\) are required/);
    expect(plainGuideText(hint(state, "test-pipeline") ?? "")).toMatch(/can't receive messages/);
  });

  it("dead-letters the good file when the identity can't write summaries", () => {
    let state = ok(createEventSubscription(withQueue(), "stinvoicelab", subscriptionInput(), NOW));
    state = ok(addRoleAssignment(withFunction(state, false), { kind: "namespace", name: "sb-invoicelab" }, RECEIVER_ROLE, "func-invoicelab"));
    state = ok(addRoleAssignment(state, { kind: "storage", name: "stinvoicelab" }, "Storage Blob Data Reader", "func-invoicelab"));
    state = run(run(run(upload(state))));
    expect(labQueueOf(state).deadLetter.map((item) => item.blob).sort()).toEqual(["invoice-1001.csv", "invoice-1002.csv"]);
    expect(plainGuideText(hint(state, "test-pipeline") ?? "")).toMatch(/good file invoice-1001.csv was dead-lettered too.*AuthorizationPermissionMismatch/);
  });

  it("raises no events for files uploaded before the subscription", () => {
    let state = upload(withQueue(), ["invoice-1001.csv"]);
    expect(state.pendingEvents).toHaveLength(0);
    state = withFunction(ok(createEventSubscription(state, "stinvoicelab", subscriptionInput(), NOW)));
    expect(plainGuideText(hint(state, "test-pipeline") ?? "")).toMatch(/uploaded before the event subscription existed/);
    state = upload(state, ["invoice-1001.csv"], true);
    expect(state.pendingEvents).toHaveLength(1);
  });
});
