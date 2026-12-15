"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  activeInstances,
  ALARM_STATE_LABELS,
  alarmCondition,
  alarmState,
  asgLabTasks,
  asgProjectResources,
  AZS,
  COMPARISONS,
  comparisonSymbol,
  CREATE_ALARM_STEPS,
  CREATE_GROUP_STEPS,
  createAlarm,
  createGroup,
  createInitialAsgState,
  createLoadBalancer,
  createScalingPolicy,
  createTargetGroup,
  createTopic,
  cpuSeries,
  DEFAULT_VPC,
  defaultCreateGroupInput,
  deleteAlarm,
  deleteGroup,
  deleteScalingPolicy,
  ELB_METRICS,
  findGroup,
  findLoadBalancer,
  findTargetGroup,
  impairedAz,
  INSTANCE_PRICE,
  LAUNCH_TEMPLATE,
  metricLabel,
  METRIC_TYPES,
  metricValue,
  openSite,
  POLICY_TYPE_LABELS,
  REGION_LABEL,
  runningExperiment,
  setGroupHealthChecks,
  setGroupTargetGroups,
  startExperiment,
  STATISTICS,
  stopExperiment,
  subnetFor,
  SUBNETS,
  targetsFor,
  targetTrackingAlarms,
  updateGroupNetwork,
  updateGroupSize,
  validateAlarmStep,
  validateCreateGroupStep,
  type Alarm,
  type AlarmState,
  type AsgResult,
  type AsgState,
  type AutoScalingGroup,
  type Comparison,
  type CreateAlarmInput,
  type CreateGroupInput,
  type ElbMetric,
  type LoadBalancer,
  type MaintenancePolicy,
  type MetricType,
  type PolicyInput,
  type PolicyType,
  type SiteResponse,
  type Statistic,
  type Target,
  type TargetGroup,
} from "@/lib/console/asg-sim";
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { ChevronDownIcon, ChevronRightIcon, NetworkGlyph, PlayIcon, PlusIcon, StopIcon, TrashIcon } from "./icons";
import {
  AwsWizard,
  Checkbox,
  DataTable,
  DetailsCard,
  formatHourly,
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
  textareaClass,
  useConsole,
  type StatusTone,
} from "./kit";
import { Breadcrumbs } from "./page-parts";
import { Alert, Button, Card, Field, KeyValue, TextInput } from "./ui";

type GroupTab = "details" | "activity" | "scaling" | "instances" | "monitoring" | "refresh";
type LbTab = "listeners" | "network" | "resource-map" | "security" | "monitoring" | "integrations" | "attributes" | "tags";
type TgTab = "targets" | "monitoring" | "health" | "attributes" | "tags";

type View =
  | { name: "dashboard" }
  | { name: "instances" }
  | { name: "launch-templates" }
  | { name: "load-balancers" }
  | { name: "create-lb" }
  | { name: "load-balancer"; lb: string; tab: LbTab }
  | { name: "target-groups" }
  | { name: "create-tg" }
  | { name: "target-group"; tg: string; tab: TgTab }
  | { name: "groups" }
  | { name: "create-group" }
  | { name: "group"; group: string; tab: GroupTab }
  | { name: "create-policy"; group: string }
  | { name: "alarms" }
  | { name: "create-alarm" }
  | { name: "resilience" };

type Go = (view: View) => void;

type EditKind = "size" | "network" | "load-balancing" | "health";

type Dialog =
  | { kind: EditKind; group: string }
  | { kind: "delete-group"; group: string }
  | { kind: "start-experiment"; az: string }
  | { kind: "site"; lb: string; response: SiteResponse }
  | null;

const formatTime = (iso: string) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC` : "-");
const num = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
const zoneId = (az: string) => `use1-az${AZS.indexOf(az) + 1}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const ec2Crumb = (go: Go) => ({ label: "EC2", onClick: () => go({ name: "dashboard" }) });
const groupsCrumb = (go: Go) => ({ label: "Auto Scaling groups", onClick: () => go({ name: "groups" }) });
const lbsCrumb = (go: Go) => ({ label: "Load balancers", onClick: () => go({ name: "load-balancers" }) });
const tgsCrumb = (go: Go) => ({ label: "Target groups", onClick: () => go({ name: "target-groups" }) });
const cwCrumb = (go: Go) => ({ label: "CloudWatch", onClick: () => go({ name: "alarms" }) });

const HEALTH_TONES: Record<Target["health"], StatusTone> = {
  healthy: "ok",
  unhealthy: "error",
  draining: "pending",
  unused: "stopped",
};

const ALARM_TONES: Record<AlarmState, StatusTone> = { OK: "ok", ALARM: "error", INSUFFICIENT_DATA: "neutral" };

export function AutoScalingConsole() {
  const [sim, setSim] = useState<AsgState>(createInitialAsgState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "dashboard" }, { entries: { ec2: { name: "dashboard" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => asgLabTasks(sim), [sim]);

  function run(result: AsgResult, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    const flash = success ? { kind: "success" as const, message: success } : null;
    if (next) {
      go(next, flash);
    } else {
      setFlash(flash);
    }
    return null;
  }

  function openDns(lb: string) {
    const visit = openSite(sim, lb);
    setSim(visit.state);
    setDialog({ kind: "site", lb, response: visit.response });
  }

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
        { label: "Instances", active: section === "instances", onSelect: () => go({ name: "instances" }) },
        { label: "Instance Types" },
        { label: "Launch Templates", active: section === "launch-templates", onSelect: () => go({ name: "launch-templates" }) },
        { label: "Spot Requests" },
        { label: "Reserved Instances" },
      ],
    },
    { label: "Images", items: [{ label: "AMIs" }, { label: "AMI Catalog" }] },
    { label: "Network & Security", items: [{ label: "Security Groups" }, { label: "Key Pairs" }, { label: "Network Interfaces" }] },
    {
      label: "Load Balancing",
      items: [
        {
          label: "Load Balancers",
          active: ["load-balancers", "load-balancer", "create-lb"].includes(section),
          onSelect: () => go({ name: "load-balancers" }),
        },
        {
          label: "Target Groups",
          active: ["target-groups", "target-group", "create-tg"].includes(section),
          onSelect: () => go({ name: "target-groups" }),
        },
        { label: "Trust Stores" },
      ],
    },
    {
      label: "Auto Scaling",
      items: [
        {
          label: "Auto Scaling Groups",
          active: ["groups", "group", "create-group", "create-policy"].includes(section),
          onSelect: () => go({ name: "groups" }),
        },
      ],
    },
    {
      label: "CloudWatch",
      items: [{ label: "Alarms", active: ["alarms", "create-alarm"].includes(section), onSelect: () => go({ name: "alarms" }) }],
    },
    {
      label: "Fault injection",
      items: [
        { label: "Resilience testing (simulated)", active: section === "resilience", onSelect: () => go({ name: "resilience" }) },
      ],
    },
  ];

  let content: ReactNode;
  switch (view.name) {
    case "dashboard":
      content = <DashboardView sim={sim} go={go} />;
      break;
    case "instances":
      content = <InstancesView sim={sim} go={go} />;
      break;
    case "launch-templates":
      content = <LaunchTemplatesView sim={sim} go={go} />;
      break;
    case "groups":
      content = <GroupsView sim={sim} go={go} onDelete={(group) => setDialog({ kind: "delete-group", group })} />;
      break;
    case "create-group":
      content = (
        <CreateGroupView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const result = createGroup(sim, input, nowIso());
            const lb = input.lbMode === "new" ? `, load balancer ${input.newLb.name.trim()} and target group ${input.newLb.targetGroupName.trim()}` : "";
            return run(result, `${input.name.trim()}${lb} created successfully.`, { name: "groups" });
          }}
        />
      );
      break;
    case "group": {
      const group = findGroup(sim, view.group);
      content = group ? (
        <GroupView
          group={group}
          tab={view.tab}
          go={go}
          onTab={(tab) => state.setView({ ...view, tab })}
          onEdit={(kind) => setDialog({ kind, group: group.name })}
          onDelete={() => setDialog({ kind: "delete-group", group: group.name })}
          onDeletePolicy={(policy) => {
            const error = run(deleteScalingPolicy(sim, group.name, policy), `Scaling policy ${policy} deleted.`);
            if (error) setFlash({ kind: "error", message: error });
          }}
        />
      ) : (
        <Alert kind="error">The Auto Scaling group {view.group} doesn&apos;t exist.</Alert>
      );
      break;
    }
    case "create-policy": {
      const group = findGroup(sim, view.group);
      content = group ? (
        <CreatePolicyView
          group={group}
          go={go}
          onCreate={(policy) =>
            run(createScalingPolicy(sim, group.name, policy), `Scaling policy ${policy.name.trim()} created for ${group.name}.`, {
              name: "group",
              group: group.name,
              tab: "scaling",
            })
          }
        />
      ) : (
        <Alert kind="error">The Auto Scaling group {view.group} doesn&apos;t exist.</Alert>
      );
      break;
    }
    case "load-balancers":
      content = <LoadBalancersView sim={sim} go={go} />;
      break;
    case "create-lb":
      content = (
        <CreateLoadBalancerView
          sim={sim}
          go={go}
          onCreate={(input) =>
            run(
              createLoadBalancer(sim, input, nowIso()),
              `Successfully created load balancer: ${input.name.trim()}. It might take a few minutes for your load balancer to be fully set up and ready to route traffic.`,
              { name: "load-balancer", lb: input.name.trim(), tab: "listeners" },
            )
          }
        />
      );
      break;
    case "load-balancer": {
      const lb = findLoadBalancer(sim, view.lb);
      content = lb ? (
        <LoadBalancerView
          sim={sim}
          lb={lb}
          tab={view.tab}
          go={go}
          onTab={(tab) => state.setView({ ...view, tab })}
          onOpen={() => openDns(lb.name)}
        />
      ) : (
        <Alert kind="error">Load balancer &apos;{view.lb}&apos; not found.</Alert>
      );
      break;
    }
    case "target-groups":
      content = <TargetGroupsView sim={sim} go={go} />;
      break;
    case "create-tg":
      content = (
        <CreateTargetGroupView
          sim={sim}
          go={go}
          onCreate={(input) =>
            run(createTargetGroup(sim, input, nowIso()), `Successfully created the target group: ${input.name.trim()}.`, {
              name: "target-groups",
            })
          }
        />
      );
      break;
    case "target-group": {
      const tg = findTargetGroup(sim, view.tg);
      content = tg ? (
        <TargetGroupView sim={sim} tg={tg} tab={view.tab} go={go} onTab={(tab) => state.setView({ ...view, tab })} />
      ) : (
        <Alert kind="error">Target group &apos;{view.tg}&apos; not found.</Alert>
      );
      break;
    }
    case "alarms":
      content = (
        <AlarmsView
          sim={sim}
          go={go}
          onDelete={(name) => {
            const error = run(deleteAlarm(sim, name), `Successfully deleted alarm ${name}.`);
            if (error) setFlash({ kind: "error", message: error });
          }}
        />
      );
      break;
    case "create-alarm":
      content = (
        <CreateAlarmView
          sim={sim}
          go={go}
          onCreateTopic={(input) => run(createTopic(sim, input))}
          onCreate={(input) => run(createAlarm(sim, input, nowIso()), `Successfully created alarm ${input.name.trim()}.`, { name: "alarms" })}
        />
      );
      break;
    case "resilience":
      content = (
        <ResilienceView
          sim={sim}
          onStart={(az) => setDialog({ kind: "start-experiment", az })}
          onStop={() => {
            const az = impairedAz(sim);
            const error = run(stopExperiment(sim, nowIso()), `Experiment stopped. ${az} is accepting launches again.`);
            if (error) setFlash({ kind: "error", message: error });
          }}
        />
      );
      break;
  }

  const dialogGroup = dialog && "group" in dialog ? findGroup(sim, dialog.group) : undefined;

  return (
    <LabConsoleFrame
      labId="high-availability"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="EC2"
      productIcon={<NetworkGlyph width={14} height={14} />}
      navTitle="EC2"
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => asgProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "size" && dialogGroup && (
        <GroupSizeModal
          group={dialogGroup}
          onClose={() => setDialog(null)}
          onSave={(size) => {
            const error = run(updateGroupSize(sim, dialogGroup.name, size, nowIso()), `${dialogGroup.name} updated successfully.`);
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "network" && dialogGroup && (
        <NetworkModal
          group={dialogGroup}
          onClose={() => setDialog(null)}
          onSave={(azs) => {
            const error = run(updateGroupNetwork(sim, dialogGroup.name, azs, nowIso()), `${dialogGroup.name} updated successfully.`);
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "load-balancing" && dialogGroup && (
        <LoadBalancingModal
          sim={sim}
          group={dialogGroup}
          onClose={() => setDialog(null)}
          onSave={(targetGroups) => {
            const error = run(setGroupTargetGroups(sim, dialogGroup.name, targetGroups), `${dialogGroup.name} updated successfully.`);
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "health" && dialogGroup && (
        <HealthChecksModal
          group={dialogGroup}
          onClose={() => setDialog(null)}
          onSave={(input) => {
            const error = run(setGroupHealthChecks(sim, dialogGroup.name, input), `${dialogGroup.name} updated successfully.`);
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "delete-group" && (
        <ConfirmDialog
          title={`Delete Auto Scaling group ${dialog.group}?`}
          description={
            <p>
              Deleting the group also terminates its instances. Load balancers and target groups stay; delete those separately.
            </p>
          }
          phrase="delete"
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const error = run(deleteGroup(sim, dialog.group), `${dialog.group} deleted.`, { name: "groups" });
            if (error) setFlash({ kind: "error", message: error });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "start-experiment" && (
        <ConfirmDialog
          title="Start experiment"
          description={
            <p>
              You are about to start a simulated power interruption in {dialog.az}. Instances in that zone stop, and the zone
              won&apos;t accept new launches until you stop the experiment.
            </p>
          }
          phrase="start"
          confirmLabel="Start experiment"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const result = startExperiment(sim, dialog.az, nowIso());
            const id = result.ok ? runningExperiment(result.state)?.id : "";
            const error = run(result, `You have successfully started experiment ${id}.`);
            if (error) setFlash({ kind: "error", message: error });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "site" && (
        <SiteDialog sim={sim} lb={dialog.lb} response={dialog.response} onClose={() => setDialog(null)} />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Dropdown menus (same pattern as the EC2 console)                       */
/* ---------------------------------------------------------------------- */

type MenuItem = { label: string; onSelect?: () => void; disabled?: boolean; reason?: string };
type MenuEntry = MenuItem | { section: string; items: MenuItem[] };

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

  const item = (entry: MenuItem, nested = false) => {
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

/** A labeled block inside a wizard step, like the console's containers. */
function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} description={description}>
      <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">{children}</div>
    </Card>
  );
}

function ZoneCheckboxes({ selected, onChange }: { selected: string[]; onChange: (azs: string[]) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-[#142d4e]">Availability Zones and subnets</legend>
      <p className="mt-0.5 text-[12.5px] leading-5 text-[#536780]">
        Define which Availability Zones and subnets your Auto Scaling group can use in the chosen VPC.
      </p>
      <div className="mt-2 space-y-2">
        {SUBNETS.map((subnet) => (
          <Checkbox
            key={subnet.id}
            label={`${subnet.az} | ${subnet.id}`}
            description={`${subnet.cidr} Default`}
            checked={selected.includes(subnet.az)}
            onChange={(on) => onChange(on ? [...selected, subnet.az] : selected.filter((az) => az !== subnet.az))}
          />
        ))}
      </div>
    </fieldset>
  );
}

const lbTypeLabel = (lb: LoadBalancer) => (lb.type === "application" ? "application" : "network");
const healthCheckLabel = (group: AutoScalingGroup) => (group.healthCheckType === "ELB" ? "EC2, ELB" : "EC2");

/* ---------------------------------------------------------------------- */
/* Dashboard, instances and launch templates                              */
/* ---------------------------------------------------------------------- */

function DashboardView({ sim, go }: { sim: AsgState; go: Go }) {
  const instances = sim.groups.flatMap((group) => group.instances);
  const running = sim.groups.flatMap(activeInstances);
  const outage = runningExperiment(sim);
  const counts: Array<{ label: string; value: number; view: View }> = [
    { label: "Instances (running)", value: running.length, view: { name: "instances" } },
    { label: "Instances", value: instances.length, view: { name: "instances" } },
    { label: "Auto Scaling Groups", value: sim.groups.length, view: { name: "groups" } },
    { label: "Load balancers", value: sim.loadBalancers.length, view: { name: "load-balancers" } },
    { label: "Target groups", value: sim.targetGroups.length, view: { name: "target-groups" } },
    { label: "Launch templates", value: 1, view: { name: "launch-templates" } },
  ];
  return (
    <div>
      <PageHeading title="EC2 Dashboard" />
      <Card title="Resources" description={`You are using the following Amazon EC2 resources in the ${REGION_LABEL} Region:`} className="mb-4">
        <div className="grid gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
          {counts.map((item) => (
            <div key={item.label} className="rounded-lg border border-[#e4ebf5] px-3 py-2.5">
              <RowLink onClick={() => go(item.view)}>{item.label}</RowLink>
              <p className="font-[family-name:var(--font-inter)] text-[20px] font-bold">{item.value}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Service health">
        <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
          <dl className="grid gap-3 sm:grid-cols-2">
            <KeyValue label="Region">{REGION_LABEL}</KeyValue>
            <KeyValue label="Status">
              {outage ? (
                <StatusIndicator tone="error">One zone is impaired (simulated)</StatusIndicator>
              ) : (
                <StatusIndicator tone="ok">This service is operating normally</StatusIndicator>
              )}
            </KeyValue>
          </dl>
          <div className="overflow-x-auto">
            <table aria-label="Zones" className="w-full min-w-[480px] text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                  <th scope="col" className="py-2 pr-3">Zone name</th>
                  <th scope="col" className="px-3 py-2">Zone ID</th>
                  <th scope="col" className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {AZS.map((az) => (
                  <tr key={az} className="border-b border-[#eef2f7] last:border-b-0">
                    <td className="py-2.5 pr-3">{az}</td>
                    <td className="px-3 py-2.5">{zoneId(az)}</td>
                    <td className="px-3 py-2.5">
                      {outage?.az === az ? (
                        <StatusIndicator tone="error">Simulated power interruption</StatusIndicator>
                      ) : (
                        <StatusIndicator tone="ok">Zone is operating normally</StatusIndicator>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </div>
  );
}

function InstancesView({ sim, go }: { sim: AsgState; go: Go }) {
  const rows = sim.groups.flatMap((group) => group.instances.map((instance) => ({ ...instance, group: group.name })));
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Instances" }]} />
      <DataTable
        label="Instances"
        title="Instances"
        rows={rows}
        rowKey={(row) => row.id}
        filterPlaceholder="Find Instance by attribute or tag (case-sensitive)"
        actions={
          <>
            <RefreshButton />
            <Button disabled title="Instances in this lab are launched by the Auto Scaling group">
              Launch instances
            </Button>
          </>
        }
        emptyTitle="No instances"
        emptyBody="You don't have any instances in this Region. Create an Auto Scaling group to launch instances."
        columns={[
          { header: "Name", cell: () => "-" },
          { header: "Instance ID", text: (row) => row.id, cell: (row) => <span className="font-mono text-[12.5px]">{row.id}</span> },
          {
            header: "Instance state",
            cell: (row) =>
              row.impaired ? (
                <StatusIndicator tone="stopped">Stopped</StatusIndicator>
              ) : (
                <StatusIndicator tone="ok">Running</StatusIndicator>
              ),
          },
          { header: "Instance type", cell: () => LAUNCH_TEMPLATE.instanceType },
          { header: "Status check", cell: (row) => (row.impaired ? "Instance reachability check failed" : "3/3 checks passed") },
          { header: "Availability Zone", text: (row) => row.az, cell: (row) => row.az },
          { header: "Auto Scaling group", text: (row) => row.group, cell: (row) => row.group },
        ]}
      />
    </div>
  );
}

function LaunchTemplatesView({ sim, go }: { sim: AsgState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Launch templates" }]} />
      <DataTable
        label="Launch templates"
        title="Launch templates"
        rows={[LAUNCH_TEMPLATE]}
        rowKey={(row) => row.id}
        filterPlaceholder="Filter launch templates"
        actions={
          <>
            <Dropdown label="Actions" entries={[{ label: "Modify template (Create new version)" }, { label: "Delete template" }]} />
            <Button variant="primary" disabled title="The lab provides this template">
              Create launch template
            </Button>
          </>
        }
        columns={[
          { header: "Launch template ID", text: (row) => row.id, cell: (row) => <span className="font-mono text-[12.5px]">{row.id}</span> },
          { header: "Launch template name", text: (row) => row.name, cell: (row) => row.name },
          { header: "Default version", cell: (row) => row.defaultVersion },
          { header: "Latest version", cell: (row) => row.latestVersion },
          { header: "Create time", cell: (row) => formatTime(row.createdAt) },
        ]}
      />
      <DetailsCard
        title={`Launch template version details: ${LAUNCH_TEMPLATE.name}`}
        items={[
          { label: "AMI ID", value: `${LAUNCH_TEMPLATE.ami} (${LAUNCH_TEMPLATE.amiName})` },
          { label: "Instance type", value: `${LAUNCH_TEMPLATE.instanceType} · ${formatHourly(INSTANCE_PRICE)} (Simulated On-Demand price)` },
          { label: "Security groups", value: LAUNCH_TEMPLATE.securityGroup },
          { label: "Description", value: LAUNCH_TEMPLATE.description },
          { label: "Used by", value: sim.groups.map((group) => group.name).join(", ") || "-" },
        ]}
      />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Auto Scaling groups                                                    */
/* ---------------------------------------------------------------------- */

function GroupsView({ sim, go, onDelete }: { sim: AsgState; go: Go; onDelete: (name: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = selected.find((name) => findGroup(sim, name));
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Auto Scaling groups" }]} />
      <DataTable
        label="Auto Scaling groups"
        title="Auto Scaling groups"
        rows={sim.groups}
        rowKey={(group) => group.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Search your Auto Scaling groups"
        minWidth={900}
        actions={
          <>
            <RefreshButton />
            <Dropdown
              label="Actions"
              disabled={!chosen}
              entries={[
                { label: "Edit", onSelect: chosen ? () => go({ name: "group", group: chosen, tab: "details" }) : undefined },
                { label: "Delete", onSelect: chosen ? () => onDelete(chosen) : undefined },
                { label: "Start instance refresh" },
              ]}
            />
            <Button variant="primary" onClick={() => go({ name: "create-group" })}>
              Create Auto Scaling group
            </Button>
          </>
        }
        emptyTitle="No Auto Scaling groups"
        emptyBody="Auto Scaling groups help you keep the right number of instances running and replace unhealthy ones."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "create-group" })}>
            Create Auto Scaling group
          </Button>
        }
        columns={[
          {
            header: "Name",
            text: (group) => group.name,
            cell: (group) => <RowLink onClick={() => go({ name: "group", group: group.name, tab: "details" })}>{group.name}</RowLink>,
          },
          {
            header: "Launch template/configuration",
            cell: (group) => `${LAUNCH_TEMPLATE.name} | Version ${group.launchTemplateVersion}`,
          },
          { header: "Instances", cell: (group) => activeInstances(group).length },
          {
            header: "Status",
            cell: (group) => (activeInstances(group).length !== group.desired ? "Updating capacity..." : "-"),
          },
          { header: "Desired capacity", cell: (group) => group.desired },
          { header: "Min", cell: (group) => group.min },
          { header: "Max", cell: (group) => group.max },
          { header: "Availability Zones", text: (group) => group.azs.join(", "), cell: (group) => group.azs.join(", ") },
        ]}
      />
    </div>
  );
}

interface GroupForm extends CreateGroupInput {
  sizes: { desired: string; min: string; max: string; grace: string; target: string; warmup: string };
}

function toGroupInput(form: GroupForm): CreateGroupInput {
  const { sizes, ...rest } = form;
  return {
    ...rest,
    desired: num(sizes.desired),
    min: num(sizes.min),
    max: num(sizes.max),
    gracePeriod: num(sizes.grace),
    policy: { ...rest.policy, target: num(sizes.target), warmup: num(sizes.warmup) },
  };
}

const MAINTENANCE_LABELS: Record<MaintenancePolicy, string> = {
  none: "No policy",
  "launch-before-terminating": "Launch before terminating",
  "terminate-and-launch": "Terminate and launch",
};

function CreateGroupView({ sim, go, onCreate }: { sim: AsgState; go: Go; onCreate: (input: CreateGroupInput) => string | null }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<GroupForm>(() => ({
    ...defaultCreateGroupInput(),
    sizes: { desired: "1", min: "1", max: "1", grace: "300", target: "50", warmup: "300" },
  }));
  const input = toGroupInput(form);
  const update = (patch: Partial<GroupForm>) => setForm((current) => ({ ...current, ...patch }));
  const sizes = (patch: Partial<GroupForm["sizes"]>) => setForm((current) => ({ ...current, sizes: { ...current.sizes, ...patch } }));
  const newLb = (patch: Partial<CreateGroupInput["newLb"]>) => setForm((current) => ({ ...current, newLb: { ...current.newLb, ...patch } }));
  const policy = (patch: Partial<PolicyInput>) => setForm((current) => ({ ...current, policy: { ...current.policy, ...patch } }));

  function chooseLbMode(mode: CreateGroupInput["lbMode"]) {
    const base = form.name.trim() || "my-asg";
    setForm((current) => ({
      ...current,
      lbMode: mode,
      elbHealthChecks: mode === "none" ? false : current.elbHealthChecks,
      newLb:
        mode === "new"
          ? {
              ...current.newLb,
              name: current.newLb.name || `${base}-1`,
              targetGroupName: current.newLb.targetGroupName || `${base}-1`,
            }
          : current.newLb,
    }));
  }

  const reviewEdit = (index: number) => (
    <Button aria-label={`Edit step ${index + 1}`} onClick={() => setStep(index)}>
      Edit
    </Button>
  );

  return (
    <AwsWizard
      title="Create Auto Scaling group"
      steps={CREATE_GROUP_STEPS}
      step={step}
      onStep={(next) => {
        setError(null);
        setStep(next);
      }}
      onCancel={() => go({ name: "groups" })}
      onSubmit={() => setError(onCreate(input))}
      submitLabel="Create Auto Scaling group"
      validate={(index) => validateCreateGroupStep(sim, input, index)}
      error={error}
      breadcrumbs={[ec2Crumb(go), groupsCrumb(go), { label: "Create Auto Scaling group" }]}
    >
      {step === 0 && (
        <>
          <p className="text-[13px] leading-5 text-[#4b607a]">
            Choose the launch template that contains the instance-level settings, such as the Amazon Machine Image (AMI), instance type,
            key pair, and security groups.
          </p>
          <Section title="Name">
            <Field
              id="asg-name"
              label="Auto Scaling group name"
              description="Enter a name to identify the group. Must be unique to this account in the current Region and no more than 255 characters."
            >
              <TextInput id="asg-name" value={form.name} onChange={(event) => update({ name: event.target.value })} />
            </Field>
          </Section>
          <Section title="Launch template">
            <Field id="asg-template" label="Launch template" description="Choose a launch template that contains the instance-level settings.">
              <Select
                id="asg-template"
                value={LAUNCH_TEMPLATE.id}
                onChange={() => undefined}
                options={[{ value: LAUNCH_TEMPLATE.id, label: LAUNCH_TEMPLATE.name }]}
              />
            </Field>
            <Field id="asg-version" label="Version">
              <Select
                id="asg-version"
                value={form.launchTemplateVersion}
                onChange={(value) => update({ launchTemplateVersion: value as CreateGroupInput["launchTemplateVersion"] })}
                options={[
                  { value: "Default", label: `Default (${LAUNCH_TEMPLATE.defaultVersion})` },
                  { value: "Latest", label: `Latest (${LAUNCH_TEMPLATE.latestVersion})` },
                ]}
              />
            </Field>
            <dl className="grid gap-3 rounded-lg bg-[#f8fafd] p-3 sm:grid-cols-2">
              <KeyValue label="Launch template">{`${LAUNCH_TEMPLATE.name} (${LAUNCH_TEMPLATE.id})`}</KeyValue>
              <KeyValue label="AMI ID">{LAUNCH_TEMPLATE.ami}</KeyValue>
              <KeyValue label="Instance type">{LAUNCH_TEMPLATE.instanceType}</KeyValue>
              <KeyValue label="Security groups">{LAUNCH_TEMPLATE.securityGroup}</KeyValue>
              <KeyValue label="Description">{LAUNCH_TEMPLATE.description}</KeyValue>
              <KeyValue label="Date created">{formatTime(LAUNCH_TEMPLATE.createdAt)}</KeyValue>
            </dl>
            <Button variant="link" disabled title="Not part of this lab">
              Switch to launch configuration
            </Button>
          </Section>
        </>
      )}

      {step === 1 && (
        <>
          <p className="text-[13px] leading-5 text-[#4b607a]">
            Choose the VPC network environment that your instances are launched into, and customize the instance types and purchase
            options.
          </p>
          <Section title="Instance type requirements">
            <KeyValue label="Launch template">{`${LAUNCH_TEMPLATE.name} | Version ${form.launchTemplateVersion}`}</KeyValue>
            <KeyValue label="Instance type">{LAUNCH_TEMPLATE.instanceType}</KeyValue>
            <Button disabled title="Not part of this lab">
              Override launch template
            </Button>
          </Section>
          <Section title="Network" description="For most applications, you can use multiple Availability Zones and let EC2 Auto Scaling balance your instances across the zones.">
            <Field id="asg-vpc" label="VPC" description="Choose the VPC that defines the virtual network for your Auto Scaling group.">
              <Select
                id="asg-vpc"
                value={DEFAULT_VPC.id}
                onChange={() => undefined}
                options={[{ value: DEFAULT_VPC.id, label: `${DEFAULT_VPC.id} (${DEFAULT_VPC.cidr}) Default` }]}
              />
            </Field>
            <ZoneCheckboxes selected={form.azs} onChange={(azs) => update({ azs })} />
            <RadioCards
              legend="Availability Zone distribution"
              name="asg-distribution"
              value={form.distribution}
              onChange={(distribution) => update({ distribution })}
              options={[
                {
                  value: "balanced-best-effort",
                  label: "Balanced best effort",
                  description: "If launches fail in an Availability Zone, Auto Scaling attempts to launch in another healthy zone.",
                },
                {
                  value: "balanced-only",
                  label: "Balanced only",
                  description: "If launches fail in an Availability Zone, Auto Scaling keeps trying in that zone to keep the balance.",
                },
              ]}
            />
          </Section>
        </>
      )}

      {step === 2 && (
        <>
          <p className="text-[13px] leading-5 text-[#4b607a]">
            Use a load balancer to distribute network traffic across multiple servers, and set up health checks.
          </p>
          <Section title="Load balancing" description="Use the options below to attach your Auto Scaling group to an existing load balancer, or to a new load balancer that you define.">
            <RadioCards
              legend="Load balancing"
              name="asg-lb-mode"
              columns={3}
              value={form.lbMode}
              onChange={chooseLbMode}
              options={[
                { value: "none", label: "No load balancer", description: "Traffic to your Auto Scaling group will not be fronted by a load balancer." },
                { value: "existing", label: "Attach to an existing load balancer", description: "Choose from your existing load balancers." },
                { value: "new", label: "Attach to a new load balancer", description: "Quickly create a basic load balancer to attach to your Auto Scaling group." },
              ]}
            />
            {form.lbMode === "existing" && (
              <>
                <RadioCards
                  legend="Select the load balancers to attach"
                  name="asg-existing-kind"
                  value="target-groups"
                  onChange={() => undefined}
                  options={[
                    { value: "target-groups", label: "Choose from your load balancer target groups" },
                    { value: "classic", label: "Choose from Classic Load Balancers", disabled: true },
                  ]}
                />
                <Field
                  id="asg-existing-tg"
                  label="Existing load balancer target groups"
                  description="Only instance target groups that belong to the same VPC as your Auto Scaling group are available for selection."
                >
                  <Select
                    id="asg-existing-tg"
                    value={form.existingTargetGroup}
                    onChange={(value) => update({ existingTargetGroup: value })}
                    options={[
                      { value: "", label: "Select target groups" },
                      ...sim.targetGroups.map((tg) => ({
                        value: tg.name,
                        label: `${tg.name} | ${tg.protocol}${tg.loadBalancer ? ` | ${tg.loadBalancer}` : ""}`,
                      })),
                    ]}
                  />
                </Field>
              </>
            )}
            {form.lbMode === "new" && (
              <>
                <RadioCards
                  legend="Load balancer type"
                  name="asg-new-lb-type"
                  value={form.newLb.type}
                  onChange={(type) => newLb({ type })}
                  options={[
                    { value: "application", label: "Application Load Balancer", description: "HTTP, HTTPS" },
                    { value: "network", label: "Network Load Balancer", description: "TCP, UDP, TLS" },
                  ]}
                />
                <Field
                  id="asg-new-lb-name"
                  label="Load balancer name"
                  description="Name cannot be changed after the load balancer is created."
                >
                  <TextInput id="asg-new-lb-name" value={form.newLb.name} onChange={(event) => newLb({ name: event.target.value })} />
                </Field>
                <RadioCards
                  legend="Load balancer scheme"
                  name="asg-new-lb-scheme"
                  value={form.newLb.scheme}
                  onChange={(scheme) => newLb({ scheme })}
                  options={[
                    { value: "internal", label: "Internal" },
                    { value: "internet-facing", label: "Internet-facing" },
                  ]}
                />
                <div>
                  <p className="text-[13px] font-semibold text-[#142d4e]">Network mapping</p>
                  <p className="mt-0.5 text-[12.5px] leading-5 text-[#536780]">
                    Your new load balancer will be created using the same VPC and Availability Zone selections as your Auto Scaling group.
                  </p>
                  <ul className="mt-2 space-y-1 text-[13px]">
                    <li>VPC: {DEFAULT_VPC.id}</li>
                    {form.azs.length === 0 && <li className="text-[#536780]">No Availability Zones selected.</li>}
                    {AZS.filter((az) => form.azs.includes(az)).map((az) => (
                      <li key={az}>
                        {az}: {subnetFor(az).id}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-[#142d4e]">Listeners and routing</p>
                  <p className="mt-0.5 text-[13px]">
                    {form.newLb.type === "application" ? "HTTP" : "TCP"} · Port 80 · Default routing (forward to): Create a target group
                  </p>
                </div>
                <Field id="asg-new-tg-name" label="New target group name" description="An instance target group with default settings will be created.">
                  <TextInput
                    id="asg-new-tg-name"
                    value={form.newLb.targetGroupName}
                    onChange={(event) => newLb({ targetGroupName: event.target.value })}
                  />
                </Field>
              </>
            )}
          </Section>
          <Section title="VPC Lattice integration options">
            <RadioCards
              legend="Select VPC Lattice service to attach"
              name="asg-lattice"
              value="none"
              onChange={() => undefined}
              options={[
                { value: "none", label: "No VPC Lattice service" },
                { value: "attach", label: "Attach to VPC Lattice service", disabled: true },
              ]}
            />
          </Section>
          <Section title="Health checks" description="Health checks increase availability by replacing unhealthy instances. When you use multiple health checks, all are evaluated, and if at least one fails, instance replacement occurs.">
            <KeyValue label="EC2 health checks">Always enabled</KeyValue>
            <Checkbox
              label="Turn on Elastic Load Balancing health checks"
              description={
                form.lbMode === "none"
                  ? "Attach a load balancer first."
                  : "Recommended. Elastic Load Balancing monitors whether instances are available to handle requests. When it reports an unhealthy instance, EC2 Auto Scaling can replace it."
              }
              checked={form.elbHealthChecks}
              disabled={form.lbMode === "none"}
              onChange={(elbHealthChecks) => update({ elbHealthChecks })}
            />
            <Checkbox label="Turn on Amazon EBS health checks" checked={false} disabled onChange={() => undefined} />
            <Field
              id="asg-grace"
              label="Health check grace period"
              description="This time period delays the first health check until your instances finish initializing. Seconds."
            >
              <TextInput id="asg-grace" inputMode="numeric" value={form.sizes.grace} onChange={(event) => sizes({ grace: event.target.value })} />
            </Field>
          </Section>
        </>
      )}

      {step === 3 && (
        <>
          <p className="text-[13px] leading-5 text-[#4b607a]">
            Set the desired, minimum, and maximum capacity of your Auto Scaling group. You can optionally add a scaling policy to
            dynamically scale the number of instances in the group.
          </p>
          <Section title="Group size" description="Set the initial size of the Auto Scaling group.">
            <Field id="asg-capacity-type" label="Desired capacity type">
              <Select id="asg-capacity-type" value="units" disabled onChange={() => undefined} options={[{ value: "units", label: "Units (number of instances)" }]} />
            </Field>
            <Field id="asg-desired" label="Desired capacity" description="Specify your group size.">
              <TextInput id="asg-desired" inputMode="numeric" value={form.sizes.desired} onChange={(event) => sizes({ desired: event.target.value })} />
            </Field>
          </Section>
          <Section title="Scaling" description="You can resize your Auto Scaling group manually or automatically to meet changes in demand.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="asg-min" label="Min desired capacity" description="Equal or less than desired capacity">
                <TextInput id="asg-min" inputMode="numeric" value={form.sizes.min} onChange={(event) => sizes({ min: event.target.value })} />
              </Field>
              <Field id="asg-max" label="Max desired capacity" description="Equal or greater than desired capacity">
                <TextInput id="asg-max" inputMode="numeric" value={form.sizes.max} onChange={(event) => sizes({ max: event.target.value })} />
              </Field>
            </div>
            <RadioCards
              legend="Automatic scaling - optional"
              name="asg-policy-mode"
              value={form.policyMode}
              onChange={(policyMode) => update({ policyMode })}
              options={[
                { value: "none", label: "No scaling policies", description: "Your Auto Scaling group will remain at its initial size and will not dynamically resize to meet demand." },
                { value: "target-tracking", label: "Target tracking scaling policy", description: "Choose a CloudWatch metric and target value and let the scaling policy adjust the desired capacity in proportion to the metric's value." },
              ]}
            />
            {form.policyMode === "target-tracking" && (
              <PolicyFields
                idPrefix="asg-wizard-policy"
                policy={form.policy}
                target={form.sizes.target}
                warmup={form.sizes.warmup}
                onPolicy={policy}
                onTarget={(target) => sizes({ target })}
                onWarmup={(warmup) => sizes({ warmup })}
              />
            )}
          </Section>
          <Section title="Instance maintenance policy" description="Control your Auto Scaling group's availability during instance replacement events.">
            <RadioCards
              legend="Choose a replacement behavior depending on your availability requirements"
              name="asg-maintenance"
              columns={3}
              value={form.maintenancePolicy}
              onChange={(maintenancePolicy) => update({ maintenancePolicy })}
              options={[
                { value: "none", label: "Mixed behavior", description: "No policy" },
                { value: "launch-before-terminating", label: "Prioritize availability", description: "Launch before terminating" },
                { value: "terminate-and-launch", label: "Control costs", description: "Terminate and launch" },
              ]}
            />
          </Section>
        </>
      )}

      {step === 4 && (
        <Section title="Notifications" description="Send notifications to SNS topics whenever Amazon EC2 Auto Scaling launches or terminates the EC2 instances in your Auto Scaling group.">
          <Button disabled title="Not part of this lab">
            Add notification
          </Button>
        </Section>
      )}

      {step === 5 && (
        <Section title="Tags (0)" description="Add tags to help you search, filter, and track your Auto Scaling group across AWS.">
          <p className="text-[13px] text-[#536780]">No tags associated with the resource.</p>
          <Button disabled title="Not part of this lab">
            Add tag
          </Button>
        </Section>
      )}

      {step === 6 && (
        <>
          <DetailsCard
            title="Step 1: Choose launch template"
            actions={reviewEdit(0)}
            items={[
              { label: "Auto Scaling group name", value: form.name.trim() },
              { label: "Launch template", value: LAUNCH_TEMPLATE.name },
              { label: "Version", value: form.launchTemplateVersion },
            ]}
          />
          <DetailsCard
            title="Step 2: Choose instance launch options"
            actions={reviewEdit(1)}
            items={[
              { label: "VPC", value: DEFAULT_VPC.id },
              { label: "Availability Zones and subnets", value: AZS.filter((az) => form.azs.includes(az)).map((az) => `${az} | ${subnetFor(az).id}`).join(", ") },
              { label: "Availability Zone distribution", value: form.distribution === "balanced-best-effort" ? "Balanced best effort" : "Balanced only" },
            ]}
          />
          <DetailsCard
            title="Step 3: Integrate with other services"
            actions={reviewEdit(2)}
            items={[
              {
                label: "Load balancing",
                value:
                  form.lbMode === "none"
                    ? "No load balancer"
                    : form.lbMode === "existing"
                      ? `Target group ${form.existingTargetGroup}`
                      : `New ${form.newLb.type === "application" ? "Application" : "Network"} Load Balancer ${form.newLb.name.trim()} (${form.newLb.scheme}), target group ${form.newLb.targetGroupName.trim()}`,
              },
              { label: "Health check type", value: form.lbMode !== "none" && form.elbHealthChecks ? "EC2, ELB" : "EC2" },
              { label: "Health check grace period", value: `${form.sizes.grace} seconds` },
            ]}
          />
          <DetailsCard
            title="Step 4: Configure group size and scaling"
            actions={reviewEdit(3)}
            items={[
              { label: "Desired capacity", value: form.sizes.desired },
              { label: "Min desired capacity", value: form.sizes.min },
              { label: "Max desired capacity", value: form.sizes.max },
              {
                label: "Scaling policy",
                value:
                  form.policyMode === "none"
                    ? "None"
                    : `${form.policy.name} · ${metricLabel(form.policy.metric)} · Target value ${form.sizes.target}`,
              },
              { label: "Instance maintenance policy", value: MAINTENANCE_LABELS[form.maintenancePolicy] },
            ]}
          />
          <DetailsCard title="Step 5: Add notifications" actions={reviewEdit(4)} items={[{ label: "Notifications", value: "No notifications" }]} />
          <DetailsCard title="Step 6: Add tags" actions={reviewEdit(5)} items={[{ label: "Tags", value: "No tags" }]} />
        </>
      )}
    </AwsWizard>
  );
}

/** Target tracking fields shared by the wizard and the Create dynamic scaling policy page. */
function PolicyFields({
  idPrefix,
  policy,
  target,
  warmup,
  onPolicy,
  onTarget,
  onWarmup,
}: {
  idPrefix: string;
  policy: PolicyInput;
  target: string;
  warmup: string;
  onPolicy: (patch: Partial<PolicyInput>) => void;
  onTarget: (value: string) => void;
  onWarmup: (value: string) => void;
}) {
  return (
    <div className="space-y-4">
      <Field id={`${idPrefix}-name`} label="Scaling policy name">
        <TextInput id={`${idPrefix}-name`} value={policy.name} onChange={(event) => onPolicy({ name: event.target.value })} />
      </Field>
      <Field id={`${idPrefix}-metric`} label="Metric type" description="Monitored metric that determines if resource utilization is too low or high.">
        <Select
          id={`${idPrefix}-metric`}
          value={policy.metric}
          onChange={(value) => onPolicy({ metric: value as MetricType })}
          options={METRIC_TYPES.map((item) => ({ value: item.value, label: item.label }))}
        />
      </Field>
      <Field id={`${idPrefix}-target`} label="Target value">
        <TextInput id={`${idPrefix}-target`} inputMode="decimal" value={target} onChange={(event) => onTarget(event.target.value)} />
      </Field>
      <Field id={`${idPrefix}-warmup`} label="Instance warmup" description="Seconds. The time a new instance needs before its metrics count toward the group's average.">
        <TextInput id={`${idPrefix}-warmup`} inputMode="numeric" value={warmup} onChange={(event) => onWarmup(event.target.value)} />
      </Field>
      <Checkbox
        label="Disable scale in to create only a scale-out policy"
        checked={policy.disableScaleIn}
        onChange={(disableScaleIn) => onPolicy({ disableScaleIn })}
      />
    </div>
  );
}

function GroupView({
  group,
  tab,
  go,
  onTab,
  onEdit,
  onDelete,
  onDeletePolicy,
}: {
  group: AutoScalingGroup;
  tab: GroupTab;
  go: Go;
  onTab: (tab: GroupTab) => void;
  onEdit: (kind: EditKind) => void;
  onDelete: () => void;
  onDeletePolicy: (name: string) => void;
}) {
  const edit = (kind: EditKind, label: string) => (
    <Button aria-label={`Edit ${label}`} onClick={() => onEdit(kind)}>
      Edit
    </Button>
  );
  const series = cpuSeries(group);
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), groupsCrumb(go), { label: group.name }]} />
      <PageHeading
        title={group.name}
        actions={
          <Button variant="danger" onClick={onDelete}>
            <TrashIcon width={14} height={14} />
            Delete
          </Button>
        }
      />
      <Tabs
        label="Auto Scaling group details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "details", label: "Details" },
          { id: "activity", label: "Activity" },
          { id: "scaling", label: "Automatic scaling" },
          { id: "instances", label: "Instance management" },
          { id: "monitoring", label: "Monitoring" },
          { id: "refresh", label: "Instance refresh", disabled: true },
        ]}
      />

      {tab === "details" && (
        <>
          <DetailsCard
            title="Group details"
            actions={edit("size", "group details")}
            columns={4}
            items={[
              { label: "Desired capacity", value: group.desired },
              { label: "Desired capacity type", value: "Units (number of instances)" },
              { label: "Min desired capacity", value: group.min },
              { label: "Max desired capacity", value: group.max },
              { label: "Auto Scaling group name", value: group.name },
              { label: "Date created", value: formatTime(group.createdAt) },
              { label: "Amazon Resource Name (ARN)", value: <span className="break-all font-mono text-[12px]">{group.arn}</span> },
            ]}
          />
          <DetailsCard
            title="Launch template"
            items={[
              { label: "Launch template", value: `${LAUNCH_TEMPLATE.name} (${LAUNCH_TEMPLATE.id})` },
              { label: "Version", value: group.launchTemplateVersion },
              { label: "AMI ID", value: LAUNCH_TEMPLATE.ami },
              { label: "Instance type", value: LAUNCH_TEMPLATE.instanceType },
              { label: "Security groups", value: LAUNCH_TEMPLATE.securityGroup },
              { label: "Description", value: LAUNCH_TEMPLATE.description },
            ]}
          />
          <DetailsCard
            title="Network"
            actions={edit("network", "network")}
            items={[
              { label: "Availability Zones", value: group.azs.join(", ") },
              { label: "Subnet ID", value: group.azs.map((az) => subnetFor(az).id).join(", ") },
              { label: "Availability Zone distribution", value: group.distribution === "balanced-best-effort" ? "Balanced best effort" : "Balanced only" },
            ]}
          />
          <DetailsCard
            title="Load balancing"
            actions={edit("load-balancing", "load balancing")}
            items={[
              {
                label: "Load balancer target groups",
                value:
                  group.targetGroups.length === 0 ? (
                    "-"
                  ) : (
                    <span className="flex flex-wrap gap-2">
                      {group.targetGroups.map((tg) => (
                        <RowLink key={tg} onClick={() => go({ name: "target-group", tg, tab: "targets" })}>
                          {tg}
                        </RowLink>
                      ))}
                    </span>
                  ),
              },
              { label: "Classic Load Balancers", value: "-" },
              { label: "VPC Lattice target groups", value: "-" },
            ]}
          />
          <DetailsCard
            title="Health checks"
            actions={edit("health", "health checks")}
            items={[
              { label: "Health check type", value: healthCheckLabel(group) },
              { label: "Health check grace period", value: `${group.gracePeriod} seconds` },
            ]}
          />
          <DetailsCard
            title="Instance maintenance policy"
            items={[{ label: "Replacement behavior", value: MAINTENANCE_LABELS[group.maintenancePolicy] }]}
          />
          <DetailsCard
            title="Advanced configurations"
            items={[
              { label: "Termination policies", value: "Default" },
              { label: "Default cooldown", value: "300 seconds" },
              { label: "Capacity rebalance", value: "Off" },
            ]}
          />
        </>
      )}

      {tab === "activity" && (
        <>
          <Card title="Activity notifications (0)" className="mb-4" actions={<Button disabled title="Not part of this lab">Create notification</Button>}>
            <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">No notifications are configured for this group.</p>
          </Card>
          <DataTable
            label="Activity history"
            title="Activity history"
            rows={group.activities}
            rowKey={(activity) => activity.id}
            filterPlaceholder="Filter activity history"
            minWidth={980}
            actions={<RefreshButton />}
            emptyTitle="No activities"
            columns={[
              {
                header: "Status",
                text: (activity) => activity.status,
                cell: (activity) => (
                  <StatusIndicator tone={activity.status === "Successful" ? "ok" : "error"}>{activity.status}</StatusIndicator>
                ),
              },
              {
                header: "Description",
                text: (activity) => activity.description,
                cell: (activity) => <span className="whitespace-normal">{activity.description}</span>,
                className: "min-w-[240px]",
              },
              {
                header: "Cause",
                text: (activity) => activity.cause,
                cell: (activity) => <span className="whitespace-normal text-[12.5px]">{activity.cause}</span>,
                className: "min-w-[380px]",
              },
              { header: "Start time", cell: (activity) => formatTime(activity.start) },
              { header: "End time", cell: (activity) => formatTime(activity.end) },
            ]}
          />
        </>
      )}

      {tab === "scaling" && (
        <>
          <Card
            title="Dynamic scaling policies"
            count={group.policies.length}
            className="mb-4"
            actions={
              <Button variant="primary" onClick={() => go({ name: "create-policy", group: group.name })}>
                Create dynamic scaling policy
              </Button>
            }
          >
            <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
              {group.policies.length === 0 && (
                <p className="text-[13px] text-[#536780]">No dynamic scaling policies are added to this Auto Scaling group.</p>
              )}
              {group.policies.map((policy) => (
                <div key={policy.name} className="rounded-lg border border-[#e4ebf5] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{policy.name}</p>
                    <Button aria-label={`Delete ${policy.name}`} onClick={() => onDeletePolicy(policy.name)}>
                      Delete
                    </Button>
                  </div>
                  <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                    <KeyValue label="Policy type">{POLICY_TYPE_LABELS[policy.type]}</KeyValue>
                    <KeyValue label="Enabled or disabled?">Enabled</KeyValue>
                    <KeyValue label="Execute policy when">
                      As required to maintain {metricLabel(policy.metric)} at {policy.target}
                    </KeyValue>
                    <KeyValue label="Take the action">Add or remove capacity units as required</KeyValue>
                    <KeyValue label="Instances need">{policy.warmup} seconds to warm up before including in metric</KeyValue>
                    <KeyValue label="Scale in">{policy.disableScaleIn ? "Disabled" : "Enabled"}</KeyValue>
                  </dl>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Predictive scaling policies" count={0} className="mb-4" actions={<Button disabled title="Not part of this lab">Create predictive scaling policy</Button>}>
            <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">No predictive scaling policies.</p>
          </Card>
          <Card title="Scheduled actions" count={0} actions={<Button disabled title="Not part of this lab">Create scheduled action</Button>}>
            <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">No scheduled actions.</p>
          </Card>
        </>
      )}

      {tab === "instances" && (
        <DataTable
          label="Instances"
          title="Instances"
          rows={group.instances}
          rowKey={(instance) => instance.id}
          filterPlaceholder="Filter instances"
          minWidth={960}
          actions={<RefreshButton />}
          emptyTitle="No instances"
          columns={[
            { header: "Instance ID", text: (instance) => instance.id, cell: (instance) => <span className="font-mono text-[12.5px]">{instance.id}</span> },
            { header: "Lifecycle", text: (instance) => instance.lifecycle, cell: (instance) => instance.lifecycle },
            { header: "Instance type", cell: () => LAUNCH_TEMPLATE.instanceType },
            { header: "Weighted capacity", cell: () => "-" },
            { header: "Launch template/configuration", cell: () => `${LAUNCH_TEMPLATE.name} | Version ${group.launchTemplateVersion}` },
            { header: "Availability Zone", text: (instance) => instance.az, cell: (instance) => instance.az },
            {
              header: "Health status",
              text: (instance) => instance.health,
              cell: (instance) => (
                <StatusIndicator tone={instance.health === "Healthy" ? "ok" : "error"}>{instance.health}</StatusIndicator>
              ),
            },
            { header: "Protected from", cell: () => "-" },
          ]}
        />
      )}

      {tab === "monitoring" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <MetricChart
            title="CPU Utilization (Percent)"
            points={series}
            labels={["-1h", "-30m", "now"]}
            summary={`Average of the group's instances, last hour. Latest: ${series[series.length - 1]}%`}
            threshold={group.policies[0]?.metric === "ASGAverageCPUUtilization" ? group.policies[0].target : undefined}
          />
          <MetricChart
            title="Group in-service instances (Count)"
            points={Array.from({ length: 12 }, () => activeInstances(group).length)}
            labels={["-1h", "-30m", "now"]}
            max={Math.max(4, group.max)}
            unit=""
            summary={`Desired ${group.desired} · Min ${group.min} · Max ${group.max}`}
          />
        </div>
      )}
    </div>
  );
}

function CreatePolicyView({ group, go, onCreate }: { group: AutoScalingGroup; go: Go; onCreate: (policy: PolicyInput) => string | null }) {
  const [policy, setPolicy] = useState<PolicyInput>({
    name: "Target Tracking Policy",
    type: "TargetTrackingScaling",
    metric: "ASGAverageCPUUtilization",
    target: 50,
    warmup: 300,
    disableScaleIn: false,
  });
  const [target, setTarget] = useState("50");
  const [warmup, setWarmup] = useState("300");
  const [error, setError] = useState<string | null>(null);
  const patch = (value: Partial<PolicyInput>) => setPolicy((current) => ({ ...current, ...value }));
  const tracking = policy.type === "TargetTrackingScaling";

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onCreate({ ...policy, target: num(target), warmup: num(warmup) }));
      }}
    >
      <Breadcrumbs
        items={[
          ec2Crumb(go),
          groupsCrumb(go),
          { label: group.name, onClick: () => go({ name: "group", group: group.name, tab: "scaling" }) },
          { label: "Create dynamic scaling policy" },
        ]}
      />
      <PageHeading title="Create dynamic scaling policy" />
      <Section title="Dynamic scaling policy">
        <Field id="policy-type" label="Policy type">
          <Select
            id="policy-type"
            value={policy.type}
            onChange={(value) => patch({ type: value as PolicyType })}
            options={(Object.keys(POLICY_TYPE_LABELS) as PolicyType[]).map((type) => ({ value: type, label: POLICY_TYPE_LABELS[type] }))}
          />
        </Field>
        {tracking ? (
          <PolicyFields
            idPrefix="policy"
            policy={policy}
            target={target}
            warmup={warmup}
            onPolicy={patch}
            onTarget={setTarget}
            onWarmup={setWarmup}
          />
        ) : (
          <div className="space-y-4">
            <Field id="policy-name" label="Scaling policy name">
              <TextInput id="policy-name" value={policy.name} onChange={(event) => patch({ name: event.target.value })} />
            </Field>
            <Field id="policy-alarm" label="CloudWatch alarm" description="Choose an alarm that can scale capacity whenever it's in alarm.">
              <Select id="policy-alarm" value="" onChange={() => undefined} options={[{ value: "", label: "Choose an alarm" }]} />
            </Field>
            <Field id="policy-action" label="Take the action">
              <Select id="policy-action" value="add" disabled onChange={() => undefined} options={[{ value: "add", label: "Add 1 capacity units" }]} />
            </Field>
          </div>
        )}
      </Section>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => go({ name: "group", group: group.name, tab: "scaling" })}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Create
        </Button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Edit dialogs on the group's Details tab                                */
/* ---------------------------------------------------------------------- */

function EditModal({
  title,
  onClose,
  onSave,
  children,
}: {
  title: string;
  onClose: () => void;
  onSave: () => string | null;
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => setError(onSave())}>
            Update
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {children}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function GroupSizeModal({
  group,
  onClose,
  onSave,
}: {
  group: AutoScalingGroup;
  onClose: () => void;
  onSave: (size: { desired: number; min: number; max: number }) => string | null;
}) {
  const [desired, setDesired] = useState(String(group.desired));
  const [min, setMin] = useState(String(group.min));
  const [max, setMax] = useState(String(group.max));
  return (
    <EditModal title="Edit group size" onClose={onClose} onSave={() => onSave({ desired: num(desired), min: num(min), max: num(max) })}>
      <Field id="edit-desired" label="Desired capacity">
        <TextInput id="edit-desired" inputMode="numeric" value={desired} onChange={(event) => setDesired(event.target.value)} />
      </Field>
      <Field id="edit-min" label="Min desired capacity" description="Equal or less than desired capacity">
        <TextInput id="edit-min" inputMode="numeric" value={min} onChange={(event) => setMin(event.target.value)} />
      </Field>
      <Field id="edit-max" label="Max desired capacity" description="Equal or greater than desired capacity">
        <TextInput id="edit-max" inputMode="numeric" value={max} onChange={(event) => setMax(event.target.value)} />
      </Field>
    </EditModal>
  );
}

function NetworkModal({ group, onClose, onSave }: { group: AutoScalingGroup; onClose: () => void; onSave: (azs: string[]) => string | null }) {
  const [azs, setAzs] = useState(group.azs);
  return (
    <EditModal title="Edit network" onClose={onClose} onSave={() => onSave(azs)}>
      <KeyValue label="VPC">{DEFAULT_VPC.id}</KeyValue>
      <ZoneCheckboxes selected={azs} onChange={setAzs} />
    </EditModal>
  );
}

function LoadBalancingModal({
  sim,
  group,
  onClose,
  onSave,
}: {
  sim: AsgState;
  group: AutoScalingGroup;
  onClose: () => void;
  onSave: (targetGroups: string[]) => string | null;
}) {
  const [selected, setSelected] = useState(group.targetGroups);
  return (
    <EditModal title="Edit load balancing" onClose={onClose} onSave={() => onSave(selected)}>
      <p className="text-[13px] font-semibold">Application, Network or Gateway Load Balancer target groups</p>
      {sim.targetGroups.length === 0 ? (
        <p className="text-[13px] text-[#536780]">You don&apos;t have any target groups. Create one in Target Groups.</p>
      ) : (
        <div className="space-y-2">
          {sim.targetGroups.map((tg) => (
            <Checkbox
              key={tg.name}
              label={tg.name}
              description={`${tg.protocol}:${tg.port} · ${tg.loadBalancer ? `Load balancer: ${tg.loadBalancer}` : "No load balancer"}`}
              checked={selected.includes(tg.name)}
              onChange={(on) => setSelected(on ? [...selected, tg.name] : selected.filter((name) => name !== tg.name))}
            />
          ))}
        </div>
      )}
      <Checkbox label="Classic Load Balancers" checked={false} disabled onChange={() => undefined} />
      <Checkbox label="VPC Lattice target groups" checked={false} disabled onChange={() => undefined} />
    </EditModal>
  );
}

function HealthChecksModal({
  group,
  onClose,
  onSave,
}: {
  group: AutoScalingGroup;
  onClose: () => void;
  onSave: (input: { elb: boolean; gracePeriod: number }) => string | null;
}) {
  const [elb, setElb] = useState(group.healthCheckType === "ELB");
  const [grace, setGrace] = useState(String(group.gracePeriod));
  return (
    <EditModal title="Edit health checks" onClose={onClose} onSave={() => onSave({ elb, gracePeriod: num(grace) })}>
      <KeyValue label="EC2 health checks">Always enabled</KeyValue>
      <Checkbox label="Turn on Elastic Load Balancing health checks" checked={elb} onChange={setElb} />
      <Field id="edit-grace" label="Health check grace period" description="Seconds">
        <TextInput id="edit-grace" inputMode="numeric" value={grace} onChange={(event) => setGrace(event.target.value)} />
      </Field>
    </EditModal>
  );
}

/* ---------------------------------------------------------------------- */
/* Load balancers                                                         */
/* ---------------------------------------------------------------------- */

function LoadBalancersView({ sim, go }: { sim: AsgState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Load balancers" }]} />
      <DataTable
        label="Load balancers"
        title="Load balancers"
        description="Elastic Load Balancing scales your load balancer capacity automatically in response to changes in incoming traffic."
        rows={sim.loadBalancers}
        rowKey={(lb) => lb.name}
        filterPlaceholder="Filter load balancers"
        minWidth={980}
        actions={
          <>
            <RefreshButton />
            <Button variant="primary" onClick={() => go({ name: "create-lb" })}>
              Create load balancer
            </Button>
          </>
        }
        emptyTitle="No load balancers"
        emptyBody="You don't have any load balancers in this Region."
        columns={[
          {
            header: "Name",
            text: (lb) => lb.name,
            cell: (lb) => <RowLink onClick={() => go({ name: "load-balancer", lb: lb.name, tab: "listeners" })}>{lb.name}</RowLink>,
          },
          { header: "DNS name", text: (lb) => lb.dnsName, cell: (lb) => <span className="font-mono text-[12px]">{lb.dnsName}</span> },
          { header: "State", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
          { header: "VPC ID", cell: () => DEFAULT_VPC.id },
          { header: "Availability Zones", cell: (lb) => plural(lb.azs.length, "Availability Zone") },
          { header: "Type", text: lbTypeLabel, cell: lbTypeLabel },
          { header: "Date created", cell: (lb) => formatTime(lb.createdAt) },
        ]}
      />
    </div>
  );
}

function CreateLoadBalancerView({
  sim,
  go,
  onCreate,
}: {
  sim: AsgState;
  go: Go;
  onCreate: (input: { name: string; scheme: "internet-facing" | "internal"; azs: string[]; targetGroup: string }) => string | null;
}) {
  const [chosen, setChosen] = useState(false);
  const [name, setName] = useState("");
  const [scheme, setScheme] = useState<"internet-facing" | "internal">("internet-facing");
  const [azs, setAzs] = useState<string[]>([]);
  const [targetGroup, setTargetGroup] = useState("");
  const [error, setError] = useState<string | null>(null);
  const free = sim.targetGroups.filter((tg) => !tg.loadBalancer);

  if (!chosen) {
    const types = [
      { label: "Application Load Balancer", body: "Choose an Application Load Balancer when you need a flexible feature set for applications with HTTP and HTTPS traffic.", enabled: true },
      { label: "Network Load Balancer", body: "Choose a Network Load Balancer when you need ultra-high performance and static IP addresses for TCP, UDP and TLS traffic.", enabled: false },
      { label: "Gateway Load Balancer", body: "Choose a Gateway Load Balancer when you deploy and manage third-party virtual appliances.", enabled: false },
    ];
    return (
      <div>
        <Breadcrumbs items={[ec2Crumb(go), lbsCrumb(go), { label: "Compare and select load balancer type" }]} />
        <PageHeading title="Compare and select load balancer type" description="A complete feature-by-feature comparison is in the Elastic Load Balancing documentation." />
        <div className="grid gap-4 md:grid-cols-3">
          {types.map((type) => (
            <Card key={type.label} title={type.label}>
              <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
                <p className="text-[13px] leading-5 text-[#4b607a]">{type.body}</p>
                <Button
                  variant="primary"
                  aria-label={`Create ${type.label}`}
                  disabled={!type.enabled}
                  title={type.enabled ? undefined : "Not part of this lab"}
                  onClick={() => setChosen(true)}
                >
                  Create
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onCreate({ name, scheme, azs, targetGroup }));
      }}
    >
      <Breadcrumbs items={[ec2Crumb(go), lbsCrumb(go), { label: "Create Application Load Balancer" }]} />
      <PageHeading
        title="Create Application Load Balancer"
        description="The Application Load Balancer distributes incoming HTTP and HTTPS traffic across multiple targets, such as EC2 instances, based on request attributes."
      />
      <div className="space-y-4">
        <Section title="Basic configuration">
          <Field
            id="lb-name"
            label="Load balancer name"
            description="Name must be unique within your AWS account and can't be changed after the load balancer is created. A maximum of 32 alphanumeric characters including hyphens are allowed, but the name must not begin or end with a hyphen."
          >
            <TextInput id="lb-name" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <RadioCards
            legend="Scheme"
            name="lb-scheme"
            value={scheme}
            onChange={setScheme}
            options={[
              { value: "internet-facing", label: "Internet-facing", description: "Serves internet-facing traffic. Has public IP addresses." },
              { value: "internal", label: "Internal", description: "Serves internal traffic. Has private IP addresses." },
            ]}
          />
          <KeyValue label="Load balancer IP address type">IPv4</KeyValue>
        </Section>
        <Section title="Network mapping" description="The load balancer routes traffic to targets in the selected subnets.">
          <KeyValue label="VPC">{`${DEFAULT_VPC.id} (${DEFAULT_VPC.cidr})`}</KeyValue>
          <ZoneCheckboxes selected={azs} onChange={setAzs} />
        </Section>
        <Section title="Security groups">
          <KeyValue label="Security groups">{LAUNCH_TEMPLATE.securityGroup}</KeyValue>
        </Section>
        <Section title="Listeners and routing" description="A listener checks for connection requests using the port and protocol you configure.">
          <KeyValue label="Listener">HTTP:80</KeyValue>
          <Field id="lb-default-action" label="Default action" description="Forward to target group">
            <Select
              id="lb-default-action"
              value={targetGroup}
              onChange={setTargetGroup}
              options={[
                { value: "", label: free.length ? "Select a target group" : "No available target groups" },
                ...free.map((tg) => ({ value: tg.name, label: `${tg.name} | ${tg.protocol}` })),
              ]}
            />
          </Field>
          <Button variant="link" onClick={() => go({ name: "create-tg" })}>
            Create target group
          </Button>
        </Section>
      </div>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => go({ name: "load-balancers" })}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Create load balancer
        </Button>
      </div>
    </form>
  );
}

function LoadBalancerView({
  sim,
  lb,
  tab,
  go,
  onTab,
  onOpen,
}: {
  sim: AsgState;
  lb: LoadBalancer;
  tab: LbTab;
  go: Go;
  onTab: (tab: LbTab) => void;
  onOpen: () => void;
}) {
  const targets = targetsFor(sim, lb.targetGroup);
  const healthy = metricValue(sim, "HealthyHostCount", lb.targetGroup) ?? 0;
  const unhealthy = metricValue(sim, "UnHealthyHostCount", lb.targetGroup) ?? 0;
  const tgLink = (
    <RowLink onClick={() => go({ name: "target-group", tg: lb.targetGroup, tab: "targets" })}>{lb.targetGroup}</RowLink>
  );
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), lbsCrumb(go), { label: lb.name }]} />
      <PageHeading title={lb.name} actions={<Dropdown label="Actions" entries={[{ label: "Edit load balancer attributes" }, { label: "Delete load balancer" }]} />} />
      <DetailsCard
        title="Details"
        columns={3}
        items={[
          { label: "Load balancer type", value: lb.type === "application" ? "Application" : "Network" },
          { label: "Status", value: <StatusIndicator tone="ok">Active</StatusIndicator> },
          { label: "VPC", value: DEFAULT_VPC.id },
          { label: "Load balancer IP address type", value: "IPv4" },
          { label: "Scheme", value: lb.scheme === "internet-facing" ? "Internet-facing" : "Internal" },
          { label: "Hosted zone", value: "Z35SXDOTRQ7X7K" },
          { label: "Availability Zones", value: lb.azs.map((az) => `${subnetFor(az).id} ${az} (${zoneId(az)})`).join(", ") },
          { label: "Date created", value: formatTime(lb.createdAt) },
          {
            label: "DNS name",
            value: (
              <span className="flex flex-col items-start gap-1.5">
                <span className="break-all font-mono text-[12px]">{lb.dnsName} (A Record)</span>
                <Button onClick={onOpen}>Open DNS name</Button>
              </span>
            ),
          },
          { label: "Load balancer ARN", value: <span className="break-all font-mono text-[12px]">{lb.arn}</span> },
        ]}
      />
      <Tabs
        label="Load balancer details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "listeners", label: "Listeners and rules" },
          { id: "network", label: "Network mapping" },
          { id: "resource-map", label: "Resource map" },
          { id: "security", label: "Security", disabled: true },
          { id: "monitoring", label: "Monitoring" },
          { id: "integrations", label: "Integrations", disabled: true },
          { id: "attributes", label: "Attributes", disabled: true },
          { id: "tags", label: "Tags", disabled: true },
        ]}
      />
      {tab === "listeners" && (
        <DataTable
          label="Listeners and rules"
          title="Listeners and rules"
          description="A listener checks for connection requests on its configured protocol and port. Traffic received by the listener is routed according to its default action and any additional rules."
          rows={[lb]}
          rowKey={(item) => `${item.listenerProtocol}:${item.listenerPort}`}
          minWidth={760}
          actions={<Button disabled title="Not part of this lab">Add listener</Button>}
          columns={[
            { header: "Protocol:Port", cell: (item) => `${item.listenerProtocol}:${item.listenerPort}` },
            {
              header: "Default action",
              cell: () => (
                <span className="block whitespace-normal">
                  Forward to target group {tgLink}: 1 (100%)
                  <span className="block text-[12px] text-[#536780]">Target group stickiness: Off</span>
                </span>
              ),
              className: "min-w-[260px]",
            },
            { header: "Rules", cell: () => "1 rule" },
            { header: "Security policy", cell: () => "Not applicable" },
            { header: "Default SSL/TLS certificate", cell: () => "Not applicable" },
          ]}
        />
      )}
      {tab === "network" && (
        <Card title="Network mapping" description="Targets in the listed zones and subnets are available for traffic from the load balancer.">
          <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
            <KeyValue label="VPC">{DEFAULT_VPC.id}</KeyValue>
            <KeyValue label="IP address type">IPv4</KeyValue>
            <KeyValue label="Mappings">
              <ul className="space-y-2">
                {lb.azs.map((az) => (
                  <li key={az}>
                    <span className="font-semibold">
                      {az} ({zoneId(az)})
                    </span>
                    <span className="block text-[12.5px] text-[#536780]">
                      Subnet {subnetFor(az).id} · IPv4 address: Assigned by AWS
                    </span>
                  </li>
                ))}
              </ul>
            </KeyValue>
          </dl>
        </Card>
      )}
      {tab === "resource-map" && (
        <Card title="Resource map" description="How the load balancer routes requests from listeners to targets.">
          <div className="grid gap-3 border-t border-[#eef2f7] px-5 py-4 md:grid-cols-4">
            <div className="rounded-lg border border-[#e4ebf5] p-3">
              <p className="text-[12.5px] font-semibold text-[#536780]">Listeners (1)</p>
              <p className="mt-1 text-[13px] font-semibold">
                {lb.listenerProtocol}:{lb.listenerPort}
              </p>
            </div>
            <div className="rounded-lg border border-[#e4ebf5] p-3">
              <p className="text-[12.5px] font-semibold text-[#536780]">Rules (1)</p>
              <p className="mt-1 text-[13px]">Default</p>
            </div>
            <div className="rounded-lg border border-[#e4ebf5] p-3">
              <p className="text-[12.5px] font-semibold text-[#536780]">Target groups (1)</p>
              <p className="mt-1 text-[13px]">{tgLink}</p>
              <p className="text-[12px] text-[#536780]">
                {healthy} healthy · {unhealthy} unhealthy
              </p>
            </div>
            <div className="rounded-lg border border-[#e4ebf5] p-3">
              <p className="text-[12.5px] font-semibold text-[#536780]">Targets ({targets.length})</p>
              <ul className="mt-1 space-y-1">
                {targets.length === 0 && <li className="text-[12.5px] text-[#536780]">No registered targets</li>}
                {targets.map((target) => (
                  <li key={target.id} className="text-[12px]">
                    <span className="font-mono">{target.id}</span>
                    <span className="block">
                      <StatusIndicator tone={HEALTH_TONES[target.health]}>
                        {target.az} · {target.health}
                      </StatusIndicator>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}
      {tab === "monitoring" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <MetricChart
            title="Healthy Hosts (Count)"
            points={Array.from({ length: 12 }, () => healthy)}
            labels={["-1h", "-30m", "now"]}
            max={Math.max(4, targets.length)}
            unit=""
            summary={`Current value: ${healthy}`}
          />
          <MetricChart
            title="Unhealthy Hosts (Count)"
            points={Array.from({ length: 12 }, () => unhealthy)}
            labels={["-1h", "-30m", "now"]}
            max={Math.max(4, targets.length)}
            unit=""
            summary={`Current value: ${unhealthy}`}
          />
        </div>
      )}
    </div>
  );
}

/** The simulated browser that opens the load balancer's DNS name. */
function SiteDialog({ sim, lb, response, onClose }: { sim: AsgState; lb: string; response: SiteResponse; onClose: () => void }) {
  const dns = findLoadBalancer(sim, lb)?.dnsName ?? lb;
  return (
    <Modal title="Open DNS name" onClose={onClose} wide>
      <div className="overflow-hidden rounded-xl border border-[#d7e2f2]">
        <div className="border-b border-[#d7e2f2] bg-[#f5f7fb] px-3 py-2">
          <span className="block truncate rounded-md bg-white px-2 py-1 font-mono text-[11.5px] text-[#536780] ring-1 ring-[#d7e2f2]">
            http://{dns}/
          </span>
        </div>
        {response.status === 200 ? (
          <div className="space-y-3 bg-white p-6">
            <p className="text-[13px] font-semibold text-[#007048]">200 OK</p>
            <p className="font-[family-name:var(--font-inter)] text-[22px] font-bold">Web app is running</p>
            <p className="text-[13px] text-[#334a68]">
              Served by <span className="font-mono">{response.instance}</span> in {response.az}.
            </p>
            <p className="border-t border-[#d7e2f2] pt-3 text-[12.5px] leading-5 text-[#536780]">
              The load balancer only sends requests to healthy targets. Open the DNS name again to see another target answer.
            </p>
          </div>
        ) : (
          <div className="space-y-3 bg-white p-6">
            <p className="font-[family-name:var(--font-inter)] text-[22px] font-bold">503 Service Temporarily Unavailable</p>
            <p className="text-[13px] text-[#334a68]">{response.reason}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Target groups                                                          */
/* ---------------------------------------------------------------------- */

function TargetGroupsView({ sim, go }: { sim: AsgState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), { label: "Target groups" }]} />
      <DataTable
        label="Target groups"
        title="Target groups"
        rows={sim.targetGroups}
        rowKey={(tg) => tg.name}
        filterPlaceholder="Filter target groups"
        minWidth={900}
        actions={
          <>
            <RefreshButton />
            <Button variant="primary" onClick={() => go({ name: "create-tg" })}>
              Create target group
            </Button>
          </>
        }
        emptyTitle="No target groups"
        emptyBody="You don't have any target groups in this Region."
        columns={[
          {
            header: "Name",
            text: (tg) => tg.name,
            cell: (tg) => <RowLink onClick={() => go({ name: "target-group", tg: tg.name, tab: "targets" })}>{tg.name}</RowLink>,
          },
          { header: "ARN", cell: (tg) => <span className="font-mono text-[12px]">{tg.arn.split(":").slice(-1)[0]}</span> },
          { header: "Port", cell: (tg) => tg.port },
          { header: "Protocol", cell: (tg) => tg.protocol },
          { header: "Target type", cell: () => "Instance" },
          { header: "Load balancer", text: (tg) => tg.loadBalancer ?? "", cell: (tg) => tg.loadBalancer ?? "None associated" },
          { header: "VPC ID", cell: () => DEFAULT_VPC.id },
        ]}
      />
    </div>
  );
}

function CreateTargetGroupView({
  sim,
  go,
  onCreate,
}: {
  sim: AsgState;
  go: Go;
  onCreate: (input: { name: string; healthCheckPath: string }) => string | null;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [path, setPath] = useState("/");
  const [error, setError] = useState<string | null>(null);
  return (
    <AwsWizard
      title="Create target group"
      steps={["Specify group details", "Register targets"]}
      step={step}
      onStep={setStep}
      onCancel={() => go({ name: "target-groups" })}
      onSubmit={() => setError(onCreate({ name, healthCheckPath: path }))}
      submitLabel="Create target group"
      validate={() => {
        const result = createTargetGroup(sim, { name, healthCheckPath: path }, "");
        return result.ok ? null : result.error;
      }}
      error={error}
      breadcrumbs={[ec2Crumb(go), tgsCrumb(go), { label: "Create target group" }]}
    >
      {step === 0 ? (
        <>
          <Section title="Basic configuration" description="Settings in this section can't be changed after the target group is created.">
            <RadioCards
              legend="Choose a target type"
              name="tg-type"
              value="instance"
              onChange={() => undefined}
              options={[
                { value: "instance", label: "Instances", description: "Supports load balancing to instances within a specific VPC. Facilitates the use of Amazon EC2 Auto Scaling." },
                { value: "ip", label: "IP addresses", disabled: true },
                { value: "lambda", label: "Lambda function", disabled: true },
                { value: "alb", label: "Application Load Balancer", disabled: true },
              ]}
            />
            <Field id="tg-name" label="Target group name" description="A maximum of 32 alphanumeric characters including hyphens are allowed, but the name must not begin or end with a hyphen.">
              <TextInput id="tg-name" value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <KeyValue label="Protocol : Port">HTTP : 80</KeyValue>
            <KeyValue label="IP address type">IPv4</KeyValue>
            <KeyValue label="VPC">{`${DEFAULT_VPC.id} (${DEFAULT_VPC.cidr})`}</KeyValue>
            <KeyValue label="Protocol version">HTTP1</KeyValue>
          </Section>
          <Section title="Health checks" description="The associated load balancer periodically sends requests to the registered targets to test their status.">
            <KeyValue label="Health check protocol">HTTP</KeyValue>
            <Field id="tg-path" label="Health check path" description="Use the default path of &quot;/&quot; to perform health checks on the root, or specify a custom path.">
              <TextInput id="tg-path" value={path} onChange={(event) => setPath(event.target.value)} />
            </Field>
          </Section>
        </>
      ) : (
        <Section title="Available instances (0)">
          <p className="text-[13px] leading-5 text-[#4b607a]">
            You don&apos;t need to register instances here. When you attach an Auto Scaling group to this target group, Auto Scaling
            registers the group&apos;s instances for you and replaces them as they change.
          </p>
        </Section>
      )}
    </AwsWizard>
  );
}

function TargetGroupView({ sim, tg, tab, go, onTab }: { sim: AsgState; tg: TargetGroup; tab: TgTab; go: Go; onTab: (tab: TgTab) => void }) {
  const targets = targetsFor(sim, tg.name);
  const count = (health: Target["health"]) => targets.filter((target) => target.health === health).length;
  return (
    <div>
      <Breadcrumbs items={[ec2Crumb(go), tgsCrumb(go), { label: tg.name }]} />
      <PageHeading title={tg.name} actions={<Dropdown label="Actions" entries={[{ label: "Edit health check settings" }, { label: "Delete" }]} />} />
      <DetailsCard
        title="Details"
        columns={4}
        items={[
          { label: "Target type", value: "Instance" },
          { label: "Protocol : Port", value: `${tg.protocol}: ${tg.port}` },
          { label: "Protocol version", value: "HTTP1" },
          { label: "VPC", value: DEFAULT_VPC.id },
          { label: "IP address type", value: "IPv4" },
          {
            label: "Load balancer",
            value: tg.loadBalancer ? (
              <RowLink onClick={() => go({ name: "load-balancer", lb: tg.loadBalancer!, tab: "listeners" })}>{tg.loadBalancer}</RowLink>
            ) : (
              "None associated"
            ),
          },
          { label: "Total targets", value: targets.length },
          { label: "Healthy", value: count("healthy") },
          { label: "Unhealthy", value: count("unhealthy") },
          { label: "Unused", value: count("unused") },
          { label: "Draining", value: count("draining") },
          { label: "ARN", value: <span className="break-all font-mono text-[12px]">{tg.arn}</span> },
        ]}
      />
      <Tabs
        label="Target group details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "targets", label: "Targets" },
          { id: "monitoring", label: "Monitoring", disabled: true },
          { id: "health", label: "Health checks" },
          { id: "attributes", label: "Attributes", disabled: true },
          { id: "tags", label: "Tags", disabled: true },
        ]}
      />
      {tab === "targets" && (
        <DataTable
          label="Registered targets"
          title="Registered targets"
          description="Auto Scaling registers and deregisters the group's instances."
          rows={targets}
          rowKey={(target) => target.id}
          filterPlaceholder="Filter targets"
          minWidth={820}
          actions={
            <>
              <RefreshButton />
              <Button disabled title="Auto Scaling registers instances for you">
                Register targets
              </Button>
            </>
          }
          emptyTitle="No registered targets"
          emptyBody="Attach an Auto Scaling group to this target group to register its instances."
          columns={[
            { header: "Instance ID", text: (target) => target.id, cell: (target) => <span className="font-mono text-[12.5px]">{target.id}</span> },
            { header: "Port", cell: (target) => target.port },
            { header: "Zone", text: (target) => target.az, cell: (target) => `${target.az} (${zoneId(target.az)})` },
            {
              header: "Health status",
              text: (target) => target.health,
              cell: (target) => <StatusIndicator tone={HEALTH_TONES[target.health]}>{target.health[0].toUpperCase() + target.health.slice(1)}</StatusIndicator>,
            },
            {
              header: "Health status details",
              cell: (target) => <span className="whitespace-normal">{target.details || "-"}</span>,
              className: "min-w-[220px]",
            },
          ]}
        />
      )}
      {tab === "health" && (
        <DetailsCard
          title="Health check settings"
          items={[
            { label: "Protocol", value: "HTTP" },
            { label: "Path", value: tg.healthCheckPath },
            { label: "Port", value: "Traffic port" },
            { label: "Healthy threshold", value: "5 consecutive health check successes" },
            { label: "Unhealthy threshold", value: "2 consecutive health check failures" },
            { label: "Timeout", value: "5 seconds" },
            { label: "Interval", value: "30 seconds" },
            { label: "Success codes", value: "200" },
          ]}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* CloudWatch alarms                                                      */
/* ---------------------------------------------------------------------- */

interface AlarmRow {
  name: string;
  state: AlarmState;
  updated: string;
  conditions: string;
  actions: string;
  managed: boolean;
}

function lastStateUpdate(sim: AsgState, alarm: Alarm): string {
  const times = sim.experiments
    .flatMap((experiment) => [experiment.startedAt, experiment.endedAt ?? ""])
    .filter((time) => time && time >= alarm.createdAt);
  return [alarm.createdAt, ...times].sort().slice(-1)[0];
}

function AlarmsView({ sim, go, onDelete }: { sim: AsgState; go: Go; onDelete: (name: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const rows: AlarmRow[] = [
    ...sim.alarms.map((alarm) => ({
      name: alarm.name,
      state: alarmState(sim, alarm),
      updated: formatTime(lastStateUpdate(sim, alarm)),
      conditions: alarmCondition(alarm),
      actions: alarm.notifications.length ? "Actions enabled" : "No actions",
      managed: false,
    })),
    ...targetTrackingAlarms(sim).map((alarm) => ({
      name: alarm.name,
      state: alarm.state,
      updated: "-",
      conditions: alarm.condition,
      actions: "Actions enabled",
      managed: true,
    })),
  ];
  const chosen = rows.find((row) => selected.includes(row.name) && !row.managed);
  const inAlarm = rows.filter((row) => row.state === "ALARM" && !row.managed).length;
  return (
    <div>
      <Breadcrumbs items={[cwCrumb(go), { label: "Alarms" }]} />
      {inAlarm > 0 && (
        <div className="mb-4">
          <Alert kind="error" title={`${plural(inAlarm, "alarm")} in alarm`}>
            Check the target group&apos;s registered targets to see which instances are failing health checks.
          </Alert>
        </div>
      )}
      <DataTable
        label="Alarms"
        title="Alarms"
        rows={rows}
        rowKey={(row) => row.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Search"
        minWidth={980}
        actions={
          <>
            <RefreshButton />
            <Dropdown
              label="Actions"
              disabled={!chosen}
              entries={[
                { label: "Delete", onSelect: chosen ? () => onDelete(chosen.name) : undefined },
                { label: "Edit" },
              ]}
            />
            <Button variant="primary" onClick={() => go({ name: "create-alarm" })}>
              Create alarm
            </Button>
          </>
        }
        emptyTitle="No alarms"
        emptyBody="You don't have any alarms in this Region."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium">{row.name}</span> },
          {
            header: "State",
            text: (row) => ALARM_STATE_LABELS[row.state],
            cell: (row) => <StatusIndicator tone={ALARM_TONES[row.state]}>{ALARM_STATE_LABELS[row.state]}</StatusIndicator>,
          },
          { header: "Last state update (UTC)", cell: (row) => row.updated },
          { header: "Conditions", text: (row) => row.conditions, cell: (row) => row.conditions },
          { header: "Actions", cell: (row) => row.actions },
        ]}
      />
      {targetTrackingAlarms(sim).length > 0 && (
        <p className="mt-2 text-[12.5px] text-[#536780]">
          Alarms named TargetTracking- are created and managed by your target tracking scaling policies. Don&apos;t edit or delete them.
        </p>
      )}
    </div>
  );
}

interface NoteForm {
  key: number;
  state: AlarmState;
  mode: "existing" | "new" | "arn";
  topic: string;
  newName: string;
  emails: string;
  error: string | null;
}

interface MetricChoice {
  key: string;
  metric: ElbMetric;
  lb: string;
  tg: string;
}

const lbDimension = (sim: AsgState, lb: string) => findLoadBalancer(sim, lb)?.arn.split("loadbalancer/")[1] ?? lb;
const tgDimension = (sim: AsgState, tg: string) => findTargetGroup(sim, tg)?.arn.split(":").slice(-1)[0] ?? tg;

const PERIODS = [
  { value: "60", label: "1 minute" },
  { value: "300", label: "5 minutes" },
  { value: "900", label: "15 minutes" },
  { value: "3600", label: "1 hour" },
];

function CreateAlarmView({
  sim,
  go,
  onCreateTopic,
  onCreate,
}: {
  sim: AsgState;
  go: Go;
  onCreateTopic: (input: { name: string; emails: string }) => string | null;
  onCreate: (input: CreateAlarmInput) => string | null;
}) {
  const [step, setStep] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const [metric, setMetric] = useState<MetricChoice | null>(null);
  const [statistic, setStatistic] = useState<Statistic>("Average");
  const [period, setPeriod] = useState(300);
  const [comparison, setComparison] = useState<Comparison>("GreaterThanThreshold");
  const [threshold, setThreshold] = useState("");
  const [notes, setNotes] = useState<NoteForm[]>(() => [
    {
      key: 0,
      state: "ALARM",
      mode: sim.topics.length ? "existing" : "new",
      topic: sim.topics[0]?.name ?? "",
      newName: "Default_CloudWatch_Alarms_Topic",
      emails: "",
      error: null,
    },
  ]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const input: CreateAlarmInput = {
    metric: metric?.metric ?? null,
    loadBalancer: metric?.lb ?? "",
    targetGroup: metric?.tg ?? "",
    statistic,
    period,
    comparison,
    threshold,
    notifications: notes.map((note) => ({ state: note.state, topic: note.mode === "existing" ? note.topic : "" })),
    name,
    description,
  };

  const patchNote = (key: number, patch: Partial<NoteForm>) =>
    setNotes((current) => current.map((note) => (note.key === key ? { ...note, ...patch } : note)));

  const metricName = metric?.metric ?? "the metric";
  const current = metric ? metricValue(sim, metric.metric, metric.tg) : null;

  return (
    <>
      <AwsWizard
        title="Create alarm"
        steps={CREATE_ALARM_STEPS}
        step={step}
        onStep={(next) => {
          setError(null);
          setStep(next);
        }}
        onCancel={() => go({ name: "alarms" })}
        onSubmit={() => setError(onCreate(input))}
        submitLabel="Create alarm"
        validate={(index) => validateAlarmStep(sim, input, index)}
        error={error}
        breadcrumbs={[cwCrumb(go), { label: "Alarms", onClick: () => go({ name: "alarms" }) }, { label: "Create alarm" }]}
      >
        {step === 0 && (
          <>
            <Section title="Metric">
              {metric ? (
                <dl className="grid gap-3 sm:grid-cols-2">
                  <KeyValue label="Namespace">AWS/ApplicationELB</KeyValue>
                  <KeyValue label="Metric name">{metric.metric}</KeyValue>
                  <KeyValue label="LoadBalancer">{lbDimension(sim, metric.lb)}</KeyValue>
                  <KeyValue label="TargetGroup">{tgDimension(sim, metric.tg)}</KeyValue>
                  <KeyValue label="Current value (simulated)">{current === null ? "No data" : current}</KeyValue>
                </dl>
              ) : (
                <p className="text-[13px] text-[#536780]">Graph preview appears after you select a metric.</p>
              )}
              <Button onClick={() => setBrowsing(true)}>{metric ? "Edit" : "Select metric"}</Button>
              {metric && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="alarm-statistic" label="Statistic">
                    <Select
                      id="alarm-statistic"
                      value={statistic}
                      onChange={(value) => setStatistic(value as Statistic)}
                      options={STATISTICS.map((item) => ({ value: item, label: item }))}
                    />
                  </Field>
                  <Field id="alarm-period" label="Period">
                    <Select id="alarm-period" value={String(period)} onChange={(value) => setPeriod(Number(value))} options={PERIODS} />
                  </Field>
                </div>
              )}
            </Section>
            {metric && (
              <Section title="Conditions">
                <RadioCards
                  legend="Threshold type"
                  name="alarm-threshold-type"
                  value="static"
                  onChange={() => undefined}
                  options={[
                    { value: "static", label: "Static", description: "Use a value as a threshold" },
                    { value: "anomaly", label: "Anomaly detection", description: "Use a band as a threshold", disabled: true },
                  ]}
                />
                <RadioCards
                  legend={`Whenever ${metricName} is...`}
                  name="alarm-comparison"
                  columns={2}
                  value={comparison}
                  onChange={setComparison}
                  options={COMPARISONS.map((item) => ({ value: item.value, label: item.label, description: `${item.symbol} threshold` }))}
                />
                <Field id="alarm-threshold" label="than..." description="Define the threshold value. Must be a number.">
                  <TextInput id="alarm-threshold" inputMode="decimal" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
                </Field>
                <KeyValue label="Datapoints to alarm">1 out of 1</KeyValue>
              </Section>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <Section title="Notification">
              {notes.length === 0 && <p className="text-[13px] text-[#536780]">No notifications.</p>}
              {notes.map((note, index) => (
                <div key={note.key} className="space-y-4 rounded-lg border border-[#e4ebf5] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold">Notification {index + 1}</p>
                    <Button aria-label={`Remove notification ${index + 1}`} onClick={() => setNotes(notes.filter((item) => item.key !== note.key))}>
                      Remove
                    </Button>
                  </div>
                  <RadioCards
                    legend="Alarm state trigger"
                    name={`alarm-trigger-${note.key}`}
                    columns={3}
                    value={note.state}
                    onChange={(state) => patchNote(note.key, { state })}
                    options={[
                      { value: "ALARM", label: "In alarm", description: "The metric or expression is outside of the defined threshold." },
                      { value: "OK", label: "OK", description: "The metric or expression is within the defined threshold." },
                      { value: "INSUFFICIENT_DATA", label: "Insufficient data", description: "The alarm has just started or not enough data is available." },
                    ]}
                  />
                  <RadioCards
                    legend="Send a notification to the following SNS topic"
                    name={`alarm-topic-mode-${note.key}`}
                    columns={3}
                    value={note.mode}
                    onChange={(mode) => patchNote(note.key, { mode, error: null })}
                    options={[
                      { value: "existing", label: "Select an existing SNS topic" },
                      { value: "new", label: "Create new topic" },
                      { value: "arn", label: "Use topic ARN to notify other accounts", disabled: true },
                    ]}
                  />
                  {note.mode === "existing" ? (
                    <Field id={`alarm-topic-${note.key}`} label="Send a notification to...">
                      <Select
                        id={`alarm-topic-${note.key}`}
                        value={note.topic}
                        onChange={(topic) => patchNote(note.key, { topic })}
                        options={[
                          { value: "", label: sim.topics.length ? "Select an SNS topic" : "No topics available" },
                          ...sim.topics.map((topic) => ({ value: topic.name, label: `${topic.name} (${topic.emails.join(", ")})` })),
                        ]}
                      />
                    </Field>
                  ) : (
                    <>
                      <Field
                        id={`alarm-new-topic-${note.key}`}
                        label="Create a new topic..."
                        description="The topic name must be unique. Topic names can include letters, numbers, hyphens and underscores."
                      >
                        <TextInput
                          id={`alarm-new-topic-${note.key}`}
                          value={note.newName}
                          onChange={(event) => patchNote(note.key, { newName: event.target.value })}
                        />
                      </Field>
                      <Field
                        id={`alarm-emails-${note.key}`}
                        label="Email endpoints that will receive the notification..."
                        description="Add a comma-separated list of email addresses. Each address will be added as a subscription to the topic above."
                      >
                        <TextInput
                          id={`alarm-emails-${note.key}`}
                          type="email"
                          placeholder="user1@example.com, user2@example.com"
                          value={note.emails}
                          onChange={(event) => patchNote(note.key, { emails: event.target.value })}
                        />
                      </Field>
                      {note.error && <Alert kind="error">{note.error}</Alert>}
                      <Button
                        onClick={() => {
                          const problem = onCreateTopic({ name: note.newName, emails: note.emails });
                          patchNote(note.key, problem ? { error: problem } : { mode: "existing", topic: note.newName.trim(), error: null });
                        }}
                      >
                        Create topic
                      </Button>
                    </>
                  )}
                </div>
              ))}
              <Button
                onClick={() =>
                  setNotes([
                    ...notes,
                    {
                      key: Math.max(0, ...notes.map((note) => note.key)) + 1,
                      state: "ALARM",
                      mode: "existing",
                      topic: "",
                      newName: "Default_CloudWatch_Alarms_Topic",
                      emails: "",
                      error: null,
                    },
                  ])
                }
              >
                <PlusIcon width={14} height={14} />
                Add notification
              </Button>
            </Section>
            <Section title="Other actions">
              <div className="flex flex-wrap gap-2">
                <Button disabled title="Not part of this lab">Add Lambda action</Button>
                <Button disabled title="Not part of this lab">Add Auto Scaling action</Button>
                <Button disabled title="Not part of this lab">Add EC2 action</Button>
                <Button disabled title="Not part of this lab">Add Systems Manager action</Button>
              </div>
            </Section>
          </>
        )}

        {step === 2 && (
          <Section title="Name and description">
            <Field id="alarm-name" label="Alarm name">
              <TextInput id="alarm-name" value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field id="alarm-description" label="Alarm description - optional" description="Up to 1024 characters.">
              <textarea
                id="alarm-description"
                rows={3}
                className={textareaClass}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
          </Section>
        )}

        {step === 3 && metric && (
          <>
            <DetailsCard
              title="Step 1: Specify metric and conditions"
              items={[
                { label: "Metric", value: `${metric.metric} (${metric.tg})` },
                { label: "Statistic", value: statistic },
                { label: "Period", value: PERIODS.find((item) => Number(item.value) === period)?.label ?? `${period} seconds` },
                { label: "Conditions", value: `${metric.metric} ${comparisonSymbol(comparison)} ${threshold} for 1 datapoints` },
              ]}
            />
            <DetailsCard
              title="Step 2: Configure actions"
              items={[
                {
                  label: "Notifications",
                  value: notes.length
                    ? notes.map((note) => `When ${ALARM_STATE_LABELS[note.state]}, send to ${note.topic}`).join("; ")
                    : "No actions",
                },
              ]}
            />
            <DetailsCard
              title="Step 3: Add name and description"
              items={[
                { label: "Name", value: name.trim() },
                { label: "Description", value: description.trim() || "-" },
              ]}
            />
          </>
        )}
      </AwsWizard>
      {browsing && (
        <MetricBrowser
          sim={sim}
          initial={metric}
          onClose={() => setBrowsing(false)}
          onSelect={(choice) => {
            setMetric(choice);
            setBrowsing(false);
          }}
        />
      )}
    </>
  );
}

function MetricBrowser({
  sim,
  initial,
  onClose,
  onSelect,
}: {
  sim: AsgState;
  initial: MetricChoice | null;
  onClose: () => void;
  onSelect: (choice: MetricChoice) => void;
}) {
  const [level, setLevel] = useState<"all" | "elb" | "per-tg">(initial ? "per-tg" : "all");
  const [selected, setSelected] = useState<string[]>(initial ? [initial.key] : []);
  const rows: MetricChoice[] = sim.loadBalancers
    .filter((lb) => lb.type === "application")
    .flatMap((lb) => ELB_METRICS.map((metric) => ({ key: `${metric} for ${lb.targetGroup}`, metric, lb: lb.name, tg: lb.targetGroup })));
  const choice = rows.find((row) => selected.includes(row.key));
  const tile = (label: string, count: number | null, onClick?: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={onClick ? undefined : "Not part of this lab"}
      className="rounded-lg border border-[#d7e2f2] px-3 py-2.5 text-left text-[13px] font-semibold text-[#2453d4] hover:border-[#2453d4] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:border-[#d7e2f2]"
    >
      {label}
      {count !== null && <span className="block text-[12px] font-normal text-[#536780]">{count}</span>}
    </button>
  );

  return (
    <Modal
      title="Select metric"
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!choice} onClick={() => choice && onSelect(choice)}>
            Select metric
          </Button>
        </>
      }
    >
      <Breadcrumbs
        items={[
          { label: "All", onClick: level === "all" ? undefined : () => setLevel("all") },
          ...(level !== "all" ? [{ label: "ApplicationELB", onClick: level === "elb" ? undefined : () => setLevel("elb") }] : []),
          ...(level === "per-tg" ? [{ label: "Per AppELB, per TG Metrics" }] : []),
        ]}
      />
      {level === "all" && (
        <>
          <p className="mb-2 text-[13px] font-semibold">AWS namespaces</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {tile("ApplicationELB", rows.length, () => setLevel("elb"))}
            {tile("AutoScaling", null)}
            {tile("EC2", null)}
            {tile("Logs", null)}
            {tile("SNS", null)}
            {tile("Usage", null)}
          </div>
        </>
      )}
      {level === "elb" && (
        <div className="grid gap-2 sm:grid-cols-2">
          {tile("Per AppELB Metrics", null)}
          {tile("Per AppELB, per AZ Metrics", null)}
          {tile("Per AppELB, per TG Metrics", rows.length, () => setLevel("per-tg"))}
          {tile("Per AppELB, per AZ, per TG Metrics", null)}
        </div>
      )}
      {level === "per-tg" && (
        <DataTable
          label="Metrics"
          rows={rows}
          rowKey={(row) => row.key}
          selectable
          selected={selected}
          onSelect={setSelected}
          filterPlaceholder="Search for any metric, dimension, resource id or account id"
          minWidth={620}
          emptyTitle="No metrics"
          emptyBody="Create an Application Load Balancer first. Its metrics appear here."
          columns={[
            { header: "LoadBalancer", cell: (row) => <span className="font-mono text-[12px]">{lbDimension(sim, row.lb)}</span> },
            { header: "TargetGroup", cell: (row) => <span className="font-mono text-[12px]">{tgDimension(sim, row.tg)}</span> },
            { header: "Metric name", text: (row) => row.metric, cell: (row) => row.metric },
          ]}
        />
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Resilience testing (simulated, modeled on AWS Fault Injection Service) */
/* ---------------------------------------------------------------------- */

function ResilienceView({ sim, onStart, onStop }: { sim: AsgState; onStart: (az: string) => void; onStop: () => void }) {
  const [az, setAz] = useState(AZS[0]);
  const running = runningExperiment(sim);
  const inZone = (zone: string) => sim.groups.flatMap(activeInstances).filter((instance) => instance.az === zone).length;
  return (
    <div>
      <PageHeading
        title="Resilience testing (simulated)"
        description="Modeled on AWS Fault Injection Service. Experiments here only change this simulator, never a real account."
      />
      {running && (
        <div className="mb-4">
          <Alert
            kind="warning"
            title={`Experiment ${running.id} is running`}
            action={
              <Button onClick={onStop}>
                <StopIcon width={14} height={14} />
                Stop experiment
              </Button>
            }
          >
            {running.az} has no power. {plural(running.affected, "instance")} stopped. Open your load balancer&apos;s DNS name to see what
            visitors get.
          </Alert>
        </div>
      )}
      <Card
        title="Start experiment: Availability Zone power interruption"
        description="Scenario: stops the instances in one Availability Zone and blocks new launches there, like a power loss in that zone."
        className="mb-4"
      >
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <Field id="fis-zone" label="Availability Zone" description="The zone to interrupt.">
            <Select
              id="fis-zone"
              value={az}
              onChange={setAz}
              options={AZS.map((zone) => ({ value: zone, label: `${zone} (${plural(inZone(zone), "running instance")})` }))}
            />
          </Field>
          <dl className="grid gap-3 sm:grid-cols-3">
            <KeyValue label="Action">aws:ec2:stop-instances</KeyValue>
            <KeyValue label="Targets">All Auto Scaling group instances in {az}</KeyValue>
            <KeyValue label="Duration">Until you stop the experiment</KeyValue>
          </dl>
          <Button variant="primary" disabled={Boolean(running)} title={running ? "An experiment is already running" : undefined} onClick={() => onStart(az)}>
            <PlayIcon width={14} height={14} />
            Start experiment
          </Button>
        </div>
      </Card>
      <DataTable
        label="Experiments"
        title="Experiments"
        rows={sim.experiments}
        rowKey={(experiment) => experiment.id}
        minWidth={760}
        emptyTitle="No experiments"
        emptyBody="Experiments you start appear here."
        columns={[
          { header: "Experiment ID", cell: (experiment) => <span className="font-mono text-[12.5px]">{experiment.id}</span> },
          {
            header: "State",
            cell: (experiment) => (
              <StatusIndicator tone={experiment.state === "running" ? "pending" : "stopped"}>
                {experiment.state === "running" ? "Running" : "Stopped"}
              </StatusIndicator>
            ),
          },
          { header: "Target", cell: (experiment) => `Availability Zone ${experiment.az}` },
          { header: "Instances stopped", cell: (experiment) => experiment.affected },
          { header: "Start time", cell: (experiment) => formatTime(experiment.startedAt) },
          { header: "End time", cell: (experiment) => (experiment.endedAt ? formatTime(experiment.endedAt) : "-") },
        ]}
      />
    </div>
  );
}
