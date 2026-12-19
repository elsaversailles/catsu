"use client";
/**
 * Lab 8 on AWS: an event-driven invoice pipeline across four consoles.
 * Amazon S3 holds uploads and processed files, an EventBridge rule routes
 * Object Created events to an SQS queue with a dead-letter queue, and a
 * Lambda function polls the queue and writes summaries. The logic lives in
 * file-pipeline-aws-sim.ts; this file is the Cloudscape UI.
 */
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Multiselect from "@cloudscape-design/components/multiselect";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import Wizard from "@cloudscape-design/components/wizard";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addSqsTrigger,
  bucketArn,
  BUS_ARN,
  createBucket,
  createFunction,
  createInitialFilePipelineState,
  createQueue,
  DEFAULT_QUEUE_INPUT,
  deleteFunction,
  deleteQueue,
  deleteRule,
  deleteTrigger,
  filePipelineAwsResources,
  filePipelineAwsTasks,
  findBucket,
  findFunction,
  findQueue,
  findRole,
  findRule,
  formatDuration,
  functionArn,
  functionCode,
  messageKey,
  parsePattern,
  patternFromForm,
  patternMatches,
  patternSummary,
  policyAllowsRule,
  processedBucket,
  processPendingEvents,
  PROCESSOR_ROLE,
  queueArn,
  queueUrl,
  REGION,
  REGION_LABEL,
  roleArn,
  ruleArn,
  RUNTIMES,
  runtimeLabel,
  S3_EVENT_TYPES,
  SAMPLE_FILES,
  sampleEvent,
  saveRule,
  sendMessage,
  setBucketEventBridge,
  setFunctionRole,
  uploadsBucket,
  updateQueue,
  uploadSampleFiles,
  type Bucket,
  type FilePipelineState,
  type FunctionInput,
  type LambdaFunction,
  type Queue,
  type QueueInput,
  type QueueMessage,
  type QueueType,
  type Rule,
  type RuleInput,
  type SimResult,
  type TriggerInput,
} from "@/lib/console/wave2/file-pipeline-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { ConfirmModal, copyText, Crumbs, Details, NOT_IN_LAB, Status } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type BucketTab = "objects" | "properties";
type QueueTab = "triggers" | "dlq" | "policy";
type RuleTab = "pattern" | "targets" | "monitoring";
type FunctionTab = "code" | "monitor" | "configuration";

type View =
  | { name: "s3-buckets" }
  | { name: "s3-create" }
  | { name: "s3-bucket"; bucket: string; tab: BucketTab }
  | { name: "s3-upload"; bucket: string }
  | { name: "s3-eventbridge"; bucket: string }
  | { name: "sqs-queues" }
  | { name: "sqs-create" }
  | { name: "sqs-queue"; queue: string; tab: QueueTab }
  | { name: "sqs-edit"; queue: string }
  | { name: "sqs-messages"; queue: string }
  | { name: "eb-buses" }
  | { name: "eb-rules" }
  | { name: "eb-wizard"; editing?: string }
  | { name: "eb-rule"; rule: string; tab: RuleTab }
  | { name: "lambda-functions" }
  | { name: "lambda-create" }
  | { name: "lambda-function"; fn: string; tab: FunctionTab }
  | { name: "lambda-trigger"; fn: string }
  | { name: "lambda-role"; fn: string };

type Area = "s3" | "sqs" | "eb" | "lambda";

type Dialog =
  | { kind: "object"; bucket: string; key: string }
  | { kind: "message"; queue: string; id: string }
  | { kind: "delete-queue"; queue: string }
  | { kind: "delete-rule"; rule: string }
  | { kind: "delete-function"; fn: string }
  | null;

const AREAS: Record<Area, { productLabel: string; navTitle: string }> = {
  s3: { productLabel: "Amazon S3", navTitle: "Amazon S3" },
  sqs: { productLabel: "Amazon SQS", navTitle: "Amazon SQS" },
  eb: { productLabel: "Amazon EventBridge", navTitle: "Amazon EventBridge" },
  lambda: { productLabel: "Lambda", navTitle: "Lambda" },
};

const PROCESS_LABEL = "Process pending events (simulated)";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));
const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);
const info = <Link variant="info">Info</Link>;

function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          <Box variant="p" color="inherit">
            {text}
          </Box>
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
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

function ProcessButton({ sim, onProcess }: { sim: FilePipelineState; onProcess: () => void }) {
  return (
    <Button iconName="refresh" onClick={onProcess} ariaLabel={PROCESS_LABEL}>
      {PROCESS_LABEL}
      {sim.pendingEvents.length > 0 ? ` · ${sim.pendingEvents.length} waiting` : ""}
    </Button>
  );
}

/* ---------------------------------------------------------------------- */
/* The console                                                            */
/* ---------------------------------------------------------------------- */

export function FilePipelineAwsConsole() {
  const [sim, setSim] = useLabState<FilePipelineState>(createInitialFilePipelineState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "s3-buckets" },
    {
      entries: {
        s3: { name: "s3-buckets" },
        sqs: { name: "sqs-queues" },
        eventbridge: { name: "eb-rules" },
        lambda: { name: "lambda-functions" },
      },
    },
  );
  const { view, setView, go, setFlash } = state;
  const tasks = useMemo(() => filePipelineAwsTasks(sim), [sim]);
  const area = view.name.split("-")[0] as Area;

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = useCallback(
    (result: SimResult, success?: string, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      let message: Flash = success ? { kind: "success", message: success } : null;
      if (result.notice) {
        message = { kind: "warning", message: success ? `${success} ${result.notice}` : result.notice };
      }
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

  const processEvents = () => {
    const outcome = processPendingEvents(sim, nowIso());
    setSim(outcome.state);
    setFlash({ kind: outcome.tone, message: outcome.summary });
  };

  const copied = async (text: string) => {
    if (await copyText(text)) {
      setFlash({ kind: "success", message: `Copied ${text} to the clipboard.` });
    }
  };

  const navGroups: NavGroup[] = {
    s3: [
      {
        label: "Buckets",
        items: [
          { label: "General purpose buckets", active: true, onSelect: () => go({ name: "s3-buckets" }) },
          { label: "Directory buckets" },
          { label: "Table buckets" },
        ],
      },
      { label: "Access management", items: [{ label: "Access Points" }, { label: "IAM Access Analyzer" }] },
      { label: "Storage insights", items: [{ label: "Storage Lens" }, { label: "Batch Operations" }] },
    ],
    sqs: [{ label: "", items: [{ label: "Queues", active: true, onSelect: () => go({ name: "sqs-queues" }) }] }],
    eb: [
      { label: "", items: [{ label: "Getting started" }] },
      {
        label: "Buses",
        items: [
          { label: "Event buses", active: view.name === "eb-buses", onSelect: () => go({ name: "eb-buses" }) },
          { label: "Rules", active: view.name !== "eb-buses", onSelect: () => go({ name: "eb-rules" }) },
          { label: "Global endpoints" },
          { label: "Archives" },
          { label: "Replays" },
        ],
      },
      { label: "Pipes", items: [{ label: "Pipes" }] },
      { label: "Scheduler", items: [{ label: "Schedules" }, { label: "Schedule groups" }] },
      { label: "Integration", items: [{ label: "Partner event sources" }, { label: "API destinations" }] },
      { label: "Schema registry", items: [{ label: "Schemas" }] },
    ],
    lambda: [
      {
        label: "",
        items: [
          { label: "Dashboard" },
          { label: "Applications" },
          { label: "Functions", active: true, onSelect: () => go({ name: "lambda-functions" }) },
        ],
      },
      {
        label: "Additional resources",
        items: [{ label: "Code signing configurations" }, { label: "Event source mappings" }, { label: "Layers" }, { label: "Replicas" }],
      },
    ],
  }[area];

  const notFound = (what: string, back: View) => (
    <Alert type="error" header={`${what} not found`} action={<Button onClick={() => go(back)}>Go back</Button>}>
      It no longer exists.
    </Alert>
  );

  let content: ReactNode;
  switch (view.name) {
    case "s3-buckets":
      content = <BucketListView sim={sim} onCreate={() => go({ name: "s3-create" })} onOpen={(bucket) => go({ name: "s3-bucket", bucket, tab: "objects" })} />;
      break;
    case "s3-create":
      content = (
        <CreateBucketView
          onCancel={() => go({ name: "s3-buckets" })}
          onSubmit={(name) => run(createBucket(sim, { name }, nowIso()), `Successfully created bucket "${name.trim()}".`, { name: "s3-buckets" })}
        />
      );
      break;
    case "s3-bucket":
    case "s3-upload":
    case "s3-eventbridge": {
      const bucket = findBucket(sim, view.bucket);
      if (!bucket) {
        content = notFound("Bucket", { name: "s3-buckets" });
      } else if (view.name === "s3-bucket") {
        content = (
          <BucketDetailView
            sim={sim}
            bucket={bucket}
            tab={view.tab}
            onTab={(tab) => setView({ ...view, tab })}
            onBack={() => go({ name: "s3-buckets" })}
            onUpload={() => go({ name: "s3-upload", bucket: bucket.name })}
            onEditEventBridge={() => go({ name: "s3-eventbridge", bucket: bucket.name })}
            onOpenObject={(key) => setDialog({ kind: "object", bucket: bucket.name, key })}
            onProcess={processEvents}
          />
        );
      } else if (view.name === "s3-upload") {
        content = (
          <UploadView
            bucket={bucket}
            onBack={() => go({ name: "s3-buckets" })}
            onCancel={() => go({ name: "s3-bucket", bucket: bucket.name, tab: "objects" })}
            onSubmit={(keys) =>
              run(
                uploadSampleFiles(sim, bucket.name, keys, nowIso()),
                `Upload succeeded: ${keys.length} file(s) uploaded to s3://${bucket.name}.${bucket.eventBridge ? " Amazon S3 sent an Object Created event to EventBridge for each one." : ""}`,
                { name: "s3-bucket", bucket: bucket.name, tab: "objects" },
              )
            }
          />
        );
      } else {
        content = (
          <EditEventBridgeView
            bucket={bucket}
            onBack={() => go({ name: "s3-buckets" })}
            onCancel={() => go({ name: "s3-bucket", bucket: bucket.name, tab: "properties" })}
            onSubmit={(on) =>
              run(setBucketEventBridge(sim, bucket.name, on), "Successfully edited Amazon EventBridge settings.", {
                name: "s3-bucket",
                bucket: bucket.name,
                tab: "properties",
              })
            }
          />
        );
      }
      break;
    }
    case "sqs-queues":
      content = (
        <QueueListView
          sim={sim}
          onCreate={() => go({ name: "sqs-create" })}
          onOpen={(queue) => go({ name: "sqs-queue", queue, tab: "triggers" })}
          onEdit={(queue) => go({ name: "sqs-edit", queue })}
          onMessages={(queue) => go({ name: "sqs-messages", queue })}
          onDelete={(queue) => setDialog({ kind: "delete-queue", queue })}
        />
      );
      break;
    case "sqs-create":
      content = (
        <QueueFormView
          sim={sim}
          onCancel={() => go({ name: "sqs-queues" })}
          onSubmit={(input) => {
            const name = input.name.trim();
            return run(createQueue(sim, input, nowIso()), `Queue ${name} created successfully.`, { name: "sqs-queue", queue: name, tab: "triggers" });
          }}
        />
      );
      break;
    case "sqs-queue":
    case "sqs-edit":
    case "sqs-messages": {
      const queue = findQueue(sim, view.queue);
      if (!queue) {
        content = notFound("Queue", { name: "sqs-queues" });
      } else if (view.name === "sqs-queue") {
        content = (
          <QueueDetailView
            sim={sim}
            queue={queue}
            tab={view.tab}
            onTab={(tab) => setView({ ...view, tab })}
            onBack={() => go({ name: "sqs-queues" })}
            onEdit={() => go({ name: "sqs-edit", queue: queue.name })}
            onMessages={() => go({ name: "sqs-messages", queue: queue.name })}
            onDelete={() => setDialog({ kind: "delete-queue", queue: queue.name })}
            onOpenQueue={(name) => go({ name: "sqs-queue", queue: name, tab: "triggers" })}
            onOpenFunction={(fn) => go({ name: "lambda-function", fn, tab: "configuration" })}
            onProcess={processEvents}
          />
        );
      } else if (view.name === "sqs-edit") {
        content = (
          <QueueFormView
            sim={sim}
            queue={queue}
            onCancel={() => go({ name: "sqs-queue", queue: queue.name, tab: "triggers" })}
            onSubmit={(input) =>
              run(updateQueue(sim, queue.name, { ...input, policy: input.policy ?? queue.policy }), `Queue ${queue.name} edited successfully.`, {
                name: "sqs-queue",
                queue: queue.name,
                tab: "triggers",
              })
            }
          />
        );
      } else {
        content = (
          <MessagesView
            queue={queue}
            onBack={() => go({ name: "sqs-queues" })}
            onQueue={() => go({ name: "sqs-queue", queue: queue.name, tab: "triggers" })}
            onSend={(body) => run(sendMessage(sim, queue.name, body, nowIso()), "Your message has been sent and is ready to be received.")}
            onOpenMessage={(id) => setDialog({ kind: "message", queue: queue.name, id })}
          />
        );
      }
      break;
    }
    case "eb-buses":
      content = <EventBusesView sim={sim} onRules={() => go({ name: "eb-rules" })} />;
      break;
    case "eb-rules":
      content = (
        <RuleListView
          sim={sim}
          onCreate={() => go({ name: "eb-wizard" })}
          onOpen={(rule) => go({ name: "eb-rule", rule, tab: "pattern" })}
          onEdit={(rule) => go({ name: "eb-wizard", editing: rule })}
          onDelete={(rule) => setDialog({ kind: "delete-rule", rule })}
        />
      );
      break;
    case "eb-wizard": {
      const existing = view.editing ? findRule(sim, view.editing) : undefined;
      content = (
        <RuleWizardView
          key={view.editing ?? "new"}
          sim={sim}
          existing={existing}
          onCancel={() => go(existing ? { name: "eb-rule", rule: existing.name, tab: "pattern" } : { name: "eb-rules" })}
          onSubmit={(input) => {
            const name = existing?.name ?? input.name.trim();
            return run(
              saveRule(sim, input, nowIso(), existing?.name),
              existing ? `Rule ${name} was updated.` : `Rule ${name} was created successfully.`,
              { name: "eb-rule", rule: name, tab: "pattern" },
            );
          }}
        />
      );
      break;
    }
    case "eb-rule": {
      const rule = findRule(sim, view.rule);
      content = rule ? (
        <RuleDetailView
          sim={sim}
          rule={rule}
          tab={view.tab}
          onTab={(tab) => setView({ ...view, tab })}
          onBack={() => go({ name: "eb-rules" })}
          onEdit={() => go({ name: "eb-wizard", editing: rule.name })}
          onDelete={() => setDialog({ kind: "delete-rule", rule: rule.name })}
          onOpenQueue={(queue) => go({ name: "sqs-queue", queue, tab: "policy" })}
        />
      ) : (
        notFound("Rule", { name: "eb-rules" })
      );
      break;
    }
    case "lambda-functions":
      content = (
        <FunctionListView
          sim={sim}
          onCreate={() => go({ name: "lambda-create" })}
          onOpen={(fn) => go({ name: "lambda-function", fn, tab: "code" })}
          onDelete={(fn) => setDialog({ kind: "delete-function", fn })}
        />
      );
      break;
    case "lambda-create":
      content = (
        <CreateFunctionView
          sim={sim}
          onCancel={() => go({ name: "lambda-functions" })}
          onSubmit={(input) => {
            const name = input.name.trim();
            return run(createFunction(sim, input, nowIso()), `Successfully created the function ${name}. You can now change its code and configuration.`, {
              name: "lambda-function",
              fn: name,
              tab: "code",
            });
          }}
        />
      );
      break;
    case "lambda-function":
    case "lambda-trigger":
    case "lambda-role": {
      const fn = findFunction(sim, view.fn);
      if (!fn) {
        content = notFound("Function", { name: "lambda-functions" });
      } else if (view.name === "lambda-function") {
        content = (
          <FunctionDetailView
            sim={sim}
            fn={fn}
            tab={view.tab}
            onTab={(tab) => setView({ ...view, tab })}
            onBack={() => go({ name: "lambda-functions" })}
            onAddTrigger={() => go({ name: "lambda-trigger", fn: fn.name })}
            onEditRole={() => go({ name: "lambda-role", fn: fn.name })}
            onDeleteTrigger={(uuid) => run(deleteTrigger(sim, fn.name, uuid), "The trigger was deleted.")}
            onOpenQueue={(queue) => go({ name: "sqs-queue", queue, tab: "triggers" })}
            onCopy={(text) => void copied(text)}
            onProcess={processEvents}
          />
        );
      } else if (view.name === "lambda-trigger") {
        content = (
          <AddTriggerView
            sim={sim}
            fn={fn}
            onBack={() => go({ name: "lambda-functions" })}
            onCancel={() => go({ name: "lambda-function", fn: fn.name, tab: "code" })}
            onSubmit={(input) =>
              run(
                addSqsTrigger(sim, fn.name, input, nowIso()),
                `The trigger ${input.queue} was successfully added to function ${fn.name}. The trigger is in a ${input.enabled ? "enabled" : "disabled"} state.`,
                { name: "lambda-function", fn: fn.name, tab: "configuration" },
              )
            }
          />
        );
      } else {
        content = (
          <EditRoleView
            sim={sim}
            fn={fn}
            onBack={() => go({ name: "lambda-functions" })}
            onCancel={() => go({ name: "lambda-function", fn: fn.name, tab: "configuration" })}
            onSubmit={(role) =>
              run(setFunctionRole(sim, fn.name, role), `Successfully updated the function ${fn.name}.`, { name: "lambda-function", fn: fn.name, tab: "configuration" })
            }
          />
        );
      }
      break;
    }
  }

  return (
    <AwsConsoleFrame
      labId="file-pipeline"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={AREAS[area].productLabel}
      navTitle={AREAS[area].navTitle}
      regionLabel={area === "s3" ? "Global" : REGION_LABEL}
      navGroups={navGroups}
      resources={() => filePipelineAwsResources(sim)}
    >
      {content}
      <Dialogs sim={sim} dialog={dialog} onClose={() => setDialog(null)} run={run} setFlash={setFlash} />
    </AwsConsoleFrame>
  );
}

function Dialogs({
  sim,
  dialog,
  onClose,
  run,
  setFlash,
}: {
  sim: FilePipelineState;
  dialog: Dialog;
  onClose: () => void;
  run: (result: SimResult, success?: string, next?: View) => string | null;
  setFlash: (flash: Flash) => void;
}) {
  if (!dialog) {
    return null;
  }
  if (dialog.kind === "object") {
    const object = findBucket(sim, dialog.bucket)?.objects.find((item) => item.key === dialog.key);
    if (!object) {
      return null;
    }
    return (
      <Modal
        visible
        size="large"
        header={object.key}
        onDismiss={onClose}
        closeAriaLabel="Close dialog"
        footer={
          <Box float="right">
            <Button onClick={onClose}>Close</Button>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Details
            items={[
              { label: "S3 URI", value: `s3://${dialog.bucket}/${object.key}` },
              { label: "Type", value: object.contentType },
              { label: "Size", value: formatSize(object.size) },
            ]}
          />
          <FormField label="Object contents" stretch>
            <Textarea value={object.body} readOnly rows={Math.min(14, object.body.split("\n").length + 1)} />
          </FormField>
        </SpaceBetween>
      </Modal>
    );
  }
  if (dialog.kind === "message") {
    const queue = findQueue(sim, dialog.queue);
    const message = queue?.messages.find((item) => item.id === dialog.id);
    if (!queue || !message) {
      return null;
    }
    let body = message.body;
    try {
      body = JSON.stringify(JSON.parse(message.body), null, 2);
    } catch {
      // Not JSON: show it as sent.
    }
    return (
      <Modal
        visible
        size="large"
        header={`Message: ${message.id}`}
        onDismiss={onClose}
        closeAriaLabel="Close dialog"
        footer={
          <Box float="right">
            <Button onClick={onClose}>Done</Button>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Details
            items={[
              { label: "Message ID", value: message.id },
              { label: "Receive count", value: String(message.receiveCount) },
              { label: "Sent", value: formatDate(message.sentAt) },
              ...(message.movedFrom ? [{ label: "Dead-letter queue source", value: message.movedFrom }] : []),
            ]}
          />
          <FormField label="Body" stretch>
            <Textarea value={body} readOnly rows={16} />
          </FormField>
        </SpaceBetween>
      </Modal>
    );
  }
  if (dialog.kind === "delete-queue") {
    return (
      <ConfirmModal
        title={`Delete queue: ${dialog.queue}`}
        description="Deleting the queue deletes its messages too. Any Lambda triggers on it stop working. You can't undo this."
        phrase="delete"
        confirmLabel="Delete"
        onClose={onClose}
        onConfirm={() => {
          const error = run(deleteQueue(sim, dialog.queue), `Queue ${dialog.queue} was deleted.`, { name: "sqs-queues" });
          if (error) {
            setFlash({ kind: "error", message: error });
          }
          onClose();
        }}
      />
    );
  }
  if (dialog.kind === "delete-rule") {
    return (
      <ConfirmModal
        title={`Delete rule ${dialog.rule}?`}
        description="The rule stops matching events and its targets stop receiving them."
        phrase="delete"
        confirmLabel="Delete"
        onClose={onClose}
        onConfirm={() => {
          run(deleteRule(sim, dialog.rule), `Rule ${dialog.rule} was deleted.`, { name: "eb-rules" });
          onClose();
        }}
      />
    );
  }
  return (
    <ConfirmModal
      title={`Delete function ${dialog.fn}`}
      description="Deleting a function permanently removes its code and triggers. Its execution role and log group stay."
      phrase="confirm"
      confirmLabel="Delete"
      onClose={onClose}
      onConfirm={() => {
        run(deleteFunction(sim, dialog.fn), `Successfully deleted function ${dialog.fn}.`, { name: "lambda-functions" });
        onClose();
      }}
    />
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon S3                                                              */
/* ---------------------------------------------------------------------- */

function BucketListView({ sim, onCreate, onOpen }: { sim: FilePipelineState; onCreate: () => void; onOpen: (name: string) => void }) {
  const [selected, setSelected] = useState<Bucket[]>([]);
  const current = selected[0] ? findBucket(sim, selected[0].name) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Amazon S3" }, { label: "Buckets" }]} />} header={<Header variant="h1">Buckets</Header>}>
      <Table
        variant="container"
        items={sim.buckets}
        trackBy="name"
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        ariaLabels={{ selectionGroupLabel: "Bucket selection", itemSelectionLabel: (_, bucket) => `Select ${bucket.name}`, tableLabel: "General purpose buckets" }}
        header={
          <Header
            variant="h2"
            counter={`(${sim.buckets.length})`}
            info={info}
            description="Buckets are containers for data stored in S3."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled={!current} disabledReason={current ? undefined : "Select a bucket"} iconName="copy">
                  Copy ARN
                </Button>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Empty
                </Button>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Delete
                </Button>
                <Button variant="primary" onClick={onCreate}>
                  Create bucket
                </Button>
              </SpaceBetween>
            }
          >
            General purpose buckets
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (bucket) => (
              <Button variant="inline-link" onClick={() => onOpen(bucket.name)}>
                {bucket.name}
              </Button>
            ),
          },
          { id: "region", header: "AWS Region", cell: () => `${REGION_LABEL} ${REGION}` },
          { id: "created", header: "Creation date", cell: (bucket) => formatDate(bucket.createdAt) },
        ]}
        empty={<EmptyState title="No buckets" text="You don't have any buckets." action={<Button onClick={onCreate}>Create bucket</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateBucketView({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (name: string) => string | null }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit(name));
  }
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onCancel }, { label: "Buckets", onClick: onCancel }, { label: "Create bucket" }]} />}
      header={
        <Header variant="h1" info={info} description="Buckets are containers for data stored in S3.">
          Create bucket
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form actions={<FormButtons onCancel={onCancel} submitLabel="Create bucket" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">General configuration</Header>}>
              <SpaceBetween size="l">
                <Details columns={1} items={[{ label: "AWS Region", value: `${REGION_LABEL} ${REGION}` }]} />
                <FormField label="Bucket type" info={info}>
                  <Tiles
                    value="general"
                    items={[
                      { value: "general", label: "General purpose", description: "Recommended for most use cases and access patterns." },
                      { value: "directory", label: "Directory", description: "For low-latency use cases. Not part of this lab.", disabled: true },
                    ]}
                  />
                </FormField>
                <FormField
                  label="Bucket name"
                  info={info}
                  description='Bucket names must be unique across every AWS account. For this lab, include "uploads" in one name and "processed" in the other.'
                  constraintText="Bucket names must be 3 to 63 characters and unique within the global namespace. They can contain only lowercase letters, numbers, dots (.) and hyphens (-)."
                  errorText={error}
                >
                  <Input
                    value={name}
                    onChange={({ detail }) => {
                      setName(detail.value);
                      setError(null);
                    }}
                    placeholder="myawesomebucket"
                    autoComplete={false}
                    spellcheck={false}
                    invalid={Boolean(error)}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Object Ownership</Header>}>
              <Box variant="p">
                <Box variant="strong">ACLs disabled (recommended).</Box> All objects in this bucket are owned by this account, and access is managed with policies.
              </Box>
            </Container>
            <Container header={<Header variant="h2">Block Public Access settings for this bucket</Header>}>
              <Status tone="ok">Block all public access: On</Status>
            </Container>
            <Container header={<Header variant="h2">Default encryption</Header>}>
              <Box variant="p">Server-side encryption with Amazon S3 managed keys (SSE-S3).</Box>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function BucketDetailView({
  sim,
  bucket,
  tab,
  onTab,
  onBack,
  onUpload,
  onEditEventBridge,
  onOpenObject,
  onProcess,
}: {
  sim: FilePipelineState;
  bucket: Bucket;
  tab: BucketTab;
  onTab: (tab: BucketTab) => void;
  onBack: () => void;
  onUpload: () => void;
  onEditEventBridge: () => void;
  onOpenObject: (key: string) => void;
  onProcess: () => void;
}) {
  const objects = (
    <Table
      variant="container"
      items={bucket.objects}
      trackBy="key"
      ariaLabels={{ tableLabel: "Objects" }}
      header={
        <Header
          variant="h2"
          counter={`(${bucket.objects.length})`}
          info={info}
          description={
            bucket.eventBridge
              ? "Objects are the files stored in this bucket. Each upload sends an Object Created event to EventBridge."
              : "Objects are the files stored in this bucket."
          }
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <ProcessButton sim={sim} onProcess={onProcess} />
              <Button variant="primary" iconName="upload" onClick={onUpload}>
                Upload
              </Button>
            </SpaceBetween>
          }
        >
          Objects
        </Header>
      }
      columnDefinitions={[
        {
          id: "name",
          header: "Name",
          isRowHeader: true,
          cell: (object) => (
            <Button variant="inline-link" onClick={() => onOpenObject(object.key)}>
              {object.key}
            </Button>
          ),
        },
        { id: "type", header: "Type", cell: (object) => object.key.split(".").pop() },
        { id: "modified", header: "Last modified", cell: (object) => formatDate(object.lastModified) },
        { id: "size", header: "Size", cell: (object) => formatSize(object.size) },
        { id: "class", header: "Storage class", cell: () => "Standard" },
      ]}
      empty={<EmptyState title="No objects" text="You don't have any objects in this bucket." action={<Button onClick={onUpload}>Upload</Button>} />}
    />
  );
  const properties = (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Bucket overview</Header>}>
        <Details
          items={[
            { label: "AWS Region", value: `${REGION_LABEL} ${REGION}` },
            { label: "Amazon Resource Name (ARN)", value: bucketArn(bucket.name) },
            { label: "Creation date", value: formatDate(bucket.createdAt) },
          ]}
        />
      </Container>
      <Container header={<Header variant="h2" description="Send S3 notifications to specific destinations like SNS, SQS or Lambda.">Event notifications</Header>}>
        <Box color="text-body-secondary">No event notifications. This lab routes events with Amazon EventBridge instead.</Box>
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            info={info}
            description="For additional capabilities, use Amazon EventBridge to build event-driven applications at scale using S3 event notifications."
            actions={<Button onClick={onEditEventBridge}>Edit</Button>}
          >
            Amazon EventBridge
          </Header>
        }
      >
        <Details
          columns={1}
          items={[
            {
              label: "Send notifications to Amazon EventBridge for all events in this bucket",
              value: <Status tone={bucket.eventBridge ? "ok" : "stopped"}>{bucket.eventBridge ? "On" : "Off"}</Status>,
            },
          ]}
        />
      </Container>
    </SpaceBetween>
  );
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: "Buckets", onClick: onBack }, { label: bucket.name }]} />}
      header={
        <Header variant="h1" info={info}>
          {bucket.name}
        </Header>
      }
    >
      <Tabs
        ariaLabel="Bucket settings"
        activeTabId={tab}
        onChange={({ detail }) => onTab(detail.activeTabId as BucketTab)}
        tabs={[
          { id: "objects", label: "Objects", content: objects },
          { id: "properties", label: "Properties", content: properties },
          { id: "permissions", label: "Permissions", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "metrics", label: "Metrics", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "management", label: "Management", disabled: true, disabledReason: NOT_IN_LAB },
          { id: "access-points", label: "Access Points", disabled: true, disabledReason: NOT_IN_LAB },
        ]}
      />
    </ContentLayout>
  );
}

function EditEventBridgeView({
  bucket,
  onBack,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (on: boolean) => string | null;
}) {
  const [on, setOn] = useState(bucket.eventBridge);
  const [error, setError] = useState<string | null>(null);
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: "Buckets", onClick: onBack }, { label: bucket.name, onClick: onCancel }, { label: "Edit Amazon EventBridge" }]} />
      }
      header={<Header variant="h1">Edit Amazon EventBridge</Header>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSubmit(on));
        }}
        noValidate
      >
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Save changes" />}>
          <Container header={<Header variant="h2" info={info}>Amazon EventBridge</Header>}>
            <FormField
              label="Send notifications to Amazon EventBridge for all events in this bucket"
              description="S3 sends every event in this bucket, like Object Created and Object Deleted, to the default event bus. EventBridge rules decide what happens next."
            >
              <RadioGroup
                value={on ? "on" : "off"}
                onChange={({ detail }) => setOn(detail.value === "on")}
                items={[
                  { value: "off", label: "Off" },
                  { value: "on", label: "On" },
                ]}
              />
            </FormField>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function UploadView({
  bucket,
  onBack,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (keys: string[]) => string | null;
}) {
  const [keys, setKeys] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const files = SAMPLE_FILES.filter((file) => keys.includes(file.key));
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3", onClick: onBack }, { label: bucket.name, onClick: onCancel }, { label: "Upload" }]} />}
      header={
        <Header variant="h1" info={info} description="Add the files you want to upload to S3.">
          Upload
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSubmit(keys));
        }}
        noValidate
      >
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Upload" />}>
          <SpaceBetween size="l">
            <Container
              header={
                <Header variant="h2" description="This sandbox can't read files from your computer. Pick the finance team's invoices instead.">
                  Lab sample files (simulated)
                </Header>
              }
            >
              <SpaceBetween size="s">
                {SAMPLE_FILES.map((file) => (
                  <Checkbox
                    key={file.key}
                    checked={keys.includes(file.key)}
                    description={file.description}
                    onChange={({ detail }) => {
                      setError(null);
                      setKeys((current) => (detail.checked ? [...current, file.key] : current.filter((key) => key !== file.key)));
                    }}
                  >
                    {file.key}
                  </Checkbox>
                ))}
              </SpaceBetween>
            </Container>
            <Table
              variant="container"
              items={files}
              trackBy="key"
              ariaLabels={{ tableLabel: "Files and folders" }}
              header={
                <Header variant="h2" counter={`(${files.length})`} description="All files and folders in this table will be uploaded.">
                  Files and folders
                </Header>
              }
              columnDefinitions={[
                { id: "name", header: "Name", isRowHeader: true, cell: (file) => file.key },
                { id: "type", header: "Type", cell: (file) => file.contentType },
                { id: "size", header: "Size", cell: (file) => formatSize(new TextEncoder().encode(file.body).length) },
              ]}
              empty={<EmptyState title="No files or folders" text="You have not chosen any files or folders to upload." />}
            />
            <Container header={<Header variant="h2">Destination</Header>}>
              <Details
                columns={2}
                items={[
                  { label: "Destination", value: `s3://${bucket.name}` },
                  {
                    label: "Amazon EventBridge",
                    value: bucket.eventBridge ? "Uploads send Object Created events" : "Off: uploads don't send events",
                  },
                ]}
              />
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon SQS                                                             */
/* ---------------------------------------------------------------------- */

function QueueListView({
  sim,
  onCreate,
  onOpen,
  onEdit,
  onMessages,
  onDelete,
}: {
  sim: FilePipelineState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onEdit: (name: string) => void;
  onMessages: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [selected, setSelected] = useState<Queue[]>([]);
  const current = selected[0] ? findQueue(sim, selected[0].name) : undefined;
  const pick = "Select a queue";
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Amazon SQS" }, { label: "Queues" }]} />}>
      <Table
        variant="full-page"
        items={sim.queues}
        trackBy="name"
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        ariaLabels={{ selectionGroupLabel: "Queue selection", itemSelectionLabel: (_, queue) => `Select ${queue.name}`, tableLabel: "Queues" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.queues.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled={!current} disabledReason={pick} onClick={() => current && onEdit(current.name)}>
                  Edit
                </Button>
                <Button disabled={!current} disabledReason={pick} onClick={() => current && onDelete(current.name)}>
                  Delete
                </Button>
                <Button disabled={!current} disabledReason={pick} onClick={() => current && onMessages(current.name)}>
                  Send and receive messages
                </Button>
                <Button variant="primary" onClick={onCreate}>
                  Create queue
                </Button>
              </SpaceBetween>
            }
          >
            Queues
          </Header>
        }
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
          { id: "type", header: "Type", cell: (queue) => (queue.type === "fifo" ? "FIFO" : "Standard") },
          { id: "created", header: "Created", cell: (queue) => formatDate(queue.createdAt) },
          { id: "available", header: "Messages available", cell: (queue) => queue.messages.length },
          { id: "flight", header: "Messages in flight", cell: () => 0 },
          { id: "encryption", header: "Encryption", cell: () => "Amazon SQS key (SSE-SQS)" },
        ]}
        empty={<EmptyState title="No queues" text="You don't have any queues in this Region." action={<Button onClick={onCreate}>Create queue</Button>} />}
      />
    </ContentLayout>
  );
}

type TimeUnit = "seconds" | "minutes" | "hours" | "days";
const UNIT_SECONDS: Record<TimeUnit, number> = { seconds: 1, minutes: 60, hours: 3600, days: 86400 };
const UNIT_LABEL: Record<TimeUnit, string> = { seconds: "Seconds", minutes: "Minutes", hours: "Hours", days: "Days" };
interface DurationValue {
  amount: string;
  unit: TimeUnit;
}

function toDuration(seconds: number, units: TimeUnit[]): DurationValue {
  const unit = [...units].reverse().find((item) => seconds > 0 && seconds % UNIT_SECONDS[item] === 0) ?? units[0];
  return { amount: String(seconds / UNIT_SECONDS[unit]), unit };
}

const fromDuration = (value: DurationValue) => (value.amount.trim() === "" ? Number.NaN : Number(value.amount) * UNIT_SECONDS[value.unit]);

function DurationField({
  label,
  constraint,
  value,
  units,
  onChange,
}: {
  label: string;
  constraint: string;
  value: DurationValue;
  units: TimeUnit[];
  onChange: (value: DurationValue) => void;
}) {
  const options = units.map((unit) => ({ value: unit, label: UNIT_LABEL[unit] }));
  return (
    <FormField label={label} info={info} constraintText={constraint}>
      <SpaceBetween direction="horizontal" size="xs">
        <Input type="number" value={value.amount} onChange={({ detail }) => onChange({ ...value, amount: detail.value })} />
        <Select
          selectedOption={options.find((option) => option.value === value.unit) ?? null}
          onChange={({ detail }) => onChange({ ...value, unit: detail.selectedOption.value as TimeUnit })}
          options={options}
        />
      </SpaceBetween>
    </FormField>
  );
}

function QueueFormView({
  sim,
  queue,
  onCancel,
  onSubmit,
}: {
  sim: FilePipelineState;
  queue?: Queue;
  onCancel: () => void;
  onSubmit: (input: QueueInput & { policy?: string }) => string | null;
}) {
  const start = queue
    ? {
        ...DEFAULT_QUEUE_INPUT,
        ...queue,
        dlqEnabled: Boolean(queue.dlq),
        dlqQueue: queue.dlq?.queue ?? "",
        maxReceiveCount: queue.dlq?.maxReceiveCount ?? DEFAULT_QUEUE_INPUT.maxReceiveCount,
      }
    : DEFAULT_QUEUE_INPUT;
  const [type, setType] = useState<QueueType>(start.type);
  const [name, setName] = useState(start.name);
  const [visibility, setVisibility] = useState(toDuration(start.visibilityTimeout, ["seconds", "minutes", "hours"]));
  const [retention, setRetention] = useState(toDuration(start.retentionPeriod, ["minutes", "hours", "days"]));
  const [delay, setDelay] = useState(toDuration(start.deliveryDelay, ["seconds", "minutes"]));
  const [maxSize, setMaxSize] = useState(String(start.maxMessageSize));
  const [wait, setWait] = useState(String(start.receiveWaitTime));
  const [dlqEnabled, setDlqEnabled] = useState(start.dlqEnabled);
  const [dlqQueue, setDlqQueue] = useState(start.dlqQueue);
  const [maxReceives, setMaxReceives] = useState(String(start.maxReceiveCount));
  const [policy, setPolicy] = useState(queue?.policy ?? "");
  const [error, setError] = useState<string | null>(null);
  const dlqOptions: SelectProps.Option[] = sim.queues
    .filter((item) => item.name !== queue?.name && item.name !== name.trim())
    .map((item) => ({ value: item.name, label: queueArn(item.name), description: item.type === "fifo" ? "FIFO" : "Standard" }));
  const title = queue ? `Edit ${queue.name}` : "Create queue";
  const toNumber = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(
      onSubmit({
        name,
        type,
        visibilityTimeout: fromDuration(visibility),
        retentionPeriod: fromDuration(retention),
        deliveryDelay: fromDuration(delay),
        receiveWaitTime: toNumber(wait),
        maxMessageSize: toNumber(maxSize),
        dlqEnabled,
        dlqQueue,
        maxReceiveCount: toNumber(maxReceives),
        policy: queue ? policy : undefined,
      }),
    );
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[{ label: "Amazon SQS", onClick: onCancel }, { label: "Queues", onClick: onCancel }, ...(queue ? [{ label: queue.name, onClick: onCancel }] : []), { label: queue ? "Edit queue" : "Create queue" }]}
        />
      }
      header={
        <Header variant="h1" info={info}>
          {title}
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel={queue ? "Save" : "Create queue"} />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Type" info={info} description="Choose the queue type for your application or cloud infrastructure. You can't change it after you create the queue.">
                  <Tiles
                    value={type}
                    onChange={({ detail }) => setType(detail.value as QueueType)}
                    columns={2}
                    items={[
                      {
                        value: "standard",
                        label: "Standard",
                        description: "At-least-once delivery, message ordering isn't preserved. Nearly unlimited throughput.",
                        disabled: Boolean(queue),
                      },
                      {
                        value: "fifo",
                        label: "FIFO",
                        description: "First-in-first-out delivery, message ordering is preserved. Exactly-once processing.",
                        disabled: Boolean(queue),
                      },
                    ]}
                  />
                </FormField>
                <FormField
                  label="Name"
                  constraintText={`A queue name is case-sensitive and can have up to 80 characters: alphanumeric characters, hyphens (-) and underscores (_).${type === "fifo" ? ' FIFO queue names must end with ".fifo".' : ""}`}
                >
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Enter a name for the queue" disabled={Boolean(queue)} autoComplete={false} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container
              header={
                <Header variant="h2" description="Set the maximum message size, visibility to other consumers and message retention.">
                  Configuration
                </Header>
              }
            >
              <SpaceBetween size="l">
                <DurationField
                  label="Visibility timeout"
                  constraint="Should be between 0 seconds and 12 hours. For a Lambda trigger, AWS recommends at least 6 times the function timeout."
                  value={visibility}
                  units={["seconds", "minutes", "hours"]}
                  onChange={setVisibility}
                />
                <DurationField label="Message retention period" constraint="Should be between 1 minute and 14 days." value={retention} units={["minutes", "hours", "days"]} onChange={setRetention} />
                <DurationField label="Delivery delay" constraint="Should be between 0 seconds and 15 minutes." value={delay} units={["seconds", "minutes"]} onChange={setDelay} />
                <FormField label="Maximum message size" info={info} constraintText="Should be between 1 KB and 256 KB.">
                  <Input type="number" value={maxSize} onChange={({ detail }) => setMaxSize(detail.value)} />
                </FormField>
                <FormField label="Receive message wait time" info={info} constraintText="Should be between 0 and 20 seconds.">
                  <Input type="number" value={wait} onChange={({ detail }) => setWait(detail.value)} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Encryption</Header>}>
              <Box variant="p">Server-side encryption is enabled with an Amazon SQS key (SSE-SQS).</Box>
            </Container>
            <Container
              header={
                <Header variant="h2" description="Define who can access your queue.">
                  Access policy
                </Header>
              }
            >
              {queue ? (
                <FormField label="Access policy (JSON)" description="The resource-based policy for this queue. EventBridge needs an Allow statement for sqs:SendMessage." stretch>
                  <Textarea value={policy} onChange={({ detail }) => setPolicy(detail.value)} rows={16} spellcheck={false} />
                </FormField>
              ) : (
                <SpaceBetween size="s">
                  <RadioGroup
                    value="basic"
                    items={[
                      { value: "basic", label: "Basic", description: "Use simple criteria to define a basic access policy." },
                      { value: "advanced", label: "Advanced", description: "Edit the JSON after you create the queue.", disabled: true },
                    ]}
                  />
                  <Box color="text-body-secondary">
                    Only the queue owner can send and receive messages. When you add this queue as an EventBridge rule target, the EventBridge console can add a statement that lets the rule send messages.
                  </Box>
                </SpaceBetween>
              )}
            </Container>
            <Container
              header={
                <Header variant="h2" description="Send undeliverable messages to a dead-letter queue." info={info}>
                  Dead-letter queue - optional
                </Header>
              }
            >
              <SpaceBetween size="l">
                <FormField label="Set this queue to receive undeliverable messages.">
                  <RadioGroup
                    value={dlqEnabled ? "enabled" : "disabled"}
                    onChange={({ detail }) => setDlqEnabled(detail.value === "enabled")}
                    items={[
                      { value: "disabled", label: "Disabled" },
                      { value: "enabled", label: "Enabled" },
                    ]}
                  />
                </FormField>
                {dlqEnabled && (
                  <>
                    <FormField label="Choose queue" description="The queue that receives messages that couldn't be processed. It must already exist and be the same type.">
                      <Select
                        selectedOption={dlqOptions.find((option) => option.value === dlqQueue) ?? null}
                        onChange={({ detail }) => setDlqQueue(detail.selectedOption.value ?? "")}
                        options={dlqOptions}
                        placeholder="Choose a queue"
                        empty="No other queues. Create the dead-letter queue first."
                      />
                    </FormField>
                    <FormField label="Maximum receives" constraintText="Should be between 1 and 1,000. After this many receives, SQS moves the message to the dead-letter queue.">
                      <Input type="number" value={maxReceives} onChange={({ detail }) => setMaxReceives(detail.value)} />
                    </FormField>
                  </>
                )}
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function QueueDetailView({
  sim,
  queue,
  tab,
  onTab,
  onBack,
  onEdit,
  onMessages,
  onDelete,
  onOpenQueue,
  onOpenFunction,
  onProcess,
}: {
  sim: FilePipelineState;
  queue: Queue;
  tab: QueueTab;
  onTab: (tab: QueueTab) => void;
  onBack: () => void;
  onEdit: () => void;
  onMessages: () => void;
  onDelete: () => void;
  onOpenQueue: (name: string) => void;
  onOpenFunction: (name: string) => void;
  onProcess: () => void;
}) {
  const triggers = sim.functions.flatMap((fn) => fn.triggers.filter((trigger) => trigger.queue === queue.name).map((trigger) => ({ fn, trigger })));
  const sources = sim.queues.filter((item) => item.dlq?.queue === queue.name);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon SQS", onClick: onBack }, { label: "Queues", onClick: onBack }, { label: queue.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onEdit}>Edit</Button>
              <Button onClick={onDelete}>Delete</Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Purge
              </Button>
              <Button variant="primary" onClick={onMessages}>
                Send and receive messages
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Start DLQ redrive
              </Button>
            </SpaceBetween>
          }
        >
          {queue.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2" actions={<ProcessButton sim={sim} onProcess={onProcess} />}>Details</Header>}>
          <Details
            columns={3}
            items={[
              { label: "Name", value: queue.name },
              { label: "Type", value: queue.type === "fifo" ? "FIFO" : "Standard" },
              { label: "ARN", value: queueArn(queue.name) },
              { label: "Encryption", value: "Amazon SQS key (SSE-SQS)" },
              { label: "URL", value: queueUrl(queue.name) },
              { label: "Dead-letter queue", value: queue.dlq ? queue.dlq.queue : "-" },
              { label: "Default visibility timeout", value: formatDuration(queue.visibilityTimeout) },
              { label: "Message retention period", value: formatDuration(queue.retentionPeriod) },
              { label: "Maximum message size", value: `${queue.maxMessageSize} KB` },
              { label: "Messages available", value: String(queue.messages.length) },
              { label: "Messages in flight (not available to other consumers)", value: "0" },
              { label: "Receive message wait time", value: formatDuration(queue.receiveWaitTime) },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Queue settings"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as QueueTab)}
          tabs={[
            { id: "sns", label: "SNS subscriptions", disabled: true, disabledReason: NOT_IN_LAB },
            {
              id: "triggers",
              label: "Lambda triggers",
              content: (
                <Table
                  variant="container"
                  items={triggers}
                  trackBy={(item) => item.trigger.uuid}
                  ariaLabels={{ tableLabel: "Lambda triggers" }}
                  header={
                    <Header variant="h2" counter={`(${triggers.length})`} description="Lambda functions that poll this queue. Add a trigger from the function's page in Lambda.">
                      Lambda triggers
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "arn",
                      header: "Lambda function ARN",
                      isRowHeader: true,
                      cell: (item) => (
                        <Button variant="inline-link" onClick={() => onOpenFunction(item.fn.name)}>
                          {functionArn(item.fn.name)}
                        </Button>
                      ),
                    },
                    { id: "status", header: "Status", cell: (item) => <Status tone={item.trigger.enabled ? "ok" : "stopped"}>{item.trigger.enabled ? "Enabled" : "Disabled"}</Status> },
                    { id: "batch", header: "Batch size", cell: (item) => item.trigger.batchSize },
                  ]}
                  empty={<EmptyState title="No Lambda triggers" text="No Lambda functions poll this queue yet." />}
                />
              ),
            },
            { id: "pipes", label: "EventBridge Pipes", disabled: true, disabledReason: NOT_IN_LAB },
            {
              id: "dlq",
              label: "Dead-letter queue",
              content: (
                <Container header={<Header variant="h2">Dead-letter queue</Header>}>
                  <SpaceBetween size="m">
                    {queue.dlq ? (
                      <Details
                        columns={2}
                        items={[
                          {
                            label: "Dead-letter queue",
                            value: (
                              <Button variant="inline-link" onClick={() => onOpenQueue(queue.dlq!.queue)}>
                                {queueArn(queue.dlq.queue)}
                              </Button>
                            ),
                          },
                          { label: "Maximum receives", value: String(queue.dlq.maxReceiveCount) },
                        ]}
                      />
                    ) : (
                      <Box color="text-body-secondary">No dead-letter queue. Messages that keep failing stay in this queue until the retention period ends.</Box>
                    )}
                    {sources.length > 0 && (
                      <Box>
                        This queue is the dead-letter queue for: <Box variant="strong">{sources.map((item) => item.name).join(", ")}</Box>
                      </Box>
                    )}
                  </SpaceBetween>
                </Container>
              ),
            },
            { id: "monitoring", label: "Monitoring", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tagging", label: "Tagging", disabled: true, disabledReason: NOT_IN_LAB },
            {
              id: "policy",
              label: "Access policy",
              content: (
                <Container header={<Header variant="h2" actions={<Button onClick={onEdit}>Edit</Button>}>Access policy (Permissions)</Header>}>
                  <FormField label="Access policy JSON" stretch>
                    <Textarea value={queue.policy} readOnly rows={18} />
                  </FormField>
                </Container>
              ),
            },
            { id: "encryption", label: "Encryption", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function MessagesView({
  queue,
  onBack,
  onQueue,
  onSend,
  onOpenMessage,
}: {
  queue: Queue;
  onBack: () => void;
  onQueue: () => void;
  onSend: (body: string) => string | null;
  onOpenMessage: (id: string) => void;
}) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [polled, setPolled] = useState(false);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon SQS", onClick: onBack }, { label: "Queues", onClick: onBack }, { label: queue.name, onClick: onQueue }, { label: "Send and receive messages" }]} />}
      header={
        <Header variant="h1" description={`Send messages to and receive messages from ${queue.name}.`}>
          Send and receive messages
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={
                <Button
                  onClick={() => {
                    const problem = onSend(body);
                    setError(problem);
                    if (!problem) {
                      setBody("");
                    }
                  }}
                >
                  Send message
                </Button>
              }
            >
              Send message
            </Header>
          }
        >
          <FormField label="Message body" description="Enter the message to send to the queue." errorText={error} stretch>
            <Textarea value={body} onChange={({ detail }) => setBody(detail.value)} rows={4} />
          </FormField>
        </Container>
        <Table
          variant="container"
          items={polled ? queue.messages : []}
          trackBy="id"
          ariaLabels={{ tableLabel: "Messages" }}
          header={
            <Header
              variant="h2"
              counter={polled ? `(${queue.messages.length})` : undefined}
              description={`Messages available: ${queue.messages.length}. Polling duration 20 seconds, maximum message count 10.`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button disabled={!polled} onClick={() => setPolled(false)}>
                    Stop polling
                  </Button>
                  <Button variant="primary" onClick={() => setPolled(true)}>
                    Poll for messages
                  </Button>
                </SpaceBetween>
              }
            >
              Receive messages
            </Header>
          }
          columnDefinitions={[
            {
              id: "id",
              header: "ID",
              isRowHeader: true,
              cell: (message: QueueMessage) => (
                <Button variant="inline-link" onClick={() => onOpenMessage(message.id)}>
                  {message.id}
                </Button>
              ),
            },
            { id: "file", header: "S3 object", cell: (message) => messageKey(message) ?? "-" },
            { id: "sent", header: "Sent", cell: (message) => formatDate(message.sentAt) },
            { id: "size", header: "Size", cell: (message) => formatSize(new TextEncoder().encode(message.body).length) },
            { id: "count", header: "Receive count", cell: (message) => message.receiveCount },
          ]}
          empty={
            <EmptyState
              title={polled ? "No messages" : "Not polling"}
              text={polled ? "No messages are available in this queue." : "Choose Poll for messages to see messages in the queue."}
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon EventBridge                                                     */
/* ---------------------------------------------------------------------- */

function EventBusesView({ sim, onRules }: { sim: FilePipelineState; onRules: () => void }) {
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Amazon EventBridge" }, { label: "Event buses" }]} />}>
      <Table
        variant="full-page"
        items={[{ name: "default" }]}
        trackBy="name"
        ariaLabels={{ tableLabel: "Event buses" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter="(1)"
            description="An event bus receives events. AWS services, like Amazon S3, send events to the default event bus."
            actions={
              <Button disabled disabledReason={NOT_IN_LAB}>
                Create event bus
              </Button>
            }
          >
            Event buses
          </Header>
        }
        columnDefinitions={[
          { id: "name", header: "Name", isRowHeader: true, cell: (bus) => bus.name },
          { id: "arn", header: "ARN", cell: () => BUS_ARN },
          {
            id: "rules",
            header: "Rules",
            cell: () => (
              <Button variant="inline-link" onClick={onRules}>
                {`${sim.rules.length} rule(s)`}
              </Button>
            ),
          },
          { id: "pending", header: "Events waiting (simulated)", cell: () => sim.pendingEvents.length },
        ]}
      />
    </ContentLayout>
  );
}

function RuleListView({
  sim,
  onCreate,
  onOpen,
  onEdit,
  onDelete,
}: {
  sim: FilePipelineState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onEdit: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [selected, setSelected] = useState<Rule[]>([]);
  const current = selected[0] ? findRule(sim, selected[0].name) : undefined;
  const pick = "Select a rule";
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon EventBridge" }, { label: "Rules" }]} />}
      header={
        <Header variant="h1" info={info} description="A rule watches for specific types of events. When a matching event occurs, the event is routed to the targets associated with the rule.">
          Rules
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Select event bus</Header>}>
          <FormField label="Event bus" description="Rules for the default event bus match events from AWS services.">
            <Select onChange={() => undefined} selectedOption={{ value: "default", label: "default" }} options={[{ value: "default", label: "default" }]} />
          </FormField>
        </Container>
        <Table
          variant="container"
          items={sim.rules}
          trackBy="name"
          selectionType="single"
          selectedItems={current ? [current] : []}
          onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
          ariaLabels={{ selectionGroupLabel: "Rule selection", itemSelectionLabel: (_, rule) => `Select ${rule.name}`, tableLabel: "Rules" }}
          header={
            <Header
              variant="h2"
              counter={`(${sim.rules.length})`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button disabled={!current} disabledReason={pick} onClick={() => current && onEdit(current.name)}>
                    Edit
                  </Button>
                  <Button disabled={!current} disabledReason={pick} onClick={() => current && onDelete(current.name)}>
                    Delete
                  </Button>
                  <Button variant="primary" onClick={onCreate}>
                    Create rule
                  </Button>
                </SpaceBetween>
              }
            >
              Rules
            </Header>
          }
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
            { id: "status", header: "Status", cell: (rule) => <Status tone={rule.enabled ? "ok" : "stopped"}>{rule.enabled ? "Enabled" : "Disabled"}</Status> },
            { id: "type", header: "Type", cell: () => "Standard" },
            { id: "description", header: "Description", cell: (rule) => rule.description || "-" },
          ]}
          empty={<EmptyState title="No rules" text="No rules to display on the default event bus." action={<Button onClick={onCreate}>Create rule</Button>} />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

const SERVICE_OPTIONS: SelectProps.Option[] = [
  { value: "s3", label: "Simple Storage Service (S3)" },
  { value: "lambda", label: "Lambda", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "ec2", label: "EC2", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "codepipeline", label: "CodePipeline", disabled: true, disabledReason: NOT_IN_LAB },
];
const EVENT_TYPE_OPTIONS: SelectProps.Option[] = [
  { value: "notification", label: "Amazon S3 Event Notification" },
  { value: "cloudtrail", label: "AWS API Call via CloudTrail", disabled: true, disabledReason: NOT_IN_LAB },
];
const TARGET_OPTIONS: SelectProps.Option[] = [
  { value: "sqs", label: "SQS queue" },
  { value: "lambda", label: "Lambda function", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "sns", label: "SNS topic", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "sfn", label: "Step Functions state machine", disabled: true, disabledReason: NOT_IN_LAB },
];
const RULE_STEPS = ["Define rule detail", "Build event pattern", "Select target(s)", "Configure tags", "Review and create"];

function RuleWizardView({
  sim,
  existing,
  onCancel,
  onSubmit,
}: {
  sim: FilePipelineState;
  existing?: Rule;
  onCancel: () => void;
  onSubmit: (input: RuleInput) => string | null;
}) {
  const uploads = uploadsBucket(sim);
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [method, setMethod] = useState<"form" | "custom">(existing ? "custom" : "form");
  const [service, setService] = useState<string | null>(null);
  const [eventType, setEventType] = useState<string | null>(null);
  const [anyEvent, setAnyEvent] = useState(true);
  const [events, setEvents] = useState<string[]>([]);
  const [anyBucket, setAnyBucket] = useState(true);
  const [bucketName, setBucketName] = useState("");
  const [custom, setCustom] = useState(existing?.patternText ?? "");
  const [sample, setSample] = useState("created");
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [targetType, setTargetType] = useState<string | null>(existing ? "sqs" : null);
  const [targetQueue, setTargetQueue] = useState(existing?.targetQueue ?? "");
  const [updatePolicy, setUpdatePolicy] = useState(true);

  const sampleBucket = uploads?.name ?? "amzn-s3-demo-bucket";
  const sampleJson = sample === "created" ? sampleEvent(sampleBucket) : { ...sampleEvent(sampleBucket), "detail-type": "Object Deleted" };
  const formReady = Boolean(service && eventType);
  const formPattern = formReady ? patternFromForm({ eventTypes: anyEvent ? [] : events, bucketName: anyBucket ? "" : bucketName }) : "";
  const patternText = method === "form" ? formPattern : custom;
  const queueOptions: SelectProps.Option[] = sim.queues.map((queue) => ({ value: queue.name, label: queue.name, description: queueArn(queue.name) }));

  function validate(index: number): string | null {
    if (index === 0) {
      if (!name.trim() && !existing) {
        return "Enter a name for the rule.";
      }
      return null;
    }
    if (index === 1) {
      if (method === "form") {
        if (!service) {
          return "Choose the AWS service that sends the events.";
        }
        if (!eventType) {
          return "Choose an event type.";
        }
        if (!anyEvent && events.length === 0) {
          return "Choose at least one specific event, or choose Any event.";
        }
        if (!anyBucket && !bucketName.trim()) {
          return "Enter the bucket name, or choose Any bucket.";
        }
      }
      const parsed = parsePattern(patternText);
      return parsed.ok ? null : parsed.error;
    }
    if (index === 2) {
      if (targetType !== "sqs") {
        return "Choose SQS queue as the target.";
      }
      if (!targetQueue) {
        return "Choose the queue that receives the events.";
      }
    }
    return null;
  }

  function navigate(target: number) {
    for (let index = step; index < target; index += 1) {
      const problem = validate(index);
      if (problem) {
        setStep(index);
        setStepError(problem);
        return;
      }
    }
    setStepError(null);
    setSubmitError(null);
    setStep(target);
  }

  function submit() {
    for (let index = 0; index < RULE_STEPS.length - 1; index += 1) {
      const problem = validate(index);
      if (problem) {
        setStep(index);
        setStepError(problem);
        return;
      }
    }
    setSubmitError(onSubmit({ name: existing?.name ?? name, description, enabled, patternText, targetQueue, updateQueuePolicy: updatePolicy }));
  }

  const detailStep = (
    <Container header={<Header variant="h2">Rule detail</Header>}>
      <SpaceBetween size="l">
        <FormField label="Name" constraintText="Maximum of 64 characters consisting of numbers, lower/upper case letters, .,-,_.">
          <Input value={name} onChange={({ detail }) => setName(detail.value)} disabled={Boolean(existing)} placeholder="invoice-uploads" />
        </FormField>
        <FormField label="Description - optional">
          <Input value={description} onChange={({ detail }) => setDescription(detail.value)} placeholder="Enter description" />
        </FormField>
        <FormField label="Event bus" description="Select the event bus this rule applies to. Amazon S3 sends events to the default bus.">
          <Select
            onChange={() => undefined}
            selectedOption={{ value: "default", label: "default" }}
            options={[
              { value: "default", label: "default" },
              { value: "custom", label: "Custom event buses", disabled: true, disabledReason: NOT_IN_LAB },
            ]}
          />
        </FormField>
        <Checkbox checked={enabled} onChange={({ detail }) => setEnabled(detail.checked)}>
          Enable the rule on the selected event bus
        </Checkbox>
        <FormField label="Rule type">
          <Tiles
            value="pattern"
            columns={2}
            items={[
              { value: "pattern", label: "Rule with an event pattern", description: "A rule that runs when an event matches the defined event pattern." },
              { value: "schedule", label: "Schedule", description: "A rule that runs on a schedule. Not part of this lab.", disabled: true },
            ]}
          />
        </FormField>
      </SpaceBetween>
    </Container>
  );

  const patternEditor =
    method === "form" ? (
      <SpaceBetween size="l">
        <FormField label="Event source">
          <Select
            onChange={() => undefined}
            selectedOption={{ value: "aws", label: "AWS services" }}
            options={[
              { value: "aws", label: "AWS services" },
              { value: "partners", label: "EventBridge partners", disabled: true, disabledReason: NOT_IN_LAB },
            ]}
          />
        </FormField>
        <FormField label="AWS service">
          <Select
            selectedOption={SERVICE_OPTIONS.find((option) => option.value === service) ?? null}
            onChange={({ detail }) => setService(detail.selectedOption.value ?? null)}
            options={SERVICE_OPTIONS}
            placeholder="Select AWS service"
          />
        </FormField>
        {service && (
          <FormField label="Event type">
            <Select
              selectedOption={EVENT_TYPE_OPTIONS.find((option) => option.value === eventType) ?? null}
              onChange={({ detail }) => setEventType(detail.selectedOption.value ?? null)}
              options={EVENT_TYPE_OPTIONS}
              placeholder="Select event type"
            />
          </FormField>
        )}
        {formReady && (
          <>
            <FormField label="Event Type Specification 1">
              <SpaceBetween size="s">
                <RadioGroup
                  value={anyEvent ? "any" : "specific"}
                  onChange={({ detail }) => setAnyEvent(detail.value === "any")}
                  items={[
                    { value: "any", label: "Any event" },
                    { value: "specific", label: "Specific event(s)" },
                  ]}
                />
                {!anyEvent && (
                  <Multiselect
                    selectedOptions={events.map((item) => ({ value: item, label: item }))}
                    onChange={({ detail }) => setEvents(detail.selectedOptions.map((option) => option.value ?? ""))}
                    options={S3_EVENT_TYPES.map((item) => ({ value: item, label: item }))}
                    placeholder="Select events"
                    ariaLabel="Specific events"
                  />
                )}
              </SpaceBetween>
            </FormField>
            <FormField label="Event Type Specification 2">
              <SpaceBetween size="s">
                <RadioGroup
                  value={anyBucket ? "any" : "specific"}
                  onChange={({ detail }) => setAnyBucket(detail.value === "any")}
                  items={[
                    { value: "any", label: "Any bucket" },
                    { value: "specific", label: "Specific bucket(s) by name" },
                  ]}
                />
                {!anyBucket && (
                  <FormField label="Bucket name" description={uploads ? `Your uploads bucket is ${uploads.name}.` : undefined}>
                    <Input value={bucketName} onChange={({ detail }) => setBucketName(detail.value)} placeholder="amzn-s3-demo-bucket" />
                  </FormField>
                )}
              </SpaceBetween>
            </FormField>
          </>
        )}
        <FormField label="Event pattern" description="The pattern the form builds. Choose Edit pattern to change the JSON." stretch>
          <Textarea value={formPattern || "Choose an AWS service and event type to build the pattern."} readOnly rows={10} />
        </FormField>
      </SpaceBetween>
    ) : (
      <FormField label="Event pattern" description="Enter the JSON event pattern. Values go in arrays, like {&quot;source&quot;: [&quot;aws.s3&quot;]}." stretch>
        <Textarea value={custom} onChange={({ detail }) => setCustom(detail.value)} rows={12} spellcheck={false} />
      </FormField>
    );

  const patternStep = (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Event source</Header>}>
        <Tiles
          value="aws"
          columns={3}
          ariaLabel="Event source"
          items={[
            { value: "aws", label: "AWS events or EventBridge partner events", description: "Events sent from AWS services or EventBridge partners." },
            { value: "other", label: "Other", description: "Custom events. Not part of this lab.", disabled: true },
            { value: "all", label: "All events", description: "All events sent to your account. Not part of this lab.", disabled: true },
          ]}
        />
      </Container>
      <Container header={<Header variant="h2" description="Test your pattern against a sample event. The sample uses your uploads bucket.">Sample event - optional</Header>}>
        <SpaceBetween size="m">
          <FormField label="Sample events">
            <Select
              selectedOption={sample === "created" ? { value: "created", label: "S3 Object Created" } : { value: "deleted", label: "S3 Object Deleted" }}
              onChange={({ detail }) => {
                setSample(detail.selectedOption.value ?? "created");
                setTestResult(null);
              }}
              options={[
                { value: "created", label: "S3 Object Created" },
                { value: "deleted", label: "S3 Object Deleted" },
              ]}
            />
          </FormField>
          <FormField label="Sample event" stretch>
            <Textarea value={JSON.stringify(sampleJson, null, 2)} readOnly rows={10} />
          </FormField>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2">Creation method</Header>}>
        <Tiles
          value={method}
          onChange={({ detail }) => {
            if (detail.value === "custom" && !custom) {
              setCustom(formPattern || '{\n  "source": ["aws.s3"]\n}');
            }
            setMethod(detail.value as "form" | "custom");
            setTestResult(null);
          }}
          columns={3}
          ariaLabel="Creation method"
          items={[
            { value: "schema", label: "Use schema", description: "Not part of this lab.", disabled: true },
            { value: "form", label: "Use pattern form", description: "Use a template provided by EventBridge to create an event pattern." },
            { value: "custom", label: "Custom pattern (JSON editor)", description: "Write an event pattern in JSON." },
          ]}
        />
      </Container>
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  onClick={() => {
                    const parsed = parsePattern(patternText);
                    if (!parsed.ok) {
                      setTestResult({ ok: false, text: parsed.error });
                    } else {
                      const matched = patternMatches(patternText, sampleJson);
                      setTestResult({ ok: matched, text: matched ? "Sample event matched the event pattern." : "Sample event didn't match the event pattern." });
                    }
                  }}
                >
                  Test pattern
                </Button>
                {method === "form" && (
                  <Button
                    disabled={!formReady}
                    onClick={() => {
                      setCustom(formPattern);
                      setMethod("custom");
                    }}
                  >
                    Edit pattern
                  </Button>
                )}
              </SpaceBetween>
            }
          >
            Event pattern
          </Header>
        }
      >
        <SpaceBetween size="m">
          {patternEditor}
          {testResult && <Alert type={testResult.ok ? "success" : "error"}>{testResult.text}</Alert>}
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );

  const selectedQueue = findQueue(sim, targetQueue);
  const targetStep = (
    <Container header={<Header variant="h2" description="Select a target to invoke when an event matches your event pattern.">Target 1</Header>}>
      <SpaceBetween size="l">
        <FormField label="Target types">
          <Tiles
            value="service"
            columns={3}
            items={[
              { value: "bus", label: "EventBridge event bus", disabled: true },
              { value: "api", label: "EventBridge API destination", disabled: true },
              { value: "service", label: "AWS service" },
            ]}
          />
        </FormField>
        <FormField label="Select a target" description="Select target(s) to invoke when an event matches your event pattern.">
          <Select
            selectedOption={TARGET_OPTIONS.find((option) => option.value === targetType) ?? null}
            onChange={({ detail }) => setTargetType(detail.selectedOption.value ?? null)}
            options={TARGET_OPTIONS}
            placeholder="Select a target"
          />
        </FormField>
        {targetType === "sqs" && (
          <>
            <FormField label="Queue">
              <Select
                selectedOption={queueOptions.find((option) => option.value === targetQueue) ?? null}
                onChange={({ detail }) => setTargetQueue(detail.selectedOption.value ?? "")}
                options={queueOptions}
                placeholder="Select queue"
                empty="No queues. Create the queue in Amazon SQS first."
              />
            </FormField>
            <Checkbox
              checked={updatePolicy}
              onChange={({ detail }) => setUpdatePolicy(detail.checked)}
              description="EventBridge adds a statement to the queue's access policy that allows events.amazonaws.com to call sqs:SendMessage when the source is this rule."
            >
              {`Update the ${selectedQueue?.name ?? "queue"} access policy so this rule can send messages (recommended)`}
            </Checkbox>
            <ExpandableSection headerText="Additional settings">
              <Box color="text-body-secondary">Retry policy: 24 hours, 185 retry attempts. Dead-letter queue for the target: none. These defaults are fine for this lab.</Box>
            </ExpandableSection>
          </>
        )}
      </SpaceBetween>
    </Container>
  );

  const tagsStep = (
    <Container header={<Header variant="h2" description="A tag is a label that you assign to an AWS resource.">Tags - optional</Header>}>
      <SpaceBetween size="s">
        <Box color="text-body-secondary">No tags associated with the resource.</Box>
        <Button disabled disabledReason={NOT_IN_LAB}>
          Add new tag
        </Button>
      </SpaceBetween>
    </Container>
  );

  const reviewStep = (
    <SpaceBetween size="l">
      {[
        {
          title: "Step 1: Define rule detail",
          index: 0,
          items: [
            { label: "Rule name", value: existing?.name ?? (name || "-") },
            { label: "Status", value: enabled ? "Enabled" : "Disabled" },
            { label: "Event bus", value: "default" },
            { label: "Rule type", value: "Standard rule" },
          ],
        },
        {
          title: "Step 2: Build event pattern",
          index: 1,
          items: [
            { label: "Event pattern", value: <Box variant="code">{patternText || "-"}</Box> },
            { label: "Matches", value: patternSummary(patternText) },
          ],
        },
        {
          title: "Step 3: Select target(s)",
          index: 2,
          items: [
            { label: "Target", value: "SQS queue" },
            { label: "Queue", value: targetQueue ? queueArn(targetQueue) : "-" },
            { label: "Update the queue's access policy", value: updatePolicy ? "Yes" : "No" },
          ],
        },
      ].map((section) => (
        <Container
          key={section.title}
          header={
            <Header variant="h2" actions={<Button onClick={() => navigate(section.index)}>Edit</Button>}>
              {section.title}
            </Header>
          }
        >
          <Details columns={2} items={section.items} />
        </Container>
      ))}
    </SpaceBetween>
  );

  const contents = [detailStep, patternStep, targetStep, tagsStep, reviewStep];
  const submitLabel = existing ? "Update rule" : "Create rule";
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "Amazon EventBridge", onClick: onCancel }, { label: "Rules", onClick: onCancel }, { label: existing ? `Edit ${existing.name}` : "Create rule" }]} />
      }
    >
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => {
          if (detail.requestedStepIndex < step) {
            setStepError(null);
            setStep(detail.requestedStepIndex);
          } else {
            navigate(detail.requestedStepIndex);
          }
        }}
        onCancel={onCancel}
        onSubmit={submit}
        i18nStrings={{
          stepNumberLabel: (number) => `Step ${number}`,
          collapsedStepsLabel: (number, count) => `Step ${number} of ${count}`,
          skipToButtonLabel: (target) => `Skip to ${target.title}`,
          navigationAriaLabel: "Steps",
          cancelButton: "Cancel",
          previousButton: "Previous",
          nextButton: "Next",
          submitButton: submitLabel,
          optional: "optional",
        }}
        steps={RULE_STEPS.map((title, index) => ({
          title,
          isOptional: index === 3,
          content: index === step ? <SpaceBetween size="l">{contents[index]}</SpaceBetween> : null,
          errorText: index === step ? (stepError ?? (index === RULE_STEPS.length - 1 ? submitError : null) ?? undefined) : undefined,
        }))}
      />
    </ContentLayout>
  );
}

function RuleDetailView({
  sim,
  rule,
  tab,
  onTab,
  onBack,
  onEdit,
  onDelete,
  onOpenQueue,
}: {
  sim: FilePipelineState;
  rule: Rule;
  tab: RuleTab;
  onTab: (tab: RuleTab) => void;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenQueue: (name: string) => void;
}) {
  const queue = findQueue(sim, rule.targetQueue);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon EventBridge", onClick: onBack }, { label: "Rules", onClick: onBack }, { label: rule.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Disable
              </Button>
              <Button onClick={onEdit}>Edit</Button>
              <Button onClick={onDelete}>Delete</Button>
            </SpaceBetween>
          }
        >
          {rule.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Rule details</Header>}>
          <Details
            items={[
              { label: "Rule name", value: rule.name },
              { label: "Status", value: <Status tone={rule.enabled ? "ok" : "stopped"}>{rule.enabled ? "Enabled" : "Disabled"}</Status> },
              { label: "Event bus name", value: "default" },
              { label: "Type", value: "Standard" },
              { label: "Rule ARN", value: ruleArn(rule.name) },
              { label: "Description", value: rule.description || "-" },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Rule settings"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as RuleTab)}
          tabs={[
            {
              id: "pattern",
              label: "Event pattern",
              content: (
                <Container header={<Header variant="h2" description={patternSummary(rule.patternText)}>Event pattern</Header>}>
                  <FormField label="Event pattern JSON" stretch>
                    <Textarea value={rule.patternText} readOnly rows={12} />
                  </FormField>
                </Container>
              ),
            },
            {
              id: "targets",
              label: "Targets",
              content: (
                <Table
                  variant="container"
                  items={[rule]}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Targets" }}
                  header={<Header variant="h2" counter="(1)">Targets</Header>}
                  columnDefinitions={[
                    {
                      id: "name",
                      header: "Target Name",
                      isRowHeader: true,
                      cell: () => (
                        <Button variant="inline-link" onClick={() => onOpenQueue(rule.targetQueue)}>
                          {rule.targetQueue}
                        </Button>
                      ),
                    },
                    { id: "type", header: "Type", cell: () => "SQS queue" },
                    { id: "arn", header: "Arn", cell: () => queueArn(rule.targetQueue) },
                    {
                      id: "policy",
                      header: "Queue access policy",
                      cell: () =>
                        queue ? (
                          <PolicyStatus queue={queue} rule={rule.name} />
                        ) : (
                          <Status tone="error">Queue not found</Status>
                        ),
                    },
                  ]}
                />
              ),
            },
            {
              id: "monitoring",
              label: "Monitoring",
              content: (
                <Container header={<Header variant="h2" description="Counts from the simulated pipeline runs.">Metrics for the rule</Header>}>
                  <SpaceBetween size="m">
                    <Details
                      columns={3}
                      items={[
                        { label: "MatchedEvents", value: String(rule.matched) },
                        { label: "Invocations", value: String(rule.invocations) },
                        { label: "FailedInvocations", value: String(rule.failedInvocations) },
                      ]}
                    />
                    {rule.lastFailure && (
                      <Alert type="error" header="Last failed invocation">
                        {rule.lastFailure}
                      </Alert>
                    )}
                  </SpaceBetween>
                </Container>
              ),
            },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function PolicyStatus({ queue, rule }: { queue: Queue; rule: string }) {
  const allowed = policyAllowsRule(queue, rule);
  return <Status tone={allowed ? "ok" : "error"}>{allowed ? "Allows this rule" : "Doesn't allow EventBridge"}</Status>;
}

/* ---------------------------------------------------------------------- */
/* AWS Lambda                                                             */
/* ---------------------------------------------------------------------- */

function FunctionListView({
  sim,
  onCreate,
  onOpen,
  onDelete,
}: {
  sim: FilePipelineState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onDelete: (name: string) => void;
}) {
  const [selected, setSelected] = useState<LambdaFunction[]>([]);
  const current = selected[0] ? findFunction(sim, selected[0].name) : undefined;
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[{ label: "Lambda" }, { label: "Functions" }]} />}>
      <Table
        variant="full-page"
        items={sim.functions}
        trackBy="name"
        selectionType="single"
        selectedItems={current ? [current] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        ariaLabels={{ selectionGroupLabel: "Function selection", itemSelectionLabel: (_, fn) => `Select ${fn.name}`, tableLabel: "Functions" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.functions.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <ButtonDropdown
                  items={[
                    { id: "delete", text: "Delete", disabled: !current },
                    { id: "view", text: "View details", disabled: !current },
                  ]}
                  onItemClick={({ detail }) => {
                    if (!current) {
                      return;
                    }
                    if (detail.id === "delete") {
                      onDelete(current.name);
                    } else {
                      onOpen(current.name);
                    }
                  }}
                >
                  Actions
                </ButtonDropdown>
                <Button variant="primary" onClick={onCreate}>
                  Create function
                </Button>
              </SpaceBetween>
            }
          >
            Functions
          </Header>
        }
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
          { id: "package", header: "Package type", cell: () => "Zip" },
          { id: "runtime", header: "Runtime", cell: (fn) => runtimeLabel(fn.runtime) },
          { id: "modified", header: "Last modified", cell: (fn) => formatDate(fn.createdAt) },
        ]}
        empty={<EmptyState title="No functions" text="There is no data to display." action={<Button onClick={onCreate}>Create function</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateFunctionView({
  sim,
  onCancel,
  onSubmit,
}: {
  sim: FilePipelineState;
  onCancel: () => void;
  onSubmit: (input: FunctionInput) => string | null;
}) {
  const [name, setName] = useState("");
  const [runtime, setRuntime] = useState("nodejs22.x");
  const [architecture, setArchitecture] = useState<"x86_64" | "arm64">("x86_64");
  const [roleMode, setRoleMode] = useState<"new" | "existing">("new");
  const [existingRole, setExistingRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  const runtimeOptions = RUNTIMES.map((item) => ({ value: item.value, label: item.label }));
  const roleOptions = sim.roles.map((role) => ({ value: role.name, label: role.name, description: role.description }));
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onCancel }, { label: "Functions", onClick: onCancel }, { label: "Create function" }]} />}
      header={
        <Header variant="h1" info={info}>
          Create function
        </Header>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSubmit({ name, runtime, architecture, roleMode, existingRole }));
        }}
        noValidate
      >
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create function" />}>
          <SpaceBetween size="l">
            <Tiles
              value="scratch"
              columns={3}
              ariaLabel="Create function options"
              items={[
                { value: "scratch", label: "Author from scratch", description: "Start with a simple Hello World example." },
                { value: "blueprint", label: "Use a blueprint", description: "Not part of this lab.", disabled: true },
                { value: "image", label: "Container image", description: "Not part of this lab.", disabled: true },
              ]}
            />
            <Container header={<Header variant="h2">Basic information</Header>}>
              <SpaceBetween size="l">
                <FormField
                  label="Function name"
                  description="Enter a name that describes the purpose of your function."
                  constraintText="Function name must be 1 to 64 characters, must be unique to the Region, and can't include spaces. Valid characters are a-z, A-Z, 0-9, hyphens (-), and underscores (_)."
                >
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="myFunctionName" autoComplete={false} />
                </FormField>
                <FormField label="Runtime" info={info} description="Choose the language to use to write your function. The lab's processor code is written for Python 3.13 and Node.js 22.x.">
                  <Select
                    selectedOption={runtimeOptions.find((option) => option.value === runtime) ?? null}
                    onChange={({ detail }) => setRuntime(detail.selectedOption.value ?? "")}
                    options={runtimeOptions}
                  />
                </FormField>
                <FormField label="Architecture" info={info} description="Choose the instruction set architecture you want for your function code.">
                  <RadioGroup
                    value={architecture}
                    onChange={({ detail }) => setArchitecture(detail.value as "x86_64" | "arm64")}
                    items={[
                      { value: "x86_64", label: "x86_64" },
                      { value: "arm64", label: "arm64" },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container
              header={
                <Header variant="h2" description="By default, Lambda creates an execution role with permission to upload logs to Amazon CloudWatch Logs.">
                  Permissions
                </Header>
              }
            >
              <ExpandableSection headerText="Change default execution role">
                <SpaceBetween size="l">
                  <FormField label="Execution role" description="Choose a role that defines the permissions of your function.">
                    <RadioGroup
                      value={roleMode}
                      onChange={({ detail }) => setRoleMode(detail.value as "new" | "existing")}
                      items={[
                        { value: "new", label: "Create a new role with basic Lambda permissions" },
                        { value: "existing", label: "Use an existing role" },
                        { value: "template", label: "Create a new role from AWS policy templates", disabled: true },
                      ]}
                    />
                  </FormField>
                  {roleMode === "existing" ? (
                    <FormField label="Existing role" description="Choose an existing role that you've created to be used with this Lambda function.">
                      <Select
                        selectedOption={roleOptions.find((option) => option.value === existingRole) ?? null}
                        onChange={({ detail }) => setExistingRole(detail.selectedOption.value ?? "")}
                        options={roleOptions}
                        placeholder="Choose an existing role"
                      />
                    </FormField>
                  ) : (
                    <Box color="text-body-secondary">
                      {`Lambda will create an execution role named ${name.trim() || "<function-name>"}-role-xxxxxxxx, with permission to upload logs to Amazon CloudWatch Logs.`}
                    </Box>
                  )}
                </SpaceBetween>
              </ExpandableSection>
            </Container>
            <ExpandableSection variant="container" headerText="Additional configurations">
              <Box color="text-body-secondary">Code signing, function URL, tags and VPC settings aren&apos;t part of this lab.</Box>
            </ExpandableSection>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function FunctionDetailView({
  sim,
  fn,
  tab,
  onTab,
  onBack,
  onAddTrigger,
  onEditRole,
  onDeleteTrigger,
  onOpenQueue,
  onCopy,
  onProcess,
}: {
  sim: FilePipelineState;
  fn: LambdaFunction;
  tab: FunctionTab;
  onTab: (tab: FunctionTab) => void;
  onBack: () => void;
  onAddTrigger: () => void;
  onEditRole: () => void;
  onDeleteTrigger: (uuid: string) => void;
  onOpenQueue: (name: string) => void;
  onCopy: (text: string) => void;
  onProcess: () => void;
}) {
  const [selectedTrigger, setSelectedTrigger] = useState<string | null>(null);
  const role = findRole(sim, fn.role);
  const output = processedBucket(sim);
  const python = !fn.runtime.startsWith("nodejs");
  const reportFailures = fn.triggers.some((trigger) => trigger.reportBatchItemFailures);
  const triggerRows = fn.triggers.map((trigger) => ({ ...trigger, id: trigger.uuid }));

  const overview = (
    <Container header={<Header variant="h2">Function overview</Header>}>
      <ColumnLayout columns={2} variant="text-grid">
        <SpaceBetween size="m">
          <Box variant="h3">{fn.name}</Box>
          <Box color="text-body-secondary">Layers (0)</Box>
          <SpaceBetween size="xs">
            <Box variant="awsui-key-label">Triggers</Box>
            {fn.triggers.length === 0 ? (
              <Box color="text-body-secondary">No triggers</Box>
            ) : (
              fn.triggers.map((trigger) => (
                <Button key={trigger.uuid} variant="inline-link" onClick={() => onOpenQueue(trigger.queue)}>
                  {`SQS: ${trigger.queue}`}
                </Button>
              ))
            )}
          </SpaceBetween>
          <SpaceBetween direction="horizontal" size="xs">
            <Button iconName="add-plus" onClick={onAddTrigger}>
              Add trigger
            </Button>
            <Button iconName="add-plus" disabled disabledReason={NOT_IN_LAB}>
              Add destination
            </Button>
          </SpaceBetween>
        </SpaceBetween>
        <Details
          columns={1}
          items={[
            { label: "Description", value: "-" },
            { label: "Last modified", value: formatDate(fn.createdAt) },
            { label: "Function ARN", value: functionArn(fn.name) },
            { label: "Function URL", value: "-" },
          ]}
        />
      </ColumnLayout>
    </Container>
  );

  const code = (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2" description="The lab supplies this processor code. It runs in the simulated pipeline.">Code source</Header>}>
        <FormField label={python ? "lambda_function.py" : "index.mjs"} stretch>
          <Textarea value={functionCode(fn.runtime)} readOnly rows={22} spellcheck={false} />
        </FormField>
      </Container>
      <Container header={<Header variant="h2">Runtime settings</Header>}>
        <Details
          items={[
            { label: "Runtime", value: runtimeLabel(fn.runtime) },
            { label: "Handler", value: python ? "lambda_function.lambda_handler" : "index.handler" },
            { label: "Architecture", value: fn.architecture },
          ]}
        />
      </Container>
    </SpaceBetween>
  );

  const monitor = (
    <SpaceBetween size="l">
      <Container
        header={
          <Header variant="h2" description="Metrics from the simulated pipeline runs." actions={<ProcessButton sim={sim} onProcess={onProcess} />}>
            CloudWatch metrics
          </Header>
        }
      >
        <Details
          columns={3}
          items={[
            { label: "Invocations", value: String(fn.invocations) },
            { label: "Error count", value: String(fn.errors) },
            { label: "Log events", value: String(fn.logs.length) },
          ]}
        />
      </Container>
      <Table
        variant="container"
        items={fn.logs}
        trackBy={(log) => `${log.time}-${log.message}`}
        wrapLines
        ariaLabels={{ tableLabel: "Log events" }}
        header={
          <Header variant="h2" counter={`(${fn.logs.length})`} description={`Log group: /aws/lambda/${fn.name}`}>
            Log events
          </Header>
        }
        columnDefinitions={[
          { id: "time", header: "Timestamp", cell: (log) => log.time.replace("T", " ").replace(".000Z", "Z") },
          { id: "message", header: "Message", isRowHeader: true, cell: (log) => <Box variant="code">{log.message}</Box> },
        ]}
        empty={<EmptyState title="No log events" text="The function hasn't run yet. Upload files and process the pending events." />}
      />
    </SpaceBetween>
  );

  const configuration = (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <Button disabled disabledReason={NOT_IN_LAB}>
                Edit
              </Button>
            }
          >
            General configuration
          </Header>
        }
      >
        <Details
          items={[
            { label: "Memory", value: `${fn.memory} MB` },
            { label: "Ephemeral storage", value: "512 MB" },
            { label: "Timeout", value: `0 min ${fn.timeout} sec` },
          ]}
        />
      </Container>
      <Table
        variant="container"
        items={triggerRows}
        trackBy="id"
        selectionType="single"
        selectedItems={triggerRows.filter((row) => row.id === selectedTrigger)}
        onSelectionChange={({ detail }) => setSelectedTrigger(detail.selectedItems[0]?.id ?? null)}
        ariaLabels={{ selectionGroupLabel: "Trigger selection", itemSelectionLabel: (_, row) => `Select trigger ${row.queue}`, tableLabel: "Triggers" }}
        header={
          <Header
            variant="h2"
            counter={`(${fn.triggers.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  disabled={!selectedTrigger}
                  onClick={() => {
                    if (selectedTrigger) {
                      onDeleteTrigger(selectedTrigger);
                      setSelectedTrigger(null);
                    }
                  }}
                >
                  Delete
                </Button>
                <Button onClick={onAddTrigger}>Add trigger</Button>
              </SpaceBetween>
            }
          >
            Triggers
          </Header>
        }
        columnDefinitions={[
          { id: "trigger", header: "Trigger", isRowHeader: true, cell: (row) => `SQS: ${row.queue}` },
          { id: "arn", header: "Queue ARN", cell: (row) => queueArn(row.queue) },
          { id: "state", header: "State", cell: (row) => <Status tone={row.enabled ? "ok" : "stopped"}>{row.enabled ? "Enabled" : "Disabled"}</Status> },
          { id: "batch", header: "Batch size", cell: (row) => row.batchSize },
          { id: "report", header: "Report batch item failures", cell: (row) => (row.reportBatchItemFailures ? "Yes" : "No") },
        ]}
        empty={<EmptyState title="No triggers" text="Add a trigger so the function runs when messages arrive." action={<Button onClick={onAddTrigger}>Add trigger</Button>} />}
      />
      <Container header={<Header variant="h2" actions={<Button onClick={onEditRole}>Edit</Button>}>Execution role</Header>}>
        <SpaceBetween size="m">
          <Details
            columns={2}
            items={[
              { label: "Role name", value: fn.role },
              { label: "Role ARN", value: roleArn(fn.role) },
            ]}
          />
          <Box variant="h3">Resource summary</Box>
          <Details
            columns={2}
            items={[
              { label: "Amazon CloudWatch Logs", value: <Status tone={role?.permissions.logs ? "ok" : "error"}>{role?.permissions.logs ? "Allowed" : "Not allowed"}</Status> },
              {
                label: "Amazon SQS (ReceiveMessage, DeleteMessage, GetQueueAttributes)",
                value: <Status tone={role?.permissions.sqs ? "ok" : "error"}>{role?.permissions.sqs ? "Allowed" : "Not allowed"}</Status>,
              },
              {
                label: "Amazon S3 GetObject on *uploads* buckets",
                value: <Status tone={role?.permissions.s3Read ? "ok" : "error"}>{role?.permissions.s3Read ? "Allowed" : "Not allowed"}</Status>,
              },
              {
                label: "Amazon S3 PutObject on *processed* buckets",
                value: <Status tone={role?.permissions.s3Write ? "ok" : "error"}>{role?.permissions.s3Write ? "Allowed" : "Not allowed"}</Status>,
              },
            ]}
          />
          <Box color="text-body-secondary">Policies: {role?.policies.join(", ") ?? "-"}</Box>
        </SpaceBetween>
      </Container>
      <Container header={<Header variant="h2" description="Set by the lab.">Environment variables</Header>}>
        <Details
          columns={2}
          items={[
            { label: "OUTPUT_BUCKET", value: output?.name ?? "Not set: create the processed bucket" },
            { label: "REPORT_BATCH_ITEM_FAILURES", value: reportFailures ? "true" : "false" },
          ]}
        />
      </Container>
    </SpaceBetween>
  );

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name }]} />}
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Throttle
              </Button>
              <Button iconName="copy" onClick={() => onCopy(functionArn(fn.name))}>
                Copy ARN
              </Button>
            </SpaceBetween>
          }
        >
          {fn.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {overview}
        <Tabs
          ariaLabel="Function settings"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as FunctionTab)}
          tabs={[
            { id: "code", label: "Code", content: code },
            { id: "test", label: "Test", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "monitor", label: "Monitor", content: monitor },
            { id: "configuration", label: "Configuration", content: configuration },
            { id: "aliases", label: "Aliases", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "versions", label: "Versions", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

const SOURCE_OPTIONS: SelectProps.Option[] = [
  { value: "sqs", label: "SQS", description: "aws asynchronous queue" },
  { value: "s3", label: "S3", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "apigw", label: "API Gateway", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "eventbridge", label: "EventBridge (CloudWatch Events)", disabled: true, disabledReason: NOT_IN_LAB },
  { value: "dynamodb", label: "DynamoDB", disabled: true, disabledReason: NOT_IN_LAB },
];

function AddTriggerView({
  sim,
  fn,
  onBack,
  onCancel,
  onSubmit,
}: {
  sim: FilePipelineState;
  fn: LambdaFunction;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (input: TriggerInput) => string | null;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [queue, setQueue] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [batchSize, setBatchSize] = useState("10");
  const [report, setReport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queueOptions: SelectProps.Option[] = sim.queues.map((item) => ({ value: item.name, label: queueArn(item.name), description: item.name }));
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onCancel }, { label: "Add trigger" }]} />
      }
      header={<Header variant="h1">Add trigger</Header>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (source !== "sqs") {
            setError("Select a source.");
            return;
          }
          setError(
            onSubmit({ queue, batchSize: batchSize.trim() === "" ? Number.NaN : Number(batchSize), reportBatchItemFailures: report, enabled }),
          );
        }}
        noValidate
      >
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Add" />}>
          <Container header={<Header variant="h2" info={info}>Trigger configuration</Header>}>
            <SpaceBetween size="l">
              <FormField label="Select a source">
                <Select
                  selectedOption={SOURCE_OPTIONS.find((option) => option.value === source) ?? null}
                  onChange={({ detail }) => setSource(detail.selectedOption.value ?? null)}
                  options={SOURCE_OPTIONS}
                  placeholder="Select a source"
                />
              </FormField>
              {source === "sqs" && (
                <>
                  <FormField label="SQS queue" description="Choose or enter the ARN of an SQS queue.">
                    <Select
                      selectedOption={queueOptions.find((option) => option.value === queue) ?? null}
                      onChange={({ detail }) => setQueue(detail.selectedOption.value ?? "")}
                      options={queueOptions}
                      placeholder="Choose a queue"
                      empty="No queues. Create one in Amazon SQS first."
                    />
                  </FormField>
                  <Checkbox checked={enabled} onChange={({ detail }) => setEnabled(detail.checked)} description="Select to activate the trigger now. Keep unchecked to create the trigger in a deactivated state for testing (recommended).">
                    Activate trigger
                  </Checkbox>
                  <FormField
                    label="Batch size - optional"
                    description="The maximum number of records in each batch that Lambda pulls from your queue when it invokes your function."
                    constraintText="In this lab: 1 to 10 (larger batches need a batch window)."
                  >
                    <Input type="number" value={batchSize} onChange={({ detail }) => setBatchSize(detail.value)} />
                  </FormField>
                  <FormField label="Batch window - optional" description="Not part of this lab.">
                    <Input value="" disabled placeholder="0" onChange={() => undefined} />
                  </FormField>
                  <ExpandableSection headerText="Additional settings" defaultExpanded>
                    <Checkbox
                      checked={report}
                      onChange={({ detail }) => setReport(detail.checked)}
                      description="Let the function return a partial batch response, so only the messages that failed go back to the queue."
                    >
                      Report batch item failures
                    </Checkbox>
                  </ExpandableSection>
                  <Alert type="info">
                    {`Lambda will need permissions to call ReceiveMessage, DeleteMessage and GetQueueAttributes on the queue. ${fn.name} uses the role ${fn.role}.`}
                  </Alert>
                </>
              )}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function EditRoleView({
  sim,
  fn,
  onBack,
  onCancel,
  onSubmit,
}: {
  sim: FilePipelineState;
  fn: LambdaFunction;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: (role: string) => string | null;
}) {
  const [role, setRole] = useState(fn.role);
  const [error, setError] = useState<string | null>(null);
  const options = sim.roles.map((item) => ({ value: item.name, label: item.name, description: item.description }));
  const chosen = findRole(sim, role);
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[{ label: "Lambda", onClick: onBack }, { label: "Functions", onClick: onBack }, { label: fn.name, onClick: onCancel }, { label: "Edit basic settings" }]} />
      }
      header={<Header variant="h1">Edit basic settings</Header>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSubmit(role));
        }}
        noValidate
      >
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Save" />}>
          <Container header={<Header variant="h2">Execution role</Header>}>
            <SpaceBetween size="l">
              <RadioGroup
                value="existing"
                items={[
                  { value: "existing", label: "Use an existing role" },
                  { value: "template", label: "Create a new role from AWS policy templates", disabled: true },
                ]}
              />
              <FormField label="Existing role" description="Choose a role that defines the permissions of your function.">
                <Select selectedOption={options.find((option) => option.value === role) ?? null} onChange={({ detail }) => setRole(detail.selectedOption.value ?? "")} options={options} />
              </FormField>
              {chosen && <Box color="text-body-secondary">{`${chosen.name}: ${chosen.description}. Policies: ${chosen.policies.join(", ")}.`}</Box>}
              {role === PROCESSOR_ROLE && <Status tone="ok">{`${PROCESSOR_ROLE} can read the uploads bucket and write the processed bucket.`}</Status>}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}
