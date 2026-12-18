import { describe, expect, it } from "vitest";
import {
  addContainer,
  configureErrorHandling,
  configureIdempotency,
  createCosmosAccount,
  createFunctionApp,
  createInitialSagaState,
  createLogicApp,
  createNamespace,
  createQueue,
  createSubscription,
  createTopic,
  deleteContainer,
  deployOrchestrator,
  errorHandlingFieldErrors,
  errorPathChecks,
  findFunctionApp,
  findLogicApp,
  findNamespace,
  findQueue,
  findSubscription,
  findTopic,
  latestRun,
  nextOrderId,
  peekSubscription,
  sagaAzureResources,
  sagaAzureTasks,
  saveErrorHandling,
  saveWorkflow,
  startOrchestration,
  type ErrorHandlingInput,
  type SagaState,
  type Scenario,
  type SimResult,
} from "./saga-orchestration-azure-sim";

const NOW = "2025-03-01T10:00:00.000Z";
const APP = "func-orders-jd";
const NS = "sb-orders-jd";

function must(result: SimResult): SagaState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function errorOf(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail.");
  return result.error;
}

const done = (state: SagaState, id: string) => sagaAzureTasks(state).find((task) => task.id === id)!.done;

const QUEUE_DEFAULTS = { maxDeliveryCount: 10, duplicateDetection: false, duplicateWindowMinutes: 10, deadLetterOnExpiration: false };

const GOOD_HANDLING: ErrorHandlingInput = {
  maxAttempts: 3,
  firstRetrySeconds: 1,
  backoffCoefficient: 2,
  shippingTimeoutSeconds: 30,
  onPaymentDeclined: "ReleaseInventory",
  onShippingTimeout: "RefundPayment,ReleaseInventory",
  failureQueue: `${NS}/order-failures`,
};

function deployed(): SagaState {
  let state = must(createFunctionApp(createInitialSagaState(), { name: APP, plan: "Flex Consumption", runtime: ".NET 8 (isolated)" }, NOW));
  state = must(deployOrchestrator(state, APP, { taskHub: "OrderTaskHub", steps: ["ReserveInventory", "ChargePayment", "ShipOrder"] }, NOW));
  return state;
}

function start(state: SagaState, scenario: Scenario): SagaState {
  return must(startOrchestration(state, APP, { scenario, orderId: nextOrderId(state) }, NOW));
}

function idempotent(): SagaState {
  let state = start(deployed(), "happy");
  state = must(createCosmosAccount(state, { name: "cosmos-orders-jd", capacityMode: "Serverless" }, NOW));
  state = must(addContainer(state, "cosmos-orders-jd", { database: "orders", id: "Idempotency", partitionKey: "/orderId" }, NOW));
  state = must(createNamespace(state, { name: NS, tier: "Standard" }, NOW));
  state = must(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-requests", duplicateDetection: true }, NOW));
  state = must(configureIdempotency(state, APP, { instanceIdSource: "orderId", guardActivity: true, container: "cosmos-orders-jd/orders/Idempotency" }, NOW));
  return state;
}

function withErrorPath(): SagaState {
  let state = idempotent();
  state = must(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-failures", deadLetterOnExpiration: true }, NOW));
  state = must(saveErrorHandling(state, APP, GOOD_HANDLING, NOW));
  state = must(createLogicApp(state, { name: "order-exceptions", plan: "Consumption" }, NOW));
  state = must(
    saveWorkflow(state, "order-exceptions", { triggerQueue: `${NS}/order-failures`, triggerMode: "peek-lock", compensationScope: true, runAfter: ["Failed", "TimedOut"] }, NOW),
  );
  return must(configureErrorHandling(state));
}

describe("function app and orchestrator", () => {
  it("creates a Consumption function app and rejects taken names and hourly plans", () => {
    const empty = createInitialSagaState();
    expect(errorOf(createFunctionApp(empty, { name: "orders", plan: "Consumption", runtime: "Node.js 20" }, NOW))).toMatch(/already taken by another customer/);
    expect(errorOf(createFunctionApp(empty, { name: "-bad", plan: "Consumption", runtime: "Node.js 20" }, NOW))).toMatch(/start or end with a hyphen/);
    expect(errorOf(createFunctionApp(empty, { name: APP, plan: "Functions Premium", runtime: "Node.js 20" }, NOW))).toMatch(/scales to zero/);
    const state = must(createFunctionApp(empty, { name: APP, plan: "Consumption", runtime: "Node.js 20" }, NOW));
    expect(findFunctionApp(state, APP)?.storageAccount).toMatch(/^stfuncordersjd/);
    expect(errorOf(createFunctionApp(state, { name: APP, plan: "Consumption", runtime: "Node.js 20" }, NOW))).toMatch(/already have/);
  });

  it("teaches the task hub name and the forward step order", () => {
    const state = must(createFunctionApp(createInitialSagaState(), { name: APP, plan: "Consumption", runtime: "Node.js 20" }, NOW));
    const steps = ["ReserveInventory", "ChargePayment", "ShipOrder"] as const;
    expect(errorOf(deployOrchestrator(state, APP, { taskHub: "1hub", steps: [...steps] }, NOW))).toMatch(/must start with a letter/);
    expect(errorOf(deployOrchestrator(state, APP, { taskHub: "TestHubName", steps: [...steps] }, NOW))).toMatch(/Name the task hub OrderTaskHub/);
    expect(errorOf(deployOrchestrator(state, APP, { taskHub: "OrderTaskHub", steps: ["ChargePayment", "ReserveInventory", "ShipOrder"] }, NOW))).toMatch(/Reserve the stock first/);
    expect(errorOf(deployOrchestrator(state, APP, { taskHub: "OrderTaskHub", steps: ["ReserveInventory", "ShipOrder", "ChargePayment"] }, NOW))).toMatch(/Charge the payment before shipping/);
    expect(errorOf(deployOrchestrator(state, APP, { taskHub: "OrderTaskHub", steps: ["ReserveInventory", "RefundPayment", "ShipOrder"] }, NOW))).toMatch(/compensating activity/);
    expect(errorOf(deployOrchestrator(state, APP, { taskHub: "OrderTaskHub", steps: ["ReserveInventory", "", "ShipOrder"] }, NOW))).toMatch(/Choose an activity/);
  });

  it("needs a deployed orchestrator before starting, then completes the happy path", () => {
    const created = must(createFunctionApp(createInitialSagaState(), { name: APP, plan: "Consumption", runtime: "Node.js 20" }, NOW));
    expect(errorOf(startOrchestration(created, APP, { scenario: "happy", orderId: "ORD-1001" }, NOW))).toMatch(/Deploy the orchestrator/);
    const state = deployed();
    expect(done(state, "create-workflow")).toBe(false);
    expect(errorOf(startOrchestration(state, APP, { scenario: "happy", orderId: "x" }, NOW))).toMatch(/Order IDs use/);
    const after = start(state, "happy");
    const [instance] = findFunctionApp(after, APP)!.instances;
    expect(instance.status).toBe("Completed");
    expect(instance.ledger).toMatchObject({ charges: 1, shipment: "Shipped", payment: "Charged" });
    expect(instance.history.map((event) => event.name)).toEqual(
      expect.arrayContaining(["ReserveInventory", "ChargePayment", "ShipOrder"]),
    );
    expect(done(after, "create-workflow")).toBe(true);
  });

  it("fails unhandled without error handling and leaves stock locked", () => {
    const state = start(deployed(), "payment-declined");
    const [instance] = findFunctionApp(state, APP)!.instances;
    expect(instance.status).toBe("Failed");
    expect(instance.ledger.inventory).toBe("Reserved");
    expect(latestRun(state, "payment-declined")?.matched).toBe(false);
    const timeout = start(deployed(), "shipping-timeout");
    expect(findFunctionApp(timeout, APP)!.instances[0].ledger).toMatchObject({ payment: "Charged", inventory: "Reserved" });
  });
});

describe("idempotency", () => {
  it("charges twice without protection", () => {
    const state = start(deployed(), "duplicate-order");
    expect(latestRun(state, "duplicate-order")).toMatchObject({ charges: 2, matched: false });
    expect(findFunctionApp(state, APP)!.instances).toHaveLength(2);
  });

  it("validates the container, instance ID source and guard", () => {
    let state = deployed();
    const input = { instanceIdSource: "orderId" as const, guardActivity: true, container: "" };
    expect(errorOf(configureIdempotency(state, APP, input, NOW))).toMatch(/Create the Idempotency container/);
    state = must(createCosmosAccount(state, { name: "cosmos-orders-jd", capacityMode: "Serverless" }, NOW));
    expect(errorOf(createCosmosAccount(state, { name: "Bad_Name", capacityMode: "Serverless" }, NOW))).toMatch(/lowercase/);
    expect(errorOf(addContainer(state, "cosmos-orders-jd", { database: "orders", id: "Idempotency", partitionKey: "orderId" }, NOW))).toMatch(/starts with a slash/);
    state = must(addContainer(state, "cosmos-orders-jd", { database: "orders", id: "Idempotency", partitionKey: "/id" }, NOW));
    const ref = "cosmos-orders-jd/orders/Idempotency";
    expect(errorOf(configureIdempotency(state, APP, { ...input, container: ref }, NOW))).toMatch(/partitioned on \/id/);
    state = must(deleteContainer(state, "cosmos-orders-jd", "orders", "Idempotency"));
    state = must(addContainer(state, "cosmos-orders-jd", { database: "orders", id: "Idempotency", partitionKey: "/orderId" }, NOW));
    expect(errorOf(configureIdempotency(state, APP, { ...input, container: ref, instanceIdSource: "random" }, NOW))).toMatch(/random instance ID/);
    expect(errorOf(configureIdempotency(state, APP, { ...input, container: ref, guardActivity: false }, NOW))).toMatch(/guard activity/);
    state = must(configureIdempotency(state, APP, { ...input, container: ref }, NOW));
    expect(findFunctionApp(state, APP)?.idempotency?.instanceIdSource).toBe("orderId");
  });

  it("needs Standard for duplicate detection", () => {
    let state = must(createNamespace(createInitialSagaState(), { name: "sb-basic-jd", tier: "Basic" }, NOW));
    expect(errorOf(createQueue(state, "sb-basic-jd", { ...QUEUE_DEFAULTS, name: "order-requests", duplicateDetection: true }, NOW))).toMatch(/Standard or Premium/);
    expect(errorOf(createTopic(state, "sb-basic-jd", { name: "order-events", duplicateDetection: true, duplicateWindowMinutes: 10 }, NOW))).toMatch(/Topics need the Standard/);
    state = must(createNamespace(state, { name: NS, tier: "Standard" }, NOW));
    expect(errorOf(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-requests", duplicateDetection: true, duplicateWindowMinutes: 0 }, NOW))).toMatch(/1 to 10080/);
    state = must(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-requests", duplicateDetection: true }, NOW));
    expect(findQueue(findNamespace(state, NS), "order-requests")?.duplicateWindowMinutes).toBe(10);
    expect(errorOf(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-requests" }, NOW))).toMatch(/already exists/);
  });

  it("charges a duplicate order once and completes the task", () => {
    let state = idempotent();
    expect(done(state, "add-idempotency")).toBe(false);
    state = start(state, "duplicate-order");
    const run = latestRun(state, "duplicate-order")!;
    expect(run).toMatchObject({ charges: 1, matched: true });
    expect(run.notes.join(" ")).toMatch(/Service Bus dropped the second request/);
    expect(done(state, "add-idempotency")).toBe(true);
    expect(errorOf(startOrchestration(state, APP, { scenario: "happy", orderId: run.orderId }, NOW))).toMatch(/already exists/);
  });
});

describe("error handling", () => {
  it("teaches each retry and compensation setting", () => {
    const state = idempotent();
    const errors = errorHandlingFieldErrors(state, {
      maxAttempts: 5,
      firstRetrySeconds: 5,
      backoffCoefficient: 1,
      shippingTimeoutSeconds: 300,
      onPaymentDeclined: "RefundPayment",
      onShippingTimeout: "ReleaseInventory,RefundPayment",
      failureQueue: "",
    });
    expect(errors.maxAttempts).toMatch(/hammers/);
    expect(errors.firstRetrySeconds).toMatch(/1-second/);
    expect(errors.backoffCoefficient).toMatch(/fixed interval/);
    expect(errors.shippingTimeoutSeconds).toMatch(/30 seconds/);
    expect(errors.onPaymentDeclined).toMatch(/no payment to refund/);
    expect(errors.onShippingTimeout).toMatch(/reverse order/);
    expect(errors.failureQueue).toMatch(/Create the order-failures queue/);
    expect(errorOf(saveErrorHandling(state, APP, GOOD_HANDLING, NOW))).toMatch(/selected queue no longer exists/);
    const noDlq = must(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-failures" }, NOW));
    expect(errorOf(saveErrorHandling(noDlq, APP, GOOD_HANDLING, NOW))).toMatch(/dead-lettering/);
  });

  it("validates the logic app plan, trigger and run after", () => {
    let state = idempotent();
    state = must(createQueue(state, NS, { ...QUEUE_DEFAULTS, name: "order-failures", deadLetterOnExpiration: true }, NOW));
    state = must(saveErrorHandling(state, APP, GOOD_HANDLING, NOW));
    expect(errorOf(configureErrorHandling(state))).toMatch(/Create a logic app named order-exceptions/);
    expect(errorOf(createLogicApp(state, { name: "order-exceptions", plan: "Standard" }, NOW))).toMatch(/Use Consumption/);
    state = must(createLogicApp(state, { name: "order-exceptions", plan: "Consumption" }, NOW));
    expect(errorOf(saveWorkflow(state, "order-exceptions", { triggerQueue: "", triggerMode: "peek-lock", compensationScope: false, runAfter: [] }, NOW))).toMatch(/Add a trigger/);
    state = must(
      saveWorkflow(state, "order-exceptions", { triggerQueue: `${NS}/order-failures`, triggerMode: "auto-complete", compensationScope: true, runAfter: ["Succeeded", "Failed"] }, NOW),
    );
    expect(errorOf(configureErrorHandling(state))).toMatch(/Auto-complete removes the message/);
    state = must(
      saveWorkflow(state, "order-exceptions", { triggerQueue: `${NS}/order-failures`, triggerMode: "peek-lock", compensationScope: true, runAfter: ["Succeeded", "Failed"] }, NOW),
    );
    expect(errorOf(configureErrorHandling(state))).toMatch(/must not run after Succeeded/);
    state = must(
      saveWorkflow(state, "order-exceptions", { triggerQueue: `${NS}/order-failures`, triggerMode: "peek-lock", compensationScope: true, runAfter: ["Failed", "TimedOut"] }, NOW),
    );
    expect(errorPathChecks(state).every((check) => check.ok)).toBe(true);
    expect(done(state, "handle-failures")).toBe(false);
    state = must(configureErrorHandling(state));
    expect(done(state, "handle-failures")).toBe(true);
  });

  it("compensates declines and timeouts, and the logic app runs once", () => {
    let state = start(withErrorPath(), "payment-declined");
    expect(latestRun(state, "payment-declined")).toMatchObject({ matched: true, charges: 0 });
    state = start(state, "shipping-timeout");
    const run = latestRun(state, "shipping-timeout")!;
    expect(run.matched).toBe(true);
    const instance = findFunctionApp(state, APP)!.instances[0];
    expect(instance.compensations).toEqual(["RefundPayment", "ReleaseInventory"]);
    expect(instance.history.filter((event) => event.name === "ShipOrder" && event.eventType === "TaskFailed")).toHaveLength(3);
    expect(instance.history.some((event) => event.eventType === "TimerFired" && event.at === 30)).toBe(true);
    expect(findLogicApp(state, "order-exceptions")!.runs).toHaveLength(1);
    expect(findQueue(findNamespace(state, NS), "order-failures")!.messages).toHaveLength(0);
  });
});

describe("events and scenarios", () => {
  it("publishes to both subscriptions and needs a peek of a success and a failure", () => {
    let state = withErrorPath();
    state = must(createTopic(state, NS, { name: "order-events", duplicateDetection: true, duplicateWindowMinutes: 10 }, NOW));
    state = must(createSubscription(state, NS, "order-events", { name: "Notifications", maxDeliveryCount: 10, deadLetterOnExpiration: true }, NOW));
    state = must(createSubscription(state, NS, "order-events", { name: "Audit", maxDeliveryCount: 10, deadLetterOnExpiration: true }, NOW));
    expect(errorOf(createSubscription(state, NS, "order-events", { name: "Audit", maxDeliveryCount: 10, deadLetterOnExpiration: true }, NOW))).toMatch(/already exists/);
    state = start(state, "happy");
    state = start(state, "out-of-stock");
    const topic = findTopic(findNamespace(state, NS), "order-events");
    expect(findSubscription(topic, "Audit")!.messages.map((message) => message.label)).toEqual(["OrderCompleted", "OrderFailed"]);
    expect(done(state, "publish-events")).toBe(false);
    state = must(peekSubscription(state, NS, "order-events", "Notifications"));
    state = must(peekSubscription(state, NS, "order-events", "Audit"));
    expect(done(state, "publish-events")).toBe(true);
  });

  it("finishes every task after all five scenarios", () => {
    let state = withErrorPath();
    for (const scenario of ["happy", "out-of-stock", "payment-declined", "shipping-timeout"] as const) state = start(state, scenario);
    expect(done(state, "run-scenarios")).toBe(false);
    state = start(state, "duplicate-order");
    expect(done(state, "run-scenarios")).toBe(true);
    const resources = sagaAzureResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.length).toBeLessThanOrEqual(7);
    expect(resources.find((row) => row.label === "Scenarios proven")?.value).toMatch(/^5 of 5/);
  });
});
