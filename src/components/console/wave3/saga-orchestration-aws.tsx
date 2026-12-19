"use client";
/**
 * Lab 16 on AWS: an order saga in Step Functions. The learner builds the
 * order-fulfillment state machine over the ReserveInventory, ChargePayment and
 * ShipOrder Lambda functions, adds a DynamoDB idempotency guard, configures
 * retries, timeouts, compensations and an SQS dead-letter queue, publishes
 * execution status changes with an EventBridge rule, then proves five
 * simulated failure scenarios.
 *
 * The side navigation, title and product label follow the service area of
 * the current page, like the real console does when moving between
 * Step Functions, Lambda, DynamoDB, SQS and EventBridge.
 */
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator, { type StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  applyIdempotency,
  BLANK_TEMPLATE,
  configureErrorHandling,
  createInitialSagaState,
  createQueue,
  createRule,
  createStateMachine,
  createTable,
  DEFAULT_ERROR_HANDLING,
  defaultExecutionInput,
  DLQ_QUEUE,
  EVENT_DETAIL_TYPE,
  EVENT_SOURCE,
  eventPattern,
  EVENTS_QUEUE,
  EXECUTION_STATUSES,
  findExecution,
  findFunction,
  findQueue,
  findRule,
  findStateMachine,
  findTable,
  functionArn,
  lastExecution,
  LAB_KEY,
  LAB_STATE_MACHINE,
  LAB_TABLE,
  nextOrderId,
  purgeQueue,
  REGION_LABEL,
  RETRY_ERROR_OPTIONS,
  sagaOrchestrationAwsResources,
  sagaOrchestrationAwsTasks,
  scenarioInfo,
  scenarioProgress,
  SCENARIOS,
  STARTER_TEMPLATE,
  startExecution,
  tableArn,
  type CreateRuleInput,
  type ErrorHandlingInput,
  type Execution,
  type IdempotencyConfig,
  type KeyType,
  type LambdaFunction,
  type LedgerEffect,
  type Queue,
  type QueueType,
  type SagaState,
  type Scenario,
  type SimResult,
  type StateMachine,
  type StateMachineType,
  type StepStatus,
} from "@/lib/console/wave3/saga-orchestration-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type MachineTab = "executions" | "definition" | "configuration";
type Area = "step-functions" | "lambda" | "dynamodb" | "sqs" | "eventbridge";

type View =
  | { name: "sfn-machines" }
  | { name: "sfn-create" }
  | { name: "sfn-machine"; machine: string; tab: MachineTab }
  | { name: "sfn-idempotency"; machine: string }
  | { name: "sfn-errors"; machine: string }
  | { name: "sfn-executions" }
  | { name: "sfn-execution"; execution: string }
  | { name: "lambda-functions" }
  | { name: "lambda-function"; fn: string }
  | { name: "ddb-tables" }
  | { name: "ddb-create" }
  | { name: "ddb-table"; table: string; tab: "overview" | "items" }
  | { name: "sqs-queues" }
  | { name: "sqs-create" }
  | { name: "sqs-queue"; queue: string }
  | { name: "eb-rules" }
  | { name: "eb-create" }
  | { name: "eb-rule"; rule: string };

type Dialog = { kind: "start"; machine: string | null } | { kind: "purge"; queue: string } | null;

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
});
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;

function area(view: View): Area {
  if (view.name.startsWith("lambda")) return "lambda";
  if (view.name.startsWith("ddb")) return "dynamodb";
  if (view.name.startsWith("sqs")) return "sqs";
  if (view.name.startsWith("eb")) return "eventbridge";
  return "step-functions";
}

function FormButtons({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return (
    <SpaceBetween direction="horizontal" size="xs">
      <Button formAction="none" variant="link" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary">{submitLabel}</Button>
    </SpaceBetween>
  );
}

function EmptyState({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          <Box variant="p" color="inherit">
            {body}
          </Box>
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

function Code({ children }: { children: string }) {
  return (
    <Box variant="code" display="block">
      <pre style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 12 }}>{children}</pre>
    </Box>
  );
}

function NotFound({ what }: { what: string }) {
  return (
    <Alert type="error" header={`${what} not found`}>
      It no longer exists. Use the side navigation to go back.
    </Alert>
  );
}

const option = (value: string, label = value): SelectProps.Option => ({ value, label });

const EXECUTION_STATUS: Record<Execution["status"], StatusIndicatorProps.Type> = { SUCCEEDED: "success", FAILED: "error" };
const STEP_STATUS: Record<StepStatus, StatusIndicatorProps.Type> = {
  Succeeded: "success",
  Failed: "error",
  Retrying: "warning",
  Caught: "warning",
  Skipped: "stopped",
};
const EFFECT_LABEL: Record<LedgerEffect, string> = {
  record: "Recorded",
  do: "Side effect",
  undo: "Compensation",
  message: "Message",
};

const ExecutionStatus = ({ execution }: { execution: Execution }) => (
  <StatusIndicator type={EXECUTION_STATUS[execution.status]}>
    {execution.status === "SUCCEEDED" ? "Succeeded" : "Failed"}
  </StatusIndicator>
);

/* ---------------------------------------------------------------------- */
/* Console                                                                */
/* ---------------------------------------------------------------------- */

export function SagaOrchestrationAwsConsole() {
  const [sim, setSim] = useLabState<SagaState>(createInitialSagaState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "sfn-machines" },
    {
      entries: {
        "step-functions": { name: "sfn-machines" },
        lambda: { name: "lambda-functions" },
        dynamodb: { name: "ddb-tables" },
        sqs: { name: "sqs-queues" },
        eventbridge: { name: "eb-rules" },
      },
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => sagaOrchestrationAwsTasks(sim), [sim]);

  const run = useCallback(
    (result: SimResult, success?: ReactNode, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      const message: Flash = success ? { kind: "success", message: success } : null;
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

  /** The header buttons on the State machines list act on the selected (or only) state machine. */
  const openMachinePage = (page: "sfn-idempotency" | "sfn-errors", machine: string | undefined) => {
    const target = machine ?? sim.stateMachines[0]?.name;
    if (!target) {
      setFlash({ kind: "error", message: "Create the order-fulfillment state machine first." });
      return;
    }
    go({ name: page, machine: target });
  };

  const section = area(view);
  let navTitle: string;
  let productLabel: string;
  let navGroups: NavGroup[];
  if (section === "step-functions") {
    navTitle = "Step Functions";
    productLabel = "Step Functions";
    navGroups = [
      {
        label: "",
        items: [
          {
            label: "State machines",
            active: ["sfn-machines", "sfn-create", "sfn-machine", "sfn-idempotency", "sfn-errors"].includes(view.name),
            onSelect: () => go({ name: "sfn-machines" }),
          },
          {
            label: "Executions",
            active: ["sfn-executions", "sfn-execution"].includes(view.name),
            onSelect: () => go({ name: "sfn-executions" }),
          },
          { label: "Activities" },
          { label: "Workflow Studio" },
        ],
      },
      { label: "Resources", items: [{ label: "Getting started" }, { label: "Feature spotlight" }] },
    ];
  } else if (section === "lambda") {
    navTitle = "Lambda";
    productLabel = "Lambda";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Dashboard" },
          { label: "Applications" },
          { label: "Functions", active: true, onSelect: () => go({ name: "lambda-functions" }) },
        ],
      },
      { label: "Additional resources", items: [{ label: "Code signing configurations" }, { label: "Layers" }, { label: "Replicas" }] },
    ];
  } else if (section === "dynamodb") {
    navTitle = "DynamoDB";
    productLabel = "DynamoDB";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Dashboard" },
          { label: "Tables", active: true, onSelect: () => go({ name: "ddb-tables" }) },
          { label: "Explore items" },
          { label: "PartiQL editor" },
          { label: "Backups" },
          { label: "Exports to S3" },
          { label: "Settings" },
        ],
      },
      { label: "DAX", items: [{ label: "Clusters" }, { label: "Subnet groups" }] },
    ];
  } else if (section === "sqs") {
    navTitle = "Amazon SQS";
    productLabel = "SQS";
    navGroups = [{ label: "", items: [{ label: "Queues", active: true, onSelect: () => go({ name: "sqs-queues" }) }] }];
  } else {
    navTitle = "Amazon EventBridge";
    productLabel = "EventBridge";
    navGroups = [
      { label: "", items: [{ label: "Getting started" }] },
      {
        label: "Buses",
        items: [
          { label: "Event buses" },
          { label: "Rules", active: true, onSelect: () => go({ name: "eb-rules" }) },
          { label: "Global endpoints" },
          { label: "Archives" },
          { label: "Replays" },
        ],
      },
      { label: "Pipes", items: [{ label: "Pipes" }] },
      { label: "Scheduler", items: [{ label: "Schedules" }] },
    ];
  }

  let content: ReactNode;
  switch (view.name) {
    case "sfn-machines":
      content = (
        <StateMachinesView
          sim={sim}
          onCreate={() => go({ name: "sfn-create" })}
          onOpen={(name) => go({ name: "sfn-machine", machine: name, tab: "executions" })}
          onIdempotency={(name) => openMachinePage("sfn-idempotency", name)}
          onErrors={(name) => openMachinePage("sfn-errors", name)}
        />
      );
      break;
    case "sfn-create":
      content = (
        <CreateStateMachineView
          onCancel={() => go({ name: "sfn-machines" })}
          onCreate={(input) =>
            run(createStateMachine(sim, input, nowIso()), `Successfully created state machine ${input.name.trim()}.`, {
              name: "sfn-machine",
              machine: input.name.trim(),
              tab: "executions",
            })
          }
        />
      );
      break;
    case "sfn-machine": {
      const machine = findStateMachine(sim, view.machine);
      content = machine ? (
        <StateMachineDetailView
          sim={sim}
          machine={machine}
          tab={view.tab}
          onTab={(tab) => go({ name: "sfn-machine", machine: machine.name, tab })}
          onBack={() => go({ name: "sfn-machines" })}
          onStart={() => setDialog({ kind: "start", machine: machine.name })}
          onIdempotency={() => go({ name: "sfn-idempotency", machine: machine.name })}
          onErrors={() => go({ name: "sfn-errors", machine: machine.name })}
          onOpenExecution={(name) => go({ name: "sfn-execution", execution: name })}
        />
      ) : (
        <NotFound what="State machine" />
      );
      break;
    }
    case "sfn-idempotency": {
      const machine = findStateMachine(sim, view.machine);
      content = machine ? (
        <IdempotencyView
          sim={sim}
          machine={machine}
          onCancel={() => go({ name: "sfn-machine", machine: machine.name, tab: "configuration" })}
          onApply={(input) =>
            run(
              applyIdempotency(sim, machine.name, input, nowIso()),
              `Idempotency applied to ${machine.name}: RecordOrder now guards every start.`,
              { name: "sfn-machine", machine: machine.name, tab: "definition" },
            )
          }
        />
      ) : (
        <NotFound what="State machine" />
      );
      break;
    }
    case "sfn-errors": {
      const machine = findStateMachine(sim, view.machine);
      content = machine ? (
        <ErrorHandlingView
          sim={sim}
          machine={machine}
          onCancel={() => go({ name: "sfn-machine", machine: machine.name, tab: "configuration" })}
          onSave={(input) =>
            run(
              configureErrorHandling(sim, machine.name, input, nowIso()),
              `Error handling saved for ${machine.name}: Retry, TimeoutSeconds, Catch and the DLQ are in the definition.`,
              { name: "sfn-machine", machine: machine.name, tab: "definition" },
            )
          }
        />
      ) : (
        <NotFound what="State machine" />
      );
      break;
    }
    case "sfn-executions":
      content = (
        <ExecutionsView
          sim={sim}
          onStart={() => setDialog({ kind: "start", machine: null })}
          onOpen={(name) => go({ name: "sfn-execution", execution: name })}
        />
      );
      break;
    case "sfn-execution": {
      const execution = findExecution(sim, view.execution);
      content = execution ? (
        <ExecutionDetailView
          execution={execution}
          onMachines={() => go({ name: "sfn-machines" })}
          onMachine={() => go({ name: "sfn-machine", machine: execution.stateMachine, tab: "executions" })}
          onStart={() => setDialog({ kind: "start", machine: execution.stateMachine })}
        />
      ) : (
        <NotFound what="Execution" />
      );
      break;
    }
    case "lambda-functions":
      content = <FunctionsView sim={sim} onOpen={(fn) => go({ name: "lambda-function", fn })} />;
      break;
    case "lambda-function": {
      const fn = findFunction(sim, view.fn);
      content = fn ? <FunctionDetailView fn={fn} onBack={() => go({ name: "lambda-functions" })} /> : <NotFound what="Function" />;
      break;
    }
    case "ddb-tables":
      content = (
        <TablesView
          sim={sim}
          onCreate={() => go({ name: "ddb-create" })}
          onOpen={(table) => go({ name: "ddb-table", table, tab: "overview" })}
        />
      );
      break;
    case "ddb-create":
      content = (
        <CreateTableView
          onCancel={() => go({ name: "ddb-tables" })}
          onCreate={(input) =>
            run(createTable(sim, input, nowIso()), `The ${input.name.trim()} table was created successfully.`, {
              name: "ddb-table",
              table: input.name.trim(),
              tab: "overview",
            })
          }
        />
      );
      break;
    case "ddb-table": {
      const table = findTable(sim, view.table);
      content = table ? (
        <TableDetailView
          table={table}
          tab={view.tab}
          onTab={(tab) => go({ name: "ddb-table", table: table.name, tab })}
          onBack={() => go({ name: "ddb-tables" })}
        />
      ) : (
        <NotFound what="Table" />
      );
      break;
    }
    case "sqs-queues":
      content = (
        <QueuesView sim={sim} onCreate={() => go({ name: "sqs-create" })} onOpen={(queue) => go({ name: "sqs-queue", queue })} />
      );
      break;
    case "sqs-create":
      content = (
        <CreateQueueView
          onCancel={() => go({ name: "sqs-queues" })}
          onCreate={(input) =>
            run(createQueue(sim, input, nowIso()), `Queue ${input.name.trim()} created successfully.`, {
              name: "sqs-queue",
              queue: input.name.trim(),
            })
          }
        />
      );
      break;
    case "sqs-queue": {
      const queue = findQueue(sim, view.queue);
      content = queue ? (
        <QueueDetailView
          queue={queue}
          onBack={() => go({ name: "sqs-queues" })}
          onPurge={() => setDialog({ kind: "purge", queue: queue.name })}
        />
      ) : (
        <NotFound what="Queue" />
      );
      break;
    }
    case "eb-rules":
      content = <RulesView sim={sim} onCreate={() => go({ name: "eb-create" })} onOpen={(rule) => go({ name: "eb-rule", rule })} />;
      break;
    case "eb-create":
      content = (
        <CreateRuleView
          sim={sim}
          onCancel={() => go({ name: "eb-rules" })}
          onCreate={(input) =>
            run(createRule(sim, input, nowIso()), `Rule ${input.name.trim()} was created successfully.`, {
              name: "eb-rule",
              rule: input.name.trim(),
            })
          }
        />
      );
      break;
    case "eb-rule": {
      const rule = findRule(sim, view.rule);
      content = rule ? <RuleDetailView sim={sim} ruleName={rule.name} onBack={() => go({ name: "eb-rules" })} /> : <NotFound what="Rule" />;
      break;
    }
  }

  const close = () => setDialog(null);
  return (
    <AwsConsoleFrame
      labId="saga-orchestration"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => sagaOrchestrationAwsResources(sim)}
    >
      {content}
      {dialog?.kind === "start" && (
        <StartExecutionModal
          sim={sim}
          machine={dialog.machine}
          onClose={close}
          onStart={(input) => {
            const result = startExecution(sim, input, nowIso());
            if (!result.ok) return result.error;
            const execution = lastExecution(result.state);
            const message =
              execution.status === "SUCCEEDED"
                ? `Execution ${execution.name} succeeded.`
                : `Execution ${execution.name} failed: ${execution.error}. Check the execution path and the ledger.`;
            setSim(result.state);
            close();
            go(
              { name: "sfn-execution", execution: execution.name },
              { kind: execution.status === "SUCCEEDED" ? "success" : "warning", message },
            );
            return null;
          }}
        />
      )}
      {dialog?.kind === "purge" && (
        <ConfirmModal
          title={`Purge queue: ${dialog.queue}`}
          description="Purging deletes every message in the queue. This can't be undone."
          phrase="purge"
          confirmLabel="Purge"
          onClose={close}
          onConfirm={() => {
            run(purgeQueue(sim, dialog.queue), `Queue ${dialog.queue} purged.`);
            close();
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Step Functions: state machines                                         */
/* ---------------------------------------------------------------------- */

function StateMachinesView({
  sim,
  onCreate,
  onOpen,
  onIdempotency,
  onErrors,
}: {
  sim: SagaState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onIdempotency: (name: string | undefined) => void;
  onErrors: (name: string | undefined) => void;
}) {
  const [selected, setSelected] = useState<StateMachine[]>([]);
  const current = selected[0] ? findStateMachine(sim, selected[0].name) : undefined;
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="A state machine is a workflow: a series of steps, each with its own retries and error handling."
        >
          State machines
        </Header>
      }
    >
      <Table
        items={sim.stateMachines}
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        trackBy="name"
        ariaLabels={{
          selectionGroupLabel: "State machine selection",
          itemSelectionLabel: (_, item) => item.name,
          allItemsSelectionLabel: () => "Select all",
        }}
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (machine) => (
              <Button variant="inline-link" onClick={() => onOpen(machine.name)}>
                {machine.name}
              </Button>
            ),
          },
          { id: "type", header: "Type", cell: (machine) => (machine.type === "STANDARD" ? "Standard" : "Express") },
          { id: "status", header: "Status", cell: () => <StatusIndicator type="success">Active</StatusIndicator> },
          {
            id: "guards",
            header: "Idempotency",
            cell: (machine) => (machine.idempotency ? `${machine.idempotency.table}` : "-"),
          },
          {
            id: "errors",
            header: "Error handling",
            cell: (machine) => (machine.errorHandling ? `Retry ×${machine.errorHandling.maxAttempts}, DLQ ${machine.errorHandling.dlq}` : "-"),
          },
          { id: "created", header: "Creation date", cell: (machine) => formatDate(machine.createdAt) },
        ]}
        header={
          <Header
            counter={`(${sim.stateMachines.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Delete
                </Button>
                <Button onClick={() => onIdempotency(current?.name)}>Apply idempotency</Button>
                <Button onClick={() => onErrors(current?.name)}>Configure error handling</Button>
                <Button variant="primary" onClick={onCreate}>
                  Create state machine
                </Button>
              </SpaceBetween>
            }
          >
            State machines
          </Header>
        }
        empty={
          <EmptyState
            title="No state machines"
            body="Create the order-fulfillment state machine from the Order saga starter template."
            action={<Button onClick={onCreate}>Create state machine</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateStateMachineView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; type: StateMachineType; definition: string }) => string | null;
}) {
  const [template, setTemplate] = useState("blank");
  const [definition, setDefinition] = useState(BLANK_TEMPLATE);
  const [name, setName] = useState("MyStateMachine-7d3k2q");
  const [type, setType] = useState<StateMachineType>("STANDARD");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, type, definition }));
  }
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Step Functions" }, { label: "State machines", onClick: onCancel }, { label: "Create state machine" }]} />
        <Form
          header={
            <Header variant="h1" description="Choose a template, review the Amazon States Language (ASL) definition, then name the workflow.">
              Create state machine
            </Header>
          }
          actions={<FormButtons onCancel={onCancel} submitLabel="Create" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Choose a template</Header>}>
              <Tiles
                ariaLabel="Template"
                value={template}
                onChange={({ detail }) => {
                  setTemplate(detail.value);
                  setDefinition(detail.value === "starter" ? STARTER_TEMPLATE : BLANK_TEMPLATE);
                }}
                items={[
                  { value: "blank", label: "Blank", description: "Start from a single Pass state." },
                  {
                    value: "starter",
                    label: "Order saga starter",
                    description: "Task states for ReserveInventory, ChargePayment and ShipOrder (lab template).",
                  },
                ]}
              />
            </Container>
            <Container
              header={
                <Header variant="h2" description="The Code view of Workflow Studio. Edit the JSON directly; the console validates it when you create.">
                  Definition
                </Header>
              }
            >
              <FormField label="State machine definition (ASL JSON)" stretch>
                <Textarea value={definition} onChange={({ detail }) => setDefinition(detail.value)} rows={18} spellcheck={false} />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Config</Header>}>
              <SpaceBetween size="l">
                <FormField
                  label="State machine name"
                  constraintText="1 to 80 characters: letters, numbers, hyphens and underscores."
                >
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} />
                </FormField>
                <FormField label="State machine type" description="The type can't be changed after creation.">
                  <RadioGroup
                    value={type}
                    onChange={({ detail }) => setType(detail.value as StateMachineType)}
                    items={[
                      {
                        value: "STANDARD",
                        label: "Standard",
                        description: "Exactly-once steps, up to one year, full execution history.",
                      },
                      {
                        value: "EXPRESS",
                        label: "Express",
                        description: "At-least-once, up to five minutes, for high-volume event processing.",
                      },
                    ]}
                  />
                </FormField>
                <FormField label="Execution role" description="Step Functions creates a role that can invoke the five Lambda functions.">
                  <Input value="Create new role" readOnly />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function ExecutionsTable({
  executions,
  onOpen,
  title,
  actions,
}: {
  executions: Execution[];
  onOpen: (name: string) => void;
  title: string;
  actions?: ReactNode;
}) {
  return (
    <Table
      items={[...executions].reverse()}
      trackBy="arn"
      columnDefinitions={[
        {
          id: "name",
          header: "Name",
          isRowHeader: true,
          cell: (execution) => (
            <Button variant="inline-link" onClick={() => onOpen(execution.name)}>
              {execution.name}
            </Button>
          ),
        },
        { id: "status", header: "Status", cell: (execution) => <ExecutionStatus execution={execution} /> },
        { id: "machine", header: "State machine", cell: (execution) => execution.stateMachine },
        { id: "order", header: "Order", cell: (execution) => execution.orderId },
        { id: "scenario", header: "Scenario (simulated)", cell: (execution) => scenarioInfo(execution.scenario).label },
        { id: "started", header: "Start time", cell: (execution) => formatDate(execution.startedAt) },
        { id: "duration", header: "Duration", cell: (execution) => `${execution.durationSeconds} s` },
      ]}
      header={
        <Header counter={`(${executions.length})`} actions={actions}>
          {title}
        </Header>
      }
      empty={<EmptyState title="No executions" body="Start an execution to run the order saga." />}
    />
  );
}

function StateMachineDetailView({
  sim,
  machine,
  tab,
  onTab,
  onBack,
  onStart,
  onIdempotency,
  onErrors,
  onOpenExecution,
}: {
  sim: SagaState;
  machine: StateMachine;
  tab: MachineTab;
  onTab: (tab: MachineTab) => void;
  onBack: () => void;
  onStart: () => void;
  onIdempotency: () => void;
  onErrors: () => void;
  onOpenExecution: (name: string) => void;
}) {
  const executions = sim.executions.filter((execution) => execution.stateMachine === machine.name);
  const eh = machine.errorHandling;
  return (
    <ContentLayout
      header={
        <SpaceBetween size="m">
          <Crumbs items={[{ label: "Step Functions" }, { label: "State machines", onClick: onBack }, { label: machine.name }]} />
          <Header
            variant="h1"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Edit
                </Button>
                <Button onClick={onIdempotency}>Apply idempotency</Button>
                <Button onClick={onErrors}>Configure error handling</Button>
                <Button variant="primary" onClick={onStart}>
                  Start execution
                </Button>
              </SpaceBetween>
            }
          >
            {machine.name}
          </Header>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            items={[
              { label: "ARN", value: machine.arn },
              { label: "Type", value: machine.type === "STANDARD" ? "Standard" : "Express" },
              { label: "Status", value: <StatusIndicator type="success">Active</StatusIndicator> },
              { label: "IAM role", value: machine.roleName },
              { label: "Saga steps", value: machine.steps.join(" → ") },
              { label: "Last updated", value: formatDate(machine.updatedAt) },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as MachineTab)}
          tabs={[
            {
              id: "executions",
              label: "Executions",
              content: (
                <ExecutionsTable
                  executions={executions}
                  onOpen={onOpenExecution}
                  title="Executions"
                  actions={<Button onClick={onStart}>Start execution</Button>}
                />
              ),
            },
            {
              id: "definition",
              label: "Definition",
              content: (
                <Container header={<Header variant="h2" description="Amazon States Language. Idempotency and error handling are written into it.">Definition</Header>}>
                  <Code>{machine.definition}</Code>
                </Container>
              ),
            },
            {
              id: "configuration",
              label: "Configuration",
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Idempotency</Header>}>
                    {machine.idempotency ? (
                      <Details
                        items={[
                          { label: "Table", value: machine.idempotency.table },
                          { label: "Key attribute", value: machine.idempotency.keyAttribute },
                          { label: "Condition expression", value: machine.idempotency.condition },
                        ]}
                      />
                    ) : (
                      <Box color="text-body-secondary">Not applied. Duplicate starts run the whole saga again.</Box>
                    )}
                  </Container>
                  <Container header={<Header variant="h2">Error handling</Header>}>
                    {eh ? (
                      <Details
                        items={[
                          { label: "Retry errors", value: eh.retryErrors.join(", ") },
                          {
                            label: "Retry policy",
                            value: `IntervalSeconds ${eh.intervalSeconds}, MaxAttempts ${eh.maxAttempts}, BackoffRate ${eh.backoffRate}, JitterStrategy ${eh.jitter}`,
                          },
                          { label: "TimeoutSeconds", value: String(eh.timeoutSeconds) },
                          { label: "ChargePayment Catch", value: eh.chargeCatch.join(" → ") },
                          { label: "ShipOrder Catch", value: eh.shipCatch.join(" → ") },
                          { label: "Dead-letter queue", value: eh.dlq },
                        ]}
                      />
                    ) : (
                      <Box color="text-body-secondary">Not configured. A failed step stops the execution without compensation.</Box>
                    )}
                  </Container>
                </SpaceBetween>
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function IdempotencyView({
  sim,
  machine,
  onCancel,
  onApply,
}: {
  sim: SagaState;
  machine: StateMachine;
  onCancel: () => void;
  onApply: (input: IdempotencyConfig) => string | null;
}) {
  const [table, setTable] = useState(machine.idempotency?.table ?? "");
  const [keyAttribute, setKeyAttribute] = useState(machine.idempotency?.keyAttribute ?? LAB_KEY);
  const [condition, setCondition] = useState(machine.idempotency?.condition ?? "");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onApply({ table, keyAttribute, condition }));
  }
  const preview = JSON.stringify(
    {
      RecordOrder: {
        Type: "Task",
        Resource: "arn:aws:states:::dynamodb:putItem",
        Parameters: {
          TableName: table || "<table>",
          Item: { [keyAttribute || "<key>"]: { "S.$": `$.${keyAttribute || "<key>"}` } },
          ConditionExpression: condition || "<condition>",
        },
        Catch: [{ ErrorEquals: ["DynamoDB.ConditionalCheckFailedException"], Next: "AlreadyProcessed" }],
        Next: "ReserveInventory",
      },
    },
    null,
    2,
  );
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs
          items={[
            { label: "Step Functions" },
            { label: "State machines" },
            { label: machine.name, onClick: onCancel },
            { label: "Idempotency" },
          ]}
        />
        <Form
          header={
            <Header
              variant="h1"
              description="Lab helper: adds a RecordOrder Task state before ReserveInventory. It writes the order ID with a conditional PutItem, and a duplicate start fails the condition and ends in AlreadyProcessed."
            >
              Apply idempotency
            </Header>
          }
          actions={<FormButtons onCancel={onCancel} submitLabel="Apply idempotency" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Idempotency guard</Header>}>
              <SpaceBetween size="l">
                <FormField label="Idempotency table" description={`The DynamoDB table that records each order ID. Create ${LAB_TABLE} in DynamoDB first.`}>
                  <Select
                    selectedOption={table ? option(table) : null}
                    onChange={({ detail }) => setTable(detail.selectedOption.value ?? "")}
                    options={sim.tables.map((entry) => option(entry.name, `${entry.name} (${entry.partitionKey} ${entry.keyType})`))}
                    placeholder="Choose a table"
                    empty="No tables. Create one in DynamoDB."
                  />
                </FormField>
                <FormField label="Key attribute" description="The input field used as the idempotency key. It must be the table's partition key.">
                  <Input value={keyAttribute} onChange={({ detail }) => setKeyAttribute(detail.value)} />
                </FormField>
                <FormField
                  label="Condition expression"
                  description="PutItem only writes when this condition is true. Make the write succeed only for an order ID that isn't recorded yet."
                >
                  <Input value={condition} onChange={({ detail }) => setCondition(detail.value)} placeholder="attribute_..._exists(orderId)" />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">State preview</Header>}>
              <Code>{preview}</Code>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

const COMPENSATION_OPTIONS = [option("", "None"), option("ReleaseInventory"), option("RefundPayment")];
const compensationOption = (value: string) => COMPENSATION_OPTIONS.find((entry) => entry.value === value) ?? COMPENSATION_OPTIONS[0];

function ErrorHandlingView({
  sim,
  machine,
  onCancel,
  onSave,
}: {
  sim: SagaState;
  machine: StateMachine;
  onCancel: () => void;
  onSave: (input: ErrorHandlingInput) => string | null;
}) {
  const [form, setForm] = useState<ErrorHandlingInput>(() => {
    const eh = machine.errorHandling;
    return eh
      ? {
          retryErrors: eh.retryErrors,
          intervalSeconds: String(eh.intervalSeconds),
          maxAttempts: String(eh.maxAttempts),
          backoffRate: String(eh.backoffRate),
          jitter: eh.jitter,
          timeoutSeconds: String(eh.timeoutSeconds),
          chargeCatch: eh.chargeCatch,
          shipCatch: eh.shipCatch,
          dlq: eh.dlq,
        }
      : DEFAULT_ERROR_HANDLING;
  });
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<ErrorHandlingInput>) => setForm((current) => ({ ...current, ...patch }));
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSave(form));
  }
  const setShip = (index: number, value: string) => {
    const next = [form.shipCatch[0] ?? "", form.shipCatch[1] ?? ""];
    next[index] = value;
    update({ shipCatch: next });
  };
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs
          items={[
            { label: "Step Functions" },
            { label: "State machines" },
            { label: machine.name, onClick: onCancel },
            { label: "Error handling" },
          ]}
        />
        <Form
          header={
            <Header
              variant="h1"
              description="The Error handling tab of each Task state in Workflow Studio, for the whole saga at once. Saving writes Retry, TimeoutSeconds and Catch into the definition."
            >
              Configure error handling
            </Header>
          }
          actions={<FormButtons onCancel={onCancel} submitLabel="Save error handling" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2" description="Applied to every Task state. Retry only errors that might succeed on a second try.">Retrier</Header>}>
              <SpaceBetween size="l">
                <SpaceBetween size="xxs">
                  <Box variant="awsui-key-label">Errors</Box>
                    {RETRY_ERROR_OPTIONS.map((name) => (
                      <Checkbox
                        key={name}
                        checked={form.retryErrors.includes(name)}
                        onChange={({ detail }) =>
                          update({
                            retryErrors: detail.checked
                              ? [...form.retryErrors, name]
                              : form.retryErrors.filter((entry) => entry !== name),
                          })
                        }
                      >
                      {name}
                    </Checkbox>
                  ))}
                </SpaceBetween>
                <FormField label="IntervalSeconds" description="Seconds before the first retry.">
                  <Input value={form.intervalSeconds} onChange={({ detail }) => update({ intervalSeconds: detail.value })} inputMode="numeric" />
                </FormField>
                <FormField label="MaxAttempts" description="Retries after the first attempt.">
                  <Input value={form.maxAttempts} onChange={({ detail }) => update({ maxAttempts: detail.value })} inputMode="numeric" />
                </FormField>
                <FormField label="BackoffRate" description="Multiplier for the wait between retries.">
                  <Input value={form.backoffRate} onChange={({ detail }) => update({ backoffRate: detail.value })} inputMode="decimal" />
                </FormField>
                <FormField label="JitterStrategy">
                  <RadioGroup
                    value={form.jitter}
                    onChange={({ detail }) => update({ jitter: detail.value as "FULL" | "NONE" })}
                    items={[
                      { value: "NONE", label: "NONE", description: "Every execution waits exactly the backoff interval." },
                      { value: "FULL", label: "FULL", description: "Each wait is a random time up to the backoff interval." },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Timeout</Header>}>
              <FormField label="TimeoutSeconds" description="Fail a Task state with States.Timeout if it runs longer than this.">
                <Input value={form.timeoutSeconds} onChange={({ detail }) => update({ timeoutSeconds: detail.value })} inputMode="numeric" />
              </FormField>
            </Container>
            <Container
              header={
                <Header variant="h2" description="When retries don't help, a Catch moves to compensating states that undo the work already done.">
                  Catch and compensation
                </Header>
              }
            >
              <SpaceBetween size="l">
                <FormField label="ChargePayment fallback" description="Runs when ChargePayment fails.">
                  <Select
                    selectedOption={compensationOption(form.chargeCatch[0] ?? "")}
                    onChange={({ detail }) => update({ chargeCatch: detail.selectedOption.value ? [detail.selectedOption.value] : [] })}
                    options={COMPENSATION_OPTIONS}
                  />
                </FormField>
                <FormField label="ShipOrder first compensation" description="Runs first when ShipOrder fails.">
                  <Select
                    selectedOption={compensationOption(form.shipCatch[0] ?? "")}
                    onChange={({ detail }) => setShip(0, detail.selectedOption.value ?? "")}
                    options={COMPENSATION_OPTIONS}
                  />
                </FormField>
                <FormField label="ShipOrder second compensation" description="Runs after the first compensation.">
                  <Select
                    selectedOption={compensationOption(form.shipCatch[1] ?? "")}
                    onChange={({ detail }) => setShip(1, detail.selectedOption.value ?? "")}
                    options={COMPENSATION_OPTIONS}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Dead-letter queue</Header>}>
              <FormField
                label="Dead-letter queue"
                description={`After compensating a shipping failure, the saga sends the order to this SQS queue for follow-up. Create ${DLQ_QUEUE} in SQS first.`}
              >
                <Select
                  selectedOption={form.dlq ? option(form.dlq) : null}
                  onChange={({ detail }) => update({ dlq: detail.selectedOption.value ?? "" })}
                  options={sim.queues.map((queue) => option(queue.name))}
                  placeholder="Choose a queue"
                  empty="No queues. Create one in SQS."
                />
              </FormField>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Step Functions: executions                                             */
/* ---------------------------------------------------------------------- */

function ExecutionsView({ sim, onStart, onOpen }: { sim: SagaState; onStart: () => void; onOpen: (name: string) => void }) {
  const progress = scenarioProgress(sim);
  const machine = findStateMachine(sim, LAB_STATE_MACHINE);
  const ready = Boolean(machine?.idempotency && machine.errorHandling && sim.rules.length > 0);
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Every execution of every state machine in this Region."
          actions={
            <Button variant="primary" onClick={onStart}>
              Start execution
            </Button>
          }
        >
          Executions
        </Header>
      }
    >
      <SpaceBetween size="l">
        {!ready && (
          <Alert type="info" header="Scenario runs count once the saga is complete">
            Apply idempotency, configure error handling and create the EventBridge rule first. Runs before that still show their path and ledger.
          </Alert>
        )}
        <Table
          variant="container"
          items={SCENARIOS}
          trackBy="value"
          columnDefinitions={[
            { id: "scenario", header: "Scenario (simulated)", isRowHeader: true, cell: (scenario) => scenario.label },
            { id: "expected", header: "Expected", cell: (scenario) => scenario.expected },
            {
              id: "result",
              header: "Result",
              cell: (scenario) => {
                const execution = progress[scenario.value];
                return execution ? (
                  <StatusIndicator type="success">Matched ({execution.name})</StatusIndicator>
                ) : (
                  <StatusIndicator type="pending">Not proven yet</StatusIndicator>
                );
              },
            },
          ]}
          header={<Header counter={`(${SCENARIOS.filter((s) => progress[s.value]).length}/${SCENARIOS.length})`}>Scenario checklist</Header>}
        />
        <ExecutionsTable executions={sim.executions} onOpen={onOpen} title="Executions" />
      </SpaceBetween>
    </ContentLayout>
  );
}

function StartExecutionModal({
  sim,
  machine,
  onClose,
  onStart,
}: {
  sim: SagaState;
  machine: string | null;
  onClose: () => void;
  onStart: (input: { stateMachine: string; name: string; input: string; scenario: Scenario }) => string | null;
}) {
  const [stateMachine, setStateMachine] = useState(machine ?? sim.stateMachines[0]?.name ?? "");
  const [scenario, setScenario] = useState<Scenario>("happy");
  const [name, setName] = useState("");
  const [input, setInput] = useState(() => defaultExecutionInput(nextOrderId(sim)));
  const [error, setError] = useState<string | null>(null);
  const info = scenarioInfo(scenario);
  return (
    <Modal
      visible
      size="medium"
      header="Start execution"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setError(onStart({ stateMachine, name, input, scenario }))}>
              Start execution
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {machine === null && (
          <FormField label="State machine">
            <Select
              selectedOption={stateMachine ? option(stateMachine) : null}
              onChange={({ detail }) => setStateMachine(detail.selectedOption.value ?? "")}
              options={sim.stateMachines.map((entry) => option(entry.name))}
              placeholder="Choose a state machine"
              empty="No state machines yet."
            />
          </FormField>
        )}
        <FormField
          label="Test scenario (simulated)"
          description="Not a real Step Functions setting: it picks how the Lambda functions behave for this run."
        >
          <Select
            selectedOption={option(scenario, info.label)}
            onChange={({ detail }) => setScenario((detail.selectedOption.value as Scenario) ?? "happy")}
            options={SCENARIOS.map((entry) => ({ value: entry.value, label: entry.label, description: entry.description }))}
          />
        </FormField>
        <Box color="text-body-secondary">Expected: {info.expected}</Box>
        <FormField label="Name - optional" constraintText="Leave empty to use a generated name.">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} />
        </FormField>
        <FormField label="Input" description="JSON passed to the first state. orderId is the idempotency key." stretch>
          <Textarea value={input} onChange={({ detail }) => setInput(detail.value)} rows={8} spellcheck={false} />
        </FormField>
        {error && (
          <Alert type="error" header="Couldn't start the execution">
            {error}
          </Alert>
        )}
      </SpaceBetween>
    </Modal>
  );
}

function ExecutionDetailView({
  execution,
  onMachines,
  onMachine,
  onStart,
}: {
  execution: Execution;
  onMachines: () => void;
  onMachine: () => void;
  onStart: () => void;
}) {
  const info = scenarioInfo(execution.scenario);
  return (
    <ContentLayout
      header={
        <SpaceBetween size="m">
          <Crumbs
            items={[
              { label: "Step Functions" },
              { label: "State machines", onClick: onMachines },
              { label: execution.stateMachine, onClick: onMachine },
              { label: execution.name },
            ]}
          />
          <Header variant="h1" actions={<Button onClick={onStart}>Start execution</Button>}>
            {execution.name}
          </Header>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        {execution.check ? (
          <Alert
            type={execution.check.matched ? "success" : "warning"}
            header={`${info.label}: ${execution.check.matched ? "matches the expected result" : "doesn't match the expected result"}`}
          >
            {execution.check.summary} Expected: {info.expected}
            {execution.check.matched && !execution.configured &&
              " This run doesn't count for the scenario checklist yet, because idempotency, error handling or the event rule wasn't in place."}
          </Alert>
        ) : (
          <Alert type="info" header="First start of a duplicate pair">
            This is the first of two starts for {execution.orderId}. Open {execution.name}-duplicate to see what the second start did.
          </Alert>
        )}
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            items={[
              { label: "Execution status", value: <ExecutionStatus execution={execution} /> },
              { label: "Execution ARN", value: execution.arn },
              { label: "State machine", value: execution.stateMachine },
              { label: "Order", value: execution.orderId },
              { label: "Scenario (simulated)", value: info.label },
              { label: "Duration", value: `${execution.durationSeconds} s` },
              { label: "Start time", value: formatDate(execution.startedAt) },
              { label: "Error", value: execution.error ?? "-" },
              { label: "Cause", value: execution.cause ?? "-" },
            ]}
          />
        </Container>
        <Table
          variant="container"
          items={execution.path.map((step, index) => ({ ...step, index: index + 1 }))}
          trackBy="index"
          columnDefinitions={[
            { id: "index", header: "#", cell: (step) => step.index },
            { id: "state", header: "State", isRowHeader: true, cell: (step) => step.state },
            {
              id: "kind",
              header: "Type",
              cell: (step) =>
                ({ guard: "Idempotency guard", task: "Task", compensation: "Compensation", notify: "Task (SQS)", end: "End" })[step.kind],
            },
            { id: "status", header: "Status", cell: (step) => <StatusIndicator type={STEP_STATUS[step.status]}>{step.status}</StatusIndicator> },
            { id: "detail", header: "Details", cell: (step) => step.detail },
          ]}
          header={<Header description="The states this execution moved through, in order (Table view).">Execution path</Header>}
        />
        <Table
          variant="container"
          items={execution.ledger.map((entry, index) => ({ ...entry, index }))}
          trackBy="index"
          columnDefinitions={[
            { id: "service", header: "Service", isRowHeader: true, cell: (entry) => entry.service },
            { id: "action", header: "Action", cell: (entry) => entry.action },
            { id: "effect", header: "Effect", cell: (entry) => EFFECT_LABEL[entry.effect] },
            { id: "detail", header: "Details", cell: (entry) => entry.detail },
          ]}
          header={
            <Header description="Simulated record of what each service actually did for this order." counter={`(${execution.ledger.length})`}>
              Side-effect ledger
            </Header>
          }
          empty={<EmptyState title="No side effects" body="Nothing was reserved, charged or shipped by this execution." />}
        />
        <ExpandableSection headerText="Input">
          <Code>{execution.input}</Code>
        </ExpandableSection>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Lambda                                                                 */
/* ---------------------------------------------------------------------- */

function FunctionsView({ sim, onOpen }: { sim: SagaState; onOpen: (name: string) => void }) {
  return (
    <ContentLayout header={<Header variant="h1" description="The saga steps and their compensations. They already exist for this lab.">Functions</Header>}>
      <Table
        items={sim.functions}
        trackBy="name"
        columnDefinitions={[
          {
            id: "name",
            header: "Function name",
            isRowHeader: true,
            cell: (fn) => (
              <Button variant="inline-link" onClick={() => onOpen(fn.name)}>
                {fn.name}
              </Button>
            ),
          },
          { id: "description", header: "Description", cell: (fn) => fn.description },
          { id: "role", header: "Saga role", cell: (fn) => (fn.role === "saga step" ? "Saga step" : "Compensation") },
          { id: "runtime", header: "Runtime", cell: (fn) => fn.runtime },
          { id: "modified", header: "Last modified", cell: (fn) => formatDate(fn.lastModified) },
        ]}
        header={
          <Header
            counter={`(${sim.functions.length})`}
            actions={
              <Button variant="primary" disabled disabledReason={NOT_IN_LAB}>
                Create function
              </Button>
            }
          >
            Functions
          </Header>
        }
      />
    </ContentLayout>
  );
}

function FunctionDetailView({ fn, onBack }: { fn: LambdaFunction; onBack: () => void }) {
  const [tab, setTab] = useState("code");
  return (
    <ContentLayout
      header={
        <SpaceBetween size="m">
          <Crumbs items={[{ label: "Lambda" }, { label: "Functions", onClick: onBack }, { label: fn.name }]} />
          <Header
            variant="h1"
            actions={
              <Button disabled disabledReason={NOT_IN_LAB}>
                Test
              </Button>
            }
          >
            {fn.name}
          </Header>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Function overview</Header>}>
          <Details
            items={[
              { label: "Description", value: fn.description },
              { label: "Function ARN", value: functionArn(fn.name) },
              { label: "Runtime", value: fn.runtime },
              { label: "Handler", value: fn.handler },
              { label: "Memory", value: `${fn.memoryMb} MB` },
              { label: "Timeout", value: `${fn.timeoutSeconds} sec` },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            {
              id: "code",
              label: "Code",
              content: (
                <Container header={<Header variant="h2" description="Read only in this lab.">Code source</Header>}>
                  <Code>{fn.code}</Code>
                </Container>
              ),
            },
            { id: "test", label: "Test", disabled: true, disabledReason: NOT_IN_LAB, content: null },
            { id: "monitor", label: "Monitor", disabled: true, disabledReason: NOT_IN_LAB, content: null },
            { id: "configuration", label: "Configuration", disabled: true, disabledReason: NOT_IN_LAB, content: null },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* DynamoDB                                                               */
/* ---------------------------------------------------------------------- */

const KEY_TYPES: SelectProps.Option[] = [option("S", "String"), option("N", "Number"), option("B", "Binary")];

function TablesView({ sim, onCreate, onOpen }: { sim: SagaState; onCreate: () => void; onOpen: (name: string) => void }) {
  return (
    <ContentLayout header={<Header variant="h1">Tables</Header>}>
      <Table
        items={sim.tables}
        trackBy="name"
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (table) => (
              <Button variant="inline-link" onClick={() => onOpen(table.name)}>
                {table.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: (table) => <StatusIndicator type="success">{table.status === "ACTIVE" ? "Active" : table.status}</StatusIndicator> },
          {
            id: "key",
            header: "Partition key",
            cell: (table) => `${table.partitionKey} (${KEY_TYPES.find((entry) => entry.value === table.keyType)?.label})`,
          },
          { id: "capacity", header: "Read/write capacity mode", cell: () => "On-demand" },
          { id: "items", header: "Item count", cell: (table) => table.items.length },
        ]}
        header={
          <Header
            counter={`(${sim.tables.length})`}
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create table
              </Button>
            }
          >
            Tables
          </Header>
        }
        empty={
          <EmptyState
            title="No tables"
            body={`Create the ${LAB_TABLE} table with partition key ${LAB_KEY} (String).`}
            action={<Button onClick={onCreate}>Create table</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateTableView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; partitionKey: string; keyType: KeyType }) => string | null;
}) {
  const [name, setName] = useState("");
  const [partitionKey, setPartitionKey] = useState("");
  const [keyType, setKeyType] = useState<KeyType>("S");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, partitionKey, keyType }));
  }
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "DynamoDB" }, { label: "Tables", onClick: onCancel }, { label: "Create table" }]} />
        <Form
          header={<Header variant="h1">Create table</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create table" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Table details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Table name" constraintText="3 to 255 characters: letters, numbers, underscores, hyphens and periods.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Enter the table name" />
                </FormField>
                <FormField label="Partition key" description="The partition key is part of the table's primary key.">
                  <Input value={partitionKey} onChange={({ detail }) => setPartitionKey(detail.value)} placeholder="Enter the partition key name" />
                </FormField>
                <FormField label="Partition key type">
                  <Select
                    selectedOption={KEY_TYPES.find((entry) => entry.value === keyType) ?? KEY_TYPES[0]}
                    onChange={({ detail }) => setKeyType((detail.selectedOption.value as KeyType) ?? "S")}
                    options={KEY_TYPES}
                  />
                </FormField>
                <FormField label="Sort key - optional" description="Not needed for one record per order.">
                  <Input value="" disabled placeholder="Not part of this lab" />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Table settings</Header>}>
              <Box>Default settings: on-demand capacity, no secondary indexes, encryption with an AWS owned key.</Box>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function TableDetailView({
  table,
  tab,
  onTab,
  onBack,
}: {
  table: SagaState["tables"][number];
  tab: "overview" | "items";
  onTab: (tab: "overview" | "items") => void;
  onBack: () => void;
}) {
  return (
    <ContentLayout
      header={
        <SpaceBetween size="m">
          <Crumbs items={[{ label: "DynamoDB" }, { label: "Tables", onClick: onBack }, { label: table.name }]} />
          <Header variant="h1">{table.name}</Header>
        </SpaceBetween>
      }
    >
      <Tabs
        activeTabId={tab}
        onChange={({ detail }) => onTab(detail.activeTabId as "overview" | "items")}
        tabs={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <Container header={<Header variant="h2">General information</Header>}>
                <Details
                  items={[
                    { label: "Partition key", value: `${table.partitionKey} (${KEY_TYPES.find((entry) => entry.value === table.keyType)?.label})` },
                    { label: "Sort key", value: "-" },
                    { label: "Capacity mode", value: "On-demand" },
                    { label: "Table status", value: <StatusIndicator type="success">Active</StatusIndicator> },
                    { label: "Amazon Resource Name (ARN)", value: tableArn(table.name) },
                    { label: "Creation date", value: formatDate(table.createdAt) },
                  ]}
                />
              </Container>
            ),
          },
          {
            id: "items",
            label: "Explore items",
            content: (
              <Table
                items={table.items}
                trackBy="orderId"
                columnDefinitions={[
                  { id: "key", header: `${table.partitionKey} (${table.keyType})`, isRowHeader: true, cell: (item) => item.orderId },
                  { id: "execution", header: "executionName", cell: (item) => item.executionName },
                  { id: "recorded", header: "recordedAt", cell: (item) => item.recordedAt },
                ]}
                header={<Header counter={`(${table.items.length})`}>Items returned</Header>}
                empty={<EmptyState title="No items" body="The RecordOrder state writes one item per order ID." />}
              />
            ),
          },
          { id: "indexes", label: "Indexes", disabled: true, disabledReason: NOT_IN_LAB, content: null },
          { id: "monitor", label: "Monitor", disabled: true, disabledReason: NOT_IN_LAB, content: null },
        ]}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* SQS                                                                    */
/* ---------------------------------------------------------------------- */

function QueuesView({ sim, onCreate, onOpen }: { sim: SagaState; onCreate: () => void; onOpen: (name: string) => void }) {
  return (
    <ContentLayout header={<Header variant="h1">Queues</Header>}>
      <Table
        items={sim.queues}
        trackBy="name"
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (queue) => (
              <Button variant="inline-link" onClick={() => onOpen(queue.name)}>
                {queue.name}
              </Button>
            ),
          },
          { id: "type", header: "Type", cell: (queue) => queue.type },
          { id: "created", header: "Created", cell: (queue) => formatDate(queue.createdAt) },
          { id: "available", header: "Messages available", cell: (queue) => queue.messages.length },
          { id: "flight", header: "Messages in flight", cell: () => 0 },
        ]}
        header={
          <Header
            counter={`(${sim.queues.length})`}
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create queue
              </Button>
            }
          >
            Queues
          </Header>
        }
        empty={
          <EmptyState
            title="No queues"
            body={`Create ${DLQ_QUEUE} for failed orders and ${EVENTS_QUEUE} for completion events.`}
            action={<Button onClick={onCreate}>Create queue</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateQueueView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; type: QueueType }) => string | null;
}) {
  const [type, setType] = useState<QueueType>("Standard");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, type }));
  }
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Amazon SQS" }, { label: "Queues", onClick: onCancel }, { label: "Create queue" }]} />
        <Form
          header={<Header variant="h1">Create queue</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create queue" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Type" description="You can't change the queue type after you create a queue.">
                  <Tiles
                    ariaLabel="Queue type"
                    value={type}
                    onChange={({ detail }) => setType(detail.value as QueueType)}
                    items={[
                      { value: "Standard", label: "Standard", description: "At-least-once delivery, message ordering isn't preserved." },
                      { value: "FIFO", label: "FIFO", description: "First-in-first-out delivery, message ordering is preserved." },
                    ]}
                  />
                </FormField>
                <FormField label="Name" constraintText="A queue name is case-sensitive and can have up to 80 characters: letters, numbers, hyphens and underscores.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Enter a name" />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Configuration</Header>}>
              <Details
                columns={4}
                items={[
                  { label: "Visibility timeout", value: "30 seconds" },
                  { label: "Message retention period", value: "4 days" },
                  { label: "Delivery delay", value: "0 seconds" },
                  { label: "Maximum message size", value: "256 KB" },
                ]}
              />
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function QueueDetailView({ queue, onBack, onPurge }: { queue: Queue; onBack: () => void; onPurge: () => void }) {
  const [polled, setPolled] = useState(false);
  return (
    <ContentLayout
      header={
        <SpaceBetween size="m">
          <Crumbs items={[{ label: "Amazon SQS" }, { label: "Queues", onClick: onBack }, { label: queue.name }]} />
          <Header
            variant="h1"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Edit
                </Button>
                <Button onClick={onPurge} disabled={queue.messages.length === 0}>
                  Purge
                </Button>
              </SpaceBetween>
            }
          >
            {queue.name}
          </Header>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            items={[
              { label: "Name", value: queue.name },
              { label: "Type", value: queue.type },
              { label: "URL", value: queue.url },
              { label: "ARN", value: queue.arn },
              { label: "Created", value: formatDate(queue.createdAt) },
              { label: "Messages available", value: String(queue.messages.length) },
            ]}
          />
        </Container>
        <Container
          header={
            <Header variant="h2" description="Poll to see the messages waiting in the queue." actions={<Button onClick={() => setPolled(true)}>Poll for messages</Button>}>
              Receive messages
            </Header>
          }
        >
          {polled ? (
            queue.messages.length === 0 ? (
              <Box color="text-body-secondary">No messages available.</Box>
            ) : (
              <SpaceBetween size="s">
                <Table
                  variant="embedded"
                  items={queue.messages}
                  trackBy="id"
                  columnDefinitions={[
                    { id: "id", header: "ID", isRowHeader: true, cell: (message) => message.id },
                    { id: "sender", header: "Sent by", cell: (message) => message.sender },
                    { id: "summary", header: "Summary", cell: (message) => message.summary },
                    { id: "sent", header: "Sent", cell: (message) => formatDate(message.sentAt) },
                  ]}
                  header={<Header counter={`(${queue.messages.length})`}>Messages</Header>}
                />
                {queue.messages.map((message) => (
                  <ExpandableSection key={message.id} headerText={`Body: ${message.summary}`}>
                    <Code>{message.body}</Code>
                  </ExpandableSection>
                ))}
              </SpaceBetween>
            )
          ) : (
            <Box color="text-body-secondary">Choose Poll for messages.</Box>
          )}
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* EventBridge                                                            */
/* ---------------------------------------------------------------------- */

function RulesView({ sim, onCreate, onOpen }: { sim: SagaState; onCreate: () => void; onOpen: (name: string) => void }) {
  return (
    <ContentLayout header={<Header variant="h1" description="A rule watches for events on an event bus and sends them to targets.">Rules</Header>}>
      <Table
        items={sim.rules}
        trackBy="name"
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (rule) => (
              <Button variant="inline-link" onClick={() => onOpen(rule.name)}>
                {rule.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: () => <StatusIndicator type="success">Enabled</StatusIndicator> },
          { id: "type", header: "Type", cell: () => "Standard" },
          { id: "bus", header: "Event bus", cell: (rule) => rule.bus },
          { id: "target", header: "Target", cell: (rule) => `SQS queue: ${rule.targetQueue}` },
        ]}
        header={
          <Header
            counter={`(${sim.rules.length})`}
            description="Event bus: default"
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create rule
              </Button>
            }
          >
            Rules
          </Header>
        }
        empty={
          <EmptyState
            title="No rules"
            body="Create a rule that sends order-fulfillment status changes to order-events."
            action={<Button onClick={onCreate}>Create rule</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

const AWS_SERVICES: SelectProps.Option[] = [
  option("aws.states", "Step Functions"),
  option("aws.lambda", "Lambda"),
  option("aws.dynamodb", "DynamoDB"),
  option("aws.sqs", "SQS"),
];
const EVENT_TYPES: Record<string, string[]> = {
  "aws.states": [EVENT_DETAIL_TYPE, "AWS API Call via CloudTrail"],
  "aws.lambda": ["AWS API Call via CloudTrail"],
  "aws.dynamodb": ["AWS API Call via CloudTrail"],
  "aws.sqs": ["AWS API Call via CloudTrail"],
};

function CreateRuleView({
  sim,
  onCancel,
  onCreate,
}: {
  sim: SagaState;
  onCancel: () => void;
  onCreate: (input: CreateRuleInput) => string | null;
}) {
  const [form, setForm] = useState<CreateRuleInput>({
    name: "",
    description: "",
    source: "",
    detailType: "",
    stateMachineArn: "",
    statuses: [],
    targetQueue: "",
  });
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<CreateRuleInput>) => setForm((current) => ({ ...current, ...patch }));
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate(form));
  }
  const machineOptions = [option("", "Any state machine"), ...sim.stateMachines.map((machine) => option(machine.arn, machine.name))];
  const sfn = form.source === EVENT_SOURCE && form.detailType === EVENT_DETAIL_TYPE;
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Amazon EventBridge" }, { label: "Rules", onClick: onCancel }, { label: "Create rule" }]} />
        <Form
          header={<Header variant="h1" description="Define the rule, build the event pattern and choose the target.">Create rule</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create rule" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Rule detail</Header>}>
              <SpaceBetween size="l">
                <FormField label="Name" constraintText="Up to 64 characters: letters, numbers, periods, hyphens and underscores.">
                  <Input value={form.name} onChange={({ detail }) => update({ name: detail.value })} placeholder="Enter a name" />
                </FormField>
                <FormField label="Description - optional">
                  <Input value={form.description} onChange={({ detail }) => update({ description: detail.value })} />
                </FormField>
                <FormField label="Event bus">
                  <Input value="default" readOnly />
                </FormField>
                <FormField label="Rule type">
                  <RadioGroup
                    value="pattern"
                    onChange={() => undefined}
                    items={[
                      { value: "pattern", label: "Rule with an event pattern" },
                      { value: "schedule", label: "Schedule", disabled: true, description: NOT_IN_LAB },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="Events from AWS services on the default bus.">Event pattern</Header>}>
              <SpaceBetween size="l">
                <FormField label="AWS service">
                  <Select
                    selectedOption={AWS_SERVICES.find((entry) => entry.value === form.source) ?? null}
                    onChange={({ detail }) => update({ source: detail.selectedOption.value ?? "", detailType: "" })}
                    options={AWS_SERVICES}
                    placeholder="Select AWS service"
                  />
                </FormField>
                <FormField label="Event type">
                  <Select
                    selectedOption={form.detailType ? option(form.detailType) : null}
                    onChange={({ detail }) => update({ detailType: detail.selectedOption.value ?? "" })}
                    options={(EVENT_TYPES[form.source] ?? []).map((entry) => option(entry))}
                    placeholder="Select event type"
                    empty="Choose an AWS service first."
                  />
                </FormField>
                {sfn && (
                  <>
                    <SpaceBetween size="xxs">
                      <Box variant="awsui-key-label">Specific status(es)</Box>
                        {EXECUTION_STATUSES.map((status) => (
                          <Checkbox
                            key={status}
                            checked={form.statuses.includes(status)}
                            onChange={({ detail }) =>
                              update({
                                statuses: detail.checked ? [...form.statuses, status] : form.statuses.filter((entry) => entry !== status),
                              })
                            }
                          >
                          {status}
                        </Checkbox>
                      ))}
                    </SpaceBetween>
                    <FormField label="Specific state machine ARN(s)">
                      <Select
                        selectedOption={machineOptions.find((entry) => entry.value === form.stateMachineArn) ?? machineOptions[0]}
                        onChange={({ detail }) => update({ stateMachineArn: detail.selectedOption.value ?? "" })}
                        options={machineOptions}
                      />
                    </FormField>
                  </>
                )}
                <FormField label="Event pattern" description="Generated from your choices.">
                  <Code>{JSON.stringify(eventPattern(form), null, 2)}</Code>
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Target 1</Header>}>
              <SpaceBetween size="l">
                <FormField label="Target types">
                  <RadioGroup
                    value="service"
                    onChange={() => undefined}
                    items={[
                      { value: "service", label: "AWS service" },
                      { value: "bus", label: "EventBridge event bus", disabled: true, description: NOT_IN_LAB },
                    ]}
                  />
                </FormField>
                <FormField label="Select a target">
                  <Input value="SQS queue" readOnly />
                </FormField>
                <FormField label="Queue" description={`Create ${EVENTS_QUEUE} in SQS first.`}>
                  <Select
                    selectedOption={form.targetQueue ? option(form.targetQueue) : null}
                    onChange={({ detail }) => update({ targetQueue: detail.selectedOption.value ?? "" })}
                    options={sim.queues.map((queue) => option(queue.name))}
                    placeholder="Choose a queue"
                    empty="No queues. Create one in SQS."
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function RuleDetailView({ sim, ruleName, onBack }: { sim: SagaState; ruleName: string; onBack: () => void }) {
  const rule = findRule(sim, ruleName)!;
  const queue = findQueue(sim, rule.targetQueue);
  const pattern = eventPattern({
    source: rule.source,
    detailType: rule.detailType,
    stateMachineArn: rule.stateMachineArns[0] ?? "",
    statuses: rule.statuses,
  });
  return (
    <ContentLayout
      header={
        <SpaceBetween size="m">
          <Crumbs items={[{ label: "Amazon EventBridge" }, { label: "Rules", onClick: onBack }, { label: rule.name }]} />
          <Header variant="h1">{rule.name}</Header>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Rule details</Header>}>
          <Details
            items={[
              { label: "Rule name", value: rule.name },
              { label: "Status", value: <StatusIndicator type="success">Enabled</StatusIndicator> },
              { label: "Event bus name", value: rule.bus },
              { label: "Rule ARN", value: rule.arn },
              { label: "Description", value: rule.description || "-" },
              { label: "Events delivered", value: String(queue?.messages.filter((message) => message.sender === "EventBridge").length ?? 0) },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Event pattern</Header>}>
          <Code>{JSON.stringify(pattern, null, 2)}</Code>
        </Container>
        <Table
          variant="container"
          items={[{ name: rule.targetQueue }]}
          trackBy="name"
          columnDefinitions={[
            { id: "name", header: "Name", isRowHeader: true, cell: (target) => target.name },
            { id: "type", header: "Type", cell: () => "SQS queue" },
            { id: "arn", header: "ARN", cell: (target) => findQueue(sim, target.name)?.arn ?? "-" },
          ]}
          header={<Header>Targets</Header>}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}
