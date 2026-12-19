"use client";

import Alert from "@cloudscape-design/components/alert";
import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown, { type ButtonDropdownProps } from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Tiles from "@cloudscape-design/components/tiles";
import Toggle from "@cloudscape-design/components/toggle";
import { useMemo, useState, type ReactNode } from "react";
import {
  ACCOUNT_ID,
  ALARM_METRICS,
  alarmState,
  AMIS,
  AVAILABILITY_ZONE,
  changeInstanceType,
  cpuSeries,
  createAlarm,
  createInitialEc2State,
  createKeyPair,
  defaultAlarmName,
  deleteAlarm,
  describeAlarm,
  ec2LabTasks,
  ec2ProjectResources,
  fastForwardWeek,
  findAmi,
  findGroup,
  findInstance,
  findType,
  instanceAlarms,
  instanceGroups,
  INSTANCE_TYPES,
  launchInstance,
  LEARNER_IP,
  METRIC_RANGES,
  monthlyCost,
  noteBlockedResize,
  publicDns,
  rebootInstance,
  refresh,
  REGION_LABEL,
  RESIZE_STOPPED_ERROR,
  RULE_TYPES,
  setInboundRules,
  sshSourceCidr,
  startInstance,
  stopInstance,
  SUBNET_ID,
  terminateInstance,
  validateKeyPairName,
  viewMetrics,
  VPC_ID,
  type AlarmMetric,
  type AlarmOperator,
  type AlarmStatistic,
  type Ec2Result,
  type Ec2State,
  type Instance,
  type InstanceStateName,
  type KeyPair,
  type LaunchInput,
  type MetricRange,
  type RuleInput,
  type RuleType,
  type SecurityGroup,
  type SshSource,
} from "@/lib/console/ec2-sim";
import { AwsConsoleFrame } from "./aws/aws-frame";
import { Crumbs, Details, MetricGraph, NOT_IN_LAB, Status } from "./aws/aws-ui";
import type { NavGroup } from "./console-shell";
import { formatHourly, formatMonthly, nowIso, useConsole, useLabState, type StatusTone } from "./kit";

type InstanceTab = "details" | "status" | "monitoring" | "security" | "networking" | "storage" | "tags";
type GroupTab = "inbound" | "outbound" | "tags";

type View =
  | { name: "dashboard" }
  | { name: "instances" }
  | { name: "launch" }
  | { name: "launch-success"; id: string }
  | { name: "instance"; id: string; tab: InstanceTab }
  | { name: "change-type"; id: string }
  | { name: "alarms"; id: string }
  | { name: "instance-types" }
  | { name: "security-groups" }
  | { name: "security-group"; id: string; tab: GroupTab }
  | { name: "edit-inbound"; id: string }
  | { name: "key-pairs" };

type StateAction = "stop" | "start" | "reboot" | "terminate";
type Dialog = { kind: Exclude<StateAction, "start">; id: string } | { kind: "key-pair" } | null;

const STATE_LABELS: Record<InstanceStateName, { label: string; tone: StatusTone }> = {
  pending: { label: "Pending", tone: "pending" },
  running: { label: "Running", tone: "ok" },
  stopping: { label: "Stopping", tone: "pending" },
  stopped: { label: "Stopped", tone: "stopped" },
  "shutting-down": { label: "Shutting-down", tone: "pending" },
  terminated: { label: "Terminated", tone: "stopped" },
};

const money = (value: number) => `$${value.toFixed(2)}`;
const typeLabel = (name: string) => {
  const type = findType(name);
  return type
    ? `${type.name} · ${type.vcpus} vCPU · ${type.memoryGiB} GiB memory · ${formatHourly(type.price)} (simulated)`
    : name;
};
const formatTime = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
const hasPublicIp = (instance: Instance) => instance.state === "running" || instance.state === "pending" || instance.state === "stopping";

const ec2Crumb = (go: (view: View) => void) => ({ label: "EC2", onClick: () => go({ name: "dashboard" }) });
const instancesCrumb = (go: (view: View) => void) => ({ label: "Instances", onClick: () => go({ name: "instances" }) });

const info = <Link variant="info">Info</Link>;
const mono = (text: string) => <Box variant="code">{text}</Box>;

/** A Cloudscape select over plain string values. */
function ValueSelect({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  placeholder,
}: {
  value: string;
  options: Array<{ value: string; label: string; description?: string }>;
  onChange: (value: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <Select
      selectedOption={options.find((option) => option.value === value) ?? null}
      onChange={({ detail }) => onChange(detail.selectedOption.value ?? "")}
      options={options}
      ariaLabel={ariaLabel}
      disabled={disabled}
      placeholder={placeholder}
    />
  );
}

/** Rows whose filter text contains the query, case-insensitively. */
function filterRows<T>(rows: T[], query: string, text: (row: T) => string[]): T[] {
  const term = query.trim().toLowerCase();
  return term ? rows.filter((row) => text(row).some((value) => value.toLowerCase().includes(term))) : rows;
}

function TableFilter({ query, onChange, placeholder, count }: { query: string; onChange: (value: string) => void; placeholder: string; count: number }) {
  return (
    <TextFilter
      filteringText={query}
      onChange={({ detail }) => onChange(detail.filteringText)}
      filteringPlaceholder={placeholder}
      filteringAriaLabel={placeholder}
      countText={query ? `${count} match${count === 1 ? "" : "es"}` : undefined}
    />
  );
}

const pagination = (
  <Pagination
    currentPageIndex={1}
    pagesCount={1}
    ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }}
  />
);

function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          {body && (
            <Box variant="p" color="inherit">
              {body}
            </Box>
          )}
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

function RefreshButton({ onClick }: { onClick?: () => void }) {
  return <Button iconName="refresh" ariaLabel="Refresh" onClick={onClick} />;
}

export function Ec2Console() {
  const [sim, setSim] = useLabState<Ec2State>(createInitialEc2State);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "dashboard" }, { entries: { ec2: { name: "dashboard" } } });
  const { view, setFlash } = state;
  const tasks = useMemo(() => ec2LabTasks(sim), [sim]);

  /** Moving between pages counts as a refresh, so Pending and Stopping settle. */
  function go(next: View, flash?: Parameters<typeof state.go>[1]) {
    setSim((current) => refresh(current));
    state.go(next, flash);
  }

  function run(result: Ec2Result, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    const flash = success ? { kind: "success" as const, message: success } : null;
    if (next) {
      state.go(next, flash);
    } else {
      setFlash(flash);
    }
    return null;
  }

  function stateAction(action: StateAction, id: string) {
    if (action === "start") {
      const error = run(startInstance(sim, id), `Successfully initiated starting of ${id}.`);
      if (error) setFlash({ kind: "error", message: error });
    } else {
      setDialog({ kind: action, id });
    }
  }

  function openChangeType(id: string) {
    setSim((current) => noteBlockedResize(current, id));
    state.go({ name: "change-type", id });
  }

  const menus = (instance: Instance | undefined) => ({
    instance,
    onState: (action: StateAction) => instance && stateAction(action, instance.id),
    onView: () => instance && go({ name: "instance", id: instance.id, tab: "details" }),
    onChangeType: () => instance && openChangeType(instance.id),
    onAlarms: () => instance && go({ name: "alarms", id: instance.id }),
  });

  const section = view.name;
  const navGroups: NavGroup[] = [
    {
      label: "",
      items: [
        { label: "EC2 Dashboard", active: section === "dashboard", onSelect: () => go({ name: "dashboard" }) },
        { label: "EC2 Global View" },
        { label: "Events" },
      ],
    },
    {
      label: "Instances",
      items: [
        {
          label: "Instances",
          active: ["instances", "launch", "launch-success", "instance", "change-type", "alarms"].includes(section),
          onSelect: () => go({ name: "instances" }),
        },
        { label: "Instance Types", active: section === "instance-types", onSelect: () => go({ name: "instance-types" }) },
        { label: "Launch Templates" },
        { label: "Spot Requests" },
        { label: "Savings Plans" },
        { label: "Reserved Instances" },
        { label: "Dedicated Hosts" },
        { label: "Capacity Reservations" },
      ],
    },
    { label: "Images", items: [{ label: "AMIs" }, { label: "AMI Catalog" }] },
    { label: "Elastic Block Store", items: [{ label: "Volumes" }, { label: "Snapshots" }, { label: "Lifecycle Manager" }] },
    {
      label: "Network & Security",
      items: [
        {
          label: "Security Groups",
          active: ["security-groups", "security-group", "edit-inbound"].includes(section),
          onSelect: () => go({ name: "security-groups" }),
        },
        { label: "Elastic IPs" },
        { label: "Placement Groups" },
        { label: "Key Pairs", active: section === "key-pairs", onSelect: () => go({ name: "key-pairs" }) },
        { label: "Network Interfaces" },
      ],
    },
    { label: "Load Balancing", items: [{ label: "Load Balancers" }, { label: "Target Groups" }] },
    { label: "Auto Scaling", items: [{ label: "Auto Scaling Groups" }] },
  ];

  const missing = (text: ReactNode) => (
    <Alert type="error" header="Not found">
      {text}
    </Alert>
  );

  let content: ReactNode;
  switch (view.name) {
    case "dashboard":
      content = <DashboardView sim={sim} go={go} />;
      break;
    case "instances":
      content = <InstancesView sim={sim} go={go} onRefresh={() => setSim(refresh)} menus={menus} />;
      break;
    case "launch":
      content = (
        <LaunchView
          sim={sim}
          go={go}
          onCreateKeyPair={(input) => run(createKeyPair(sim, input, nowIso()), `Successfully created key pair ${input.name}.`)}
          onLaunch={(input) => {
            const result = launchInstance(sim, input, nowIso());
            if (!result.ok) {
              return result.error;
            }
            const id = result.state.instances[result.state.instances.length - 1].id;
            return run(result, undefined, { name: "launch-success", id });
          }}
        />
      );
      break;
    case "launch-success":
      content = <LaunchSuccessView id={view.id} go={go} />;
      break;
    case "instance": {
      const instance = findInstance(sim, view.id);
      content = instance ? (
        <InstanceDetailView
          sim={sim}
          instance={instance}
          tab={view.tab}
          go={go}
          onTab={(tab) => state.setView({ ...view, tab })}
          onRefresh={() => setSim(refresh)}
          menus={menus(instance)}
          onViewRange={(range) => setSim((current) => viewMetrics(current, instance.id, range))}
          onFastForward={(range) => {
            const result = fastForwardWeek(sim, instance.id);
            if (!result.ok) {
              setFlash({ kind: "error", message: result.error });
              return;
            }
            setSim(viewMetrics(result.state, instance.id, range));
            setFlash({ kind: "info", message: "Simulated one week of traffic. CloudWatch now has 7 days of datapoints." });
          }}
          onDeleteAlarm={(name) => run(deleteAlarm(sim, name), `Successfully deleted alarm ${name}.`)}
        />
      ) : (
        missing(<>The instance ID &apos;{view.id}&apos; does not exist.</>)
      );
      break;
    }
    case "change-type": {
      const instance = findInstance(sim, view.id);
      content = instance ? (
        <ChangeTypeView
          instance={instance}
          go={go}
          onApply={(type) =>
            run(changeInstanceType(sim, instance.id, type), `Successfully changed the instance type of ${instance.id} to ${type}.`, {
              name: "instance",
              id: instance.id,
              tab: "details",
            })
          }
        />
      ) : (
        missing("The instance no longer exists.")
      );
      break;
    }
    case "alarms": {
      const instance = findInstance(sim, view.id);
      content = instance ? (
        <ManageAlarmsView
          sim={sim}
          instance={instance}
          go={go}
          onCreate={(input) =>
            run(createAlarm(sim, input, nowIso()), `Successfully created alarm ${input.name.trim()}.`, {
              name: "instance",
              id: instance.id,
              tab: "status",
            })
          }
        />
      ) : (
        missing("The instance no longer exists.")
      );
      break;
    }
    case "instance-types":
      content = <InstanceTypesView go={go} />;
      break;
    case "security-groups":
      content = <SecurityGroupsView sim={sim} go={go} />;
      break;
    case "security-group": {
      const group = findGroup(sim, view.id);
      content = group ? (
        <SecurityGroupView group={group} tab={view.tab} go={go} onTab={(tab) => state.setView({ ...view, tab })} />
      ) : (
        missing(<>The security group &apos;{view.id}&apos; does not exist.</>)
      );
      break;
    }
    case "edit-inbound": {
      const group = findGroup(sim, view.id);
      content = group ? (
        <EditInboundView
          key={group.id}
          group={group}
          go={go}
          onSave={(rules) =>
            run(
              setInboundRules(sim, group.id, rules),
              `Inbound security group rules successfully modified on security group (${group.id} | ${group.name}).`,
              { name: "security-group", id: group.id, tab: "inbound" },
            )
          }
        />
      ) : (
        missing("The security group no longer exists.")
      );
      break;
    }
    case "key-pairs":
      content = <KeyPairsView sim={sim} go={go} onCreate={() => setDialog({ kind: "key-pair" })} />;
      break;
  }

  const dialogInstance = dialog && "id" in dialog ? findInstance(sim, dialog.id) : undefined;

  return (
    <AwsConsoleFrame
      labId="virtual-server"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="EC2"
      navTitle="EC2"
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => ec2ProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "key-pair" && (
        <CreateKeyPairModal
          sim={sim}
          onClose={() => setDialog(null)}
          onCreate={(input) => {
            const error = run(createKeyPair(sim, input, nowIso()), `Successfully created key pair ${input.name}.`);
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog && dialog.kind !== "key-pair" && dialogInstance && (
        <StateDialog
          action={dialog.kind}
          instance={dialogInstance}
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const id = dialogInstance.id;
            const result =
              dialog.kind === "stop"
                ? stopInstance(sim, id)
                : dialog.kind === "reboot"
                  ? rebootInstance(sim, id)
                  : terminateInstance(sim, id);
            const message = {
              stop: `Successfully initiated stopping of ${id}.`,
              reboot: `Successfully initiated reboot of ${id}.`,
              terminate: `Successfully initiated termination (deletion) of ${id}.`,
            }[dialog.kind];
            const error = run(result, message);
            if (error) setFlash({ kind: "error", message: error });
            setDialog(null);
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Instance state and Actions menus                                       */
/* ---------------------------------------------------------------------- */

interface MenuItem {
  id: string;
  text: string;
  onSelect?: () => void;
  /** Why the item is unavailable. Items without onSelect aren't part of the lab. */
  reason?: string;
}

type MenuEntry = MenuItem | { text: string; items: MenuItem[] };

/** A console button menu: entries without a handler are disabled with a reason. */
function Menu({ label, entries, disabled }: { label: string; entries: MenuEntry[]; disabled?: boolean }) {
  const handlers = new Map<string, () => void>();
  const toItem = (entry: MenuItem): ButtonDropdownProps.Item => {
    const off = Boolean(entry.reason) || !entry.onSelect;
    if (!off && entry.onSelect) {
      handlers.set(entry.id, entry.onSelect);
    }
    return { id: entry.id, text: entry.text, disabled: off, disabledReason: off ? (entry.reason ?? NOT_IN_LAB) : undefined };
  };
  const items: ButtonDropdownProps.Items = entries.map((entry) =>
    "items" in entry ? { text: entry.text, items: entry.items.map(toItem) } : toItem(entry),
  );
  return (
    <ButtonDropdown items={items} expandableGroups disabled={disabled} onItemClick={({ detail }) => handlers.get(detail.id)?.()}>
      {label}
    </ButtonDropdown>
  );
}

interface MenuProps {
  instance: Instance | undefined;
  onState: (action: StateAction) => void;
  onView: () => void;
  onChangeType: () => void;
  onAlarms: () => void;
}

function InstanceMenus({ instance, onState, onView, onChangeType, onAlarms, detail = false }: MenuProps & { detail?: boolean }) {
  const current = instance?.state;
  const gone = current === "terminated" || current === "shutting-down";
  const reason = (allowed: boolean, text: string) => (allowed ? undefined : text);
  return (
    <>
      <Button disabled disabledReason={NOT_IN_LAB}>
        Connect
      </Button>
      <Menu
        label="Instance state"
        disabled={!instance}
        entries={[
          { id: "stop", text: "Stop instance", onSelect: () => onState("stop"), reason: reason(current === "running", "The instance isn't running.") },
          { id: "start", text: "Start instance", onSelect: () => onState("start"), reason: reason(current === "stopped", "The instance isn't stopped.") },
          { id: "reboot", text: "Reboot instance", onSelect: () => onState("reboot"), reason: reason(current === "running", "The instance isn't running.") },
          { id: "hibernate", text: "Hibernate instance" },
          {
            id: "terminate",
            text: "Terminate (delete) instance",
            onSelect: () => onState("terminate"),
            reason: reason(!gone, "The instance is already terminated."),
          },
        ]}
      />
      <Menu
        label="Actions"
        disabled={!instance}
        entries={[
          ...(detail ? [] : [{ id: "view", text: "View details", onSelect: onView }]),
          {
            text: "Instance settings",
            items: [
              { id: "change-type", text: "Change instance type", onSelect: gone ? undefined : onChangeType },
              { id: "termination-protection", text: "Change termination protection" },
              { id: "user-data", text: "Edit user data" },
            ],
          },
          {
            text: "Networking",
            items: [
              { id: "attach-eni", text: "Attach network interface" },
              { id: "manage-ips", text: "Manage IP addresses" },
            ],
          },
          {
            text: "Security",
            items: [
              { id: "change-sgs", text: "Change security groups" },
              { id: "iam-role", text: "Modify IAM role" },
            ],
          },
          {
            text: "Image and templates",
            items: [
              { id: "create-image", text: "Create image" },
              { id: "create-template", text: "Create template from instance" },
            ],
          },
          {
            text: "Monitor and troubleshoot",
            items: [
              { id: "alarms", text: "Manage CloudWatch alarms", onSelect: gone ? undefined : onAlarms },
              { id: "system-log", text: "Get system log" },
              { id: "screenshot", text: "Get instance screenshot" },
            ],
          },
        ]}
      />
    </>
  );
}

function StateDialog({
  action,
  instance,
  onClose,
  onConfirm,
}: {
  action: Exclude<StateAction, "start">;
  instance: Instance;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const copy = {
    stop: {
      title: "Stop instance?",
      body: "Are you sure you want to stop this instance? Any data on instance store volumes will be lost. The public IPv4 address is released when the instance stops, and a new one is assigned when you start it.",
      button: "Stop",
    },
    reboot: { title: "Reboot instance?", body: "Are you sure you want to reboot this instance?", button: "Reboot" },
    terminate: {
      title: "Terminate (delete) instance?",
      body: "On an EBS-backed instance, the default action is for the root EBS volume to be deleted when the instance is terminated. Storage on any local drives will be lost.",
      button: "Terminate (delete)",
    },
  }[action];
  return (
    <Modal
      visible
      header={copy.title}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={onConfirm}>
              {copy.button}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="s">
        <Box variant="p">{copy.body}</Box>
        <Box variant="code">
          {instance.id} {instance.name && `(${instance.name})`}
        </Box>
      </SpaceBetween>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard and instances                                                */
/* ---------------------------------------------------------------------- */

function DashboardView({ sim, go }: { sim: Ec2State; go: (view: View) => void }) {
  const live = sim.instances.filter((instance) => instance.state !== "terminated");
  const counts: Array<{ label: string; value: number; view: View | null }> = [
    { label: "Instances (running)", value: live.filter((instance) => instance.state === "running").length, view: { name: "instances" } },
    { label: "Instances", value: live.length, view: { name: "instances" } },
    { label: "Key pairs", value: sim.keyPairs.length, view: { name: "key-pairs" } },
    { label: "Security groups", value: sim.securityGroups.length, view: { name: "security-groups" } },
    { label: "Volumes", value: live.length, view: null },
    { label: "Elastic IPs", value: 0, view: null },
  ];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "EC2" }, { label: "Dashboard" }]} />}
      header={
        <Header variant="h1" description={`You are using the following Amazon EC2 resources in the ${REGION_LABEL} Region:`}>
          EC2 Dashboard
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Resources</Header>}>
          <ColumnLayout columns={3} variant="text-grid">
            {counts.map((item) => (
              <div key={item.label}>
                <Box variant="awsui-key-label">{item.label}</Box>
                <Box fontSize="display-l" fontWeight="bold">
                  {item.view ? (
                    <Button variant="inline-link" onClick={() => go(item.view!)}>
                      {String(item.value)}
                    </Button>
                  ) : (
                    item.value
                  )}
                </Box>
              </div>
            ))}
          </ColumnLayout>
        </Container>
        <ColumnLayout columns={2}>
          <Container
            header={
              <Header variant="h2" description="To get started, launch an Amazon EC2 instance, which is a virtual server in the cloud.">
                Launch instance
              </Header>
            }
          >
            <SpaceBetween size="s">
              <Button variant="primary" onClick={() => go({ name: "launch" })}>
                Launch instance
              </Button>
              <Box color="text-body-secondary" fontSize="body-s">
                Your instances will launch in the {REGION_LABEL} Region.
              </Box>
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Service health</Header>}>
            <SpaceBetween size="m">
              <Details columns={1} items={[{ label: "Region", value: REGION_LABEL }]} />
              <Status tone="ok">This service is operating normally (simulated)</Status>
            </SpaceBetween>
          </Container>
        </ColumnLayout>
      </SpaceBetween>
    </ContentLayout>
  );
}

function statusCheck(instance: Instance): ReactNode {
  if (instance.state === "running") {
    return <Status tone="ok">2/2 checks passed</Status>;
  }
  if (instance.state === "pending") {
    return <Status tone="pending">Initializing</Status>;
  }
  return "–";
}

function alarmStatus(sim: Ec2State, instance: Instance, onOpen: () => void): ReactNode {
  const alarms = instanceAlarms(sim, instance.id);
  if (alarms.length === 0) {
    return (
      <Button variant="inline-link" onClick={onOpen} disabled={instance.state === "terminated"}>
        View alarms +
      </Button>
    );
  }
  const inAlarm = alarms.filter((alarm) => alarmState(sim, alarm) === "In alarm").length;
  return inAlarm ? (
    <Status tone="error">{`${inAlarm}/${alarms.length} in alarm`}</Status>
  ) : (
    <Status tone="ok">{`${alarms.length}/${alarms.length} OK`}</Status>
  );
}

function InstancesView({
  sim,
  go,
  onRefresh,
  menus,
}: {
  sim: Ec2State;
  go: (view: View) => void;
  onRefresh: () => void;
  menus: (instance: Instance | undefined) => MenuProps;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const chosen = selected[0] ? findInstance(sim, selected[0]) : undefined;
  const groupNames = (instance: Instance) => instanceGroups(sim, instance).map((group) => group.name);
  const rows = filterRows(sim.instances, query, (instance) => [instance.name, instance.id, instance.state, instance.type, groupNames(instance).join(" ")]);
  const launch = (
    <Button variant="primary" onClick={() => go({ name: "launch" })}>
      Launch instances
    </Button>
  );
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[ec2Crumb(go), { label: "Instances" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="id"
        selectionType="single"
        selectedItems={chosen ? [chosen] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems.map((instance) => instance.id))}
        ariaLabels={{
          selectionGroupLabel: "Instance selection",
          itemSelectionLabel: (_, instance) => `Select ${instance.id}`,
          tableLabel: "Instances",
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.instances.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <RefreshButton onClick={onRefresh} />
                <InstanceMenus {...menus(chosen)} />
                {launch}
              </SpaceBetween>
            }
          >
            Instances
          </Header>
        }
        filter={<TableFilter query={query} onChange={setQuery} placeholder="Find Instance by attribute or tag (case-sensitive)" count={rows.length} />}
        pagination={pagination}
        columnDefinitions={[
          { id: "name", header: "Name", isRowHeader: true, cell: (instance) => instance.name || "–" },
          {
            id: "id",
            header: "Instance ID",
            cell: (instance) => (
              <Button variant="inline-link" onClick={() => go({ name: "instance", id: instance.id, tab: "details" })}>
                {instance.id}
              </Button>
            ),
          },
          {
            id: "state",
            header: "Instance state",
            cell: (instance) => <Status tone={STATE_LABELS[instance.state].tone}>{STATE_LABELS[instance.state].label}</Status>,
          },
          { id: "type", header: "Instance type", cell: (instance) => instance.type },
          { id: "check", header: "Status check", cell: statusCheck },
          { id: "alarms", header: "Alarm status", cell: (instance) => alarmStatus(sim, instance, () => go({ name: "alarms", id: instance.id })) },
          { id: "az", header: "Availability Zone", cell: () => AVAILABILITY_ZONE },
          { id: "dns", header: "Public IPv4 DNS", cell: (instance) => (hasPublicIp(instance) ? publicDns(instance.publicIp) : "–") },
          { id: "ip", header: "Public IPv4 address", cell: (instance) => (hasPublicIp(instance) ? instance.publicIp : "–") },
          { id: "groups", header: "Security group name", cell: (instance) => groupNames(instance).join(", ") },
        ]}
        empty={
          sim.instances.length === 0 ? (
            <EmptyState title="No instances" body="You do not have any instances in this region." action={launch} />
          ) : (
            <EmptyState title="No matches" body={`No instances match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

function InstanceTypesView({ go }: { go: (view: View) => void }) {
  const [query, setQuery] = useState("");
  const rows = filterRows(INSTANCE_TYPES, query, (type) => [type.name]);
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[ec2Crumb(go), { label: "Instance types" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        ariaLabels={{ tableLabel: "Instance types" }}
        header={
          <Header variant="awsui-h1-sticky" counter={`(${INSTANCE_TYPES.length})`} description="Prices are simulated On-Demand Linux prices for this lab.">
            Instance types
          </Header>
        }
        filter={<TableFilter query={query} onChange={setQuery} placeholder="Filter instance types" count={rows.length} />}
        pagination={pagination}
        columnDefinitions={[
          { id: "name", header: "Instance type", isRowHeader: true, cell: (type) => type.name },
          { id: "free", header: "Free-tier eligible", cell: (type) => (type.freeTier ? "true" : "false") },
          { id: "vcpus", header: "vCPUs", cell: (type) => type.vcpus },
          { id: "arch", header: "Architecture", cell: () => "x86_64" },
          { id: "memory", header: "Memory (GiB)", cell: (type) => type.memoryGiB },
          { id: "storage", header: "Storage (GB)", cell: () => "EBS only" },
          { id: "network", header: "Network performance", cell: (type) => type.network },
          { id: "price", header: "On-Demand Linux pricing (simulated)", cell: (type) => `${type.price.toFixed(4)} USD per Hour` },
        ]}
        empty={<EmptyState title="No matches" body={`No instance types match "${query}".`} />}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Launch an instance                                                     */
/* ---------------------------------------------------------------------- */

const QUICK_START = [
  { id: "amazon-linux", label: "Amazon Linux", ami: AMIS[0].id },
  { id: "macos", label: "macOS", ami: null },
  { id: "ubuntu", label: "Ubuntu", ami: AMIS[1].id },
  { id: "windows", label: "Windows", ami: null },
  { id: "redhat", label: "Red Hat", ami: null },
  { id: "suse", label: "SUSE Linux", ami: null },
  { id: "debian", label: "Debian", ami: null },
];

const NO_KEY = "__proceed-without__";

function LaunchView({
  sim,
  go,
  onCreateKeyPair,
  onLaunch,
}: {
  sim: Ec2State;
  go: (view: View) => void;
  onCreateKeyPair: (input: { name: string; type: KeyPair["type"]; format: KeyPair["format"] }) => string | null;
  onLaunch: (input: LaunchInput) => string | null;
}) {
  const [name, setName] = useState("");
  const [amiId, setAmiId] = useState(AMIS[0].id);
  const [type, setType] = useState("t3.micro");
  const [keyName, setKeyName] = useState("");
  const [keyModal, setKeyModal] = useState(false);
  const [firewallMode, setFirewallMode] = useState<"create" | "existing">("create");
  const [ssh, setSsh] = useState(true);
  const [sshSource, setSshSource] = useState<SshSource>("anywhere");
  const [sshCidr, setSshCidr] = useState("");
  const [https, setHttps] = useState(false);
  const [http, setHttp] = useState(false);
  const [existing, setExisting] = useState<string[]>([]);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ami = findAmi(amiId)!;
  const typeInfo = findType(type)!;
  const tile = QUICK_START.find((item) => item.ami === amiId)?.id;
  const openToWorld = firewallMode === "create" && ((ssh && sshSource === "anywhere") || https || http);
  const wizardName = `launch-wizard-${sim.securityGroups.filter((group) => group.name.startsWith("launch-wizard-")).length + 1}`;

  function launch() {
    if (!keyName) {
      setKeyError("Key pair name is required. Select a key pair, or choose Proceed without a key pair (Not recommended).");
      setError("Fix the errors on this page before you launch the instance.");
      return;
    }
    setKeyError(null);
    setError(
      onLaunch({
        name,
        amiId,
        type,
        keyName: keyName === NO_KEY ? null : keyName,
        firewall:
          firewallMode === "create" ? { mode: "create", ssh, sshSource, sshCidr, https, http } : { mode: "existing", groupIds: existing },
      }),
    );
  }

  const firewallSummary =
    firewallMode === "create" ? "New security group" : existing.map((id) => findGroup(sim, id)?.name ?? id).join(", ") || "None selected";

  const summary = (
    <aside aria-label="Summary">
      <Container header={<Header variant="h2">Summary</Header>}>
        <SpaceBetween size="m">
          <FormField label="Number of instances">
            <Input value="1" disabled />
          </FormField>
          <Details
            columns={1}
            items={[
              { label: "Software Image (AMI)", value: ami.name },
              { label: "Virtual server type (instance type)", value: type },
              { label: "Firewall (security group)", value: firewallSummary },
              { label: "Storage (volumes)", value: "1 volume(s) - 8 GiB" },
            ]}
          />
          <Alert type="info">
            Simulated On-Demand price: {formatHourly(typeInfo.price)}, about {formatMonthly(typeInfo.price)} per month (730 hours).
          </Alert>
          {error && <Alert type="error">{error}</Alert>}
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => go({ name: "instances" })}>
                Cancel
              </Button>
              <Button variant="primary" onClick={launch}>
                Launch instance
              </Button>
            </SpaceBetween>
          </Box>
        </SpaceBetween>
      </Container>
    </aside>
  );

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[ec2Crumb(go), instancesCrumb(go), { label: "Launch an instance" }]} />}
      header={
        <Header
          variant="h1"
          info={info}
          description="Amazon EC2 allows you to create virtual machines, or instances, that run on the AWS Cloud. Quickly get started by following the simple steps below."
        >
          Launch an instance
        </Header>
      }
    >
      <Form>
        <Grid gridDefinition={[{ colspan: { default: 12, l: 8 } }, { colspan: { default: 12, l: 4 } }]}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2" info={info}>Name and tags</Header>}>
              <SpaceBetween size="s">
                <FormField label="Name">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="e.g. My Web Server" autoComplete={false} />
                </FormField>
                <Button variant="link" disabled disabledReason={NOT_IN_LAB}>
                  Add additional tags
                </Button>
              </SpaceBetween>
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  info={info}
                  description="An AMI is a template that contains the software configuration (operating system, application server, and applications) required to launch your instance. Search or Browse for AMIs if you don't see what you are looking for below."
                >
                  Application and OS Images (Amazon Machine Image)
                </Header>
              }
            >
              <SpaceBetween size="l">
                <Input
                  type="search"
                  value=""
                  disabled
                  ariaLabel="Search our full catalog including 1000s of application and OS images"
                  placeholder="Search our full catalog including 1000s of application and OS images"
                />
                <FormField label="Quick Start" stretch>
                  <Tiles
                    ariaLabel="Quick Start"
                    columns={4}
                    value={tile ?? null}
                    onChange={({ detail }) => {
                      const item = QUICK_START.find((option) => option.id === detail.value);
                      if (item?.ami) setAmiId(item.ami);
                    }}
                    items={QUICK_START.map((item) => ({
                      value: item.id,
                      label: item.label,
                      disabled: !item.ami,
                      description: item.ami ? undefined : NOT_IN_LAB,
                    }))}
                  />
                </FormField>
                <FormField label="Amazon Machine Image (AMI)">
                  <ValueSelect
                    value={amiId}
                    onChange={setAmiId}
                    options={AMIS.filter((item) => QUICK_START.find((tileItem) => tileItem.ami === item.id)?.id === tile).map((item) => ({
                      value: item.id,
                      label: `${item.name} · ${item.id} (64-bit (x86)) · Free tier eligible`,
                    }))}
                  />
                </FormField>
                <Details
                  items={[
                    { label: "Description", value: ami.description },
                    { label: "Architecture", value: "64-bit (x86)" },
                    { label: "AMI ID", value: mono(ami.id) },
                  ]}
                />
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2" info={info}>Instance type</Header>}>
              <SpaceBetween size="m">
                <FormField
                  label="Instance type"
                  description={
                    <>
                      Family: {typeInfo.family} · {typeInfo.vcpus} vCPU · {typeInfo.memoryGiB} GiB Memory · Current generation: true
                      <br />
                      Simulated On-Demand Linux base pricing: {typeInfo.price.toFixed(4)} USD per Hour ({formatMonthly(typeInfo.price)} per month)
                    </>
                  }
                >
                  <ValueSelect
                    value={type}
                    onChange={setType}
                    options={INSTANCE_TYPES.map((item) => ({ value: item.name, label: `${item.name}${item.freeTier ? " (Free tier eligible)" : ""}` }))}
                  />
                </FormField>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Compare instance types
                </Button>
              </SpaceBetween>
            </Container>

            <Container
              header={
                <Header
                  variant="h2"
                  info={info}
                  description="You can use a key pair to securely connect to your instance. Ensure that you have access to the selected key pair before you launch the instance."
                >
                  Key pair (login)
                </Header>
              }
            >
              <SpaceBetween size="m">
                <FormField
                  label="Key pair name - required"
                  errorText={keyError}
                  secondaryControl={
                    <Button variant="link" onClick={() => setKeyModal(true)}>
                      Create new key pair
                    </Button>
                  }
                >
                  <ValueSelect
                    value={keyName}
                    placeholder="Select"
                    onChange={(value) => {
                      setKeyName(value);
                      setKeyError(null);
                    }}
                    options={[
                      ...sim.keyPairs.map((pair) => ({ value: pair.name, label: `${pair.name} (${pair.type.toUpperCase()})` })),
                      { value: NO_KEY, label: "Proceed without a key pair (Not recommended)" },
                    ]}
                  />
                </FormField>
                {keyName === NO_KEY && (
                  <Alert type="warning">You can connect to your instance without a key pair only by using EC2 Instance Connect or Session Manager.</Alert>
                )}
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2" info={info}>Network settings</Header>}>
              <SpaceBetween size="l">
                <Details
                  items={[
                    { label: "Network", value: mono(VPC_ID) },
                    { label: "Subnet", value: "No preference (Default subnet in any availability zone)" },
                    { label: "Auto-assign public IP", value: "Enable" },
                  ]}
                />
                <FormField
                  label="Firewall (security groups)"
                  description="A security group is a set of firewall rules that control the traffic for your instance. Add rules to allow specific traffic to reach your instance."
                  stretch
                >
                  <Tiles
                    ariaLabel="Firewall (security groups)"
                    columns={2}
                    value={firewallMode}
                    onChange={({ detail }) => setFirewallMode(detail.value as "create" | "existing")}
                    items={[
                      { value: "create", label: "Create security group" },
                      { value: "existing", label: "Select existing security group" },
                    ]}
                  />
                </FormField>
                {firewallMode === "create" ? (
                  <SpaceBetween size="m">
                    <Box variant="p">We&apos;ll create a new security group called &apos;{wizardName}&apos; with the following rules:</Box>
                    <SpaceBetween size="xs">
                      <Checkbox checked={ssh} onChange={({ detail }) => setSsh(detail.checked)} description="Helps you connect to your instance">
                        Allow SSH traffic from
                      </Checkbox>
                      {ssh && (
                        <SpaceBetween size="xs">
                          <ValueSelect
                            ariaLabel="SSH source"
                            value={sshSource}
                            onChange={(value) => setSshSource(value as SshSource)}
                            options={[
                              { value: "anywhere", label: "Anywhere 0.0.0.0/0" },
                              { value: "custom", label: "Custom" },
                              { value: "my-ip", label: `My IP ${LEARNER_IP}/32` },
                            ]}
                          />
                          {sshSource === "custom" && (
                            <Input
                              ariaLabel="Custom SSH source CIDR"
                              value={sshCidr}
                              onChange={({ detail }) => setSshCidr(detail.value)}
                              placeholder="203.0.113.0/24"
                            />
                          )}
                        </SpaceBetween>
                      )}
                    </SpaceBetween>
                    <Checkbox
                      checked={https}
                      onChange={({ detail }) => setHttps(detail.checked)}
                      description="To set up an endpoint, for example when creating a web server"
                    >
                      Allow HTTPS traffic from the internet
                    </Checkbox>
                    <Checkbox
                      checked={http}
                      onChange={({ detail }) => setHttp(detail.checked)}
                      description="To set up an endpoint, for example when creating a web server"
                    >
                      Allow HTTP traffic from the internet
                    </Checkbox>
                    {openToWorld && (
                      <Alert type="warning">
                        Rules with source of 0.0.0.0/0 allow all IP addresses to access your instance. We recommend setting security group rules to allow access from known IP addresses only.
                      </Alert>
                    )}
                    {ssh && (
                      <Box color="text-body-secondary" fontSize="body-s">
                        SSH source: {sshSourceCidr(sshSource, sshCidr) || "(enter a CIDR)"}
                      </Box>
                    )}
                  </SpaceBetween>
                ) : (
                  <FormField label="Common security groups">
                    <SpaceBetween size="xs">
                      {sim.securityGroups.map((group) => (
                        <Checkbox
                          key={group.id}
                          description={group.description}
                          checked={existing.includes(group.id)}
                          onChange={({ detail }) =>
                            setExisting((current) => (detail.checked ? [...current, group.id] : current.filter((id) => id !== group.id)))
                          }
                        >
                          {`${group.name} ${group.id}`}
                        </Checkbox>
                      ))}
                    </SpaceBetween>
                  </FormField>
                )}
              </SpaceBetween>
            </Container>

            <Container header={<Header variant="h2" info={info}>Configure storage</Header>}>
              <SpaceBetween size="m">
                <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                  <Box>1x</Box>
                  <Input ariaLabel="Volume size (GiB)" value="8" disabled />
                  <Box>GiB</Box>
                  <Select ariaLabel="Volume type" disabled onChange={() => undefined} selectedOption={{ value: "gp3", label: "gp3" }} options={[{ value: "gp3", label: "gp3" }]} />
                  <Box>Root volume (Not encrypted)</Box>
                </SpaceBetween>
                <Alert type="info">Free tier eligible customers can get up to 30 GB of EBS General Purpose (SSD) or Magnetic storage.</Alert>
              </SpaceBetween>
            </Container>

            <ExpandableSection variant="container" headerText="Advanced details">
              <Box variant="p">IAM instance profile, user data, termination protection and other advanced settings keep their defaults in this lab.</Box>
            </ExpandableSection>
          </SpaceBetween>

          {summary}
        </Grid>
      </Form>
      {keyModal && (
        <CreateKeyPairModal
          sim={sim}
          onClose={() => setKeyModal(false)}
          onCreate={(input) => {
            const problem = onCreateKeyPair(input);
            if (!problem) {
              setKeyName(input.name);
              setKeyError(null);
              setKeyModal(false);
            }
            return problem;
          }}
        />
      )}
    </ContentLayout>
  );
}

function CreateKeyPairModal({
  sim,
  onClose,
  onCreate,
}: {
  sim: Ec2State;
  onClose: () => void;
  onCreate: (input: { name: string; type: KeyPair["type"]; format: KeyPair["format"] }) => string | null;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<KeyPair["type"]>("rsa");
  const [format, setFormat] = useState<KeyPair["format"]>("pem");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      header="Create key pair"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const problem = validateKeyPairName(sim, name) ?? onCreate({ name, type, format });
                setError(problem);
              }}
            >
              Create key pair
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        <FormField
          label="Key pair name"
          description="Key pairs allow you to connect to your instance securely. The name can include up to 255 ASCII characters. It can't include leading or trailing spaces."
          errorText={error}
        >
          <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Enter key pair name" autoComplete={false} invalid={Boolean(error)} />
        </FormField>
        <FormField label="Key pair type">
          <RadioGroup
            value={type}
            onChange={({ detail }) => setType(detail.value as KeyPair["type"])}
            items={[
              { value: "rsa", label: "RSA", description: "RSA encrypted private and public key pair" },
              { value: "ed25519", label: "ED25519", description: "ED25519 encrypted private and public key pair" },
            ]}
          />
        </FormField>
        <FormField label="Private key file format">
          <RadioGroup
            value={format}
            onChange={({ detail }) => setFormat(detail.value as KeyPair["format"])}
            items={[
              { value: "pem", label: ".pem", description: "For use with OpenSSH" },
              { value: "ppk", label: ".ppk", description: "For use with PuTTY" },
            ]}
          />
        </FormField>
        <Alert type="warning">
          When prompted, store the private key in a secure and accessible location on your computer. You will need it later to connect to your instance. In this lab no file is downloaded.
        </Alert>
      </SpaceBetween>
    </Modal>
  );
}

function LaunchSuccessView({ id, go }: { id: string; go: (view: View) => void }) {
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[ec2Crumb(go), instancesCrumb(go), { label: "Launch an instance" }]} />}>
      <SpaceBetween size="l">
        <Alert type="success" header="Success">
          Successfully initiated launch of instance (
          <Button variant="inline-link" onClick={() => go({ name: "instance", id, tab: "details" })}>
            {id}
          </Button>
          )
        </Alert>
        <Container header={<Header variant="h2">Launch log</Header>}>
          <Details
            columns={1}
            items={["Initializing requests", "Creating security groups", "Creating security group rules", "Launch initiation"].map((step) => ({
              label: step,
              value: <Status tone="ok">Succeeded</Status>,
            }))}
          />
        </Container>
        <Box float="right">
          <Button variant="primary" onClick={() => go({ name: "instances" })}>
            View all instances
          </Button>
        </Box>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Instance details                                                       */
/* ---------------------------------------------------------------------- */

function rulesTable(rules: SecurityGroup["inbound"], label: string, sourceHeader: string, actions?: ReactNode) {
  return (
    <Table
      variant="container"
      items={rules}
      ariaLabels={{ tableLabel: label }}
      header={
        <Header variant="h2" counter={`(${rules.length})`} actions={actions}>
          {label}
        </Header>
      }
      columnDefinitions={[
        { id: "name", header: "Name", cell: () => "–" },
        { id: "id", header: "Security group rule ID", isRowHeader: true, cell: (rule) => mono(rule.id) },
        { id: "version", header: "IP version", cell: (rule) => (rule.source.startsWith("sg-") ? "–" : rule.source.includes(":") ? "IPv6" : "IPv4") },
        { id: "type", header: "Type", cell: (rule) => RULE_TYPES[rule.type].label },
        { id: "protocol", header: "Protocol", cell: (rule) => RULE_TYPES[rule.type].protocol },
        { id: "port", header: "Port range", cell: (rule) => rule.portRange },
        { id: "source", header: sourceHeader, cell: (rule) => mono(rule.source) },
        { id: "description", header: "Description", cell: (rule) => rule.description || "–" },
      ]}
      empty={<EmptyState title="No security group rules found" />}
    />
  );
}

function InstanceDetailView({
  sim,
  instance,
  tab,
  go,
  onTab,
  onRefresh,
  menus,
  onViewRange,
  onFastForward,
  onDeleteAlarm,
}: {
  sim: Ec2State;
  instance: Instance;
  tab: InstanceTab;
  go: (view: View) => void;
  onTab: (tab: InstanceTab) => void;
  onRefresh: () => void;
  menus: MenuProps;
  onViewRange: (range: MetricRange) => void;
  onFastForward: (range: MetricRange) => void;
  onDeleteAlarm: (name: string) => void;
}) {
  const groups = instanceGroups(sim, instance);
  const ami = findAmi(instance.amiId);
  const alarms = instanceAlarms(sim, instance.id);
  const label = STATE_LABELS[instance.state];
  const ip = hasPublicIp(instance) ? instance.publicIp : "–";
  const running = instance.state === "running";

  let body: ReactNode;
  switch (tab) {
    case "details":
      body = (
        <Container header={<Header variant="h2">Instance details</Header>}>
          <Details
            items={[
              { label: "Platform", value: ami?.platform ?? "Linux/UNIX" },
              { label: "AMI ID", value: mono(instance.amiId) },
              { label: "AMI name", value: ami?.name ?? "–" },
              { label: "Launch time", value: formatTime(instance.launchedAt) },
              { label: "Key pair assigned at launch", value: instance.keyName ?? "–" },
              { label: "Monitoring", value: "disabled (basic monitoring, 5-minute datapoints)" },
              { label: "Instance type", value: instance.type },
              {
                label: "Simulated On-Demand price",
                value: `${formatHourly(findType(instance.type)?.price ?? 0)} (${money(monthlyCost(instance.type))}/month)`,
              },
              { label: "Owner", value: ACCOUNT_ID },
            ]}
          />
        </Container>
      );
      break;
    case "status":
      body = (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Status checks</Header>}>
            <Details
              items={[
                { label: "System status checks", value: running ? "System reachability check passed" : "–" },
                { label: "Instance status checks", value: running ? "Instance reachability check passed" : "–" },
                { label: "Attached EBS status checks", value: running ? "Attached EBS reachability check passed" : "–" },
              ]}
            />
          </Container>
          <Table
            variant="container"
            items={alarms}
            trackBy="name"
            ariaLabels={{ tableLabel: "Alarms" }}
            header={
              <Header
                variant="h2"
                counter={`(${alarms.length})`}
                actions={
                  <Button onClick={() => go({ name: "alarms", id: instance.id })} disabled={instance.state === "terminated"}>
                    Manage CloudWatch alarms
                  </Button>
                }
              >
                Alarms
              </Header>
            }
            columnDefinitions={[
              { id: "name", header: "Name", isRowHeader: true, cell: (alarm) => mono(alarm.name) },
              {
                id: "state",
                header: "State",
                cell: (alarm) => {
                  const value = alarmState(sim, alarm);
                  return <Status tone={value === "OK" ? "ok" : value === "In alarm" ? "error" : "stopped"}>{value}</Status>;
                },
              },
              { id: "conditions", header: "Conditions", cell: describeAlarm },
              { id: "topic", header: "Notification", cell: (alarm) => alarm.topic ?? "–" },
              {
                id: "delete",
                header: "Delete",
                cell: (alarm) => <Button variant="icon" iconName="remove" ariaLabel={`Delete alarm ${alarm.name}`} onClick={() => onDeleteAlarm(alarm.name)} />,
              },
            ]}
            empty={<EmptyState title="No alarms" body="There are no CloudWatch alarms for this instance." />}
          />
        </SpaceBetween>
      );
      break;
    case "monitoring":
      body = (
        <MetricsPanel
          key={instance.id}
          instance={instance}
          threshold={alarms.find((alarm) => alarm.metric === "CPUUtilization")?.threshold}
          onViewRange={onViewRange}
          onFastForward={onFastForward}
        />
      );
      break;
    case "security":
      body = (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Security details</Header>}>
            <Details
              items={[
                { label: "IAM Role", value: "–" },
                { label: "Owner ID", value: ACCOUNT_ID },
                { label: "Launch time", value: formatTime(instance.launchedAt) },
                {
                  label: "Security groups",
                  value: (
                    <SpaceBetween size="xxs">
                      {groups.map((group) => (
                        <Button key={group.id} variant="inline-link" onClick={() => go({ name: "security-group", id: group.id, tab: "inbound" })}>
                          {`${group.id} (${group.name})`}
                        </Button>
                      ))}
                    </SpaceBetween>
                  ),
                },
              ]}
            />
          </Container>
          {rulesTable(groups.flatMap((group) => group.inbound), "Inbound rules", "Source")}
          {rulesTable(groups.flatMap((group) => group.outbound), "Outbound rules", "Destination")}
        </SpaceBetween>
      );
      break;
    case "networking":
      body = (
        <Container header={<Header variant="h2">Networking details</Header>}>
          <Details
            items={[
              { label: "Public IPv4 address", value: ip },
              { label: "Private IPv4 addresses", value: instance.privateIp },
              { label: "Public IPv4 DNS", value: hasPublicIp(instance) ? publicDns(instance.publicIp) : "–" },
              { label: "VPC ID", value: VPC_ID },
              { label: "Subnet ID", value: SUBNET_ID },
              { label: "Availability Zone", value: AVAILABILITY_ZONE },
            ]}
          />
        </Container>
      );
      break;
    case "storage":
      body = (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Root device details</Header>}>
            <Details
              items={[
                { label: "Root device name", value: "/dev/xvda" },
                { label: "Root device type", value: "EBS" },
                { label: "EBS optimization", value: "enabled" },
              ]}
            />
          </Container>
          <Table
            variant="container"
            items={[instance]}
            trackBy="id"
            ariaLabels={{ tableLabel: "Block devices" }}
            header={<Header variant="h2">Block devices</Header>}
            columnDefinitions={[
              { id: "volume", header: "Volume ID", isRowHeader: true, cell: (item) => mono(`vol-0${item.id.slice(3, 18)}`) },
              { id: "device", header: "Device name", cell: () => "/dev/xvda" },
              { id: "size", header: "Volume size (GiB)", cell: () => 8 },
              { id: "type", header: "Volume type", cell: () => "gp3" },
              { id: "attachment", header: "Attachment status", cell: (item) => (item.state === "terminated" ? "Detached" : "Attached") },
              { id: "encrypted", header: "Encrypted", cell: () => "No" },
              { id: "delete", header: "Delete on termination", cell: () => "Yes" },
            ]}
          />
        </SpaceBetween>
      );
      break;
    case "tags": {
      const tags = instance.name ? [{ key: "Name", value: instance.name }] : [];
      body = (
        <Table
          variant="container"
          items={tags}
          trackBy="key"
          ariaLabels={{ tableLabel: "Tags" }}
          header={<Header variant="h2" counter={`(${tags.length})`}>Tags</Header>}
          columnDefinitions={[
            { id: "key", header: "Key", isRowHeader: true, cell: (item) => item.key },
            { id: "value", header: "Value", cell: (item) => item.value },
          ]}
          empty={<EmptyState title="No tags" />}
        />
      );
      break;
    }
  }

  const tabs: Array<{ id: InstanceTab; label: string }> = [
    { id: "details", label: "Details" },
    { id: "status", label: "Status and alarms" },
    { id: "monitoring", label: "Monitoring" },
    { id: "security", label: "Security" },
    { id: "networking", label: "Networking" },
    { id: "storage", label: "Storage" },
    { id: "tags", label: "Tags" },
  ];

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[ec2Crumb(go), instancesCrumb(go), { label: instance.id }]} />}
      header={
        <Header
          variant="h1"
          info={info}
          description="Updated less than a minute ago"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <RefreshButton onClick={onRefresh} />
              <InstanceMenus {...menus} detail />
            </SpaceBetween>
          }
        >
          {`Instance summary for ${instance.id}${instance.name ? ` (${instance.name})` : ""}`}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Instance summary</Header>}>
          <Details
            items={[
              { label: "Instance ID", value: mono(instance.id) },
              { label: "Public IPv4 address", value: ip },
              { label: "Private IPv4 addresses", value: instance.privateIp },
              { label: "Instance state", value: <Status tone={label.tone}>{label.label}</Status> },
              { label: "Public IPv4 DNS", value: hasPublicIp(instance) ? publicDns(instance.publicIp) : "–" },
              { label: "Instance type", value: instance.type },
              { label: "VPC ID", value: VPC_ID },
              { label: "Subnet ID", value: SUBNET_ID },
              { label: "Security groups", value: groups.map((group) => group.name).join(", ") },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Instance details"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as InstanceTab)}
          tabs={tabs.map((item) => ({ ...item, content: item.id === tab ? body : null }))}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function rangeLabels(covered: number, count: number): string[] {
  const ago = (minutes: number) =>
    minutes === 0 ? "Now" : minutes >= 2880 ? `${Math.round(minutes / 1440)}d ago` : minutes >= 120 ? `${Math.round(minutes / 60)}h ago` : `${minutes}m ago`;
  // One label per datapoint, oldest first.
  return Array.from({ length: count }, (_, index) => ago(Math.round(covered - (covered * index) / Math.max(count - 1, 1))));
}

function MetricsPanel({
  instance,
  threshold,
  onViewRange,
  onFastForward,
}: {
  instance: Instance;
  threshold?: number;
  onViewRange: (range: MetricRange) => void;
  onFastForward: (range: MetricRange) => void;
}) {
  const [range, setRange] = useState<MetricRange>("1h");
  const series = cpuSeries(instance.dataMinutes, range);
  const periodLabel = series.period >= 60 ? `${series.period / 60} hour` : `${series.period} minutes`;
  return (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            description="Basic monitoring. Datapoints are simulated for this lab: this instance serves a small website."
            actions={
              <Button onClick={() => onFastForward(range)} disabled={instance.dataMinutes === 0}>
                Fast-forward one week (simulated)
              </Button>
            }
          >
            Monitoring
          </Header>
        }
      >
        <SpaceBetween size="l">
          <SegmentedControl
            label="Time range"
            selectedId={range}
            onChange={({ detail }) => {
              const item = detail.selectedId as MetricRange;
              setRange(item);
              onViewRange(item);
            }}
            options={(Object.keys(METRIC_RANGES) as MetricRange[]).map((item) => ({ id: item, text: item }))}
          />
          {instance.dataMinutes === 0 ? (
            <Alert type="info">No datapoints yet. Metrics appear once the instance is running.</Alert>
          ) : (
            <MetricGraph
              title="CPU utilization (%)"
              points={series.points}
              labels={rangeLabels(series.covered, series.points.length)}
              max={100}
              threshold={threshold}
              summary={
                series.average === null ? undefined : (
                  <span>
                    Average {series.average}% · Maximum {series.maximum}% · Period: {periodLabel} · Showing{" "}
                    {series.covered >= 1440 ? `${Math.round(series.covered / 1440)} day(s)` : `${Math.round(series.covered / 60)} hour(s)`} of data
                  </span>
                )
              }
            />
          )}
        </SpaceBetween>
      </Container>
      <ColumnLayout columns={2}>
        {["Network in (bytes)", "Status check failed (any) (count)"].map((title) => (
          <Container key={title} header={<Header variant="h3" description={NOT_IN_LAB + "."}>{title}</Header>} />
        ))}
      </ColumnLayout>
    </SpaceBetween>
  );
}

/* ---------------------------------------------------------------------- */
/* Change instance type                                                   */
/* ---------------------------------------------------------------------- */

function ChangeTypeView({ instance, go, onApply }: { instance: Instance; go: (view: View) => void; onApply: (type: string) => string | null }) {
  const [type, setType] = useState(instance.type);
  const [error, setError] = useState<string | null>(null);
  const stopped = instance.state === "stopped";
  const current = monthlyCost(instance.type);
  const next = monthlyCost(type);
  const back = () => go({ name: "instance", id: instance.id, tab: "details" });
  const prices = [
    { id: "current", label: `Current: ${instance.type}`, hour: formatHourly(findType(instance.type)?.price ?? 0), month: money(current) },
    { id: "new", label: `New: ${type}`, hour: formatHourly(findType(type)?.price ?? 0), month: money(next) },
    {
      id: "difference",
      label: "Monthly difference",
      hour: "",
      month: next <= current ? `Saves ${money(current - next)}` : `Costs ${money(next - current)} more`,
    },
  ];
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[ec2Crumb(go), instancesCrumb(go), { label: instance.id, onClick: back }, { label: "Change instance type" }]} />}
      header={
        <Header
          variant="h1"
          info={info}
          description="Choose an instance type that meets your needs. The instance must be stopped before you can change its type."
        >
          Change instance type
        </Header>
      }
    >
      <SpaceBetween size="l">
        {!stopped && (
          <Alert type="error" header="You can't change the instance type right now">
            {RESIZE_STOPPED_ERROR} The instance is currently {STATE_LABELS[instance.state].label.toLowerCase()}.
          </Alert>
        )}
        <Form
          errorText={error}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={back}>
                Cancel
              </Button>
              <Button variant="primary" disabled={!stopped} onClick={() => setError(onApply(type))}>
                Apply
              </Button>
            </SpaceBetween>
          }
        >
          <Container header={<Header variant="h2">Instance type</Header>}>
            <SpaceBetween size="l">
              <Details
                columns={2}
                items={[
                  { label: "Instance ID", value: instance.id },
                  { label: "Current instance type", value: instance.type },
                ]}
              />
              <FormField label="New instance type">
                <ValueSelect
                  value={type}
                  disabled={!stopped}
                  onChange={setType}
                  options={INSTANCE_TYPES.map((item) => ({ value: item.name, label: typeLabel(item.name) }))}
                />
              </FormField>
              <Checkbox checked disabled description="t3 instances are EBS-optimized by default.">
                EBS-optimized
              </Checkbox>
              <Table
                variant="embedded"
                items={prices}
                trackBy="id"
                ariaLabels={{ tableLabel: "Simulated price comparison" }}
                columnDefinitions={[
                  {
                    id: "label",
                    header: "Simulated On-Demand price",
                    isRowHeader: true,
                    cell: (row) => (row.id === "difference" ? <Box variant="strong">{row.label}</Box> : row.label),
                  },
                  { id: "hour", header: "Per hour", cell: (row) => row.hour },
                  {
                    id: "month",
                    header: "Per month (730 hours)",
                    cell: (row) => (row.id === "difference" ? <Box variant="strong">{row.month}</Box> : row.month),
                  },
                ]}
              />
            </SpaceBetween>
          </Container>
        </Form>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Manage CloudWatch alarms                                               */
/* ---------------------------------------------------------------------- */

const PERIODS = [
  { value: "1", label: "1 Minute" },
  { value: "5", label: "5 Minutes" },
  { value: "15", label: "15 Minutes" },
  { value: "60", label: "1 Hour" },
  { value: "360", label: "6 Hours" },
  { value: "1440", label: "1 Day" },
];

function ManageAlarmsView({
  sim,
  instance,
  go,
  onCreate,
}: {
  sim: Ec2State;
  instance: Instance;
  go: (view: View) => void;
  onCreate: (input: Parameters<typeof createAlarm>[1]) => string | null;
}) {
  const [notification, setNotification] = useState(false);
  const [topic, setTopic] = useState<string>(sim.topics[0]?.name ?? "");
  const [newTopic, setNewTopic] = useState(sim.topics.length === 0);
  const [topicName, setTopicName] = useState("Default_CloudWatch_Alarms_Topic");
  const [email, setEmail] = useState("");
  const [statistic, setStatistic] = useState<AlarmStatistic>("Average");
  const [metric, setMetric] = useState<AlarmMetric>("CPUUtilization");
  const [operator, setOperator] = useState<AlarmOperator>(">=");
  const [threshold, setThreshold] = useState("");
  const [periods, setPeriods] = useState("1");
  const [period, setPeriod] = useState("5");
  const [customName, setCustomName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = customName ?? defaultAlarmName(instance.id, operator, metric);
  const back = () => go({ name: "instance", id: instance.id, tab: "status" });
  const preview = cpuSeries(instance.dataMinutes, "1d");
  const numeric = Number(threshold);

  function create() {
    setError(
      onCreate({
        instanceId: instance.id,
        notification,
        topic: notification && !newTopic && sim.topics.length > 0 ? topic : null,
        newTopicName: topicName,
        email,
        metric,
        statistic,
        operator,
        threshold,
        periods,
        periodMinutes: Number(period),
        name,
      }),
    );
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[ec2Crumb(go), instancesCrumb(go), { label: instance.id, onClick: back }, { label: "Manage CloudWatch alarms" }]} />
      }
      header={
        <Header variant="h1" info={info} description={`Manage alarms for ${instance.id}${instance.name ? ` (${instance.name})` : ""}.`}>
          Manage CloudWatch alarms
        </Header>
      }
    >
      <Form
        errorText={error}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={back}>
              Cancel
            </Button>
            <Button variant="primary" onClick={create}>
              Create
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Add or edit alarm</Header>}>
            <FormField label="Alarm creation">
              <RadioGroup
                value="create"
                items={[
                  { value: "create", label: "Create an alarm" },
                  { value: "edit", label: "Edit an alarm", disabled: true },
                ]}
              />
            </FormField>
          </Container>

          <Container
            header={
              <Header
                variant="h2"
                description="Select an existing Amazon SNS topic, or create a new one, to send a notification when the alarm changes state."
              >
                Alarm notification
              </Header>
            }
          >
            <SpaceBetween size="l">
              <Toggle checked={notification} onChange={({ detail }) => setNotification(detail.checked)}>
                Alarm notification
              </Toggle>
              {notification &&
                (sim.topics.length > 0 && !newTopic ? (
                  <FormField
                    label="SNS topic"
                    secondaryControl={
                      <Button variant="link" onClick={() => setNewTopic(true)}>
                        Create topic
                      </Button>
                    }
                  >
                    <ValueSelect
                      value={topic}
                      onChange={setTopic}
                      options={sim.topics.map((item) => ({ value: item.name, label: `${item.name} (${item.email})` }))}
                    />
                  </FormField>
                ) : (
                  <SpaceBetween size="l">
                    <FormField label="Topic name" description="Up to 256 alphanumeric characters, hyphens (-) and underscores (_).">
                      <Input value={topicName} onChange={({ detail }) => setTopicName(detail.value)} />
                    </FormField>
                    <FormField label="Notification recipients" description="Email address that receives the notification. In this lab no email is sent.">
                      <Input type="email" value={email} onChange={({ detail }) => setEmail(detail.value)} placeholder="name@example.com" />
                    </FormField>
                    {sim.topics.length > 0 && (
                      <Button variant="link" onClick={() => setNewTopic(false)}>
                        Select an existing topic
                      </Button>
                    )}
                  </SpaceBetween>
                ))}
            </SpaceBetween>
          </Container>

          <Container
            header={
              <Header variant="h2" description="Stop, terminate, reboot or recover the instance when the alarm goes off.">
                Alarm action
              </Header>
            }
          >
            <Checkbox checked={false} disabled description="Not part of this lab. The alarm only sends a notification.">
              Alarm action
            </Checkbox>
          </Container>

          <Container
            header={
              <Header variant="h2" description="Select the metric and the conditions that put the alarm in the ALARM state.">
                Alarm thresholds
              </Header>
            }
          >
            <SpaceBetween size="l">
              <ColumnLayout columns={2}>
                <FormField label="Group samples by">
                  <ValueSelect
                    value={statistic}
                    onChange={(value) => setStatistic(value as AlarmStatistic)}
                    options={["Average", "Minimum", "Maximum", "Sum"].map((value) => ({ value, label: value }))}
                  />
                </FormField>
                <FormField label="Type of data to sample">
                  <ValueSelect
                    value={metric}
                    onChange={(value) => setMetric(value as AlarmMetric)}
                    options={(Object.keys(ALARM_METRICS) as AlarmMetric[]).map((value) => ({ value, label: ALARM_METRICS[value].label }))}
                  />
                </FormField>
                <FormField label="Alarm when">
                  <ValueSelect
                    value={operator}
                    onChange={(value) => setOperator(value as AlarmOperator)}
                    options={[">=", ">", "<=", "<"].map((value) => ({ value, label: value }))}
                  />
                </FormField>
                <FormField label={ALARM_METRICS[metric].unit}>
                  <Input inputMode="decimal" value={threshold} onChange={({ detail }) => setThreshold(detail.value)} placeholder="80" />
                </FormField>
                <FormField label="Consecutive period">
                  <Input inputMode="numeric" value={periods} onChange={({ detail }) => setPeriods(detail.value)} />
                </FormField>
                <FormField label="Period">
                  <ValueSelect value={period} onChange={setPeriod} options={PERIODS} />
                </FormField>
              </ColumnLayout>
              <FormField label="Alarm name">
                <Input value={name} onChange={({ detail }) => setCustomName(detail.value)} />
              </FormField>
            </SpaceBetween>
          </Container>

          <Container>
            <MetricGraph
              title="Sample metric data: CPU utilization (%)"
              points={preview.points}
              threshold={threshold.trim() && Number.isFinite(numeric) ? numeric : undefined}
              summary="The dashed line is your threshold. Simulated data for the last day."
            />
          </Container>
        </SpaceBetween>
      </Form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Security groups                                                        */
/* ---------------------------------------------------------------------- */

const entries = (count: number) => `${count} Permission entr${count === 1 ? "y" : "ies"}`;

function SecurityGroupsView({ sim, go }: { sim: Ec2State; go: (view: View) => void }) {
  const [query, setQuery] = useState("");
  const rows = filterRows(sim.securityGroups, query, (group) => [group.id, group.name, group.description]);
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[ec2Crumb(go), { label: "Security Groups" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="id"
        ariaLabels={{ tableLabel: "Security Groups" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.securityGroups.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <RefreshButton />
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Actions
                </Button>
                <Button variant="primary" disabled disabledReason={NOT_IN_LAB}>
                  Create security group
                </Button>
              </SpaceBetween>
            }
          >
            Security Groups
          </Header>
        }
        filter={<TableFilter query={query} onChange={setQuery} placeholder="Find resources by attribute or tag" count={rows.length} />}
        pagination={pagination}
        columnDefinitions={[
          { id: "name", header: "Name", cell: () => "–" },
          {
            id: "id",
            header: "Security group ID",
            isRowHeader: true,
            cell: (group) => (
              <Button variant="inline-link" onClick={() => go({ name: "security-group", id: group.id, tab: "inbound" })}>
                {group.id}
              </Button>
            ),
          },
          { id: "group-name", header: "Security group name", cell: (group) => group.name },
          { id: "vpc", header: "VPC ID", cell: (group) => group.vpcId },
          { id: "description", header: "Description", cell: (group) => group.description },
          { id: "owner", header: "Owner", cell: () => ACCOUNT_ID },
          { id: "inbound", header: "Inbound rules count", cell: (group) => entries(group.inbound.length) },
          { id: "outbound", header: "Outbound rules count", cell: (group) => entries(group.outbound.length) },
        ]}
        empty={<EmptyState title="No matches" body={`No security groups match "${query}".`} />}
      />
    </ContentLayout>
  );
}

function SecurityGroupView({
  group,
  tab,
  go,
  onTab,
}: {
  group: SecurityGroup;
  tab: GroupTab;
  go: (view: View) => void;
  onTab: (tab: GroupTab) => void;
}) {
  const tabs: Array<{ id: GroupTab; label: string; content: ReactNode }> = [
    {
      id: "inbound",
      label: "Inbound rules",
      content: rulesTable(
        group.inbound,
        "Inbound rules",
        "Source",
        <Button onClick={() => go({ name: "edit-inbound", id: group.id })}>Edit inbound rules</Button>,
      ),
    },
    {
      id: "outbound",
      label: "Outbound rules",
      content: rulesTable(
        group.outbound,
        "Outbound rules",
        "Destination",
        <Button disabled disabledReason={NOT_IN_LAB}>
          Edit outbound rules
        </Button>,
      ),
    },
    {
      id: "tags",
      label: "Tags",
      content: (
        <Container header={<Header variant="h2">Tags</Header>}>
          <Box textAlign="center" color="text-body-secondary">
            No tags found.
          </Box>
        </Container>
      ),
    },
  ];
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs items={[ec2Crumb(go), { label: "Security Groups", onClick: () => go({ name: "security-groups" }) }, { label: group.id }]} />
      }
      header={<Header variant="h1">{`${group.id} - ${group.name}`}</Header>}
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Details</Header>}>
          <Details
            columns={4}
            items={[
              { label: "Security group name", value: group.name },
              { label: "Security group ID", value: mono(group.id) },
              { label: "Description", value: group.description },
              { label: "VPC ID", value: group.vpcId },
              { label: "Owner", value: ACCOUNT_ID },
              { label: "Inbound rules count", value: `${group.inbound.length} Permission entries` },
              { label: "Outbound rules count", value: `${group.outbound.length} Permission entries` },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Security group details"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as GroupTab)}
          tabs={tabs.map((item) => ({ ...item, content: item.id === tab ? item.content : null }))}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

type SourceMode = "custom" | "anywhere-ipv4" | "anywhere-ipv6" | "my-ip";

interface RuleRow extends RuleInput {
  key: number;
  mode: SourceMode;
}

const MY_IP_CIDR = `${LEARNER_IP}/32`;
const sourceFor = (mode: SourceMode, current: string) =>
  mode === "anywhere-ipv4" ? "0.0.0.0/0" : mode === "anywhere-ipv6" ? "::/0" : mode === "my-ip" ? MY_IP_CIDR : current;
const modeFor = (source: string): SourceMode =>
  source === "0.0.0.0/0" ? "anywhere-ipv4" : source === "::/0" ? "anywhere-ipv6" : source === MY_IP_CIDR ? "my-ip" : "custom";

const SOURCE_MODES = [
  { value: "custom", label: "Custom" },
  { value: "anywhere-ipv4", label: "Anywhere-IPv4" },
  { value: "anywhere-ipv6", label: "Anywhere-IPv6" },
  { value: "my-ip", label: "My IP" },
];

function EditInboundView({ group, go, onSave }: { group: SecurityGroup; go: (view: View) => void; onSave: (rules: RuleInput[]) => string | null }) {
  const [rows, setRows] = useState<RuleRow[]>(() =>
    group.inbound.map((rule, index) => ({ ...rule, key: index, mode: modeFor(rule.source) })),
  );
  const [nextKey, setNextKey] = useState(group.inbound.length);
  const [error, setError] = useState<string | null>(null);
  const back = () => go({ name: "security-group", id: group.id, tab: "inbound" });
  const update = (key: number, patch: Partial<RuleRow>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const anywhere = rows.some((row) => row.source.trim() === "0.0.0.0/0" || row.source.trim() === "::/0");

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            ec2Crumb(go),
            { label: "Security Groups", onClick: () => go({ name: "security-groups" }) },
            { label: `${group.id} - ${group.name}`, onClick: back },
            { label: "Edit inbound rules" },
          ]}
        />
      }
      header={
        <Header variant="h1" info={info} description="Inbound rules control the incoming traffic that's allowed to reach the instance.">
          Edit inbound rules
        </Header>
      }
    >
      <Form
        errorText={error}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={back}>
              Cancel
            </Button>
            <Button disabled disabledReason={NOT_IN_LAB}>
              Preview changes
            </Button>
            <Button
              variant="primary"
              onClick={() => setError(onSave(rows.map(({ id, type, portRange, source, description }) => ({ id, type, portRange, source, description }))))}
            >
              Save rules
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Inbound rules</Header>}>
            <AttributeEditor
              items={rows}
              addButtonText="Add rule"
              removeButtonText="Delete"
              removeButtonAriaLabel={(row) => `Delete rule ${rows.indexOf(row) + 1}`}
              empty="This security group has no inbound rules."
              onAddButtonClick={() => {
                setRows((current) => [...current, { key: nextKey, type: "custom-tcp", portRange: "0", source: "", description: "", mode: "custom" }]);
                setNextKey((value) => value + 1);
              }}
              onRemoveButtonClick={({ detail }) => setRows((current) => current.filter((_, index) => index !== detail.itemIndex))}
              gridLayout={[{ rows: [[2, 2, 1, 1, 2, 2, 2]], removeButton: { width: "auto" } }]}
              definition={[
                { label: "Security group rule ID", control: (row) => <Box color="text-body-secondary">{row.id ?? "–"}</Box> },
                {
                  label: "Type",
                  control: (row, index) => (
                    <ValueSelect
                      ariaLabel={`Type, rule ${index + 1}`}
                      value={row.type}
                      onChange={(value) => {
                        const type = value as RuleType;
                        update(row.key, { type, portRange: RULE_TYPES[type].port ?? "" });
                      }}
                      options={(Object.keys(RULE_TYPES) as RuleType[]).map((type) => ({ value: type, label: RULE_TYPES[type].label }))}
                    />
                  ),
                },
                {
                  label: "Protocol",
                  control: (row, index) => <Input ariaLabel={`Protocol, rule ${index + 1}`} value={RULE_TYPES[row.type].protocol} disabled />,
                },
                {
                  label: "Port range",
                  control: (row, index) => {
                    const fixedPort = RULE_TYPES[row.type].port;
                    return (
                      <Input
                        ariaLabel={`Port range, rule ${index + 1}`}
                        value={fixedPort ?? row.portRange}
                        disabled={fixedPort !== null}
                        onChange={({ detail }) => update(row.key, { portRange: detail.value })}
                      />
                    );
                  },
                },
                {
                  label: "Source type",
                  control: (row, index) => (
                    <ValueSelect
                      ariaLabel={`Source type, rule ${index + 1}`}
                      value={row.mode}
                      onChange={(value) => {
                        const mode = value as SourceMode;
                        update(row.key, { mode, source: sourceFor(mode, mode === "custom" ? "" : row.source) });
                      }}
                      options={SOURCE_MODES}
                    />
                  ),
                },
                {
                  label: "Source",
                  control: (row, index) => (
                    <Input
                      ariaLabel={`Source, rule ${index + 1}`}
                      value={row.source}
                      onChange={({ detail }) => update(row.key, { source: detail.value, mode: modeFor(detail.value.trim()) })}
                      placeholder="CIDR block or security group"
                    />
                  ),
                },
                {
                  label: "Description - optional",
                  control: (row, index) => (
                    <Input
                      ariaLabel={`Description, rule ${index + 1}`}
                      value={row.description}
                      onChange={({ detail }) => update(row.key, { description: detail.value })}
                    />
                  ),
                },
              ]}
            />
          </Container>
          {anywhere && (
            <Alert type="warning">
              Rules with source of 0.0.0.0/0 or ::/0 allow all IP addresses to access your instance. We recommend setting security group rules to allow access from known IP addresses only.
            </Alert>
          )}
        </SpaceBetween>
      </Form>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Key pairs                                                              */
/* ---------------------------------------------------------------------- */

function KeyPairsView({ sim, go, onCreate }: { sim: Ec2State; go: (view: View) => void; onCreate: () => void }) {
  const [query, setQuery] = useState("");
  const rows = filterRows(sim.keyPairs, query, (pair) => [pair.name]);
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[ec2Crumb(go), { label: "Key pairs" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="id"
        ariaLabels={{ tableLabel: "Key pairs" }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={`(${sim.keyPairs.length})`}
            info={info}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <RefreshButton />
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Actions
                </Button>
                <Button variant="primary" onClick={onCreate}>
                  Create key pair
                </Button>
              </SpaceBetween>
            }
          >
            Key pairs
          </Header>
        }
        filter={<TableFilter query={query} onChange={setQuery} placeholder="Filter key pairs" count={rows.length} />}
        pagination={pagination}
        columnDefinitions={[
          { id: "name", header: "Name", isRowHeader: true, cell: (pair) => pair.name },
          { id: "type", header: "Type", cell: (pair) => pair.type },
          { id: "created", header: "Created", cell: (pair) => formatTime(pair.createdAt) },
          { id: "fingerprint", header: "Fingerprint", cell: (pair) => mono(pair.fingerprint) },
          { id: "id", header: "ID", cell: (pair) => mono(pair.id) },
        ]}
        empty={
          sim.keyPairs.length === 0 ? (
            <EmptyState title="No key pairs" body="You don't have any key pairs in this Region." />
          ) : (
            <EmptyState title="No matches" body={`No key pairs match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}
