import { dyn } from "../../labs/guide-text";
/**
 * Pure simulator for Lab 16 (saga-orchestration) on AWS.
 *
 * Models an order saga in AWS Step Functions: a Standard state machine that
 * invokes ReserveInventory, ChargePayment and ShipOrder Lambda functions, a
 * DynamoDB idempotency table guarded by a conditional PutItem, retries with
 * backoff and jitter, Catch-based compensation (RefundPayment and
 * ReleaseInventory), an SQS dead-letter queue, and an EventBridge rule that
 * publishes execution status changes to an SQS queue.
 *
 * Executions are simulated from a scenario the learner picks (happy path,
 * out of stock, payment declined, shipping timeout, duplicate order). Nothing
 * is random or time based, so tests are deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const LAB_STATE_MACHINE = "order-fulfillment";
export const LAB_TABLE = "OrderIdempotency";
export const LAB_KEY = "orderId";
export const LAB_CONDITION = "attribute_not_exists(orderId)";
export const DLQ_QUEUE = "order-failures";
export const EVENTS_QUEUE = "order-events";
export const EVENT_SOURCE = "aws.states";
export const EVENT_DETAIL_TYPE = "Step Functions Execution Status Change";
export const LAB_RETRY = { intervalSeconds: 1, maxAttempts: 3, backoffRate: 2, jitter: "FULL" as const };
export const LAB_TIMEOUT = 30;
export const SAGA_STEPS = ["ReserveInventory", "ChargePayment", "ShipOrder"] as const;
export const CHARGE_COMPENSATION = ["ReleaseInventory"];
export const SHIP_COMPENSATION = ["RefundPayment", "ReleaseInventory"];
export const TRANSIENT_ERRORS = ["Lambda.ServiceException", "Lambda.TooManyRequestsException", "States.Timeout"];
export const RETRY_ERROR_OPTIONS = [...TRANSIENT_ERRORS, "PaymentDeclined", "States.ALL"];
export const EXECUTION_STATUSES = ["RUNNING", "SUCCEEDED", "FAILED", "TIMED_OUT", "ABORTED"] as const;
export const EXECUTION_ROLE = "StepFunctions-order-fulfillment-role";

export const functionArn = (name: string) => `arn:aws:lambda:${REGION}:${ACCOUNT_ID}:function:${name}`;
export const stateMachineArn = (name: string) => `arn:aws:states:${REGION}:${ACCOUNT_ID}:stateMachine:${name}`;
export const executionArn = (machine: string, name: string) =>
  `arn:aws:states:${REGION}:${ACCOUNT_ID}:execution:${machine}:${name}`;
export const queueUrl = (name: string) => `https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/${name}`;
export const queueArn = (name: string) => `arn:aws:sqs:${REGION}:${ACCOUNT_ID}:${name}`;
export const tableArn = (name: string) => `arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/${name}`;
export const ruleArn = (name: string) => `arn:aws:events:${REGION}:${ACCOUNT_ID}:rule/${name}`;

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export interface LambdaFunction {
  name: string;
  description: string;
  role: "saga step" | "compensation";
  runtime: string;
  handler: string;
  memoryMb: number;
  timeoutSeconds: number;
  lastModified: string;
  code: string;
}

export type StateMachineType = "STANDARD" | "EXPRESS";

export interface IdempotencyConfig {
  table: string;
  keyAttribute: string;
  condition: string;
}

export interface ErrorHandling {
  retryErrors: string[];
  intervalSeconds: number;
  maxAttempts: number;
  backoffRate: number;
  jitter: "FULL" | "NONE";
  timeoutSeconds: number;
  chargeCatch: string[];
  shipCatch: string[];
  dlq: string;
}

export interface StateMachine {
  name: string;
  arn: string;
  type: StateMachineType;
  roleName: string;
  steps: string[];
  definition: string;
  idempotency: IdempotencyConfig | null;
  errorHandling: ErrorHandling | null;
  createdAt: string;
  updatedAt: string;
}

export type KeyType = "S" | "N" | "B";

export interface IdempotencyItem {
  orderId: string;
  executionName: string;
  recordedAt: string;
}

export interface Table {
  name: string;
  partitionKey: string;
  keyType: KeyType;
  status: "ACTIVE";
  createdAt: string;
  items: IdempotencyItem[];
}

export type QueueType = "Standard" | "FIFO";

export interface QueueMessage {
  id: string;
  sentAt: string;
  sender: "EventBridge" | "Step Functions";
  summary: string;
  body: string;
}

export interface Queue {
  name: string;
  type: QueueType;
  url: string;
  arn: string;
  createdAt: string;
  messages: QueueMessage[];
}

export interface EventRule {
  name: string;
  arn: string;
  description: string;
  bus: "default";
  source: string;
  detailType: string;
  stateMachineArns: string[];
  statuses: string[];
  targetQueue: string;
  state: "ENABLED";
  createdAt: string;
}

export type Scenario = "happy" | "out-of-stock" | "payment-declined" | "shipping-timeout" | "duplicate-order";

export interface ScenarioInfo {
  value: Scenario;
  label: string;
  description: string;
  expected: string;
}

export const SCENARIOS: ScenarioInfo[] = [
  {
    value: "happy",
    label: "Happy path",
    description: "Every service answers normally.",
    expected: "SUCCEEDED: stock reserved, payment charged once, order shipped.",
  },
  {
    value: "out-of-stock",
    label: "Out of stock",
    description: "ReserveInventory throws InventoryUnavailable.",
    expected: "FAILED at ReserveInventory: no payment is charged.",
  },
  {
    value: "payment-declined",
    label: "Payment declined",
    description: "ChargePayment throws PaymentDeclined.",
    expected: "FAILED: the reserved stock is released by ReleaseInventory.",
  },
  {
    value: "shipping-timeout",
    label: "Shipping timeout",
    description: "ShipOrder hangs on every attempt.",
    expected: "FAILED after retries: RefundPayment, then ReleaseInventory, then a message in order-failures.",
  },
  {
    value: "duplicate-order",
    label: "Duplicate order",
    description: "The same order is started twice.",
    expected: "The second start is skipped by the idempotency guard: the order is charged once.",
  },
];

export const scenarioInfo = (scenario: Scenario) => SCENARIOS.find((entry) => entry.value === scenario)!;

export type StepKind = "guard" | "task" | "compensation" | "notify" | "end";
export type StepStatus = "Succeeded" | "Failed" | "Retrying" | "Caught" | "Skipped";

export interface PathStep {
  state: string;
  kind: StepKind;
  status: StepStatus;
  detail: string;
}

export type LedgerService = "DynamoDB" | "Inventory" | "Payment" | "Shipping" | "SQS" | "EventBridge";
export type LedgerEffect = "record" | "do" | "undo" | "message";

export interface LedgerEntry {
  service: LedgerService;
  action: string;
  effect: LedgerEffect;
  detail: string;
}

export interface ScenarioCheck {
  matched: boolean;
  summary: string;
}

export interface Execution {
  name: string;
  arn: string;
  stateMachine: string;
  orderId: string;
  scenario: Scenario;
  input: string;
  status: "SUCCEEDED" | "FAILED";
  error: string | null;
  cause: string | null;
  startedAt: string;
  durationSeconds: number;
  path: PathStep[];
  ledger: LedgerEntry[];
  duplicateSkipped: boolean;
  /** Idempotency, error handling and the event rule were all in place when it ran. */
  configured: boolean;
  /** Null on the first start of a duplicate-order pair: the second start is the one that's checked. */
  check: ScenarioCheck | null;
  eventsPublished: number;
}

export interface SagaState {
  functions: LambdaFunction[];
  stateMachines: StateMachine[];
  tables: Table[];
  queues: Queue[];
  rules: EventRule[];
  executions: Execution[];
  counter: number;
}

export type SimResult = { ok: true; state: SagaState } | { ok: false; error: string };
const ok = (state: SagaState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* Initial state                                                          */
/* ---------------------------------------------------------------------- */

const code = (name: string, body: string) => `// ${name}: part of the order saga (simulated).
export const handler = async (event) => {
${body}
};
`;

const FUNCTIONS: LambdaFunction[] = [
  {
    name: "ReserveInventory",
    description: "Reserves stock for every line item in the order.",
    role: "saga step",
    code: code(
      "ReserveInventory",
      `  const reservation = await inventory.reserve(event.orderId, event.items);
  if (!reservation.ok) throw Object.assign(new Error("Not enough stock"), { name: "InventoryUnavailable" });
  return { reservationId: reservation.id };`,
    ),
  },
  {
    name: "ChargePayment",
    description: "Charges the customer's card for the order total.",
    role: "saga step",
    code: code(
      "ChargePayment",
      `  const charge = await payments.charge(event.orderId, event.amount, { idempotencyKey: event.orderId });
  if (charge.declined) throw Object.assign(new Error(charge.reason), { name: "PaymentDeclined" });
  return { chargeId: charge.id };`,
    ),
  },
  {
    name: "ShipOrder",
    description: "Books a shipment with the carrier.",
    role: "saga step",
    code: code(
      "ShipOrder",
      `  const shipment = await carrier.book(event.orderId, event.items);
  return { trackingNumber: shipment.trackingNumber };`,
    ),
  },
  {
    name: "ReleaseInventory",
    description: "Compensation: releases a stock reservation.",
    role: "compensation",
    code: code(
      "ReleaseInventory",
      `  await inventory.release(event.orderId); // safe to call twice
  return { released: true };`,
    ),
  },
  {
    name: "RefundPayment",
    description: "Compensation: refunds a charge for the order.",
    role: "compensation",
    code: code(
      "RefundPayment",
      `  await payments.refund(event.orderId, { idempotencyKey: \`refund-\${event.orderId}\` });
  return { refunded: true };`,
    ),
  },
].map((fn) => ({
  ...fn,
  role: fn.role as LambdaFunction["role"],
  runtime: "Node.js 22.x",
  handler: "index.handler",
  memoryMb: 256,
  timeoutSeconds: 60,
  lastModified: "2025-01-15T09:00:00.000Z",
}));

export function createInitialSagaState(): SagaState {
  return { functions: FUNCTIONS, stateMachines: [], tables: [], queues: [], rules: [], executions: [], counter: 0 };
}

/* ---------------------------------------------------------------------- */
/* Lookups and ids                                                        */
/* ---------------------------------------------------------------------- */

export const findFunction = (state: SagaState, name: string) => state.functions.find((fn) => fn.name === name);
export const findStateMachine = (state: SagaState, name: string) =>
  state.stateMachines.find((machine) => machine.name === name);
export const findTable = (state: SagaState, name: string) => state.tables.find((table) => table.name === name);
export const findQueue = (state: SagaState, name: string) => state.queues.find((queue) => queue.name === name);
export const findRule = (state: SagaState, name: string) => state.rules.find((rule) => rule.name === name);
export const findExecution = (state: SagaState, name: string) =>
  state.executions.find((execution) => execution.name === name);
export const labMachine = (state: SagaState) => findStateMachine(state, LAB_STATE_MACHINE);

/** FNV-1a: a short, stable hex hash so ids look real without Math.random. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(16).padStart(8, "0");
}

export function fakeUuid(seed: string): string {
  const a = hash(seed);
  const b = hash(`${seed}:b`);
  const c = hash(`${seed}:c`);
  return `${a}-${b.slice(0, 4)}-4${b.slice(5, 8)}-a${c.slice(1, 4)}-${c.slice(4)}${hash(`${seed}:d`)}`;
}

/** The order ID the Start execution dialog suggests next. */
export const nextOrderId = (state: SagaState) => `order-${1001 + state.executions.length}`;

export function defaultExecutionInput(orderId: string): string {
  return JSON.stringify(
    { orderId, customerId: "cust-42", items: [{ sku: "TSHIRT-M", quantity: 2 }], amount: 49.98 },
    null,
    2,
  );
}

/* ---------------------------------------------------------------------- */
/* State machine definition (Amazon States Language)                      */
/* ---------------------------------------------------------------------- */

const lambdaTask = (name: string, extra: Record<string, unknown>) => ({
  Type: "Task",
  Resource: "arn:aws:states:::lambda:invoke",
  Parameters: { FunctionName: functionArn(name), "Payload.$": "$" },
  ResultPath: null,
  ...extra,
});

export const BLANK_TEMPLATE = JSON.stringify(
  {
    Comment: "A description of my state machine",
    StartAt: "Pass",
    States: { Pass: { Type: "Pass", End: true } },
  },
  null,
  2,
);

export const STARTER_TEMPLATE = JSON.stringify(
  {
    Comment: "Order fulfillment saga: reserve stock, take payment, then ship.",
    StartAt: "ReserveInventory",
    States: {
      ReserveInventory: lambdaTask("ReserveInventory", { Next: "ChargePayment" }),
      ChargePayment: lambdaTask("ChargePayment", { Next: "ShipOrder" }),
      ShipOrder: lambdaTask("ShipOrder", { End: true }),
    },
  },
  null,
  2,
);

const STATE_TYPES = ["Task", "Pass", "Choice", "Wait", "Succeed", "Fail", "Parallel", "Map"];

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function taskFunction(name: string, state: Json): { fn: string } | { error: string } {
  const resource = typeof state.Resource === "string" ? state.Resource : "";
  let target = "";
  if (resource === "arn:aws:states:::lambda:invoke") {
    const params = isObject(state.Parameters) ? state.Parameters : isObject(state.Arguments) ? state.Arguments : {};
    target = typeof params.FunctionName === "string" ? params.FunctionName : "";
    if (!target) {
      return { error: `State "${name}" uses lambda:invoke but has no Parameters.FunctionName.` };
    }
  } else if (resource.startsWith("arn:aws:lambda:")) {
    target = resource;
  } else {
    return {
      error: `State "${name}" has Resource "${resource || "(missing)"}". In this lab, Task states invoke Lambda functions with arn:aws:states:::lambda:invoke.`,
    };
  }
  const fn = target.split(":function:").pop()!.split(":")[0];
  return { fn };
}

export type DefinitionResult = { ok: true; steps: string[]; pretty: string } | { ok: false; error: string };

/**
 * Validates an ASL document: JSON, StartAt, States, transitions and Task
 * resources, then walks the main path and returns the Lambda functions the
 * Task states invoke, in order.
 */
export function parseDefinition(text: string, functions: LambdaFunction[] = FUNCTIONS): DefinitionResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      error: `The definition isn't valid JSON (${(error as Error).message}). Check for a missing comma, quote or brace.`,
    };
  }
  if (!isObject(doc)) {
    return { ok: false, error: "The definition must be a JSON object with StartAt and States." };
  }
  if (typeof doc.StartAt !== "string" || !doc.StartAt) {
    return { ok: false, error: "Add a StartAt field that names the first state to run." };
  }
  if (!isObject(doc.States) || Object.keys(doc.States).length === 0) {
    return { ok: false, error: "Add a States object with at least one state." };
  }
  const states = doc.States;
  if (!(doc.StartAt in states)) {
    return { ok: false, error: `StartAt points to "${doc.StartAt}", but there's no state with that name in States.` };
  }
  const known = new Set(functions.map((fn) => fn.name));
  const edges: Record<string, string[]> = {};
  for (const [name, raw] of Object.entries(states)) {
    if (!isObject(raw)) {
      return { ok: false, error: `State "${name}" must be a JSON object.` };
    }
    const type = raw.Type;
    if (typeof type !== "string" || !STATE_TYPES.includes(type)) {
      return { ok: false, error: `State "${name}" has an unknown Type "${String(type ?? "")}".` };
    }
    if (type === "Choice" || type === "Parallel" || type === "Map") {
      return {
        ok: false,
        error: `State "${name}" is a ${type} state. This lab's saga is a straight line of Task states, so use Task, Pass, Succeed or Fail.`,
      };
    }
    edges[name] = [];
    if (type !== "Succeed" && type !== "Fail") {
      const hasNext = typeof raw.Next === "string";
      if (hasNext && raw.End === true) {
        return { ok: false, error: `State "${name}" has both Next and End. Use Next to move on, or "End": true to finish.` };
      }
      if (!hasNext && raw.End !== true) {
        return { ok: false, error: `State "${name}" needs a Next state or "End": true.` };
      }
      if (hasNext) {
        if (!((raw.Next as string) in states)) {
          return { ok: false, error: `State "${name}" moves to "${raw.Next as string}", which doesn't exist in States.` };
        }
        edges[name].push(raw.Next as string);
      }
    }
    if (Array.isArray(raw.Catch)) {
      for (const catcher of raw.Catch) {
        const next = isObject(catcher) ? catcher.Next : undefined;
        if (typeof next !== "string" || !(next in states)) {
          return { ok: false, error: `A Catch in state "${name}" moves to "${String(next ?? "")}", which doesn't exist in States.` };
        }
        edges[name].push(next);
      }
    }
    if (type === "Task") {
      const target = taskFunction(name, raw);
      if ("error" in target) {
        return { ok: false, error: target.error };
      }
      if (!known.has(target.fn)) {
        return {
          ok: false,
          error: `State "${name}" invokes ${target.fn}, but there's no Lambda function with that name. The functions are ${[...known].join(", ")}.`,
        };
      }
    }
  }
  // Every state must be reachable from StartAt.
  const reachable = new Set<string>();
  const queue = [doc.StartAt];
  while (queue.length > 0) {
    const name = queue.shift()!;
    if (reachable.has(name)) continue;
    reachable.add(name);
    queue.push(...edges[name]);
  }
  const orphan = Object.keys(states).find((name) => !reachable.has(name));
  if (orphan) {
    return { ok: false, error: `State "${orphan}" can't be reached from StartAt. Remove it or connect it with Next.` };
  }
  // Walk the main path (Next only).
  const steps: string[] = [];
  const seen = new Set<string>();
  let current: string | undefined = doc.StartAt;
  while (current) {
    if (seen.has(current)) {
      return { ok: false, error: `The workflow loops back to "${current}". The order saga must reach an end.` };
    }
    seen.add(current);
    const raw = states[current] as Json;
    if (raw.Type === "Task") {
      const target = taskFunction(current, raw);
      if ("fn" in target) steps.push(target.fn);
    }
    current = typeof raw.Next === "string" ? raw.Next : undefined;
  }
  const sagaSteps = steps;
  if (!sagaSteps.some((step) => (SAGA_STEPS as readonly string[]).includes(step))) {
    return {
      ok: false,
      error:
        "The workflow needs Task states that invoke ReserveInventory, ChargePayment and ShipOrder. Choose the Order saga starter template, or add the three Task states.",
    };
  }
  if (sagaSteps.join(",") !== SAGA_STEPS.join(",")) {
    return {
      ok: false,
      error: `The Task states run in this order: ${sagaSteps.join(" → ")}. Run ReserveInventory, then ChargePayment, then ShipOrder, so you never charge for stock you couldn't reserve or ship an order that wasn't paid.`,
    };
  }
  return { ok: true, steps: sagaSteps, pretty: JSON.stringify(doc, null, 2) };
}

/** The ASL the console shows after idempotency and error handling are applied. */
export function buildSagaDefinition(machine: Pick<StateMachine, "idempotency" | "errorHandling">): string {
  const { idempotency, errorHandling: eh } = machine;
  const retry = eh
    ? [
        {
          ErrorEquals: eh.retryErrors,
          IntervalSeconds: eh.intervalSeconds,
          MaxAttempts: eh.maxAttempts,
          BackoffRate: eh.backoffRate,
          JitterStrategy: eh.jitter,
        },
      ]
    : undefined;
  const guarded = (extra: Json) => ({
    ...(eh ? { TimeoutSeconds: eh.timeoutSeconds, Retry: retry } : {}),
    ...extra,
  });
  const states: Json = {};
  if (idempotency) {
    states.RecordOrder = {
      Type: "Task",
      Comment: "Idempotency guard: the first start writes the key, a duplicate fails the condition.",
      Resource: "arn:aws:states:::dynamodb:putItem",
      Parameters: {
        TableName: idempotency.table,
        Item: { [idempotency.keyAttribute]: { "S.$": `$.${idempotency.keyAttribute}` } },
        ConditionExpression: idempotency.condition,
      },
      ResultPath: null,
      Catch: [{ ErrorEquals: ["DynamoDB.ConditionalCheckFailedException"], Next: "AlreadyProcessed" }],
      Next: "ReserveInventory",
    };
    states.AlreadyProcessed = { Type: "Succeed", Comment: "Duplicate start: the order was already handled." };
  }
  states.ReserveInventory = lambdaTask("ReserveInventory", guarded({ Next: "ChargePayment" }));
  states.ChargePayment = lambdaTask(
    "ChargePayment",
    guarded({
      ...(eh ? { Catch: [{ ErrorEquals: ["States.ALL"], ResultPath: "$.error", Next: "ReleaseInventory" }] } : {}),
      Next: "ShipOrder",
    }),
  );
  states.ShipOrder = lambdaTask(
    "ShipOrder",
    guarded({
      ...(eh ? { Catch: [{ ErrorEquals: ["States.ALL"], ResultPath: "$.error", Next: "RefundPayment" }] } : {}),
      End: true,
    }),
  );
  if (eh) {
    states.ReleaseInventory = lambdaTask("ReleaseInventory", { Retry: retry, Next: "OrderFailed" });
    states.RefundPayment = lambdaTask("RefundPayment", { Retry: retry, Next: "ReleaseInventoryAfterRefund" });
    states.ReleaseInventoryAfterRefund = lambdaTask("ReleaseInventory", { Retry: retry, Next: "SendToDLQ" });
    states.SendToDLQ = {
      Type: "Task",
      Resource: "arn:aws:states:::sqs:sendMessage",
      Parameters: { QueueUrl: queueUrl(eh.dlq), "MessageBody.$": "$" },
      ResultPath: null,
      Next: "OrderFailed",
    };
    states.OrderFailed = { Type: "Fail", Error: "OrderFailed", Cause: "The order saga compensated and stopped." };
  }
  return JSON.stringify(
    {
      Comment: "Order fulfillment saga: reserve stock, take payment, then ship.",
      StartAt: idempotency ? "RecordOrder" : "ReserveInventory",
      States: states,
    },
    null,
    2,
  );
}

/* ---------------------------------------------------------------------- */
/* Step Functions: create state machine                                   */
/* ---------------------------------------------------------------------- */

export interface CreateStateMachineInput {
  name: string;
  type: StateMachineType;
  definition: string;
}

export function createStateMachine(state: SagaState, input: CreateStateMachineInput, now: string): SimResult {
  const name = input.name.trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(name)) {
    return fail("State machine names can use 1 to 80 letters, numbers, hyphens and underscores.");
  }
  if (findStateMachine(state, name)) {
    return fail(`StateMachineAlreadyExists: a state machine named ${name} already exists.`);
  }
  if (name !== LAB_STATE_MACHINE) {
    return fail(`Name the state machine ${LAB_STATE_MACHINE} so the event rule and the lab checks can find it.`);
  }
  if (input.type === "EXPRESS") {
    return fail(
      "Choose Standard. Express workflows run for at most 5 minutes with at-least-once execution, and they don't keep a step-by-step execution history. A saga that takes payment needs exactly-once steps and a history you can audit.",
    );
  }
  const parsed = parseDefinition(input.definition, state.functions);
  if (!parsed.ok) {
    return fail(parsed.error);
  }
  const machine: StateMachine = {
    name,
    arn: stateMachineArn(name),
    type: input.type,
    roleName: EXECUTION_ROLE,
    steps: parsed.steps,
    definition: parsed.pretty,
    idempotency: null,
    errorHandling: null,
    createdAt: now,
    updatedAt: now,
  };
  return ok({ ...state, stateMachines: [...state.stateMachines, machine] });
}

/* ---------------------------------------------------------------------- */
/* DynamoDB                                                               */
/* ---------------------------------------------------------------------- */

export interface CreateTableInput {
  name: string;
  partitionKey: string;
  keyType: KeyType;
}

export function createTable(state: SagaState, input: CreateTableInput, now: string): SimResult {
  const name = input.name.trim();
  const key = input.partitionKey.trim();
  if (!/^[A-Za-z0-9_.-]{3,255}$/.test(name)) {
    return fail("Table names must be 3 to 255 characters: letters, numbers, underscores, hyphens and periods.");
  }
  if (findTable(state, name)) {
    return fail(`ResourceInUseException: table ${name} already exists.`);
  }
  if (!key) {
    return fail("Enter a partition key. The idempotency table uses the order ID as its key.");
  }
  if (key.length > 255) {
    return fail("The partition key name can be at most 255 characters.");
  }
  const table: Table = { name, partitionKey: key, keyType: input.keyType, status: "ACTIVE", createdAt: now, items: [] };
  return ok({ ...state, tables: [...state.tables, table] });
}

export const labTableReady = (state: SagaState) => {
  const table = findTable(state, LAB_TABLE);
  return Boolean(table && table.partitionKey === LAB_KEY && table.keyType === "S");
};

/* ---------------------------------------------------------------------- */
/* Step Functions: idempotency                                            */
/* ---------------------------------------------------------------------- */

const normalize = (text: string) => text.replace(/\s+/g, "");

export function applyIdempotency(
  state: SagaState,
  machineName: string,
  input: IdempotencyConfig,
  now: string,
): SimResult {
  const machine = findStateMachine(state, machineName);
  if (!machine) {
    return fail("Create the order-fulfillment state machine first.");
  }
  const tableName = input.table.trim();
  if (!tableName) {
    return fail(`Choose the idempotency table. Create ${LAB_TABLE} in DynamoDB first if it isn't in the list.`);
  }
  const table = findTable(state, tableName);
  if (!table) {
    return fail(`There's no DynamoDB table named ${tableName}. Create ${LAB_TABLE} with partition key ${LAB_KEY} (String).`);
  }
  const key = input.keyAttribute.trim();
  if (key !== table.partitionKey) {
    return fail(
      `The key attribute must be the table's partition key. ${table.name} uses ${table.partitionKey}, so a PutItem with ${key || "no key"} would be rejected.`,
    );
  }
  if (table.partitionKey !== LAB_KEY) {
    return fail(`${table.name} is keyed on ${table.partitionKey}. Use a table whose partition key is ${LAB_KEY}, so each order has one record.`);
  }
  if (table.keyType !== "S") {
    return fail(
      `${table.name}'s partition key ${LAB_KEY} is a ${table.keyType === "N" ? "Number" : "Binary"}, but order IDs like order-1001 are strings. Create the table with ${LAB_KEY} as String.`,
    );
  }
  const condition = normalize(input.condition);
  if (!condition) {
    return fail(
      "Add a condition expression. Without one, PutItem overwrites the record every time, so a duplicate start would run the whole saga again.",
    );
  }
  if (condition === normalize(`attribute_exists(${LAB_KEY})`)) {
    return fail(
      "attribute_exists(orderId) only writes when the record is already there, so the first start would fail and duplicates would pass. Use attribute_not_exists(orderId).",
    );
  }
  if (condition !== normalize(LAB_CONDITION)) {
    return fail(`Use ${LAB_CONDITION}: the write succeeds only for an order ID that hasn't been seen before.`);
  }
  const config: IdempotencyConfig = { table: table.name, keyAttribute: key, condition: LAB_CONDITION };
  const next: StateMachine = { ...machine, idempotency: config, updatedAt: now };
  next.definition = buildSagaDefinition(next);
  return ok({ ...state, stateMachines: state.stateMachines.map((entry) => (entry.name === machine.name ? next : entry)) });
}

/* ---------------------------------------------------------------------- */
/* Step Functions: error handling                                         */
/* ---------------------------------------------------------------------- */

export interface ErrorHandlingInput {
  retryErrors: string[];
  intervalSeconds: string;
  maxAttempts: string;
  backoffRate: string;
  jitter: "FULL" | "NONE";
  timeoutSeconds: string;
  chargeCatch: string[];
  shipCatch: string[];
  dlq: string;
}

export const DEFAULT_ERROR_HANDLING: ErrorHandlingInput = {
  retryErrors: ["Lambda.ServiceException", "Lambda.TooManyRequestsException"],
  intervalSeconds: "1",
  maxAttempts: "3",
  backoffRate: "2",
  jitter: "NONE",
  timeoutSeconds: "",
  chargeCatch: [],
  shipCatch: [],
  dlq: "",
};

const wholeNumber = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN);

export function configureErrorHandling(
  state: SagaState,
  machineName: string,
  input: ErrorHandlingInput,
  now: string,
): SimResult {
  const machine = findStateMachine(state, machineName);
  if (!machine) {
    return fail("Create the order-fulfillment state machine first.");
  }
  if (input.retryErrors.includes("States.ALL")) {
    return fail(
      "Don't retry States.ALL. It would also retry PaymentDeclined and InventoryUnavailable, which fail the same way every time. Retry only transient errors.",
    );
  }
  if (input.retryErrors.includes("PaymentDeclined")) {
    return fail("PaymentDeclined is a business answer, not a glitch: retrying it charges the card again for nothing. Let the Catch compensate instead.");
  }
  if (!input.retryErrors.includes("States.Timeout")) {
    return fail("Add States.Timeout to the retried errors, so a slow shipping call gets another try before the saga compensates.");
  }
  if (!TRANSIENT_ERRORS.every((error) => input.retryErrors.includes(error))) {
    return fail("Retry the transient Lambda errors too: Lambda.ServiceException and Lambda.TooManyRequestsException.");
  }
  const interval = wholeNumber(input.intervalSeconds);
  if (!Number.isFinite(interval) || interval < 1) {
    return fail("IntervalSeconds must be a whole number of at least 1.");
  }
  if (interval !== LAB_RETRY.intervalSeconds) {
    return fail("Use an interval of 1 second. The first retry should be quick, and the backoff rate grows the wait after that.");
  }
  const attempts = wholeNumber(input.maxAttempts);
  if (!Number.isFinite(attempts)) {
    return fail("MaxAttempts must be a whole number.");
  }
  if (attempts === 0) {
    return fail("MaxAttempts 0 turns retries off. Use 3.");
  }
  if (attempts !== LAB_RETRY.maxAttempts) {
    return fail(
      `Use 3 retries. ${attempts > 3 ? "More retries keep the customer waiting and the payment held while shipping is down." : "Fewer retries give up on a brief outage too soon."}`,
    );
  }
  const backoff = Number(input.backoffRate.trim());
  if (!input.backoffRate.trim() || !Number.isFinite(backoff) || backoff < 1) {
    return fail("BackoffRate must be a number of at least 1.0.");
  }
  if (backoff !== LAB_RETRY.backoffRate) {
    return fail("Use a backoff rate of 2, so the waits grow 1 s, 2 s, 4 s and give a struggling service room to recover.");
  }
  if (input.jitter !== "FULL") {
    return fail(
      "Choose FULL jitter. Without it, every failed execution retries at the same moment, and a recovering shipping service gets a burst of retries.",
    );
  }
  if (!input.timeoutSeconds.trim()) {
    return fail("Set TimeoutSeconds. Without it, a Task waits as long as the Lambda function runs, so a hung shipping call holds the saga open.");
  }
  const timeout = wholeNumber(input.timeoutSeconds);
  if (!Number.isFinite(timeout) || timeout < 1) {
    return fail("TimeoutSeconds must be a whole number of at least 1.");
  }
  if (timeout !== LAB_TIMEOUT) {
    return fail("Use 30 seconds. It's far longer than a normal 2 second step, and it fails a hung call well before the 15 minute Lambda limit.");
  }
  const charge = input.chargeCatch.filter(Boolean);
  if (charge.length === 0) {
    return fail("Add a Catch to ChargePayment. When payment fails, the stock it reserved must be released.");
  }
  if (charge.includes("RefundPayment")) {
    return fail("ChargePayment failed, so no payment was taken and there's nothing to refund. Release the reserved inventory instead.");
  }
  if (charge.join(",") !== CHARGE_COMPENSATION.join(",")) {
    return fail("ChargePayment's Catch should run ReleaseInventory only.");
  }
  const ship = input.shipCatch.filter(Boolean);
  if (ship.length === 0) {
    return fail("Add a Catch to ShipOrder. When shipping fails, the saga must undo the payment and the reservation.");
  }
  if (ship.join(",") === [...SHIP_COMPENSATION].reverse().join(",")) {
    return fail(
      "Compensate in reverse order of the work: refund the payment (the latest completed step) first, then release the inventory.",
    );
  }
  if (ship.join(",") !== SHIP_COMPENSATION.join(",")) {
    return fail("ShipOrder runs after both inventory and payment, so its Catch must undo both: RefundPayment, then ReleaseInventory.");
  }
  const dlqName = input.dlq.trim();
  if (!dlqName) {
    return fail(`Choose a dead-letter queue. Create the ${DLQ_QUEUE} queue in SQS first if it isn't in the list.`);
  }
  if (!findQueue(state, dlqName)) {
    return fail(`There's no SQS queue named ${dlqName}. Create ${DLQ_QUEUE} in SQS first.`);
  }
  if (dlqName === EVENTS_QUEUE) {
    return fail(`${EVENTS_QUEUE} carries completion events for consumers. Send failed orders to ${DLQ_QUEUE} so they don't mix with normal events.`);
  }
  if (dlqName !== DLQ_QUEUE) {
    return fail(`Use the ${DLQ_QUEUE} queue as the dead-letter queue for orders the saga couldn't finish.`);
  }
  const config: ErrorHandling = {
    retryErrors: TRANSIENT_ERRORS,
    intervalSeconds: interval,
    maxAttempts: attempts,
    backoffRate: backoff,
    jitter: "FULL",
    timeoutSeconds: timeout,
    chargeCatch: charge,
    shipCatch: ship,
    dlq: dlqName,
  };
  const next: StateMachine = { ...machine, errorHandling: config, updatedAt: now };
  next.definition = buildSagaDefinition(next);
  return ok({ ...state, stateMachines: state.stateMachines.map((entry) => (entry.name === machine.name ? next : entry)) });
}

export function errorHandlingReady(machine: StateMachine | undefined): boolean {
  const eh = machine?.errorHandling;
  return Boolean(
    eh &&
      eh.intervalSeconds === LAB_RETRY.intervalSeconds &&
      eh.maxAttempts === LAB_RETRY.maxAttempts &&
      eh.backoffRate === LAB_RETRY.backoffRate &&
      eh.jitter === LAB_RETRY.jitter &&
      eh.timeoutSeconds === LAB_TIMEOUT &&
      eh.chargeCatch.join(",") === CHARGE_COMPENSATION.join(",") &&
      eh.shipCatch.join(",") === SHIP_COMPENSATION.join(",") &&
      eh.dlq === DLQ_QUEUE,
  );
}

/* ---------------------------------------------------------------------- */
/* SQS                                                                    */
/* ---------------------------------------------------------------------- */

export interface CreateQueueInput {
  name: string;
  type: QueueType;
}

export function createQueue(state: SagaState, input: CreateQueueInput, now: string): SimResult {
  const name = input.name.trim();
  if (input.type === "FIFO" && !name.endsWith(".fifo")) {
    return fail("A FIFO queue name must end in .fifo.");
  }
  if (!/^[A-Za-z0-9_-]{1,80}(\.fifo)?$/.test(name)) {
    return fail("Queue names can use up to 80 letters, numbers, hyphens and underscores.");
  }
  if (findQueue(state, name)) {
    return fail(`A queue named ${name} already exists.`);
  }
  if (input.type === "FIFO") {
    return fail("Use a Standard queue. This saga's DLQ step and the EventBridge target send without a message group ID, which FIFO queues require.");
  }
  const queue: Queue = { name, type: input.type, url: queueUrl(name), arn: queueArn(name), createdAt: now, messages: [] };
  return ok({ ...state, queues: [...state.queues, queue] });
}

export function purgeQueue(state: SagaState, name: string): SimResult {
  if (!findQueue(state, name)) {
    return fail(`There's no queue named ${name}.`);
  }
  return ok({ ...state, queues: state.queues.map((queue) => (queue.name === name ? { ...queue, messages: [] } : queue)) });
}

/* ---------------------------------------------------------------------- */
/* EventBridge                                                            */
/* ---------------------------------------------------------------------- */

export interface CreateRuleInput {
  name: string;
  description: string;
  source: string;
  detailType: string;
  /** "" means any state machine. */
  stateMachineArn: string;
  statuses: string[];
  targetQueue: string;
}

export function eventPattern(input: Pick<CreateRuleInput, "source" | "detailType" | "stateMachineArn" | "statuses">) {
  const detail: Json = {};
  if (input.statuses.length > 0) detail.status = input.statuses;
  if (input.stateMachineArn) detail.stateMachineArn = [input.stateMachineArn];
  return {
    source: [input.source],
    "detail-type": [input.detailType],
    ...(Object.keys(detail).length > 0 ? { detail } : {}),
  };
}

export function createRule(state: SagaState, input: CreateRuleInput, now: string): SimResult {
  const name = input.name.trim();
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(name)) {
    return fail("Rule names can use up to 64 letters, numbers, periods, hyphens and underscores.");
  }
  if (findRule(state, name)) {
    return fail(`A rule named ${name} already exists on the default event bus.`);
  }
  if (input.source !== EVENT_SOURCE) {
    return fail("Execution status changes come from Step Functions. Choose AWS service Step Functions (source aws.states).");
  }
  if (input.detailType !== EVENT_DETAIL_TYPE) {
    return fail(`Choose the event type "${EVENT_DETAIL_TYPE}". It fires when an execution starts, succeeds or fails.`);
  }
  const statuses = [...input.statuses].sort();
  if (statuses.includes("RUNNING")) {
    return fail("Leave RUNNING out. It fires when every execution starts, so consumers would get an event before the order has an outcome.");
  }
  if (!statuses.includes("SUCCEEDED") || !statuses.includes("FAILED")) {
    return fail("Select both SUCCEEDED and FAILED, so consumers hear about completed orders and failed ones.");
  }
  if (statuses.length !== 2) {
    return fail("Select only SUCCEEDED and FAILED. The saga ends every failure in a Fail state, so failed orders arrive as FAILED.");
  }
  if (!input.stateMachineArn) {
    return fail("Choose the order-fulfillment state machine ARN. Without it, every state machine in the account would publish to order-events.");
  }
  if (!state.stateMachines.some((machine) => machine.arn === input.stateMachineArn)) {
    return fail("That state machine ARN doesn't exist in this account and Region.");
  }
  const target = input.targetQueue.trim();
  if (!target) {
    return fail(`Choose a target queue. Create ${EVENTS_QUEUE} in SQS first if it isn't in the list.`);
  }
  if (!findQueue(state, target)) {
    return fail(`There's no SQS queue named ${target}.`);
  }
  if (target === DLQ_QUEUE) {
    return fail(`${DLQ_QUEUE} is the dead-letter queue for orders that need attention. Send status events to ${EVENTS_QUEUE}.`);
  }
  if (target !== EVENTS_QUEUE) {
    return fail(`Send the order events to the ${EVENTS_QUEUE} queue.`);
  }
  const rule: EventRule = {
    name,
    arn: ruleArn(name),
    description: input.description.trim(),
    bus: "default",
    source: input.source,
    detailType: input.detailType,
    stateMachineArns: [input.stateMachineArn],
    statuses,
    targetQueue: target,
    state: "ENABLED",
    createdAt: now,
  };
  return ok({ ...state, rules: [...state.rules, rule] });
}

const ruleReady = (state: SagaState, machine: StateMachine | undefined) =>
  Boolean(
    machine &&
      state.rules.some(
        (rule) =>
          rule.state === "ENABLED" &&
          rule.source === EVENT_SOURCE &&
          rule.detailType === EVENT_DETAIL_TYPE &&
          rule.stateMachineArns.includes(machine.arn) &&
          rule.statuses.join(",") === "FAILED,SUCCEEDED" &&
          rule.targetQueue === EVENTS_QUEUE,
      ),
  );

/* ---------------------------------------------------------------------- */
/* Executions                                                             */
/* ---------------------------------------------------------------------- */

export interface StartExecutionInput {
  stateMachine: string;
  name: string;
  input: string;
  scenario: Scenario;
}

interface RunResult {
  status: "SUCCEEDED" | "FAILED";
  error: string | null;
  cause: string | null;
  path: PathStep[];
  ledger: LedgerEntry[];
  duplicateSkipped: boolean;
  durationSeconds: number;
  dlqMessage: boolean;
}

const backoffWaits = (eh: ErrorHandling) =>
  Array.from({ length: eh.maxAttempts }, (_, index) => eh.intervalSeconds * eh.backoffRate ** index);

/** Runs one execution of the saga against the machine's configuration. */
function runSaga(
  machine: StateMachine,
  scenario: Scenario,
  orderId: string,
  recorded: boolean,
): RunResult {
  const path: PathStep[] = [];
  const ledger: LedgerEntry[] = [];
  const eh = machine.errorHandling;
  let seconds = 0;
  const done = (
    status: "SUCCEEDED" | "FAILED",
    error: string | null = null,
    cause: string | null = null,
    extra: Partial<RunResult> = {},
  ): RunResult => ({
    status,
    error,
    cause,
    path,
    ledger,
    duplicateSkipped: false,
    durationSeconds: seconds,
    dlqMessage: false,
    ...extra,
  });
  const compensate = (steps: string[]) => {
    steps.forEach((step, index) => {
      seconds += 1;
      const stateName = step === "ReleaseInventory" && index > 0 ? "ReleaseInventoryAfterRefund" : step;
      path.push({
        state: stateName,
        kind: "compensation",
        status: "Succeeded",
        detail: step === "RefundPayment" ? "Refunded the charge for the order." : "Released the stock reservation.",
      });
      ledger.push(
        step === "RefundPayment"
          ? { service: "Payment", action: "Refund payment", effect: "undo", detail: `Refunded $49.98 for ${orderId}` }
          : { service: "Inventory", action: "Release inventory", effect: "undo", detail: `Released 2 × TSHIRT-M for ${orderId}` },
      );
    });
  };
  const orderFailed: PathStep = { state: "OrderFailed", kind: "end", status: "Failed", detail: "Fail state: OrderFailed." };

  if (machine.idempotency) {
    seconds += 1;
    if (recorded) {
      path.push({
        state: "RecordOrder",
        kind: "guard",
        status: "Caught",
        detail: `PutItem failed its condition ${machine.idempotency.condition}: DynamoDB.ConditionalCheckFailedException.`,
      });
      path.push({ state: "AlreadyProcessed", kind: "end", status: "Succeeded", detail: "Duplicate start: nothing was reserved or charged." });
      return done("SUCCEEDED", null, null, { duplicateSkipped: true });
    }
    path.push({
      state: "RecordOrder",
      kind: "guard",
      status: "Succeeded",
      detail: `PutItem ${machine.idempotency.table} ${machine.idempotency.keyAttribute}=${orderId} with ${machine.idempotency.condition}.`,
    });
    ledger.push({ service: "DynamoDB", action: "Record idempotency key", effect: "record", detail: `${machine.idempotency.table}: ${orderId}` });
  }

  // ReserveInventory
  seconds += 1;
  if (scenario === "out-of-stock") {
    path.push({ state: "ReserveInventory", kind: "task", status: "Failed", detail: "InventoryUnavailable: not enough TSHIRT-M in stock." });
    return done("FAILED", "InventoryUnavailable", "Not enough stock to reserve the order.");
  }
  path.push({ state: "ReserveInventory", kind: "task", status: "Succeeded", detail: "Reserved 2 × TSHIRT-M." });
  ledger.push({ service: "Inventory", action: "Reserve inventory", effect: "do", detail: `Reserved 2 × TSHIRT-M for ${orderId}` });

  // ChargePayment
  seconds += 1;
  if (scenario === "payment-declined") {
    if (eh) {
      path.push({ state: "ChargePayment", kind: "task", status: "Caught", detail: "PaymentDeclined: card declined. Not retried, caught by Catch." });
      compensate(eh.chargeCatch);
      path.push(orderFailed);
      return done("FAILED", "OrderFailed", "PaymentDeclined: the card was declined, and the reservation was released.");
    }
    path.push({ state: "ChargePayment", kind: "task", status: "Failed", detail: "PaymentDeclined: card declined. No Catch, so the execution stopped." });
    return done("FAILED", "PaymentDeclined", "The card was declined.");
  }
  path.push({ state: "ChargePayment", kind: "task", status: "Succeeded", detail: "Charged $49.98." });
  ledger.push({ service: "Payment", action: "Charge payment", effect: "do", detail: `Charged $49.98 for ${orderId}` });

  // ShipOrder
  if (scenario === "shipping-timeout") {
    if (eh) {
      const waits = backoffWaits(eh);
      for (let attempt = 0; attempt <= eh.maxAttempts; attempt += 1) {
        seconds += eh.timeoutSeconds;
        if (attempt < eh.maxAttempts) {
          seconds += waits[attempt];
          path.push({
            state: "ShipOrder",
            kind: "task",
            status: "Retrying",
            detail: `Attempt ${attempt + 1}: States.Timeout after ${eh.timeoutSeconds} s. Retry ${attempt + 1} of ${eh.maxAttempts} after up to ${waits[attempt]} s (${eh.jitter} jitter).`,
          });
        } else {
          path.push({
            state: "ShipOrder",
            kind: "task",
            status: "Caught",
            detail: `Attempt ${attempt + 1}: States.Timeout after ${eh.timeoutSeconds} s. Retries exhausted, caught by Catch.`,
          });
        }
      }
      compensate(eh.shipCatch);
      seconds += 1;
      path.push({ state: "SendToDLQ", kind: "notify", status: "Succeeded", detail: `SendMessage to ${eh.dlq} for follow-up.` });
      ledger.push({ service: "SQS", action: "Send to DLQ", effect: "message", detail: `${eh.dlq}: ${orderId} (States.Timeout)` });
      path.push(orderFailed);
      return done("FAILED", "OrderFailed", "States.Timeout: ShipOrder timed out on every attempt. Payment refunded and stock released.", {
        dlqMessage: true,
      });
    }
    seconds += 900;
    path.push({
      state: "ShipOrder",
      kind: "task",
      status: "Failed",
      detail: "No TimeoutSeconds: the task waited until the function hit its own limit. No Retry or Catch, so the execution stopped.",
    });
    return done("FAILED", "Lambda.Unknown", "ShipOrder never answered. Payment is still charged and stock still reserved.");
  }
  seconds += 2;
  path.push({ state: "ShipOrder", kind: "task", status: "Succeeded", detail: "Booked shipment, tracking 1Z999AA10123456784." });
  ledger.push({ service: "Shipping", action: "Ship order", effect: "do", detail: `Shipment booked for ${orderId}` });
  path.push({ state: "End", kind: "end", status: "Succeeded", detail: "Execution succeeded." });
  return done("SUCCEEDED");
}

/** How many times an order was charged, across every execution. */
export const chargesFor = (state: Pick<SagaState, "executions">, orderId: string) =>
  state.executions
    .filter((execution) => execution.orderId === orderId)
    .flatMap((execution) => execution.ledger)
    .filter((entry) => entry.action === "Charge payment").length;

const has = (execution: Execution, action: string) => execution.ledger.some((entry) => entry.action === action);

/** Compares what happened with what the scenario should prove. */
export function checkScenario(execution: Execution, executions: Execution[]): ScenarioCheck {
  const charges = chargesFor({ executions }, execution.orderId);
  switch (execution.scenario) {
    case "happy":
      return execution.status === "SUCCEEDED" && charges === 1 && has(execution, "Ship order")
        ? { matched: true, summary: "Reserved, charged once and shipped." }
        : { matched: false, summary: "The order didn't finish with one charge and a shipment." };
    case "out-of-stock":
      return execution.status === "FAILED" && charges === 0 && !has(execution, "Reserve inventory")
        ? { matched: true, summary: "Failed at ReserveInventory. No payment was charged." }
        : { matched: false, summary: "The order should fail at ReserveInventory without a charge." };
    case "payment-declined":
      if (execution.status === "FAILED" && has(execution, "Reserve inventory") && has(execution, "Release inventory") && charges === 0) {
        return { matched: true, summary: "Payment declined. ReleaseInventory put the stock back." };
      }
      return { matched: false, summary: "Stock is still reserved: ChargePayment needs a Catch that runs ReleaseInventory." };
    case "shipping-timeout": {
      const actions = execution.ledger.map((entry) => entry.action);
      const refund = actions.indexOf("Refund payment");
      const release = actions.indexOf("Release inventory");
      const retries = execution.path.filter((step) => step.status === "Retrying").length;
      if (execution.status === "FAILED" && refund >= 0 && release > refund && actions.includes("Send to DLQ") && retries > 0) {
        return { matched: true, summary: `ShipOrder retried ${retries} times, then RefundPayment, ReleaseInventory and a DLQ message.` };
      }
      return {
        matched: false,
        summary: "The timeout left the payment charged and stock reserved: add TimeoutSeconds, Retry, the ShipOrder Catch and the DLQ.",
      };
    }
    case "duplicate-order":
      return execution.duplicateSkipped && charges === 1
        ? { matched: true, summary: "The second start hit the idempotency guard. The order was charged once." }
        : { matched: false, summary: `The order was charged ${charges} times. Apply the idempotency guard so a duplicate start is skipped.` };
  }
}

function statusEvent(machine: StateMachine, execution: Execution, now: string) {
  return JSON.stringify(
    {
      version: "0",
      id: fakeUuid(`event:${execution.arn}`),
      "detail-type": EVENT_DETAIL_TYPE,
      source: EVENT_SOURCE,
      account: ACCOUNT_ID,
      time: now,
      region: REGION,
      resources: [execution.arn],
      detail: {
        executionArn: execution.arn,
        stateMachineArn: machine.arn,
        name: execution.name,
        status: execution.status,
        startDate: Date.parse(execution.startedAt) || 0,
        stopDate: (Date.parse(execution.startedAt) || 0) + execution.durationSeconds * 1000,
        input: execution.input,
        error: execution.error,
        cause: execution.cause,
      },
    },
    null,
    2,
  );
}

export function startExecution(state: SagaState, input: StartExecutionInput, now: string): SimResult {
  const machine = findStateMachine(state, input.stateMachine);
  if (!machine) {
    return fail("Create the order-fulfillment state machine first, then start an execution.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.input);
  } catch (error) {
    return fail(`The input isn't valid JSON (${(error as Error).message}).`);
  }
  if (!isObject(parsed) || typeof parsed.orderId !== "string" || !parsed.orderId.trim()) {
    return fail('The input needs an orderId string, like {"orderId": "order-1001"}. The saga and the idempotency key both use it.');
  }
  const orderId = parsed.orderId.trim();
  const requested = input.name.trim();
  if (requested && !/^[A-Za-z0-9_-]{1,80}$/.test(requested)) {
    return fail("Execution names can use up to 80 letters, numbers, hyphens and underscores.");
  }
  if (requested && state.executions.some((execution) => execution.stateMachine === machine.name && execution.name === requested)) {
    return fail(`ExecutionAlreadyExists: an execution named ${requested} already exists. Standard workflows keep execution names unique for 90 days.`);
  }
  const runs = input.scenario === "duplicate-order" ? 2 : 1;
  const configured = Boolean(machine.idempotency && errorHandlingReady(machine) && ruleReady(state, machine));
  let draft: SagaState = { ...state, queues: state.queues.map((queue) => ({ ...queue })), tables: state.tables.map((table) => ({ ...table })) };
  for (let run = 0; run < runs; run += 1) {
    const counter = draft.counter + 1;
    const base = requested || fakeUuid(`${machine.name}:${counter}`);
    const name = run === 0 ? base : `${base}-duplicate`;
    const table = machine.idempotency ? findTable(draft, machine.idempotency.table) : undefined;
    const recorded = Boolean(table?.items.some((item) => item.orderId === orderId));
    const result = runSaga(machine, input.scenario, orderId, recorded);
    if (table && !recorded) {
      draft = {
        ...draft,
        tables: draft.tables.map((entry) =>
          entry.name === table.name ? { ...entry, items: [...entry.items, { orderId, executionName: name, recordedAt: now }] } : entry,
        ),
      };
    }
    const execution: Execution = {
      name,
      arn: executionArn(machine.name, name),
      stateMachine: machine.name,
      orderId,
      scenario: input.scenario,
      input: input.input,
      status: result.status,
      error: result.error,
      cause: result.cause,
      startedAt: now,
      durationSeconds: result.durationSeconds,
      path: result.path,
      ledger: result.ledger,
      duplicateSkipped: result.duplicateSkipped,
      configured,
      check: null,
      eventsPublished: 0,
    };
    if (result.dlqMessage && machine.errorHandling) {
      const dlq = machine.errorHandling.dlq;
      draft = {
        ...draft,
        queues: draft.queues.map((queue) =>
          queue.name === dlq
            ? {
                ...queue,
                messages: [
                  ...queue.messages,
                  {
                    id: fakeUuid(`dlq:${execution.arn}`),
                    sentAt: now,
                    sender: "Step Functions",
                    summary: `${orderId}: ShipOrder States.Timeout, compensated`,
                    body: JSON.stringify({ orderId, error: "States.Timeout", execution: execution.arn }, null, 2),
                  },
                ],
              }
            : queue,
        ),
      };
    }
    // EventBridge: execution status change events.
    const matching = draft.rules.filter(
      (rule) =>
        rule.state === "ENABLED" &&
        rule.source === EVENT_SOURCE &&
        rule.detailType === EVENT_DETAIL_TYPE &&
        rule.statuses.includes(execution.status) &&
        (rule.stateMachineArns.length === 0 || rule.stateMachineArns.includes(machine.arn)) &&
        findQueue(draft, rule.targetQueue),
    );
    for (const rule of matching) {
      const body = statusEvent(machine, execution, now);
      draft = {
        ...draft,
        queues: draft.queues.map((queue) =>
          queue.name === rule.targetQueue
            ? {
                ...queue,
                messages: [
                  ...queue.messages,
                  {
                    id: fakeUuid(`msg:${rule.name}:${execution.arn}`),
                    sentAt: now,
                    sender: "EventBridge",
                    summary: `${EVENT_DETAIL_TYPE}: ${execution.name} ${execution.status}`,
                    body,
                  },
                ],
              }
            : queue,
        ),
      };
      execution.ledger = [
        ...execution.ledger,
        { service: "EventBridge", action: "Publish status event", effect: "message", detail: `${rule.name} → ${rule.targetQueue}: ${execution.status}` },
      ];
      execution.eventsPublished += 1;
    }
    draft = { ...draft, counter, executions: [...draft.executions, execution] };
  }
  // Check the scenario on the last run (for a duplicate pair, the second start).
  const last = draft.executions[draft.executions.length - 1];
  const checked: Execution = { ...last, check: checkScenario(last, draft.executions) };
  draft = { ...draft, executions: [...draft.executions.slice(0, -1), checked] };
  return ok(draft);
}

export const lastExecution = (state: SagaState) => state.executions[state.executions.length - 1];

/** Whether each scenario has a matching run with the full saga configured. */
export function scenarioProgress(state: SagaState): Record<Scenario, Execution | null> {
  const result = {} as Record<Scenario, Execution | null>;
  for (const scenario of SCENARIOS) {
    result[scenario.value] =
      [...state.executions].reverse().find((execution) => execution.scenario === scenario.value && execution.configured && execution.check?.matched) ??
      null;
  }
  return result;
}

/* ---------------------------------------------------------------------- */
/* Tasks and project resources                                            */
/* ---------------------------------------------------------------------- */

const workflowReady = (machine: StateMachine | undefined) =>
  Boolean(machine && machine.type === "STANDARD" && machine.steps.join(",") === SAGA_STEPS.join(","));

const firstSuccess = (state: SagaState) =>
  state.executions.some(
    (execution) => execution.stateMachine === LAB_STATE_MACHINE && execution.status === "SUCCEEDED" && has(execution, "Ship order"),
  );

const idempotencyReady = (state: SagaState, machine: StateMachine | undefined) =>
  Boolean(
    machine?.idempotency &&
      machine.idempotency.table === LAB_TABLE &&
      machine.idempotency.keyAttribute === LAB_KEY &&
      machine.idempotency.condition === LAB_CONDITION &&
      labTableReady(state),
  );

const duplicateProven = (state: SagaState) =>
  state.executions.some((execution) => execution.duplicateSkipped && chargesFor(state, execution.orderId) === 1);

const eventsDelivered = (state: SagaState) => {
  const queue = findQueue(state, EVENTS_QUEUE);
  const bodies = queue?.messages.filter((message) => message.sender === "EventBridge").map((message) => message.summary) ?? [];
  return { succeeded: bodies.some((text) => text.endsWith("SUCCEEDED")), failed: bodies.some((text) => text.endsWith("FAILED")) };
};

export function sagaOrchestrationAwsTasks(state: SagaState): LabTask[] {
  const machine = labMachine(state);
  const workflowDone = workflowReady(machine) && firstSuccess(state);
  const idempotencyDone = idempotencyReady(state, machine) && duplicateProven(state);
  const failuresDone = errorHandlingReady(machine) && Boolean(findQueue(state, DLQ_QUEUE));
  const delivered = eventsDelivered(state);
  const eventsDone = Boolean(findQueue(state, EVENTS_QUEUE)) && ruleReady(state, machine) && delivered.succeeded && delivered.failed;
  const progress = scenarioProgress(state);
  const missing = SCENARIOS.filter((scenario) => !progress[scenario.value]);
  return [
    {
      id: "create-workflow",
      title: "Build the order workflow",
      detail:
        "In Step Functions, create a Standard state machine named order-fulfillment from the Order saga starter template, with Task states ReserveInventory → ChargePayment → ShipOrder. Then start an execution and check its ledger.",
      done: workflowDone,
      hint: workflowDone
        ? null
        : !machine
          ? "Open Step Functions, choose Create state machine and pick the Order saga starter template."
          : "Open order-fulfillment and choose Start execution with the Happy path scenario.",
    },
    {
      id: "add-idempotency",
      title: "Make the workflow idempotent",
      detail:
        "Create the DynamoDB table OrderIdempotency with partition key orderId (String). On the state machine, choose Apply idempotency with condition attribute_not_exists(orderId). Then start a Duplicate order run and confirm the order is charged once.",
      done: idempotencyDone,
      hint: idempotencyDone
        ? null
        : !labTableReady(state)
          ? "Create the OrderIdempotency table in DynamoDB with partition key orderId, type String."
          : !idempotencyReady(state, machine)
            ? "Open order-fulfillment and choose Apply idempotency."
            : "Start an execution with the Duplicate order scenario.",
    },
    {
      id: "handle-failures",
      title: "Add retries, timeouts and compensation",
      detail:
        "Create the SQS queue order-failures. On the state machine, choose Configure error handling: Retry transient errors with interval 1, max attempts 3, backoff 2 and FULL jitter; TimeoutSeconds 30; Catch on ChargePayment → ReleaseInventory; Catch on ShipOrder → RefundPayment then ReleaseInventory; DLQ order-failures.",
      done: failuresDone,
      hint: failuresDone
        ? null
        : !findQueue(state, DLQ_QUEUE)
          ? "Create a Standard SQS queue named order-failures first."
          : "Open order-fulfillment and choose Configure error handling.",
    },
    {
      id: "publish-events",
      title: "Publish order events",
      detail:
        "Create the SQS queue order-events. In EventBridge, create a rule for source aws.states, detail type Step Functions Execution Status Change, the order-fulfillment ARN and statuses SUCCEEDED and FAILED, targeting order-events. Then run one successful and one failed execution.",
      done: eventsDone,
      hint: eventsDone
        ? null
        : !findQueue(state, EVENTS_QUEUE)
          ? "Create a Standard SQS queue named order-events."
          : !ruleReady(state, machine)
            ? "Open EventBridge Rules and choose Create rule."
            : !delivered.succeeded
              ? "Start a Happy path execution so a SUCCEEDED event is delivered."
              : "Start a failing execution (for example Payment declined) so a FAILED event is delivered.",
    },
    {
      id: "run-scenarios",
      title: "Prove the saga under failure",
      detail:
        "From Executions, choose Start execution once for each scenario: Happy path, Out of stock, Payment declined, Shipping timeout and Duplicate order. Each run must match its expected path and ledger, with idempotency, error handling and the event rule in place.",
      done: missing.length === 0,
      hint: missing.length === 0 ? null : `Still to prove: ${dyn(missing.map((scenario) => scenario.label).join(", "))}.`,
    },
  ];
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function sagaOrchestrationAwsResources(state: SagaState): ProjectResource[] {
  const machine = labMachine(state);
  const eh = machine?.errorHandling;
  const rule = state.rules.find((entry) => entry.targetQueue === EVENTS_QUEUE);
  const progress = scenarioProgress(state);
  const proven = SCENARIOS.filter((scenario) => progress[scenario.value]);
  const dlq = findQueue(state, DLQ_QUEUE);
  const events = findQueue(state, EVENTS_QUEUE);
  return [
    {
      label: "State machine",
      value: machine ? `${machine.name} (${machine.type === "STANDARD" ? "Standard" : "Express"}, ${machine.steps.join(" → ")})` : "Not created",
    },
    {
      label: "Idempotency",
      value: machine?.idempotency
        ? `${machine.idempotency.table} (${machine.idempotency.keyAttribute} String), PutItem ${machine.idempotency.condition}`
        : "Not applied",
    },
    {
      label: "Retries and timeout",
      value: eh
        ? `Retry ${eh.retryErrors.length} transient errors: interval ${eh.intervalSeconds} s, max ${eh.maxAttempts}, backoff ${eh.backoffRate}, ${eh.jitter} jitter; TimeoutSeconds ${eh.timeoutSeconds}`
        : "Not configured",
    },
    {
      label: "Compensation",
      value: eh
        ? `ChargePayment → ${eh.chargeCatch.join(" → ")}; ShipOrder → ${eh.shipCatch.join(" → ")}; DLQ ${eh.dlq} (${plural(dlq?.messages.length ?? 0, "message")})`
        : "Not configured",
    },
    {
      label: "Order events",
      value: rule
        ? `${rule.name}: ${rule.source} ${rule.statuses.join("/")} → ${rule.targetQueue} (${plural(events?.messages.length ?? 0, "event")} delivered)`
        : "No rule",
    },
    {
      label: "Scenarios proven",
      value: `${proven.length} of ${SCENARIOS.length}${proven.length ? `: ${proven.map((scenario) => scenario.label).join(", ")}` : ""}`,
    },
  ];
}
