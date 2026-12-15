"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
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
import type { NavGroup } from "./console-shell";
import { Modal } from "./dialogs";
import { ChevronDownIcon, ChevronRightIcon, PlusIcon, ServerGlyph, TrashIcon } from "./icons";
import {
  Checkbox,
  DataTable,
  DetailsCard,
  formatHourly,
  formatMonthly,
  LabConsoleFrame,
  MetricChart,
  nowIso,
  PageHeading,
  RadioCards,
  RefreshButton,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  Toggle,
  useConsole,
  type StatusTone,
} from "./kit";
import { Breadcrumbs } from "./page-parts";
import { Alert, Button, Card, Field, inputClass, KeyValue, TextInput } from "./ui";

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

export function Ec2Console() {
  const [sim, setSim] = useState<Ec2State>(createInitialEc2State);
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
        <Alert kind="error">The instance ID &apos;{view.id}&apos; does not exist.</Alert>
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
        <Alert kind="error">The instance no longer exists.</Alert>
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
        <Alert kind="error">The instance no longer exists.</Alert>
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
        <Alert kind="error">The security group &apos;{view.id}&apos; does not exist.</Alert>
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
        <Alert kind="error">The security group no longer exists.</Alert>
      );
      break;
    }
    case "key-pairs":
      content = <KeyPairsView sim={sim} go={go} onCreate={() => setDialog({ kind: "key-pair" })} />;
      break;
  }

  const dialogInstance = dialog && "id" in dialog ? findInstance(sim, dialog.id) : undefined;

  return (
    <LabConsoleFrame
      labId="virtual-server"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="EC2"
      productIcon={<ServerGlyph width={14} height={14} />}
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
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Dropdown menus                                                         */
/* ---------------------------------------------------------------------- */

type MenuEntry =
  | { label: string; onSelect?: () => void; disabled?: boolean; reason?: string }
  | { section: string; items: Array<{ label: string; onSelect?: () => void; disabled?: boolean; reason?: string }> };

/** A small button menu like the console's "Instance state" and "Actions". */
function Dropdown({ label, entries, disabled = false }: { label: string; entries: MenuEntry[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = (entry: { label: string; onSelect?: () => void; disabled?: boolean; reason?: string }, nested = false) => {
    const off = entry.disabled || !entry.onSelect;
    return (
      <button
        key={entry.label}
        type="button"
        role="menuitem"
        aria-disabled={off || undefined}
        title={off ? (entry.reason ?? "Not part of this lab") : undefined}
        onClick={() => {
          if (!off) {
            setOpen(false);
            entry.onSelect?.();
          }
        }}
        className={`block w-full px-3 py-1.5 text-left text-[13px] ${nested ? "pl-7" : ""} ${
          off ? "cursor-not-allowed text-[#a7b2c2]" : "text-[#142d4e] hover:bg-[#edf3ff]"
        }`}
      >
        {entry.label}
      </button>
    );
  };

  return (
    <div ref={ref} className="relative">
      <Button
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
        <ChevronDownIcon width={14} height={14} />
      </Button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-[#d7e2f2] bg-white py-1 shadow-[0_12px_32px_-12px_rgb(10_10_10/0.3)]"
        >
          {entries.map((entry) =>
            "section" in entry ? (
              <div key={entry.section}>
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={expanded === entry.section}
                  onClick={() => setExpanded((value) => (value === entry.section ? null : entry.section))}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] text-[#142d4e] hover:bg-[#edf3ff]"
                >
                  {entry.section}
                  {expanded === entry.section ? <ChevronDownIcon width={14} height={14} /> : <ChevronRightIcon width={14} height={14} />}
                </button>
                {expanded === entry.section && entry.items.map((child) => item(child, true))}
              </div>
            ) : (
              item(entry)
            ),
          )}
        </div>
      )}
    </div>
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
  const reason = (allowed: boolean, text: string) => ({ disabled: !allowed, reason: allowed ? undefined : text });
  return (
    <>
      <Button disabled title="Not part of this lab">
        Connect
      </Button>
      <Dropdown
        label="Instance state"
        disabled={!instance}
        entries={[
          { label: "Stop instance", onSelect: () => onState("stop"), ...reason(current === "running", "The instance isn't running.") },
          { label: "Start instance", onSelect: () => onState("start"), ...reason(current === "stopped", "The instance isn't stopped.") },
          { label: "Reboot instance", onSelect: () => onState("reboot"), ...reason(current === "running", "The instance isn't running.") },
          { label: "Hibernate instance" },
          { label: "Terminate (delete) instance", onSelect: () => onState("terminate"), ...reason(!gone, "The instance is already terminated.") },
        ]}
      />
      <Dropdown
        label="Actions"
        disabled={!instance}
        entries={[
          ...(detail ? [] : [{ label: "View details", onSelect: onView }]),
          { section: "Instance settings", items: [{ label: "Change instance type", onSelect: gone ? undefined : onChangeType }, { label: "Change termination protection" }, { label: "Edit user data" }] },
          { section: "Networking", items: [{ label: "Attach network interface" }, { label: "Manage IP addresses" }] },
          { section: "Security", items: [{ label: "Change security groups" }, { label: "Modify IAM role" }] },
          { section: "Image and templates", items: [{ label: "Create image" }, { label: "Create template from instance" }] },
          {
            section: "Monitor and troubleshoot",
            items: [{ label: "Manage CloudWatch alarms", onSelect: gone ? undefined : onAlarms }, { label: "Get system log" }, { label: "Get instance screenshot" }],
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
      title={copy.title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={action === "terminate" ? "danger" : "primary"} onClick={onConfirm}>
            {copy.button}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13.5px] leading-6 text-[#334a68]">
        <p>{copy.body}</p>
        <p className="font-mono text-[12.5px]">
          {instance.id} {instance.name && `(${instance.name})`}
        </p>
      </div>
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
    <div>
      <PageHeading title="EC2 Dashboard" description={`You are using the following Amazon EC2 resources in the ${REGION_LABEL} Region:`} />
      <Card title="Resources" className="mb-4">
        <dl className="grid grid-cols-2 gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
          {counts.map((item) => (
            <div key={item.label}>
              <dt className="text-[12.5px] font-semibold text-[#536780]">{item.label}</dt>
              <dd className="mt-1 text-[22px] font-bold">
                {item.view ? (
                  <button type="button" onClick={() => go(item.view!)} className="text-[#2453d4] hover:underline">
                    {item.value}
                  </button>
                ) : (
                  <span className="text-[#334a68]">{item.value}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Launch instance" description="To get started, launch an Amazon EC2 instance, which is a virtual server in the cloud.">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <Button variant="primary" onClick={() => go({ name: "launch" })}>
              Launch instance
            </Button>
            <p className="mt-2 text-[12.5px] text-[#536780]">Your instances will launch in the {REGION_LABEL} Region.</p>
          </div>
        </Card>
        <Card title="Service health">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <KeyValue label="Region">{REGION_LABEL}</KeyValue>
            <div className="mt-3">
              <StatusIndicator tone="ok">This service is operating normally (simulated)</StatusIndicator>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function statusCheck(instance: Instance): ReactNode {
  if (instance.state === "running") {
    return <StatusIndicator tone="ok">2/2 checks passed</StatusIndicator>;
  }
  if (instance.state === "pending") {
    return <StatusIndicator tone="pending">Initializing</StatusIndicator>;
  }
  return "–";
}

function alarmStatus(sim: Ec2State, instance: Instance, onOpen: () => void): ReactNode {
  const alarms = instanceAlarms(sim, instance.id);
  if (alarms.length === 0) {
    return (
      <Button variant="link" onClick={onOpen} disabled={instance.state === "terminated"}>
        View alarms +
      </Button>
    );
  }
  const inAlarm = alarms.filter((alarm) => alarmState(sim, alarm) === "In alarm").length;
  return inAlarm ? (
    <StatusIndicator tone="error">{`${inAlarm}/${alarms.length} in alarm`}</StatusIndicator>
  ) : (
    <StatusIndicator tone="ok">{`${alarms.length}/${alarms.length} OK`}</StatusIndicator>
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
  const chosen = selected[0] ? findInstance(sim, selected[0]) : undefined;
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Instances" }]} />
      <DataTable
        label="Instances"
        title="Instances"
        rows={sim.instances}
        rowKey={(instance) => instance.id}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Find Instance by attribute or tag (case-sensitive)"
        minWidth={1280}
        actions={
          <>
            <RefreshButton onClick={onRefresh} />
            <InstanceMenus {...menus(chosen)} />
            <Button variant="primary" onClick={() => go({ name: "launch" })}>
              Launch instances
            </Button>
          </>
        }
        emptyTitle="No instances"
        emptyBody="You do not have any instances in this region."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "launch" })}>
            Launch instances
          </Button>
        }
        columns={[
          { header: "Name", cell: (instance) => instance.name || "–", text: (instance) => instance.name },
          {
            header: "Instance ID",
            cell: (instance) => <RowLink onClick={() => go({ name: "instance", id: instance.id, tab: "details" })}>{instance.id}</RowLink>,
            text: (instance) => instance.id,
          },
          {
            header: "Instance state",
            cell: (instance) => <StatusIndicator tone={STATE_LABELS[instance.state].tone}>{STATE_LABELS[instance.state].label}</StatusIndicator>,
            text: (instance) => instance.state,
          },
          { header: "Instance type", cell: (instance) => instance.type, text: (instance) => instance.type },
          { header: "Status check", cell: statusCheck },
          { header: "Alarm status", cell: (instance) => alarmStatus(sim, instance, () => go({ name: "alarms", id: instance.id })) },
          { header: "Availability Zone", cell: () => AVAILABILITY_ZONE },
          { header: "Public IPv4 DNS", cell: (instance) => (hasPublicIp(instance) ? publicDns(instance.publicIp) : "–") },
          { header: "Public IPv4 address", cell: (instance) => (hasPublicIp(instance) ? instance.publicIp : "–") },
          {
            header: "Security group name",
            cell: (instance) => instanceGroups(sim, instance).map((group) => group.name).join(", "),
            text: (instance) => instanceGroups(sim, instance).map((group) => group.name).join(" "),
          },
        ]}
      />
    </div>
  );
}

function InstanceTypesView({ go }: { go: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Instance types" }]} />
      <DataTable
        label="Instance types"
        title="Instance types"
        description="Prices are simulated On-Demand Linux prices for this lab."
        rows={INSTANCE_TYPES}
        rowKey={(type) => type.name}
        filterPlaceholder="Filter instance types"
        minWidth={900}
        columns={[
          { header: "Instance type", cell: (type) => type.name, text: (type) => type.name },
          { header: "Free-tier eligible", cell: (type) => (type.freeTier ? "true" : "false") },
          { header: "vCPUs", cell: (type) => type.vcpus },
          { header: "Architecture", cell: () => "x86_64" },
          { header: "Memory (GiB)", cell: (type) => type.memoryGiB },
          { header: "Storage (GB)", cell: () => "EBS only" },
          { header: "Network performance", cell: (type) => type.network },
          { header: "On-Demand Linux pricing (simulated)", cell: (type) => `${type.price.toFixed(4)} USD per Hour` },
        ]}
      />
    </div>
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

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} description={description}>
      <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">{children}</div>
    </Card>
  );
}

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
  const [advanced, setAdvanced] = useState(false);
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

  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), instancesCrumb(go), { label: "Launch an instance" }]} />
      <PageHeading
        title="Launch an instance"
        info
        description="Amazon EC2 allows you to create virtual machines, or instances, that run on the AWS Cloud. Quickly get started by following the simple steps below."
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Section title="Name and tags">
            <Field id="launch-name" label="Name">
              <TextInput id="launch-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. My Web Server" autoComplete="off" />
            </Field>
            <Button variant="link" disabled>
              Add additional tags
            </Button>
          </Section>

          <Section
            title="Application and OS Images (Amazon Machine Image)"
            description="An AMI is a template that contains the software configuration (operating system, application server, and applications) required to launch your instance. Search or Browse for AMIs if you don't see what you are looking for below."
          >
            <input
              type="search"
              disabled
              aria-label="Search our full catalog including 1000s of application and OS images"
              placeholder="Search our full catalog including 1000s of application and OS images"
              className={`${inputClass} cursor-not-allowed bg-[#f5f7fb]`}
            />
            <div>
              <p className="text-[13px] font-semibold">Quick Start</p>
              <div role="radiogroup" aria-label="Quick Start" className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
                {QUICK_START.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={tile === item.id}
                    aria-disabled={!item.ami || undefined}
                    title={item.ami ? undefined : "Not part of this lab"}
                    onClick={() => item.ami && setAmiId(item.ami)}
                    className={`rounded-lg border px-2 py-3 text-center text-[12.5px] font-semibold ${
                      !item.ami
                        ? "cursor-not-allowed border-[#e4ebf5] text-[#a7b2c2]"
                        : tile === item.id
                          ? "border-[#2453d4] bg-[#edf3ff] text-[#1d42b0]"
                          : "border-[#d7e2f2] bg-white hover:border-[#9db3d9]"
                    }`}
                  >
                    <ServerGlyph className="mx-auto mb-1" />
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <Field id="launch-ami" label="Amazon Machine Image (AMI)">
              <Select
                id="launch-ami"
                value={amiId}
                onChange={setAmiId}
                options={AMIS.filter((item) => QUICK_START.find((tileItem) => tileItem.ami === item.id)?.id === tile).map((item) => ({
                  value: item.id,
                  label: `${item.name} · ${item.id} (64-bit (x86)) · Free tier eligible`,
                }))}
              />
            </Field>
            <dl className="grid gap-3 sm:grid-cols-3">
              <KeyValue label="Description">{ami.description}</KeyValue>
              <KeyValue label="Architecture">64-bit (x86)</KeyValue>
              <KeyValue label="AMI ID">
                <span className="font-mono text-[12.5px]">{ami.id}</span>
              </KeyValue>
            </dl>
          </Section>

          <Section title="Instance type">
            <Field id="launch-type" label="Instance type">
              <Select
                id="launch-type"
                value={type}
                onChange={setType}
                options={INSTANCE_TYPES.map((item) => ({ value: item.name, label: `${item.name}${item.freeTier ? " (Free tier eligible)" : ""}` }))}
              />
            </Field>
            <p className="text-[12.5px] leading-5 text-[#536780]">
              Family: {typeInfo.family} · {typeInfo.vcpus} vCPU · {typeInfo.memoryGiB} GiB Memory · Current generation: true
              <br />
              Simulated On-Demand Linux base pricing: {typeInfo.price.toFixed(4)} USD per Hour ({formatMonthly(typeInfo.price)} per month)
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled title="Not part of this lab">
                Compare instance types
              </Button>
            </div>
          </Section>

          <Section
            title="Key pair (login)"
            description="You can use a key pair to securely connect to your instance. Ensure that you have access to the selected key pair before you launch the instance."
          >
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field id="launch-key" label="Key pair name - required" error={keyError}>
                  <Select
                    id="launch-key"
                    value={keyName}
                    onChange={(value) => {
                      setKeyName(value);
                      setKeyError(null);
                    }}
                    options={[
                      { value: "", label: "Select" },
                      ...sim.keyPairs.map((pair) => ({ value: pair.name, label: `${pair.name} (${pair.type.toUpperCase()})` })),
                      { value: NO_KEY, label: "Proceed without a key pair (Not recommended)" },
                    ]}
                  />
                </Field>
              </div>
              <Button variant="link" onClick={() => setKeyModal(true)}>
                Create new key pair
              </Button>
            </div>
            {keyName === NO_KEY && (
              <Alert kind="warning">You can connect to your instance without a key pair only by using EC2 Instance Connect or Session Manager.</Alert>
            )}
          </Section>

          <Section title="Network settings">
            <dl className="grid gap-3 sm:grid-cols-3">
              <KeyValue label="Network">
                <span className="font-mono text-[12.5px]">{VPC_ID}</span>
              </KeyValue>
              <KeyValue label="Subnet">No preference (Default subnet in any availability zone)</KeyValue>
              <KeyValue label="Auto-assign public IP">Enable</KeyValue>
            </dl>
            <RadioCards
              legend="Firewall (security groups)"
              name="launch-firewall"
              value={firewallMode}
              onChange={setFirewallMode}
              options={[
                { value: "create", label: "Create security group" },
                { value: "existing", label: "Select existing security group" },
              ]}
            />
            <p className="text-[12.5px] text-[#536780]">
              A security group is a set of firewall rules that control the traffic for your instance. Add rules to allow specific traffic to reach your instance.
            </p>
            {firewallMode === "create" ? (
              <div className="space-y-3">
                <p className="text-[13px]">We&apos;ll create a new security group called &apos;{wizardName}&apos; with the following rules:</p>
                <div className="flex flex-wrap items-start gap-3">
                  <Checkbox label="Allow SSH traffic from" description="Helps you connect to your instance" checked={ssh} onChange={setSsh} />
                  {ssh && (
                    <div className="w-full max-w-xs space-y-2">
                      <Select
                        id="launch-ssh-source"
                        value={sshSource}
                        onChange={(value) => setSshSource(value as SshSource)}
                        options={[
                          { value: "anywhere", label: "Anywhere 0.0.0.0/0" },
                          { value: "custom", label: "Custom" },
                          { value: "my-ip", label: `My IP ${LEARNER_IP}/32` },
                        ]}
                      />
                      <label htmlFor="launch-ssh-source" className="sr-only">
                        SSH source
                      </label>
                      {sshSource === "custom" && (
                        <TextInput aria-label="Custom SSH source CIDR" value={sshCidr} onChange={(event) => setSshCidr(event.target.value)} placeholder="203.0.113.0/24" />
                      )}
                    </div>
                  )}
                </div>
                <Checkbox
                  label="Allow HTTPS traffic from the internet"
                  description="To set up an endpoint, for example when creating a web server"
                  checked={https}
                  onChange={setHttps}
                />
                <Checkbox
                  label="Allow HTTP traffic from the internet"
                  description="To set up an endpoint, for example when creating a web server"
                  checked={http}
                  onChange={setHttp}
                />
                {openToWorld && (
                  <Alert kind="warning">
                    Rules with source of 0.0.0.0/0 allow all IP addresses to access your instance. We recommend setting security group rules to allow access from known IP addresses only.
                  </Alert>
                )}
                {ssh && <p className="text-[12.5px] text-[#536780]">SSH source: {sshSourceCidr(sshSource, sshCidr) || "(enter a CIDR)"}</p>}
              </div>
            ) : (
              <fieldset className="space-y-2">
                <legend className="text-[13px] font-semibold">Common security groups</legend>
                {sim.securityGroups.map((group) => (
                  <Checkbox
                    key={group.id}
                    label={`${group.name} ${group.id}`}
                    description={group.description}
                    checked={existing.includes(group.id)}
                    onChange={(on) => setExisting((current) => (on ? [...current, group.id] : current.filter((id) => id !== group.id)))}
                  />
                ))}
              </fieldset>
            )}
          </Section>

          <Section title="Configure storage">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span>1x</span>
              <input aria-label="Volume size (GiB)" value="8" disabled className={`${inputClass} w-16 bg-[#f5f7fb]`} />
              <span>GiB</span>
              <select aria-label="Volume type" disabled className={`${inputClass} w-24 bg-[#f5f7fb]`}>
                <option>gp3</option>
              </select>
              <span>Root volume (Not encrypted)</span>
            </div>
            <Alert kind="info">Free tier eligible customers can get up to 30 GB of EBS General Purpose (SSD) or Magnetic storage.</Alert>
          </Section>

          <Card>
            <button
              type="button"
              aria-expanded={advanced}
              onClick={() => setAdvanced((value) => !value)}
              className="flex w-full items-center gap-2 px-5 py-4 text-left font-[family-name:var(--font-inter)] text-[17px] font-bold"
            >
              {advanced ? <ChevronDownIcon /> : <ChevronRightIcon />}
              Advanced details
            </button>
            {advanced && (
              <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">
                IAM instance profile, user data, termination protection and other advanced settings keep their defaults in this lab.
              </p>
            )}
          </Card>
        </div>

        <aside aria-label="Summary" className="lg:sticky lg:top-[100px] lg:self-start">
          <Card title="Summary">
            <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4 text-[13px]">
              <Field id="launch-count" label="Number of instances">
                <TextInput id="launch-count" value="1" disabled className={`${inputClass} bg-[#f5f7fb]`} />
              </Field>
              <KeyValue label="Software Image (AMI)">{ami.name}</KeyValue>
              <KeyValue label="Virtual server type (instance type)">{type}</KeyValue>
              <KeyValue label="Firewall (security group)">{firewallSummary}</KeyValue>
              <KeyValue label="Storage (volumes)">1 volume(s) - 8 GiB</KeyValue>
              <p className="rounded-md bg-[#f5f7fb] px-3 py-2 text-[12.5px] text-[#334a68]">
                Simulated On-Demand price: {formatHourly(typeInfo.price)}, about {formatMonthly(typeInfo.price)} per month (730 hours).
              </p>
              {error && <Alert kind="error">{error}</Alert>}
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <Button onClick={() => go({ name: "instances" })}>Cancel</Button>
                <Button variant="primary" onClick={launch}>
                  Launch instance
                </Button>
              </div>
            </div>
          </Card>
        </aside>
      </div>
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
    </div>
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
      title="Create key pair"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              const problem = validateKeyPairName(sim, name) ?? onCreate({ name, type, format });
              setError(problem);
            }}
          >
            Create key pair
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field
          id="key-pair-name"
          label="Key pair name"
          description="Key pairs allow you to connect to your instance securely. The name can include up to 255 ASCII characters. It can't include leading or trailing spaces."
          error={error}
        >
          <TextInput id="key-pair-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Enter key pair name" autoComplete="off" />
        </Field>
        <RadioCards
          legend="Key pair type"
          name="key-pair-type"
          value={type}
          onChange={setType}
          options={[
            { value: "rsa", label: "RSA", description: "RSA encrypted private and public key pair" },
            { value: "ed25519", label: "ED25519", description: "ED25519 encrypted private and public key pair" },
          ]}
        />
        <RadioCards
          legend="Private key file format"
          name="key-pair-format"
          value={format}
          onChange={setFormat}
          options={[
            { value: "pem", label: ".pem", description: "For use with OpenSSH" },
            { value: "ppk", label: ".ppk", description: "For use with PuTTY" },
          ]}
        />
        <Alert kind="warning">
          When prompted, store the private key in a secure and accessible location on your computer. You will need it later to connect to your instance. In this lab no file is downloaded.
        </Alert>
      </div>
    </Modal>
  );
}

function LaunchSuccessView({ id, go }: { id: string; go: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), instancesCrumb(go), { label: "Launch an instance" }]} />
      <div className="space-y-4">
        <Alert kind="success" title="Success">
          Successfully initiated launch of instance (
          <button type="button" className="font-semibold underline" onClick={() => go({ name: "instance", id, tab: "details" })}>
            {id}
          </button>
          )
        </Alert>
        <Card title="Launch log">
          <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7] text-[13px]">
            {["Initializing requests", "Creating security groups", "Creating security group rules", "Launch initiation"].map((step) => (
              <li key={step} className="flex items-center justify-between px-5 py-2.5">
                {step}
                <StatusIndicator tone="ok">Succeeded</StatusIndicator>
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => go({ name: "instances" })}>
            View all instances
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Instance details                                                       */
/* ---------------------------------------------------------------------- */

function rulesTable(rules: SecurityGroup["inbound"], label: string, sourceHeader: string) {
  return (
    <DataTable
      label={label}
      title={label}
      rows={rules}
      rowKey={(rule) => rule.id}
      minWidth={760}
      emptyTitle="No security group rules found"
      columns={[
        { header: "Name", cell: () => "–" },
        { header: "Security group rule ID", cell: (rule) => <span className="font-mono text-[12.5px]">{rule.id}</span> },
        { header: "IP version", cell: (rule) => (rule.source.startsWith("sg-") ? "–" : rule.source.includes(":") ? "IPv6" : "IPv4") },
        { header: "Type", cell: (rule) => RULE_TYPES[rule.type].label },
        { header: "Protocol", cell: (rule) => RULE_TYPES[rule.type].protocol },
        { header: "Port range", cell: (rule) => rule.portRange },
        { header: sourceHeader, cell: (rule) => <span className="font-mono text-[12.5px]">{rule.source}</span> },
        { header: "Description", cell: (rule) => rule.description || "–" },
      ]}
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

  let body: ReactNode;
  switch (tab) {
    case "details":
      body = (
        <DetailsCard
          title="Instance details"
          items={[
            { label: "Platform", value: ami?.platform ?? "Linux/UNIX" },
            { label: "AMI ID", value: <span className="font-mono text-[12.5px]">{instance.amiId}</span> },
            { label: "AMI name", value: ami?.name ?? "–" },
            { label: "Launch time", value: formatTime(instance.launchedAt) },
            { label: "Key pair assigned at launch", value: instance.keyName ?? "–" },
            { label: "Monitoring", value: "disabled (basic monitoring, 5-minute datapoints)" },
            { label: "Instance type", value: instance.type },
            { label: "Simulated On-Demand price", value: `${formatHourly(findType(instance.type)?.price ?? 0)} (${money(monthlyCost(instance.type))}/month)` },
            { label: "Owner", value: ACCOUNT_ID },
          ]}
        />
      );
      break;
    case "status":
      body = (
        <div className="space-y-4">
          <DetailsCard
            title="Status checks"
            items={[
              { label: "System status checks", value: instance.state === "running" ? "System reachability check passed" : "–" },
              { label: "Instance status checks", value: instance.state === "running" ? "Instance reachability check passed" : "–" },
              { label: "Attached EBS status checks", value: instance.state === "running" ? "Attached EBS reachability check passed" : "–" },
            ]}
          />
          <DataTable
            label="Alarms"
            title="Alarms"
            rows={alarms}
            rowKey={(alarm) => alarm.name}
            minWidth={760}
            actions={
              <Button onClick={() => go({ name: "alarms", id: instance.id })} disabled={instance.state === "terminated"}>
                Manage CloudWatch alarms
              </Button>
            }
            emptyTitle="No alarms"
            emptyBody="There are no CloudWatch alarms for this instance."
            columns={[
              { header: "Name", cell: (alarm) => <span className="font-mono text-[12.5px]">{alarm.name}</span> },
              {
                header: "State",
                cell: (alarm) => {
                  const value = alarmState(sim, alarm);
                  return <StatusIndicator tone={value === "OK" ? "ok" : value === "In alarm" ? "error" : "stopped"}>{value}</StatusIndicator>;
                },
              },
              { header: "Conditions", cell: describeAlarm },
              { header: "Notification", cell: (alarm) => alarm.topic ?? "–" },
              {
                header: "Delete",
                cell: (alarm) => (
                  <button type="button" aria-label={`Delete alarm ${alarm.name}`} onClick={() => onDeleteAlarm(alarm.name)} className="text-[#b52b3a]">
                    <TrashIcon />
                  </button>
                ),
              },
            ]}
          />
        </div>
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
        <div className="space-y-4">
          <Card title="Security details">
            <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
              <KeyValue label="IAM Role">–</KeyValue>
              <KeyValue label="Owner ID">{ACCOUNT_ID}</KeyValue>
              <KeyValue label="Launch time">{formatTime(instance.launchedAt)}</KeyValue>
              <KeyValue label="Security groups">
                {groups.map((group) => (
                  <span key={group.id} className="block">
                    <RowLink onClick={() => go({ name: "security-group", id: group.id, tab: "inbound" })}>
                      {`${group.id} (${group.name})`}
                    </RowLink>
                  </span>
                ))}
              </KeyValue>
            </dl>
          </Card>
          {rulesTable(groups.flatMap((group) => group.inbound), "Inbound rules", "Source")}
          {rulesTable(groups.flatMap((group) => group.outbound), "Outbound rules", "Destination")}
        </div>
      );
      break;
    case "networking":
      body = (
        <DetailsCard
          title="Networking details"
          items={[
            { label: "Public IPv4 address", value: ip },
            { label: "Private IPv4 addresses", value: instance.privateIp },
            { label: "Public IPv4 DNS", value: hasPublicIp(instance) ? publicDns(instance.publicIp) : "–" },
            { label: "VPC ID", value: VPC_ID },
            { label: "Subnet ID", value: SUBNET_ID },
            { label: "Availability Zone", value: AVAILABILITY_ZONE },
          ]}
        />
      );
      break;
    case "storage":
      body = (
        <div className="space-y-4">
          <DetailsCard
            title="Root device details"
            items={[
              { label: "Root device name", value: "/dev/xvda" },
              { label: "Root device type", value: "EBS" },
              { label: "EBS optimization", value: "enabled" },
            ]}
          />
          <DataTable
            label="Block devices"
            title="Block devices"
            rows={[instance]}
            rowKey={(item) => item.id}
            minWidth={700}
            columns={[
              { header: "Volume ID", cell: (item) => <span className="font-mono text-[12.5px]">vol-0{item.id.slice(3, 18)}</span> },
              { header: "Device name", cell: () => "/dev/xvda" },
              { header: "Volume size (GiB)", cell: () => 8 },
              { header: "Volume type", cell: () => "gp3" },
              { header: "Attachment status", cell: (item) => (item.state === "terminated" ? "Detached" : "Attached") },
              { header: "Encrypted", cell: () => "No" },
              { header: "Delete on termination", cell: () => "Yes" },
            ]}
          />
        </div>
      );
      break;
    case "tags":
      body = (
        <DataTable
          label="Tags"
          title="Tags"
          rows={instance.name ? [{ key: "Name", value: instance.name }] : []}
          rowKey={(tag) => tag.key}
          emptyTitle="No tags"
          columns={[
            { header: "Key", cell: (tag) => tag.key },
            { header: "Value", cell: (tag) => tag.value },
          ]}
        />
      );
      break;
  }

  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), instancesCrumb(go), { label: instance.id }]} />
      <PageHeading
        title={`Instance summary for ${instance.id}${instance.name ? ` (${instance.name})` : ""}`}
        info
        description="Updated less than a minute ago"
        actions={
          <>
            <RefreshButton onClick={onRefresh} />
            <InstanceMenus {...menus} detail />
          </>
        }
      />
      <DetailsCard
        title="Instance summary"
        items={[
          { label: "Instance ID", value: <span className="font-mono text-[12.5px]">{instance.id}</span> },
          { label: "Public IPv4 address", value: ip },
          { label: "Private IPv4 addresses", value: instance.privateIp },
          { label: "Instance state", value: <StatusIndicator tone={label.tone}>{label.label}</StatusIndicator> },
          { label: "Public IPv4 DNS", value: hasPublicIp(instance) ? publicDns(instance.publicIp) : "–" },
          { label: "Instance type", value: instance.type },
          { label: "VPC ID", value: VPC_ID },
          { label: "Subnet ID", value: SUBNET_ID },
          { label: "Security groups", value: groups.map((group) => group.name).join(", ") },
        ]}
      />
      <Tabs
        label="Instance details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "details", label: "Details" },
          { id: "status", label: "Status and alarms" },
          { id: "monitoring", label: "Monitoring" },
          { id: "security", label: "Security" },
          { id: "networking", label: "Networking" },
          { id: "storage", label: "Storage" },
          { id: "tags", label: "Tags" },
        ]}
      />
      {body}
    </div>
  );
}

function rangeLabels(covered: number): string[] {
  const ago = (minutes: number) =>
    minutes === 0 ? "Now" : minutes >= 2880 ? `${Math.round(minutes / 1440)}d ago` : minutes >= 120 ? `${Math.round(minutes / 60)}h ago` : `${minutes}m ago`;
  return [covered, (covered * 3) / 4, covered / 2, covered / 4, 0].map((value) => ago(Math.round(value)));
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
    <div className="space-y-4">
      <Card
        title="Monitoring"
        description="Basic monitoring. Datapoints are simulated for this lab: this instance serves a small website."
        actions={
          <Button onClick={() => onFastForward(range)} disabled={instance.dataMinutes === 0}>
            Fast-forward one week (simulated)
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2 border-t border-[#eef2f7] px-5 py-3">
          <span className="text-[12.5px] font-semibold text-[#536780]">Time range</span>
          <div role="group" aria-label="Time range" className="inline-flex flex-wrap rounded-full border border-[#bfd0e7] bg-white p-0.5">
            {(Object.keys(METRIC_RANGES) as MetricRange[]).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={range === item}
                onClick={() => {
                  setRange(item);
                  onViewRange(item);
                }}
                className={`h-7 rounded-full px-3 text-[12.5px] font-semibold ${range === item ? "bg-[#2453d4] text-white" : "text-[#4b607a] hover:text-[#142d4e]"}`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </Card>
      {instance.dataMinutes === 0 ? (
        <Alert kind="info">No datapoints yet. Metrics appear once the instance is running.</Alert>
      ) : (
        <MetricChart
          title="CPU utilization (%)"
          points={series.points}
          labels={rangeLabels(series.covered)}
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
      <div className="grid gap-4 sm:grid-cols-2">
        {["Network in (bytes)", "Status check failed (any) (count)"].map((title) => (
          <Card key={title} title={title} description="Not part of this lab." />
        ))}
      </div>
    </div>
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
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), instancesCrumb(go), { label: instance.id, onClick: back }, { label: "Change instance type" }]} />
      <PageHeading
        title="Change instance type"
        info
        description="Choose an instance type that meets your needs. The instance must be stopped before you can change its type."
      />
      {!stopped && (
        <div className="mb-4">
          <Alert kind="error" title="You can't change the instance type right now">
            {RESIZE_STOPPED_ERROR} The instance is currently {STATE_LABELS[instance.state].label.toLowerCase()}.
          </Alert>
        </div>
      )}
      <Card title="Instance type">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <dl className="grid gap-3 sm:grid-cols-2">
            <KeyValue label="Instance ID">{instance.id}</KeyValue>
            <KeyValue label="Current instance type">{instance.type}</KeyValue>
          </dl>
          <Field id="new-instance-type" label="New instance type">
            <Select
              id="new-instance-type"
              value={type}
              disabled={!stopped}
              onChange={setType}
              options={INSTANCE_TYPES.map((item) => ({ value: item.name, label: typeLabel(item.name) }))}
            />
          </Field>
          <Checkbox label="EBS-optimized" description="t3 instances are EBS-optimized by default." checked disabled onChange={() => undefined} />
          <div className="overflow-x-auto">
            <table aria-label="Simulated price comparison" className="w-full min-w-[480px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                  <th scope="col" className="py-2 pr-3">Simulated On-Demand price</th>
                  <th scope="col" className="px-3 py-2">Per hour</th>
                  <th scope="col" className="px-3 py-2">Per month (730 hours)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#eef2f7]">
                  <td className="py-2 pr-3">Current: {instance.type}</td>
                  <td className="px-3 py-2">{formatHourly(findType(instance.type)?.price ?? 0)}</td>
                  <td className="px-3 py-2">{money(current)}</td>
                </tr>
                <tr className="border-b border-[#eef2f7]">
                  <td className="py-2 pr-3">New: {type}</td>
                  <td className="px-3 py-2">{formatHourly(findType(type)?.price ?? 0)}</td>
                  <td className="px-3 py-2">{money(next)}</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-semibold">Monthly difference</td>
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2 font-semibold">
                    {next <= current ? `Saves ${money(current - next)}` : `Costs ${money(next - current)} more`}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {error && <Alert kind="error">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button onClick={back}>Cancel</Button>
            <Button variant="primary" disabled={!stopped} onClick={() => setError(onApply(type))}>
              Apply
            </Button>
          </div>
        </div>
      </Card>
    </div>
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

  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), instancesCrumb(go), { label: instance.id, onClick: back }, { label: "Manage CloudWatch alarms" }]} />
      <PageHeading title="Manage CloudWatch alarms" info description={`Manage alarms for ${instance.id}${instance.name ? ` (${instance.name})` : ""}.`} />
      <div className="space-y-4">
        <Section title="Add or edit alarm">
          <RadioCards
            legend="Alarm creation"
            name="alarm-mode"
            value="create"
            onChange={() => undefined}
            options={[
              { value: "create", label: "Create an alarm" },
              { value: "edit", label: "Edit an alarm", disabled: true },
            ]}
          />
        </Section>
        <Section
          title="Alarm notification"
          description="Select an existing Amazon SNS topic, or create a new one, to send a notification when the alarm changes state."
        >
          <Toggle label="Alarm notification" checked={notification} onChange={setNotification} />
          {notification && (
            <div className="space-y-3">
              {sim.topics.length > 0 && !newTopic ? (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field id="alarm-topic" label="SNS topic">
                      <Select id="alarm-topic" value={topic} onChange={setTopic} options={sim.topics.map((item) => ({ value: item.name, label: `${item.name} (${item.email})` }))} />
                    </Field>
                  </div>
                  <Button variant="link" onClick={() => setNewTopic(true)}>
                    Create topic
                  </Button>
                </div>
              ) : (
                <>
                  <Field id="alarm-topic-name" label="Topic name" description="Up to 256 alphanumeric characters, hyphens (-) and underscores (_).">
                    <TextInput id="alarm-topic-name" value={topicName} onChange={(event) => setTopicName(event.target.value)} />
                  </Field>
                  <Field id="alarm-email" label="Notification recipients" description="Email address that receives the notification. In this lab no email is sent.">
                    <TextInput id="alarm-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" />
                  </Field>
                  {sim.topics.length > 0 && (
                    <Button variant="link" onClick={() => setNewTopic(false)}>
                      Select an existing topic
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </Section>
        <Section title="Alarm action" description="Stop, terminate, reboot or recover the instance when the alarm goes off.">
          <Checkbox label="Alarm action" description="Not part of this lab. The alarm only sends a notification." checked={false} disabled onChange={() => undefined} />
        </Section>
        <Section title="Alarm thresholds" description="Select the metric and the conditions that put the alarm in the ALARM state.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="alarm-statistic" label="Group samples by">
              <Select
                id="alarm-statistic"
                value={statistic}
                onChange={(value) => setStatistic(value as AlarmStatistic)}
                options={["Average", "Minimum", "Maximum", "Sum"].map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field id="alarm-metric" label="Type of data to sample">
              <Select
                id="alarm-metric"
                value={metric}
                onChange={(value) => setMetric(value as AlarmMetric)}
                options={(Object.keys(ALARM_METRICS) as AlarmMetric[]).map((value) => ({ value, label: ALARM_METRICS[value].label }))}
              />
            </Field>
            <Field id="alarm-operator" label="Alarm when">
              <Select
                id="alarm-operator"
                value={operator}
                onChange={(value) => setOperator(value as AlarmOperator)}
                options={[">=", ">", "<=", "<"].map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field id="alarm-threshold" label={ALARM_METRICS[metric].unit}>
              <TextInput id="alarm-threshold" inputMode="decimal" value={threshold} onChange={(event) => setThreshold(event.target.value)} placeholder="80" />
            </Field>
            <Field id="alarm-periods" label="Consecutive period">
              <TextInput id="alarm-periods" inputMode="numeric" value={periods} onChange={(event) => setPeriods(event.target.value)} />
            </Field>
            <Field id="alarm-period" label="Period">
              <Select id="alarm-period" value={period} onChange={setPeriod} options={PERIODS} />
            </Field>
          </div>
          <Field id="alarm-name" label="Alarm name">
            <TextInput id="alarm-name" value={name} onChange={(event) => setCustomName(event.target.value)} />
          </Field>
        </Section>
        <MetricChart
          title="Sample metric data: CPU utilization (%)"
          points={preview.points}
          threshold={threshold.trim() && Number.isFinite(numeric) ? numeric : undefined}
          summary="The dashed line is your threshold. Simulated data for the last day."
        />
        {error && <Alert kind="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button onClick={back}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() =>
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
              )
            }
          >
            Create
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Security groups                                                        */
/* ---------------------------------------------------------------------- */

function SecurityGroupsView({ sim, go }: { sim: Ec2State; go: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Security Groups" }]} />
      <DataTable
        label="Security Groups"
        title="Security Groups"
        rows={sim.securityGroups}
        rowKey={(group) => group.id}
        filterPlaceholder="Find resources by attribute or tag"
        minWidth={1000}
        actions={
          <>
            <RefreshButton />
            <Button disabled title="Not part of this lab">
              Actions
            </Button>
            <Button variant="primary" disabled title="Not part of this lab">
              Create security group
            </Button>
          </>
        }
        columns={[
          { header: "Name", cell: () => "–" },
          {
            header: "Security group ID",
            cell: (group) => <RowLink onClick={() => go({ name: "security-group", id: group.id, tab: "inbound" })}>{group.id}</RowLink>,
            text: (group) => group.id,
          },
          { header: "Security group name", cell: (group) => group.name, text: (group) => group.name },
          { header: "VPC ID", cell: (group) => group.vpcId },
          { header: "Description", cell: (group) => group.description, text: (group) => group.description },
          { header: "Owner", cell: () => ACCOUNT_ID },
          { header: "Inbound rules count", cell: (group) => `${group.inbound.length} Permission entr${group.inbound.length === 1 ? "y" : "ies"}` },
          { header: "Outbound rules count", cell: (group) => `${group.outbound.length} Permission entr${group.outbound.length === 1 ? "y" : "ies"}` },
        ]}
      />
    </div>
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
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Security Groups", onClick: () => go({ name: "security-groups" }) }, { label: group.id }]} />
      <PageHeading title={`${group.id} - ${group.name}`} />
      <DetailsCard
        title="Details"
        columns={4}
        items={[
          { label: "Security group name", value: group.name },
          { label: "Security group ID", value: <span className="font-mono text-[12.5px]">{group.id}</span> },
          { label: "Description", value: group.description },
          { label: "VPC ID", value: group.vpcId },
          { label: "Owner", value: ACCOUNT_ID },
          { label: "Inbound rules count", value: `${group.inbound.length} Permission entries` },
          { label: "Outbound rules count", value: `${group.outbound.length} Permission entries` },
        ]}
      />
      <Tabs
        label="Security group details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "inbound", label: "Inbound rules" },
          { id: "outbound", label: "Outbound rules" },
          { id: "tags", label: "Tags" },
        ]}
      />
      {tab === "inbound" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button onClick={() => go({ name: "edit-inbound", id: group.id })}>Edit inbound rules</Button>
          </div>
          {rulesTable(group.inbound, "Inbound rules", "Source")}
        </div>
      )}
      {tab === "outbound" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button disabled title="Not part of this lab">
              Edit outbound rules
            </Button>
          </div>
          {rulesTable(group.outbound, "Outbound rules", "Destination")}
        </div>
      )}
      {tab === "tags" && (
        <Card title="Tags">
          <p className="border-t border-[#eef2f7] px-5 py-6 text-center text-[13px] text-[#536780]">No tags found.</p>
        </Card>
      )}
    </div>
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
    <div>
      <Breadcrumbs
        items={[
          ec2Crumb(go),
          { label: "Security Groups", onClick: () => go({ name: "security-groups" }) },
          { label: `${group.id} - ${group.name}`, onClick: back },
          { label: "Edit inbound rules" },
        ]}
      />
      <PageHeading title="Edit inbound rules" info description="Inbound rules control the incoming traffic that's allowed to reach the instance." />
      <Card title="Inbound rules">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Inbound rules" className="w-full min-w-[1040px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-4 py-2">Security group rule ID</th>
                <th scope="col" className="px-2 py-2">Type</th>
                <th scope="col" className="px-2 py-2">Protocol</th>
                <th scope="col" className="px-2 py-2">Port range</th>
                <th scope="col" className="px-2 py-2">Source</th>
                <th scope="col" className="px-2 py-2">Description - optional</th>
                <th scope="col" className="px-2 py-2">
                  <span className="sr-only">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const n = index + 1;
                const fixedPort = RULE_TYPES[row.type].port;
                return (
                  <tr key={row.key} className="border-b border-[#eef2f7] align-top last:border-b-0">
                    <td className="px-4 py-2.5 font-mono text-[12px] text-[#536780]">{row.id ?? "–"}</td>
                    <td className="px-2 py-2">
                      <select
                        aria-label={`Type, rule ${n}`}
                        value={row.type}
                        onChange={(event) => {
                          const type = event.target.value as RuleType;
                          update(row.key, { type, portRange: RULE_TYPES[type].port ?? "" });
                        }}
                        className={`${inputClass} w-36`}
                      >
                        {(Object.keys(RULE_TYPES) as RuleType[]).map((type) => (
                          <option key={type} value={type}>
                            {RULE_TYPES[type].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input aria-label={`Protocol, rule ${n}`} value={RULE_TYPES[row.type].protocol} disabled className={`${inputClass} w-20 bg-[#f5f7fb]`} />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Port range, rule ${n}`}
                        value={fixedPort ?? row.portRange}
                        disabled={fixedPort !== null}
                        onChange={(event) => update(row.key, { portRange: event.target.value })}
                        className={`${inputClass} w-24 ${fixedPort !== null ? "bg-[#f5f7fb]" : ""}`}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex gap-1.5">
                        <select
                          aria-label={`Source type, rule ${n}`}
                          value={row.mode}
                          onChange={(event) => {
                            const mode = event.target.value as SourceMode;
                            update(row.key, { mode, source: sourceFor(mode, mode === "custom" ? "" : row.source) });
                          }}
                          className={`${inputClass} w-36`}
                        >
                          <option value="custom">Custom</option>
                          <option value="anywhere-ipv4">Anywhere-IPv4</option>
                          <option value="anywhere-ipv6">Anywhere-IPv6</option>
                          <option value="my-ip">My IP</option>
                        </select>
                        <input
                          aria-label={`Source, rule ${n}`}
                          value={row.source}
                          onChange={(event) => update(row.key, { source: event.target.value, mode: modeFor(event.target.value.trim()) })}
                          placeholder="CIDR block or security group"
                          className={`${inputClass} w-44 font-mono`}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`Description, rule ${n}`}
                        value={row.description}
                        onChange={(event) => update(row.key, { description: event.target.value })}
                        className={`${inputClass} w-40`}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Button aria-label={`Delete rule ${n}`} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                        Delete
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="px-5 py-6 text-center text-[13px] text-[#536780]">This security group has no inbound rules.</p>}
        </div>
        <div className="border-t border-[#eef2f7] px-5 py-3">
          <Button
            onClick={() => {
              setRows((current) => [...current, { key: nextKey, type: "custom-tcp", portRange: "0", source: "", description: "", mode: "custom" }]);
              setNextKey((value) => value + 1);
            }}
          >
            <PlusIcon width={14} height={14} />
            Add rule
          </Button>
        </div>
      </Card>
      {anywhere && (
        <div className="mt-4">
          <Alert kind="warning">
            Rules with source of 0.0.0.0/0 or ::/0 allow all IP addresses to access your instance. We recommend setting security group rules to allow access from known IP addresses only.
          </Alert>
        </div>
      )}
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={back}>
          Cancel
        </Button>
        <Button disabled title="Not part of this lab">
          Preview changes
        </Button>
        <Button
          variant="primary"
          onClick={() => setError(onSave(rows.map(({ id, type, portRange, source, description }) => ({ id, type, portRange, source, description }))))}
        >
          Save rules
        </Button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Key pairs                                                              */
/* ---------------------------------------------------------------------- */

function KeyPairsView({ sim, go, onCreate }: { sim: Ec2State; go: (view: View) => void; onCreate: () => void }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Key pairs" }]} />
      <DataTable
        label="Key pairs"
        title="Key pairs"
        rows={sim.keyPairs}
        rowKey={(pair) => pair.id}
        filterPlaceholder="Filter key pairs"
        minWidth={800}
        actions={
          <>
            <RefreshButton />
            <Button disabled title="Not part of this lab">
              Actions
            </Button>
            <Button variant="primary" onClick={onCreate}>
              Create key pair
            </Button>
          </>
        }
        emptyTitle="No key pairs"
        emptyBody="You don't have any key pairs in this Region."
        columns={[
          { header: "Name", cell: (pair) => pair.name, text: (pair) => pair.name },
          { header: "Type", cell: (pair) => pair.type },
          { header: "Created", cell: (pair) => formatTime(pair.createdAt) },
          { header: "Fingerprint", cell: (pair) => <span className="font-mono text-[12px]">{pair.fingerprint}</span> },
          { header: "ID", cell: (pair) => <span className="font-mono text-[12px]">{pair.id}</span> },
        ]}
      />
    </div>
  );
}
