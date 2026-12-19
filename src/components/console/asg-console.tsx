"use client";

import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import Wizard from "@cloudscape-design/components/wizard";
import { useMemo, useState, type ReactNode } from "react";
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
import { AwsConsoleFrame } from "./aws/aws-frame";
import { ConfirmModal, Crumbs, Details, MetricGraph, NOT_IN_LAB, Status } from "./aws/aws-ui";
import type { NavGroup } from "./console-shell";
import { formatHourly, nowIso, useConsole, useLabState, type StatusTone } from "./kit";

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

type Crumb = { label: string; onClick?: () => void };

const formatTime = (iso: string) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC` : "-");
const num = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
const zoneId = (az: string) => `use1-az${AZS.indexOf(az) + 1}`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const ec2Crumb = (go: Go): Crumb => ({ label: "EC2", onClick: () => go({ name: "dashboard" }) });
const groupsCrumb = (go: Go): Crumb => ({ label: "Auto Scaling groups", onClick: () => go({ name: "groups" }) });
const lbsCrumb = (go: Go): Crumb => ({ label: "Load balancers", onClick: () => go({ name: "load-balancers" }) });
const tgsCrumb = (go: Go): Crumb => ({ label: "Target groups", onClick: () => go({ name: "target-groups" }) });
const cwCrumb = (go: Go): Crumb => ({ label: "CloudWatch", onClick: () => go({ name: "alarms" }) });

const HEALTH_TONES: Record<Target["health"], StatusTone> = {
  healthy: "ok",
  unhealthy: "error",
  draining: "pending",
  unused: "stopped",
};

const ALARM_TONES: Record<AlarmState, StatusTone> = { OK: "ok", ALARM: "error", INSUFFICIENT_DATA: "neutral" };

export function AutoScalingConsole() {
  const [sim, setSim] = useLabState<AsgState>(createInitialAsgState);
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
        <NotFound go={go}>The Auto Scaling group {view.group} doesn&apos;t exist.</NotFound>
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
        <NotFound go={go}>The Auto Scaling group {view.group} doesn&apos;t exist.</NotFound>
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
        <NotFound go={go}>Load balancer &apos;{view.lb}&apos; not found.</NotFound>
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
        <NotFound go={go}>Target group &apos;{view.tg}&apos; not found.</NotFound>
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
    <AwsConsoleFrame
      labId="high-availability"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="EC2"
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
        <ConfirmModal
          title={`Delete Auto Scaling group ${dialog.group}?`}
          description="Deleting the group also terminates its instances. Load balancers and target groups stay; delete those separately."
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
        <ConfirmModal
          title="Start experiment"
          description={
            <>
              You are about to start a simulated power interruption in {dialog.az}. Instances in that zone stop, and the zone
              won&apos;t accept new launches until you stop the experiment.
            </>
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
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared building blocks                                                 */
/* ---------------------------------------------------------------------- */

function NotFound({ go, children }: { go: Go; children: ReactNode }) {
  return (
    <Alert type="error" action={<Button onClick={() => go({ name: "dashboard" })}>Go to EC2 Dashboard</Button>}>
      {children}
    </Alert>
  );
}

/** A page: breadcrumbs, an h1 header, then the content. */
function Page({
  crumbs,
  title,
  description,
  actions,
  children,
}: {
  crumbs?: Crumb[];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ContentLayout
      breadcrumbs={crumbs ? <Crumbs items={crumbs} /> : undefined}
      header={
        <Header variant="h1" description={description} actions={actions}>
          {title}
        </Header>
      }
    >
      {children}
    </ContentLayout>
  );
}

/** A titled container, like the console's panels inside a page or wizard step. */
function Section({
  title,
  description,
  counter,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  counter?: number;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Container
      header={
        <Header variant="h2" description={description} actions={actions} counter={counter === undefined ? undefined : `(${counter})`}>
          {title}
        </Header>
      }
    >
      <SpaceBetween size="l">{children}</SpaceBetween>
    </Container>
  );
}

/** A "Details" container with key/value pairs. */
function DetailsBox({
  title,
  actions,
  items,
  columns = 3,
}: {
  title: string;
  actions?: ReactNode;
  items: Array<{ label: string; value: ReactNode }>;
  columns?: 1 | 2 | 3 | 4;
}) {
  return (
    <Container
      header={
        <Header variant="h2" actions={actions}>
          {title}
        </Header>
      }
    >
      <Details columns={columns} items={items} />
    </Container>
  );
}

type MenuItem = { label: string; onSelect?: () => void };

/** An Actions menu. Items without onSelect aren't part of the lab. */
function ActionsMenu({ label = "Actions", items, disabled = false }: { label?: string; items: MenuItem[]; disabled?: boolean }) {
  return (
    <ButtonDropdown
      disabled={disabled}
      items={items.map((item, index) => ({
        id: String(index),
        text: item.label,
        disabled: !item.onSelect,
        disabledReason: item.onSelect ? undefined : NOT_IN_LAB,
      }))}
      onItemClick={({ detail }) => items[Number(detail.id)]?.onSelect?.()}
    >
      {label}
    </ButtonDropdown>
  );
}

function RefreshButton() {
  return <Button iconName="refresh" ariaLabel="Refresh" />;
}

function Empty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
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

const pagination = (
  <Pagination
    currentPageIndex={1}
    pagesCount={1}
    ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }}
  />
);

interface Column<Row> {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  rowHeader?: boolean;
}

/**
 * A resource table: header with count and actions, a filter box, optional
 * single selection and an empty state. `filterText` gives the text the filter matches.
 */
function ResourceTable<Row>({
  label,
  title,
  description,
  rows,
  rowKey,
  columns,
  actions,
  filterPlaceholder,
  filterText,
  selected,
  onSelect,
  emptyTitle = "No resources",
  emptyBody,
  emptyAction,
}: {
  label: string;
  title?: string;
  description?: ReactNode;
  rows: Row[];
  rowKey: (row: Row) => string;
  columns: Column<Row>[];
  actions?: ReactNode;
  filterPlaceholder?: string;
  filterText?: (row: Row) => string;
  selected?: string[];
  onSelect?: (keys: string[]) => void;
  emptyTitle?: string;
  emptyBody?: ReactNode;
  emptyAction?: ReactNode;
}) {
  const [filter, setFilter] = useState("");
  const term = filter.trim().toLowerCase();
  const visible = term ? rows.filter((row) => (filterText?.(row) ?? "").toLowerCase().includes(term)) : rows;
  const chosen = selected ?? [];
  return (
    <Table
      variant="container"
      items={visible}
      trackBy={rowKey}
      selectionType={onSelect ? "single" : undefined}
      selectedItems={onSelect ? rows.filter((row) => chosen.includes(rowKey(row))) : undefined}
      onSelectionChange={({ detail }) => onSelect?.(detail.selectedItems.map(rowKey))}
      ariaLabels={{
        tableLabel: label,
        selectionGroupLabel: `${label} selection`,
        itemSelectionLabel: (_, row) => `Select ${rowKey(row)}`,
        allItemsSelectionLabel: () => "Select all",
      }}
      header={
        title ? (
          <Header variant="h2" counter={`(${rows.length})`} description={description} actions={actions}>
            {title}
          </Header>
        ) : undefined
      }
      filter={
        filterPlaceholder ? (
          <TextFilter
            filteringText={filter}
            onChange={({ detail }) => setFilter(detail.filteringText)}
            filteringPlaceholder={filterPlaceholder}
            filteringAriaLabel={filterPlaceholder}
            countText={term ? `${visible.length} match${visible.length === 1 ? "" : "es"}` : undefined}
          />
        ) : undefined
      }
      pagination={pagination}
      columnDefinitions={columns.map((column) => ({
        id: column.id,
        header: column.header,
        cell: column.cell,
        isRowHeader: column.rowHeader,
      }))}
      empty={rows.length === 0 ? <Empty title={emptyTitle} body={emptyBody} action={emptyAction} /> : <Empty title="No matches" />}
    />
  );
}

/** A select from plain value/label options. An unknown value shows the placeholder. */
function Choice({
  value,
  options,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      selectedOption={options.find((option) => option.value === value) ?? null}
      options={options}
      onChange={({ detail }) => onChange?.(detail.selectedOption.value ?? "")}
      placeholder={placeholder}
      disabled={disabled}
      empty="No options"
    />
  );
}

type TileItem<T extends string> = { value: T; label: string; description?: string; disabled?: boolean };

/** Radio cards with descriptions. */
function TileField<T extends string>({
  label,
  value,
  onChange,
  items,
  columns,
}: {
  label: string;
  value: T;
  onChange?: (value: T) => void;
  items: TileItem<T>[];
  columns?: number;
}) {
  return (
    <FormField label={label} stretch>
      <Tiles value={value} columns={columns} onChange={({ detail }) => onChange?.(detail.value as T)} items={items} />
    </FormField>
  );
}

/** Plain radio buttons. */
function RadioField<T extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: T;
  onChange?: (value: T) => void;
  items: TileItem<T>[];
}) {
  return (
    <FormField label={label}>
      <RadioGroup value={value} onChange={({ detail }) => onChange?.(detail.value as T)} items={items} />
    </FormField>
  );
}

function TextField({
  label,
  description,
  value,
  onChange,
  numeric,
  type,
  placeholder,
}: {
  label: string;
  description?: ReactNode;
  value: string;
  onChange: (value: string) => void;
  numeric?: "numeric" | "decimal";
  type?: "email";
  placeholder?: string;
}) {
  return (
    <FormField label={label} description={description}>
      <Input
        value={value}
        type={type}
        inputMode={numeric}
        placeholder={placeholder}
        autoComplete={false}
        onChange={({ detail }) => onChange(detail.value)}
      />
    </FormField>
  );
}

function ZoneCheckboxes({ selected, onChange }: { selected: string[]; onChange: (azs: string[]) => void }) {
  return (
    <SpaceBetween size="xs">
      <Box variant="awsui-key-label">Availability Zones and subnets</Box>
      <Box variant="small" color="text-body-secondary">
        Define which Availability Zones and subnets your Auto Scaling group can use in the chosen VPC.
      </Box>
      {SUBNETS.map((subnet) => (
        <Checkbox
          key={subnet.id}
          description={`${subnet.cidr} Default`}
          checked={selected.includes(subnet.az)}
          onChange={({ detail }) => onChange(detail.checked ? [...selected, subnet.az] : selected.filter((az) => az !== subnet.az))}
        >
          {`${subnet.az} | ${subnet.id}`}
        </Checkbox>
      ))}
    </SpaceBetween>
  );
}

/**
 * The console's multi-step wizard. `validate` returns an error for a step, or
 * null; moving forward checks every step being passed.
 */
function LabWizard({
  steps,
  step,
  onStep,
  onCancel,
  onSubmit,
  submitLabel,
  validate,
  error,
  breadcrumbs,
  children,
}: {
  steps: string[];
  step: number;
  onStep: (step: number) => void;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
  validate?: (step: number) => string | null;
  error?: string | null;
  breadcrumbs: Crumb[];
  children: ReactNode;
}) {
  const [stepError, setStepError] = useState<string | null>(null);

  function navigate(target: number) {
    for (let index = step; index < target; index += 1) {
      const problem = validate?.(index) ?? null;
      if (problem) {
        if (index !== step) {
          onStep(index);
        }
        setStepError(problem);
        return;
      }
    }
    setStepError(null);
    onStep(target);
    window.scrollTo?.({ top: 0 });
  }

  function submit() {
    const problem = validate?.(step) ?? null;
    setStepError(problem);
    if (!problem) {
      onSubmit();
    }
  }

  return (
    <ContentLayout breadcrumbs={<Crumbs items={breadcrumbs} />}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => navigate(detail.requestedStepIndex)}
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
        steps={steps.map((title, index) => ({
          title,
          content: index === step ? <SpaceBetween size="l">{children}</SpaceBetween> : null,
          errorText: index === step ? (stepError ?? error ?? undefined) : undefined,
        }))}
      />
    </ContentLayout>
  );
}

const lbTypeLabel = (lb: LoadBalancer) => (lb.type === "application" ? "application" : "network");
const healthCheckLabel = (group: AutoScalingGroup) => (group.healthCheckType === "ELB" ? "EC2, ELB" : "EC2");
const flatLine = (value: number) => Array.from({ length: 12 }, () => value);
/** X-axis labels for `count` points spread over the last hour. */
function hourLabels(count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    if (index === count - 1) return "now";
    const minutes = Math.round((60 * (count - 1 - index)) / Math.max(count - 1, 1));
    return minutes === 60 ? "-1h" : `-${minutes}m`;
  });
}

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
    <Page title="EC2 Dashboard">
      <SpaceBetween size="l">
        <Container
          header={
            <Header variant="h2" description={`You are using the following Amazon EC2 resources in the ${REGION_LABEL} Region:`}>
              Resources
            </Header>
          }
        >
          <ColumnLayout columns={3} variant="text-grid">
            {counts.map((item) => (
              <div key={item.label}>
                <Button variant="inline-link" onClick={() => go(item.view)}>
                  {item.label}
                </Button>
                <Box variant="awsui-value-large">{item.value}</Box>
              </div>
            ))}
          </ColumnLayout>
        </Container>
        <Container header={<Header variant="h2">Service health</Header>}>
          <SpaceBetween size="l">
            <Details
              columns={2}
              items={[
                { label: "Region", value: REGION_LABEL },
                {
                  label: "Status",
                  value: outage ? (
                    <Status tone="error">One zone is impaired (simulated)</Status>
                  ) : (
                    <Status tone="ok">This service is operating normally</Status>
                  ),
                },
              ]}
            />
            <Table
              variant="borderless"
              items={AZS}
              trackBy={(az) => az}
              ariaLabels={{ tableLabel: "Zones" }}
              columnDefinitions={[
                { id: "zone", header: "Zone name", cell: (az) => az, isRowHeader: true },
                { id: "id", header: "Zone ID", cell: (az) => zoneId(az) },
                {
                  id: "status",
                  header: "Status",
                  cell: (az) =>
                    outage?.az === az ? (
                      <Status tone="error">Simulated power interruption</Status>
                    ) : (
                      <Status tone="ok">Zone is operating normally</Status>
                    ),
                },
              ]}
            />
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </Page>
  );
}

function InstancesView({ sim, go }: { sim: AsgState; go: Go }) {
  const rows = sim.groups.flatMap((group) => group.instances.map((instance) => ({ ...instance, group: group.name })));
  return (
    <Page crumbs={[ec2Crumb(go), { label: "Instances" }]} title="Instances">
      <ResourceTable
        label="Instances"
        title="Instances"
        rows={rows}
        rowKey={(row) => row.id}
        filterPlaceholder="Find Instance by attribute or tag (case-sensitive)"
        filterText={(row) => [row.id, row.az, row.group].join(" ")}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <RefreshButton />
            <Button disabled disabledReason="Instances in this lab are launched by the Auto Scaling group">
              Launch instances
            </Button>
          </SpaceBetween>
        }
        emptyTitle="No instances"
        emptyBody="You don't have any instances in this Region. Create an Auto Scaling group to launch instances."
        columns={[
          { id: "name", header: "Name", cell: () => "-" },
          { id: "id", header: "Instance ID", rowHeader: true, cell: (row) => <Box variant="code">{row.id}</Box> },
          {
            id: "state",
            header: "Instance state",
            cell: (row) => (row.impaired ? <Status tone="stopped">Stopped</Status> : <Status tone="ok">Running</Status>),
          },
          { id: "type", header: "Instance type", cell: () => LAUNCH_TEMPLATE.instanceType },
          { id: "check", header: "Status check", cell: (row) => (row.impaired ? "Instance reachability check failed" : "3/3 checks passed") },
          { id: "az", header: "Availability Zone", cell: (row) => row.az },
          { id: "group", header: "Auto Scaling group", cell: (row) => row.group },
        ]}
      />
    </Page>
  );
}

function LaunchTemplatesView({ sim, go }: { sim: AsgState; go: Go }) {
  return (
    <Page crumbs={[ec2Crumb(go), { label: "Launch templates" }]} title="Launch templates">
      <SpaceBetween size="l">
        <ResourceTable
          label="Launch templates"
          title="Launch templates"
          rows={[LAUNCH_TEMPLATE]}
          rowKey={(row) => row.id}
          filterPlaceholder="Filter launch templates"
          filterText={(row) => `${row.id} ${row.name}`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <ActionsMenu items={[{ label: "Modify template (Create new version)" }, { label: "Delete template" }]} />
              <Button variant="primary" disabled disabledReason="The lab provides this template">
                Create launch template
              </Button>
            </SpaceBetween>
          }
          columns={[
            { id: "id", header: "Launch template ID", cell: (row) => <Box variant="code">{row.id}</Box> },
            { id: "name", header: "Launch template name", rowHeader: true, cell: (row) => row.name },
            { id: "default", header: "Default version", cell: (row) => row.defaultVersion },
            { id: "latest", header: "Latest version", cell: (row) => row.latestVersion },
            { id: "created", header: "Create time", cell: (row) => formatTime(row.createdAt) },
          ]}
        />
        <DetailsBox
          title={`Launch template version details: ${LAUNCH_TEMPLATE.name}`}
          items={[
            { label: "AMI ID", value: `${LAUNCH_TEMPLATE.ami} (${LAUNCH_TEMPLATE.amiName})` },
            { label: "Instance type", value: `${LAUNCH_TEMPLATE.instanceType} · ${formatHourly(INSTANCE_PRICE)} (Simulated On-Demand price)` },
            { label: "Security groups", value: LAUNCH_TEMPLATE.securityGroup },
            { label: "Description", value: LAUNCH_TEMPLATE.description },
            { label: "Used by", value: sim.groups.map((group) => group.name).join(", ") || "-" },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}

/* ---------------------------------------------------------------------- */
/* Auto Scaling groups                                                    */
/* ---------------------------------------------------------------------- */

function GroupsView({ sim, go, onDelete }: { sim: AsgState; go: Go; onDelete: (name: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = selected.find((name) => findGroup(sim, name));
  const create = (
    <Button variant="primary" onClick={() => go({ name: "create-group" })}>
      Create Auto Scaling group
    </Button>
  );
  return (
    <Page crumbs={[ec2Crumb(go), { label: "Auto Scaling groups" }]} title="Auto Scaling groups">
      <ResourceTable
        label="Auto Scaling groups"
        title="Auto Scaling groups"
        rows={sim.groups}
        rowKey={(group) => group.name}
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Search your Auto Scaling groups"
        filterText={(group) => `${group.name} ${group.azs.join(", ")}`}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <RefreshButton />
            <ActionsMenu
              disabled={!chosen}
              items={[
                { label: "Edit", onSelect: chosen ? () => go({ name: "group", group: chosen, tab: "details" }) : undefined },
                { label: "Delete", onSelect: chosen ? () => onDelete(chosen) : undefined },
                { label: "Start instance refresh" },
              ]}
            />
            {create}
          </SpaceBetween>
        }
        emptyTitle="No Auto Scaling groups"
        emptyBody="Auto Scaling groups help you keep the right number of instances running and replace unhealthy ones."
        emptyAction={create}
        columns={[
          {
            id: "name",
            header: "Name",
            rowHeader: true,
            cell: (group) => (
              <Button variant="inline-link" onClick={() => go({ name: "group", group: group.name, tab: "details" })}>
                {group.name}
              </Button>
            ),
          },
          { id: "template", header: "Launch template/configuration", cell: (group) => `${LAUNCH_TEMPLATE.name} | Version ${group.launchTemplateVersion}` },
          { id: "instances", header: "Instances", cell: (group) => activeInstances(group).length },
          { id: "status", header: "Status", cell: (group) => (activeInstances(group).length !== group.desired ? "Updating capacity..." : "-") },
          { id: "desired", header: "Desired capacity", cell: (group) => group.desired },
          { id: "min", header: "Min", cell: (group) => group.min },
          { id: "max", header: "Max", cell: (group) => group.max },
          { id: "azs", header: "Availability Zones", cell: (group) => group.azs.join(", ") },
        ]}
      />
    </Page>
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

function Intro({ children }: { children: ReactNode }) {
  return (
    <Box variant="p" color="text-body-secondary">
      {children}
    </Box>
  );
}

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
    <Button ariaLabel={`Edit step ${index + 1}`} onClick={() => setStep(index)}>
      Edit
    </Button>
  );

  return (
    <LabWizard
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
          <Intro>
            Choose the launch template that contains the instance-level settings, such as the Amazon Machine Image (AMI), instance type,
            key pair, and security groups.
          </Intro>
          <Section title="Name">
            <TextField
              label="Auto Scaling group name"
              description="Enter a name to identify the group. Must be unique to this account in the current Region and no more than 255 characters."
              value={form.name}
              onChange={(name) => update({ name })}
            />
          </Section>
          <Section title="Launch template">
            <FormField label="Launch template" description="Choose a launch template that contains the instance-level settings.">
              <Choice value={LAUNCH_TEMPLATE.id} options={[{ value: LAUNCH_TEMPLATE.id, label: LAUNCH_TEMPLATE.name }]} />
            </FormField>
            <FormField label="Version">
              <Choice
                value={form.launchTemplateVersion}
                onChange={(value) => update({ launchTemplateVersion: value as CreateGroupInput["launchTemplateVersion"] })}
                options={[
                  { value: "Default", label: `Default (${LAUNCH_TEMPLATE.defaultVersion})` },
                  { value: "Latest", label: `Latest (${LAUNCH_TEMPLATE.latestVersion})` },
                ]}
              />
            </FormField>
            <Details
              columns={2}
              items={[
                { label: "Launch template", value: `${LAUNCH_TEMPLATE.name} (${LAUNCH_TEMPLATE.id})` },
                { label: "AMI ID", value: LAUNCH_TEMPLATE.ami },
                { label: "Instance type", value: LAUNCH_TEMPLATE.instanceType },
                { label: "Security groups", value: LAUNCH_TEMPLATE.securityGroup },
                { label: "Description", value: LAUNCH_TEMPLATE.description },
                { label: "Date created", value: formatTime(LAUNCH_TEMPLATE.createdAt) },
              ]}
            />
            <Box>
              <Button variant="link" disabled disabledReason={NOT_IN_LAB}>
                Switch to launch configuration
              </Button>
            </Box>
          </Section>
        </>
      )}

      {step === 1 && (
        <>
          <Intro>
            Choose the VPC network environment that your instances are launched into, and customize the instance types and purchase
            options.
          </Intro>
          <Section title="Instance type requirements">
            <Details
              columns={2}
              items={[
                { label: "Launch template", value: `${LAUNCH_TEMPLATE.name} | Version ${form.launchTemplateVersion}` },
                { label: "Instance type", value: LAUNCH_TEMPLATE.instanceType },
              ]}
            />
            <Box>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Override launch template
              </Button>
            </Box>
          </Section>
          <Section
            title="Network"
            description="For most applications, you can use multiple Availability Zones and let EC2 Auto Scaling balance your instances across the zones."
          >
            <FormField label="VPC" description="Choose the VPC that defines the virtual network for your Auto Scaling group.">
              <Choice value={DEFAULT_VPC.id} options={[{ value: DEFAULT_VPC.id, label: `${DEFAULT_VPC.id} (${DEFAULT_VPC.cidr}) Default` }]} />
            </FormField>
            <ZoneCheckboxes selected={form.azs} onChange={(azs) => update({ azs })} />
            <TileField
              label="Availability Zone distribution"
              value={form.distribution}
              onChange={(distribution) => update({ distribution })}
              items={[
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
          <Intro>Use a load balancer to distribute network traffic across multiple servers, and set up health checks.</Intro>
          <Section
            title="Load balancing"
            description="Use the options below to attach your Auto Scaling group to an existing load balancer, or to a new load balancer that you define."
          >
            <TileField
              label="Load balancing"
              columns={3}
              value={form.lbMode}
              onChange={chooseLbMode}
              items={[
                { value: "none", label: "No load balancer", description: "Traffic to your Auto Scaling group will not be fronted by a load balancer." },
                { value: "existing", label: "Attach to an existing load balancer", description: "Choose from your existing load balancers." },
                { value: "new", label: "Attach to a new load balancer", description: "Quickly create a basic load balancer to attach to your Auto Scaling group." },
              ]}
            />
            {form.lbMode === "existing" && (
              <>
                <RadioField
                  label="Select the load balancers to attach"
                  value="target-groups"
                  items={[
                    { value: "target-groups", label: "Choose from your load balancer target groups" },
                    { value: "classic", label: "Choose from Classic Load Balancers", disabled: true },
                  ]}
                />
                <FormField
                  label="Existing load balancer target groups"
                  description="Only instance target groups that belong to the same VPC as your Auto Scaling group are available for selection."
                >
                  <Choice
                    value={form.existingTargetGroup}
                    onChange={(value) => update({ existingTargetGroup: value })}
                    placeholder="Select target groups"
                    options={sim.targetGroups.map((tg) => ({
                      value: tg.name,
                      label: `${tg.name} | ${tg.protocol}${tg.loadBalancer ? ` | ${tg.loadBalancer}` : ""}`,
                    }))}
                  />
                </FormField>
              </>
            )}
            {form.lbMode === "new" && (
              <>
                <TileField
                  label="Load balancer type"
                  value={form.newLb.type}
                  onChange={(type) => newLb({ type })}
                  items={[
                    { value: "application", label: "Application Load Balancer", description: "HTTP, HTTPS" },
                    { value: "network", label: "Network Load Balancer", description: "TCP, UDP, TLS" },
                  ]}
                />
                <TextField
                  label="Load balancer name"
                  description="Name cannot be changed after the load balancer is created."
                  value={form.newLb.name}
                  onChange={(name) => newLb({ name })}
                />
                <RadioField
                  label="Load balancer scheme"
                  value={form.newLb.scheme}
                  onChange={(scheme) => newLb({ scheme })}
                  items={[
                    { value: "internal", label: "Internal" },
                    { value: "internet-facing", label: "Internet-facing" },
                  ]}
                />
                <SpaceBetween size="xxs">
                  <Box variant="awsui-key-label">Network mapping</Box>
                  <Box variant="small" color="text-body-secondary">
                    Your new load balancer will be created using the same VPC and Availability Zone selections as your Auto Scaling group.
                  </Box>
                  <Box>VPC: {DEFAULT_VPC.id}</Box>
                  {form.azs.length === 0 && <Box color="text-body-secondary">No Availability Zones selected.</Box>}
                  {AZS.filter((az) => form.azs.includes(az)).map((az) => (
                    <Box key={az}>
                      {az}: {subnetFor(az).id}
                    </Box>
                  ))}
                </SpaceBetween>
                <Details
                  columns={1}
                  items={[
                    {
                      label: "Listeners and routing",
                      value: `${form.newLb.type === "application" ? "HTTP" : "TCP"} · Port 80 · Default routing (forward to): Create a target group`,
                    },
                  ]}
                />
                <TextField
                  label="New target group name"
                  description="An instance target group with default settings will be created."
                  value={form.newLb.targetGroupName}
                  onChange={(targetGroupName) => newLb({ targetGroupName })}
                />
              </>
            )}
          </Section>
          <Section title="VPC Lattice integration options">
            <RadioField
              label="Select VPC Lattice service to attach"
              value="none"
              items={[
                { value: "none", label: "No VPC Lattice service" },
                { value: "attach", label: "Attach to VPC Lattice service", disabled: true },
              ]}
            />
          </Section>
          <Section
            title="Health checks"
            description="Health checks increase availability by replacing unhealthy instances. When you use multiple health checks, all are evaluated, and if at least one fails, instance replacement occurs."
          >
            <Details columns={1} items={[{ label: "EC2 health checks", value: "Always enabled" }]} />
            <Checkbox
              description={
                form.lbMode === "none"
                  ? "Attach a load balancer first."
                  : "Recommended. Elastic Load Balancing monitors whether instances are available to handle requests. When it reports an unhealthy instance, EC2 Auto Scaling can replace it."
              }
              checked={form.elbHealthChecks}
              disabled={form.lbMode === "none"}
              onChange={({ detail }) => update({ elbHealthChecks: detail.checked })}
            >
              Turn on Elastic Load Balancing health checks
            </Checkbox>
            <Checkbox checked={false} disabled>
              Turn on Amazon EBS health checks
            </Checkbox>
            <TextField
              label="Health check grace period"
              description="This time period delays the first health check until your instances finish initializing. Seconds."
              numeric="numeric"
              value={form.sizes.grace}
              onChange={(grace) => sizes({ grace })}
            />
          </Section>
        </>
      )}

      {step === 3 && (
        <>
          <Intro>
            Set the desired, minimum, and maximum capacity of your Auto Scaling group. You can optionally add a scaling policy to
            dynamically scale the number of instances in the group.
          </Intro>
          <Section title="Group size" description="Set the initial size of the Auto Scaling group.">
            <FormField label="Desired capacity type">
              <Choice value="units" disabled options={[{ value: "units", label: "Units (number of instances)" }]} />
            </FormField>
            <TextField
              label="Desired capacity"
              description="Specify your group size."
              numeric="numeric"
              value={form.sizes.desired}
              onChange={(desired) => sizes({ desired })}
            />
          </Section>
          <Section title="Scaling" description="You can resize your Auto Scaling group manually or automatically to meet changes in demand.">
            <ColumnLayout columns={2}>
              <TextField
                label="Min desired capacity"
                description="Equal or less than desired capacity"
                numeric="numeric"
                value={form.sizes.min}
                onChange={(min) => sizes({ min })}
              />
              <TextField
                label="Max desired capacity"
                description="Equal or greater than desired capacity"
                numeric="numeric"
                value={form.sizes.max}
                onChange={(max) => sizes({ max })}
              />
            </ColumnLayout>
            <TileField
              label="Automatic scaling - optional"
              value={form.policyMode}
              onChange={(policyMode) => update({ policyMode })}
              items={[
                {
                  value: "none",
                  label: "No scaling policies",
                  description: "Your Auto Scaling group will remain at its initial size and will not dynamically resize to meet demand.",
                },
                {
                  value: "target-tracking",
                  label: "Target tracking scaling policy",
                  description:
                    "Choose a CloudWatch metric and target value and let the scaling policy adjust the desired capacity in proportion to the metric's value.",
                },
              ]}
            />
            {form.policyMode === "target-tracking" && (
              <PolicyFields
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
            <TileField
              label="Choose a replacement behavior depending on your availability requirements"
              columns={3}
              value={form.maintenancePolicy}
              onChange={(maintenancePolicy) => update({ maintenancePolicy })}
              items={[
                { value: "none", label: "Mixed behavior", description: "No policy" },
                { value: "launch-before-terminating", label: "Prioritize availability", description: "Launch before terminating" },
                { value: "terminate-and-launch", label: "Control costs", description: "Terminate and launch" },
              ]}
            />
          </Section>
        </>
      )}

      {step === 4 && (
        <Section
          title="Notifications"
          description="Send notifications to SNS topics whenever Amazon EC2 Auto Scaling launches or terminates the EC2 instances in your Auto Scaling group."
        >
          <Box>
            <Button disabled disabledReason={NOT_IN_LAB}>
              Add notification
            </Button>
          </Box>
        </Section>
      )}

      {step === 5 && (
        <Section title="Tags" counter={0} description="Add tags to help you search, filter, and track your Auto Scaling group across AWS.">
          <Box color="text-body-secondary">No tags associated with the resource.</Box>
          <Box>
            <Button disabled disabledReason={NOT_IN_LAB}>
              Add tag
            </Button>
          </Box>
        </Section>
      )}

      {step === 6 && (
        <>
          <DetailsBox
            title="Step 1: Choose launch template"
            actions={reviewEdit(0)}
            items={[
              { label: "Auto Scaling group name", value: form.name.trim() },
              { label: "Launch template", value: LAUNCH_TEMPLATE.name },
              { label: "Version", value: form.launchTemplateVersion },
            ]}
          />
          <DetailsBox
            title="Step 2: Choose instance launch options"
            actions={reviewEdit(1)}
            items={[
              { label: "VPC", value: DEFAULT_VPC.id },
              {
                label: "Availability Zones and subnets",
                value: AZS.filter((az) => form.azs.includes(az))
                  .map((az) => `${az} | ${subnetFor(az).id}`)
                  .join(", "),
              },
              { label: "Availability Zone distribution", value: form.distribution === "balanced-best-effort" ? "Balanced best effort" : "Balanced only" },
            ]}
          />
          <DetailsBox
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
          <DetailsBox
            title="Step 4: Configure group size and scaling"
            actions={reviewEdit(3)}
            items={[
              { label: "Desired capacity", value: form.sizes.desired },
              { label: "Min desired capacity", value: form.sizes.min },
              { label: "Max desired capacity", value: form.sizes.max },
              {
                label: "Scaling policy",
                value:
                  form.policyMode === "none" ? "None" : `${form.policy.name} · ${metricLabel(form.policy.metric)} · Target value ${form.sizes.target}`,
              },
              { label: "Instance maintenance policy", value: MAINTENANCE_LABELS[form.maintenancePolicy] },
            ]}
          />
          <DetailsBox title="Step 5: Add notifications" actions={reviewEdit(4)} items={[{ label: "Notifications", value: "No notifications" }]} />
          <DetailsBox title="Step 6: Add tags" actions={reviewEdit(5)} items={[{ label: "Tags", value: "No tags" }]} />
        </>
      )}
    </LabWizard>
  );
}

/** Target tracking fields shared by the wizard and the Create dynamic scaling policy page. */
function PolicyFields({
  policy,
  target,
  warmup,
  onPolicy,
  onTarget,
  onWarmup,
}: {
  policy: PolicyInput;
  target: string;
  warmup: string;
  onPolicy: (patch: Partial<PolicyInput>) => void;
  onTarget: (value: string) => void;
  onWarmup: (value: string) => void;
}) {
  return (
    <SpaceBetween size="l">
      <TextField label="Scaling policy name" value={policy.name} onChange={(name) => onPolicy({ name })} />
      <FormField label="Metric type" description="Monitored metric that determines if resource utilization is too low or high.">
        <Choice
          value={policy.metric}
          onChange={(value) => onPolicy({ metric: value as MetricType })}
          options={METRIC_TYPES.map((item) => ({ value: item.value, label: item.label }))}
        />
      </FormField>
      <TextField label="Target value" numeric="decimal" value={target} onChange={onTarget} />
      <TextField
        label="Instance warmup"
        description="Seconds. The time a new instance needs before its metrics count toward the group's average."
        numeric="numeric"
        value={warmup}
        onChange={onWarmup}
      />
      <Checkbox checked={policy.disableScaleIn} onChange={({ detail }) => onPolicy({ disableScaleIn: detail.checked })}>
        Disable scale in to create only a scale-out policy
      </Checkbox>
    </SpaceBetween>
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
    <Button ariaLabel={`Edit ${label}`} onClick={() => onEdit(kind)}>
      Edit
    </Button>
  );
  const series = cpuSeries(group);

  const details = (
    <SpaceBetween size="l">
      <DetailsBox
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
          { label: "Amazon Resource Name (ARN)", value: <Box variant="code">{group.arn}</Box> },
        ]}
      />
      <DetailsBox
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
      <DetailsBox
        title="Network"
        actions={edit("network", "network")}
        items={[
          { label: "Availability Zones", value: group.azs.join(", ") },
          { label: "Subnet ID", value: group.azs.map((az) => subnetFor(az).id).join(", ") },
          { label: "Availability Zone distribution", value: group.distribution === "balanced-best-effort" ? "Balanced best effort" : "Balanced only" },
        ]}
      />
      <DetailsBox
        title="Load balancing"
        actions={edit("load-balancing", "load balancing")}
        items={[
          {
            label: "Load balancer target groups",
            value:
              group.targetGroups.length === 0 ? (
                "-"
              ) : (
                <SpaceBetween direction="horizontal" size="xs">
                  {group.targetGroups.map((tg) => (
                    <Button key={tg} variant="inline-link" onClick={() => go({ name: "target-group", tg, tab: "targets" })}>
                      {tg}
                    </Button>
                  ))}
                </SpaceBetween>
              ),
          },
          { label: "Classic Load Balancers", value: "-" },
          { label: "VPC Lattice target groups", value: "-" },
        ]}
      />
      <DetailsBox
        title="Health checks"
        actions={edit("health", "health checks")}
        items={[
          { label: "Health check type", value: healthCheckLabel(group) },
          { label: "Health check grace period", value: `${group.gracePeriod} seconds` },
        ]}
      />
      <DetailsBox title="Instance maintenance policy" items={[{ label: "Replacement behavior", value: MAINTENANCE_LABELS[group.maintenancePolicy] }]} />
      <DetailsBox
        title="Advanced configurations"
        items={[
          { label: "Termination policies", value: "Default" },
          { label: "Default cooldown", value: "300 seconds" },
          { label: "Capacity rebalance", value: "Off" },
        ]}
      />
    </SpaceBetween>
  );

  const activity = (
    <SpaceBetween size="l">
      <Section
        title="Activity notifications"
        counter={0}
        actions={
          <Button disabled disabledReason={NOT_IN_LAB}>
            Create notification
          </Button>
        }
      >
        <Box color="text-body-secondary">No notifications are configured for this group.</Box>
      </Section>
      <ResourceTable
        label="Activity history"
        title="Activity history"
        rows={group.activities}
        rowKey={(item) => item.id}
        filterPlaceholder="Filter activity history"
        filterText={(item) => `${item.status} ${item.description} ${item.cause}`}
        actions={<RefreshButton />}
        emptyTitle="No activities"
        columns={[
          {
            id: "status",
            header: "Status",
            cell: (item) => <Status tone={item.status === "Successful" ? "ok" : "error"}>{item.status}</Status>,
          },
          { id: "description", header: "Description", rowHeader: true, cell: (item) => item.description },
          { id: "cause", header: "Cause", cell: (item) => <Box variant="small">{item.cause}</Box> },
          { id: "start", header: "Start time", cell: (item) => formatTime(item.start) },
          { id: "end", header: "End time", cell: (item) => formatTime(item.end) },
        ]}
      />
    </SpaceBetween>
  );

  const scaling = (
    <SpaceBetween size="l">
      <Section
        title="Dynamic scaling policies"
        counter={group.policies.length}
        actions={
          <Button variant="primary" onClick={() => go({ name: "create-policy", group: group.name })}>
            Create dynamic scaling policy
          </Button>
        }
      >
        {group.policies.length === 0 && <Box color="text-body-secondary">No dynamic scaling policies are added to this Auto Scaling group.</Box>}
        {group.policies.map((policy) => (
          <Container
            key={policy.name}
            header={
              <Header
                variant="h3"
                actions={
                  <Button ariaLabel={`Delete ${policy.name}`} onClick={() => onDeletePolicy(policy.name)}>
                    Delete
                  </Button>
                }
              >
                {policy.name}
              </Header>
            }
          >
            <Details
              columns={2}
              items={[
                { label: "Policy type", value: POLICY_TYPE_LABELS[policy.type] },
                { label: "Enabled or disabled?", value: "Enabled" },
                { label: "Execute policy when", value: `As required to maintain ${metricLabel(policy.metric)} at ${policy.target}` },
                { label: "Take the action", value: "Add or remove capacity units as required" },
                { label: "Instances need", value: `${policy.warmup} seconds to warm up before including in metric` },
                { label: "Scale in", value: policy.disableScaleIn ? "Disabled" : "Enabled" },
              ]}
            />
          </Container>
        ))}
      </Section>
      <Section
        title="Predictive scaling policies"
        counter={0}
        actions={
          <Button disabled disabledReason={NOT_IN_LAB}>
            Create predictive scaling policy
          </Button>
        }
      >
        <Box color="text-body-secondary">No predictive scaling policies.</Box>
      </Section>
      <Section
        title="Scheduled actions"
        counter={0}
        actions={
          <Button disabled disabledReason={NOT_IN_LAB}>
            Create scheduled action
          </Button>
        }
      >
        <Box color="text-body-secondary">No scheduled actions.</Box>
      </Section>
    </SpaceBetween>
  );

  const instances = (
    <ResourceTable
      label="Instances"
      title="Instances"
      rows={group.instances}
      rowKey={(instance) => instance.id}
      filterPlaceholder="Filter instances"
      filterText={(instance) => `${instance.id} ${instance.lifecycle} ${instance.az} ${instance.health}`}
      actions={<RefreshButton />}
      emptyTitle="No instances"
      columns={[
        { id: "id", header: "Instance ID", rowHeader: true, cell: (instance) => <Box variant="code">{instance.id}</Box> },
        { id: "lifecycle", header: "Lifecycle", cell: (instance) => instance.lifecycle },
        { id: "type", header: "Instance type", cell: () => LAUNCH_TEMPLATE.instanceType },
        { id: "weight", header: "Weighted capacity", cell: () => "-" },
        { id: "template", header: "Launch template/configuration", cell: () => `${LAUNCH_TEMPLATE.name} | Version ${group.launchTemplateVersion}` },
        { id: "az", header: "Availability Zone", cell: (instance) => instance.az },
        {
          id: "health",
          header: "Health status",
          cell: (instance) => <Status tone={instance.health === "Healthy" ? "ok" : "error"}>{instance.health}</Status>,
        },
        { id: "protected", header: "Protected from", cell: () => "-" },
      ]}
    />
  );

  const inService = flatLine(activeInstances(group).length);
  const monitoring = (
    <ColumnLayout columns={2}>
      <Container>
        <MetricGraph
          title="CPU Utilization (Percent)"
          points={series}
          labels={hourLabels(series.length)}
          summary={`Average of the group's instances, last hour. Latest: ${series[series.length - 1]}%`}
          threshold={group.policies[0]?.metric === "ASGAverageCPUUtilization" ? group.policies[0].target : undefined}
        />
      </Container>
      <Container>
        <MetricGraph
          title="Group in-service instances (Count)"
          points={inService}
          labels={hourLabels(inService.length)}
          max={Math.max(4, group.max)}
          unit=""
          summary={`Desired ${group.desired} · Min ${group.min} · Max ${group.max}`}
        />
      </Container>
    </ColumnLayout>
  );

  return (
    <Page
      crumbs={[ec2Crumb(go), groupsCrumb(go), { label: group.name }]}
      title={group.name}
      actions={<Button onClick={onDelete}>Delete</Button>}
    >
      <Tabs
        ariaLabel="Auto Scaling group details"
        activeTabId={tab}
        onChange={({ detail }) => onTab(detail.activeTabId as GroupTab)}
        tabs={[
          { id: "details", label: "Details", content: details },
          { id: "activity", label: "Activity", content: activity },
          { id: "scaling", label: "Automatic scaling", content: scaling },
          { id: "instances", label: "Instance management", content: instances },
          { id: "monitoring", label: "Monitoring", content: monitoring },
          { id: "refresh", label: "Instance refresh", disabled: true, disabledReason: NOT_IN_LAB },
        ]}
      />
    </Page>
  );
}

/** The Cancel / submit row under a form page. */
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
  const back = () => go({ name: "group", group: group.name, tab: "scaling" });

  return (
    <Page
      crumbs={[ec2Crumb(go), groupsCrumb(go), { label: group.name, onClick: back }, { label: "Create dynamic scaling policy" }]}
      title="Create dynamic scaling policy"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setError(onCreate({ ...policy, target: num(target), warmup: num(warmup) }));
        }}
      >
        <Form errorText={error} actions={<FormButtons onCancel={back} submitLabel="Create" />}>
          <Section title="Dynamic scaling policy">
            <FormField label="Policy type">
              <Choice
                value={policy.type}
                onChange={(value) => patch({ type: value as PolicyType })}
                options={(Object.keys(POLICY_TYPE_LABELS) as PolicyType[]).map((type) => ({ value: type, label: POLICY_TYPE_LABELS[type] }))}
              />
            </FormField>
            {tracking ? (
              <PolicyFields policy={policy} target={target} warmup={warmup} onPolicy={patch} onTarget={setTarget} onWarmup={setWarmup} />
            ) : (
              <SpaceBetween size="l">
                <TextField label="Scaling policy name" value={policy.name} onChange={(name) => patch({ name })} />
                <FormField label="CloudWatch alarm" description="Choose an alarm that can scale capacity whenever it's in alarm.">
                  <Choice value="" options={[]} placeholder="Choose an alarm" />
                </FormField>
                <FormField label="Take the action">
                  <Choice value="add" disabled options={[{ value: "add", label: "Add 1 capacity units" }]} />
                </FormField>
              </SpaceBetween>
            )}
          </Section>
        </Form>
      </form>
    </Page>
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
      visible
      header={title}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setError(onSave())}>
              Update
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="l">
        {children}
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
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
      <TextField label="Desired capacity" numeric="numeric" value={desired} onChange={setDesired} />
      <TextField label="Min desired capacity" description="Equal or less than desired capacity" numeric="numeric" value={min} onChange={setMin} />
      <TextField label="Max desired capacity" description="Equal or greater than desired capacity" numeric="numeric" value={max} onChange={setMax} />
    </EditModal>
  );
}

function NetworkModal({ group, onClose, onSave }: { group: AutoScalingGroup; onClose: () => void; onSave: (azs: string[]) => string | null }) {
  const [azs, setAzs] = useState(group.azs);
  return (
    <EditModal title="Edit network" onClose={onClose} onSave={() => onSave(azs)}>
      <Details columns={1} items={[{ label: "VPC", value: DEFAULT_VPC.id }]} />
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
      <Box variant="awsui-key-label">Application, Network or Gateway Load Balancer target groups</Box>
      {sim.targetGroups.length === 0 ? (
        <Box color="text-body-secondary">You don&apos;t have any target groups. Create one in Target Groups.</Box>
      ) : (
        <SpaceBetween size="xs">
          {sim.targetGroups.map((tg) => (
            <Checkbox
              key={tg.name}
              description={`${tg.protocol}:${tg.port} · ${tg.loadBalancer ? `Load balancer: ${tg.loadBalancer}` : "No load balancer"}`}
              checked={selected.includes(tg.name)}
              onChange={({ detail }) => setSelected(detail.checked ? [...selected, tg.name] : selected.filter((name) => name !== tg.name))}
            >
              {tg.name}
            </Checkbox>
          ))}
        </SpaceBetween>
      )}
      <Checkbox checked={false} disabled>
        Classic Load Balancers
      </Checkbox>
      <Checkbox checked={false} disabled>
        VPC Lattice target groups
      </Checkbox>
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
      <Details columns={1} items={[{ label: "EC2 health checks", value: "Always enabled" }]} />
      <Checkbox checked={elb} onChange={({ detail }) => setElb(detail.checked)}>
        Turn on Elastic Load Balancing health checks
      </Checkbox>
      <TextField label="Health check grace period" description="Seconds" numeric="numeric" value={grace} onChange={setGrace} />
    </EditModal>
  );
}

/* ---------------------------------------------------------------------- */
/* Load balancers                                                         */
/* ---------------------------------------------------------------------- */

function LoadBalancersView({ sim, go }: { sim: AsgState; go: Go }) {
  return (
    <Page
      crumbs={[ec2Crumb(go), { label: "Load balancers" }]}
      title="Load balancers"
      description="Elastic Load Balancing scales your load balancer capacity automatically in response to changes in incoming traffic."
    >
      <ResourceTable
        label="Load balancers"
        title="Load balancers"
        rows={sim.loadBalancers}
        rowKey={(lb) => lb.name}
        filterPlaceholder="Filter load balancers"
        filterText={(lb) => `${lb.name} ${lb.dnsName} ${lbTypeLabel(lb)}`}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <RefreshButton />
            <Button variant="primary" onClick={() => go({ name: "create-lb" })}>
              Create load balancer
            </Button>
          </SpaceBetween>
        }
        emptyTitle="No load balancers"
        emptyBody="You don't have any load balancers in this Region."
        columns={[
          {
            id: "name",
            header: "Name",
            rowHeader: true,
            cell: (lb) => (
              <Button variant="inline-link" onClick={() => go({ name: "load-balancer", lb: lb.name, tab: "listeners" })}>
                {lb.name}
              </Button>
            ),
          },
          { id: "dns", header: "DNS name", cell: (lb) => <Box variant="code">{lb.dnsName}</Box> },
          { id: "state", header: "State", cell: () => <Status tone="ok">Active</Status> },
          { id: "vpc", header: "VPC ID", cell: () => DEFAULT_VPC.id },
          { id: "azs", header: "Availability Zones", cell: (lb) => plural(lb.azs.length, "Availability Zone") },
          { id: "type", header: "Type", cell: lbTypeLabel },
          { id: "created", header: "Date created", cell: (lb) => formatTime(lb.createdAt) },
        ]}
      />
    </Page>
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
  const cancel = () => go({ name: "load-balancers" });

  if (!chosen) {
    const types = [
      {
        label: "Application Load Balancer",
        body: "Choose an Application Load Balancer when you need a flexible feature set for applications with HTTP and HTTPS traffic.",
        enabled: true,
      },
      {
        label: "Network Load Balancer",
        body: "Choose a Network Load Balancer when you need ultra-high performance and static IP addresses for TCP, UDP and TLS traffic.",
        enabled: false,
      },
      { label: "Gateway Load Balancer", body: "Choose a Gateway Load Balancer when you deploy and manage third-party virtual appliances.", enabled: false },
    ];
    return (
      <Page
        crumbs={[ec2Crumb(go), lbsCrumb(go), { label: "Compare and select load balancer type" }]}
        title="Compare and select load balancer type"
        description="A complete feature-by-feature comparison is in the Elastic Load Balancing documentation."
      >
        <ColumnLayout columns={3}>
          {types.map((type) => (
            <Container key={type.label} header={<Header variant="h2">{type.label}</Header>}>
              <SpaceBetween size="m">
                <Box variant="p" color="text-body-secondary">
                  {type.body}
                </Box>
                <Button
                  variant="primary"
                  ariaLabel={`Create ${type.label}`}
                  disabled={!type.enabled}
                  disabledReason={type.enabled ? undefined : NOT_IN_LAB}
                  onClick={() => setChosen(true)}
                >
                  Create
                </Button>
              </SpaceBetween>
            </Container>
          ))}
        </ColumnLayout>
      </Page>
    );
  }

  return (
    <Page
      crumbs={[ec2Crumb(go), lbsCrumb(go), { label: "Create Application Load Balancer" }]}
      title="Create Application Load Balancer"
      description="The Application Load Balancer distributes incoming HTTP and HTTPS traffic across multiple targets, such as EC2 instances, based on request attributes."
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setError(onCreate({ name, scheme, azs, targetGroup }));
        }}
      >
        <Form errorText={error} actions={<FormButtons onCancel={cancel} submitLabel="Create load balancer" />}>
          <SpaceBetween size="l">
            <Section title="Basic configuration">
              <TextField
                label="Load balancer name"
                description="Name must be unique within your AWS account and can't be changed after the load balancer is created. A maximum of 32 alphanumeric characters including hyphens are allowed, but the name must not begin or end with a hyphen."
                value={name}
                onChange={setName}
              />
              <TileField
                label="Scheme"
                value={scheme}
                onChange={setScheme}
                items={[
                  { value: "internet-facing", label: "Internet-facing", description: "Serves internet-facing traffic. Has public IP addresses." },
                  { value: "internal", label: "Internal", description: "Serves internal traffic. Has private IP addresses." },
                ]}
              />
              <Details columns={1} items={[{ label: "Load balancer IP address type", value: "IPv4" }]} />
            </Section>
            <Section title="Network mapping" description="The load balancer routes traffic to targets in the selected subnets.">
              <Details columns={1} items={[{ label: "VPC", value: `${DEFAULT_VPC.id} (${DEFAULT_VPC.cidr})` }]} />
              <ZoneCheckboxes selected={azs} onChange={setAzs} />
            </Section>
            <Section title="Security groups">
              <Details columns={1} items={[{ label: "Security groups", value: LAUNCH_TEMPLATE.securityGroup }]} />
            </Section>
            <Section title="Listeners and routing" description="A listener checks for connection requests using the port and protocol you configure.">
              <Details columns={1} items={[{ label: "Listener", value: "HTTP:80" }]} />
              <FormField label="Default action" description="Forward to target group">
                <Choice
                  value={targetGroup}
                  onChange={setTargetGroup}
                  placeholder={free.length ? "Select a target group" : "No available target groups"}
                  options={free.map((tg) => ({ value: tg.name, label: `${tg.name} | ${tg.protocol}` }))}
                />
              </FormField>
              <Box>
                <Button formAction="none" variant="link" onClick={() => go({ name: "create-tg" })}>
                  Create target group
                </Button>
              </Box>
            </Section>
          </SpaceBetween>
        </Form>
      </form>
    </Page>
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
    <Button variant="inline-link" onClick={() => go({ name: "target-group", tg: lb.targetGroup, tab: "targets" })}>
      {lb.targetGroup}
    </Button>
  );

  const listeners = (
    <ResourceTable
      label="Listeners and rules"
      title="Listeners and rules"
      description="A listener checks for connection requests on its configured protocol and port. Traffic received by the listener is routed according to its default action and any additional rules."
      rows={[lb]}
      rowKey={(item) => `${item.listenerProtocol}:${item.listenerPort}`}
      actions={
        <Button disabled disabledReason={NOT_IN_LAB}>
          Add listener
        </Button>
      }
      columns={[
        { id: "port", header: "Protocol:Port", rowHeader: true, cell: (item) => `${item.listenerProtocol}:${item.listenerPort}` },
        {
          id: "action",
          header: "Default action",
          cell: () => (
            <SpaceBetween size="xxs">
              <Box>Forward to target group {tgLink}: 1 (100%)</Box>
              <Box variant="small" color="text-body-secondary">
                Target group stickiness: Off
              </Box>
            </SpaceBetween>
          ),
        },
        { id: "rules", header: "Rules", cell: () => "1 rule" },
        { id: "policy", header: "Security policy", cell: () => "Not applicable" },
        { id: "cert", header: "Default SSL/TLS certificate", cell: () => "Not applicable" },
      ]}
    />
  );

  const network = (
    <Section title="Network mapping" description="Targets in the listed zones and subnets are available for traffic from the load balancer.">
      <Details
        columns={2}
        items={[
          { label: "VPC", value: DEFAULT_VPC.id },
          { label: "IP address type", value: "IPv4" },
          {
            label: "Mappings",
            value: (
              <SpaceBetween size="xs">
                {lb.azs.map((az) => (
                  <div key={az}>
                    <Box variant="strong">
                      {az} ({zoneId(az)})
                    </Box>
                    <Box variant="small" color="text-body-secondary">
                      Subnet {subnetFor(az).id} · IPv4 address: Assigned by AWS
                    </Box>
                  </div>
                ))}
              </SpaceBetween>
            ),
          },
        ]}
      />
    </Section>
  );

  const resourceMap = (
    <Section title="Resource map" description="How the load balancer routes requests from listeners to targets.">
      <ColumnLayout columns={4} borders="vertical">
        <SpaceBetween size="xxs">
          <Box variant="awsui-key-label">Listeners (1)</Box>
          <Box variant="strong">
            {lb.listenerProtocol}:{lb.listenerPort}
          </Box>
        </SpaceBetween>
        <SpaceBetween size="xxs">
          <Box variant="awsui-key-label">Rules (1)</Box>
          <Box>Default</Box>
        </SpaceBetween>
        <SpaceBetween size="xxs">
          <Box variant="awsui-key-label">Target groups (1)</Box>
          <Box>{tgLink}</Box>
          <Box variant="small" color="text-body-secondary">
            {healthy} healthy · {unhealthy} unhealthy
          </Box>
        </SpaceBetween>
        <SpaceBetween size="xxs">
          <Box variant="awsui-key-label">Targets ({targets.length})</Box>
          {targets.length === 0 && (
            <Box variant="small" color="text-body-secondary">
              No registered targets
            </Box>
          )}
          {targets.map((target) => (
            <div key={target.id}>
              <Box variant="code">{target.id}</Box>
              <Status tone={HEALTH_TONES[target.health]}>
                {target.az} · {target.health}
              </Status>
            </div>
          ))}
        </SpaceBetween>
      </ColumnLayout>
    </Section>
  );

  const hostMax = Math.max(4, targets.length);
  const monitoring = (
    <ColumnLayout columns={2}>
      <Container>
        <MetricGraph
          title="Healthy Hosts (Count)"
          points={flatLine(healthy)}
          labels={hourLabels(12)}
          max={hostMax}
          unit=""
          summary={`Current value: ${healthy}`}
        />
      </Container>
      <Container>
        <MetricGraph
          title="Unhealthy Hosts (Count)"
          points={flatLine(unhealthy)}
          labels={hourLabels(12)}
          max={hostMax}
          unit=""
          summary={`Current value: ${unhealthy}`}
        />
      </Container>
    </ColumnLayout>
  );

  return (
    <Page
      crumbs={[ec2Crumb(go), lbsCrumb(go), { label: lb.name }]}
      title={lb.name}
      actions={<ActionsMenu items={[{ label: "Edit load balancer attributes" }, { label: "Delete load balancer" }]} />}
    >
      <SpaceBetween size="l">
        <DetailsBox
          title="Details"
          columns={3}
          items={[
            { label: "Load balancer type", value: lb.type === "application" ? "Application" : "Network" },
            { label: "Status", value: <Status tone="ok">Active</Status> },
            { label: "VPC", value: DEFAULT_VPC.id },
            { label: "Load balancer IP address type", value: "IPv4" },
            { label: "Scheme", value: lb.scheme === "internet-facing" ? "Internet-facing" : "Internal" },
            { label: "Hosted zone", value: "Z35SXDOTRQ7X7K" },
            { label: "Availability Zones", value: lb.azs.map((az) => `${subnetFor(az).id} ${az} (${zoneId(az)})`).join(", ") },
            { label: "Date created", value: formatTime(lb.createdAt) },
            {
              label: "DNS name",
              value: (
                <SpaceBetween size="xs">
                  <Box variant="code">{lb.dnsName} (A Record)</Box>
                  <Button iconName="external" iconAlign="right" onClick={onOpen}>
                    Open DNS name
                  </Button>
                </SpaceBetween>
              ),
            },
            { label: "Load balancer ARN", value: <Box variant="code">{lb.arn}</Box> },
          ]}
        />
        <Tabs
          ariaLabel="Load balancer details"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as LbTab)}
          tabs={[
            { id: "listeners", label: "Listeners and rules", content: listeners },
            { id: "network", label: "Network mapping", content: network },
            { id: "resource-map", label: "Resource map", content: resourceMap },
            { id: "security", label: "Security", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "monitoring", label: "Monitoring", content: monitoring },
            { id: "integrations", label: "Integrations", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "attributes", label: "Attributes", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}

/** The simulated browser that opens the load balancer's DNS name. */
function SiteDialog({ sim, lb, response, onClose }: { sim: AsgState; lb: string; response: SiteResponse; onClose: () => void }) {
  const dns = findLoadBalancer(sim, lb)?.dnsName ?? lb;
  return (
    <Modal
      visible
      size="large"
      header="Open DNS name"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <Button onClick={onClose}>Close</Button>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box variant="code">http://{dns}/</Box>
        {response.status === 200 ? (
          <SpaceBetween size="s">
            <Status tone="ok">200 OK</Status>
            <Box variant="h2">Web app is running</Box>
            <Box>
              Served by <Box variant="code">{response.instance}</Box> in {response.az}.
            </Box>
            <Box variant="small" color="text-body-secondary">
              The load balancer only sends requests to healthy targets. Open the DNS name again to see another target answer.
            </Box>
          </SpaceBetween>
        ) : (
          <SpaceBetween size="s">
            <Box variant="h2">503 Service Temporarily Unavailable</Box>
            <Box>{response.reason}</Box>
          </SpaceBetween>
        )}
      </SpaceBetween>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Target groups                                                          */
/* ---------------------------------------------------------------------- */

function TargetGroupsView({ sim, go }: { sim: AsgState; go: Go }) {
  return (
    <Page crumbs={[ec2Crumb(go), { label: "Target groups" }]} title="Target groups">
      <ResourceTable
        label="Target groups"
        title="Target groups"
        rows={sim.targetGroups}
        rowKey={(tg) => tg.name}
        filterPlaceholder="Filter target groups"
        filterText={(tg) => `${tg.name} ${tg.loadBalancer ?? ""}`}
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <RefreshButton />
            <Button variant="primary" onClick={() => go({ name: "create-tg" })}>
              Create target group
            </Button>
          </SpaceBetween>
        }
        emptyTitle="No target groups"
        emptyBody="You don't have any target groups in this Region."
        columns={[
          {
            id: "name",
            header: "Name",
            rowHeader: true,
            cell: (tg) => (
              <Button variant="inline-link" onClick={() => go({ name: "target-group", tg: tg.name, tab: "targets" })}>
                {tg.name}
              </Button>
            ),
          },
          { id: "arn", header: "ARN", cell: (tg) => <Box variant="code">{tg.arn.split(":").slice(-1)[0]}</Box> },
          { id: "port", header: "Port", cell: (tg) => tg.port },
          { id: "protocol", header: "Protocol", cell: (tg) => tg.protocol },
          { id: "type", header: "Target type", cell: () => "Instance" },
          { id: "lb", header: "Load balancer", cell: (tg) => tg.loadBalancer ?? "None associated" },
          { id: "vpc", header: "VPC ID", cell: () => DEFAULT_VPC.id },
        ]}
      />
    </Page>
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
    <LabWizard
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
            <TileField
              label="Choose a target type"
              value="instance"
              items={[
                {
                  value: "instance",
                  label: "Instances",
                  description: "Supports load balancing to instances within a specific VPC. Facilitates the use of Amazon EC2 Auto Scaling.",
                },
                { value: "ip", label: "IP addresses", disabled: true },
                { value: "lambda", label: "Lambda function", disabled: true },
                { value: "alb", label: "Application Load Balancer", disabled: true },
              ]}
            />
            <TextField
              label="Target group name"
              description="A maximum of 32 alphanumeric characters including hyphens are allowed, but the name must not begin or end with a hyphen."
              value={name}
              onChange={setName}
            />
            <Details
              columns={2}
              items={[
                { label: "Protocol : Port", value: "HTTP : 80" },
                { label: "IP address type", value: "IPv4" },
                { label: "VPC", value: `${DEFAULT_VPC.id} (${DEFAULT_VPC.cidr})` },
                { label: "Protocol version", value: "HTTP1" },
              ]}
            />
          </Section>
          <Section title="Health checks" description="The associated load balancer periodically sends requests to the registered targets to test their status.">
            <Details columns={1} items={[{ label: "Health check protocol", value: "HTTP" }]} />
            <TextField
              label="Health check path"
              description='Use the default path of "/" to perform health checks on the root, or specify a custom path.'
              value={path}
              onChange={setPath}
            />
          </Section>
        </>
      ) : (
        <Section title="Available instances" counter={0}>
          <Box variant="p" color="text-body-secondary">
            You don&apos;t need to register instances here. When you attach an Auto Scaling group to this target group, Auto Scaling
            registers the group&apos;s instances for you and replaces them as they change.
          </Box>
        </Section>
      )}
    </LabWizard>
  );
}

function TargetGroupView({ sim, tg, tab, go, onTab }: { sim: AsgState; tg: TargetGroup; tab: TgTab; go: Go; onTab: (tab: TgTab) => void }) {
  const targets = targetsFor(sim, tg.name);
  const count = (health: Target["health"]) => targets.filter((target) => target.health === health).length;

  const registered = (
    <ResourceTable
      label="Registered targets"
      title="Registered targets"
      description="Auto Scaling registers and deregisters the group's instances."
      rows={targets}
      rowKey={(target) => target.id}
      filterPlaceholder="Filter targets"
      filterText={(target) => `${target.id} ${target.az} ${target.health}`}
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <RefreshButton />
          <Button disabled disabledReason="Auto Scaling registers instances for you">
            Register targets
          </Button>
        </SpaceBetween>
      }
      emptyTitle="No registered targets"
      emptyBody="Attach an Auto Scaling group to this target group to register its instances."
      columns={[
        { id: "id", header: "Instance ID", rowHeader: true, cell: (target) => <Box variant="code">{target.id}</Box> },
        { id: "port", header: "Port", cell: (target) => target.port },
        { id: "zone", header: "Zone", cell: (target) => `${target.az} (${zoneId(target.az)})` },
        {
          id: "health",
          header: "Health status",
          cell: (target) => <Status tone={HEALTH_TONES[target.health]}>{target.health[0].toUpperCase() + target.health.slice(1)}</Status>,
        },
        { id: "details", header: "Health status details", cell: (target) => target.details || "-" },
      ]}
    />
  );

  const health = (
    <DetailsBox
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
  );

  return (
    <Page
      crumbs={[ec2Crumb(go), tgsCrumb(go), { label: tg.name }]}
      title={tg.name}
      actions={<ActionsMenu items={[{ label: "Edit health check settings" }, { label: "Delete" }]} />}
    >
      <SpaceBetween size="l">
        <DetailsBox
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
                <Button variant="inline-link" onClick={() => go({ name: "load-balancer", lb: tg.loadBalancer!, tab: "listeners" })}>
                  {tg.loadBalancer}
                </Button>
              ) : (
                "None associated"
              ),
            },
            { label: "Total targets", value: targets.length },
            { label: "Healthy", value: count("healthy") },
            { label: "Unhealthy", value: count("unhealthy") },
            { label: "Unused", value: count("unused") },
            { label: "Draining", value: count("draining") },
            { label: "ARN", value: <Box variant="code">{tg.arn}</Box> },
          ]}
        />
        <Tabs
          ariaLabel="Target group details"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as TgTab)}
          tabs={[
            { id: "targets", label: "Targets", content: registered },
            { id: "monitoring", label: "Monitoring", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "health", label: "Health checks", content: health },
            { id: "attributes", label: "Attributes", disabled: true, disabledReason: NOT_IN_LAB },
            { id: "tags", label: "Tags", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </Page>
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
    <Page crumbs={[cwCrumb(go), { label: "Alarms" }]} title="Alarms">
      <SpaceBetween size="l">
        {inAlarm > 0 && (
          <Alert type="error" header={`${plural(inAlarm, "alarm")} in alarm`}>
            Check the target group&apos;s registered targets to see which instances are failing health checks.
          </Alert>
        )}
        <ResourceTable
          label="Alarms"
          title="Alarms"
          rows={rows}
          rowKey={(row) => row.name}
          selected={selected}
          onSelect={setSelected}
          filterPlaceholder="Search"
          filterText={(row) => `${row.name} ${ALARM_STATE_LABELS[row.state]} ${row.conditions}`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <RefreshButton />
              <ActionsMenu
                disabled={!chosen}
                items={[{ label: "Delete", onSelect: chosen ? () => onDelete(chosen.name) : undefined }, { label: "Edit" }]}
              />
              <Button variant="primary" onClick={() => go({ name: "create-alarm" })}>
                Create alarm
              </Button>
            </SpaceBetween>
          }
          emptyTitle="No alarms"
          emptyBody="You don't have any alarms in this Region."
          columns={[
            { id: "name", header: "Name", rowHeader: true, cell: (row) => row.name },
            { id: "state", header: "State", cell: (row) => <Status tone={ALARM_TONES[row.state]}>{ALARM_STATE_LABELS[row.state]}</Status> },
            { id: "updated", header: "Last state update (UTC)", cell: (row) => row.updated },
            { id: "conditions", header: "Conditions", cell: (row) => row.conditions },
            { id: "actions", header: "Actions", cell: (row) => row.actions },
          ]}
        />
        {targetTrackingAlarms(sim).length > 0 && (
          <Box variant="small" color="text-body-secondary">
            Alarms named TargetTracking- are created and managed by your target tracking scaling policies. Don&apos;t edit or delete them.
          </Box>
        )}
      </SpaceBetween>
    </Page>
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
      <LabWizard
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
                <Details
                  columns={2}
                  items={[
                    { label: "Namespace", value: "AWS/ApplicationELB" },
                    { label: "Metric name", value: metric.metric },
                    { label: "LoadBalancer", value: lbDimension(sim, metric.lb) },
                    { label: "TargetGroup", value: tgDimension(sim, metric.tg) },
                    { label: "Current value (simulated)", value: current === null ? "No data" : current },
                  ]}
                />
              ) : (
                <Box color="text-body-secondary">Graph preview appears after you select a metric.</Box>
              )}
              <Box>
                <Button onClick={() => setBrowsing(true)}>{metric ? "Edit" : "Select metric"}</Button>
              </Box>
              {metric && (
                <ColumnLayout columns={2}>
                  <FormField label="Statistic">
                    <Choice
                      value={statistic}
                      onChange={(value) => setStatistic(value as Statistic)}
                      options={STATISTICS.map((item) => ({ value: item, label: item }))}
                    />
                  </FormField>
                  <FormField label="Period">
                    <Choice value={String(period)} onChange={(value) => setPeriod(Number(value))} options={PERIODS} />
                  </FormField>
                </ColumnLayout>
              )}
            </Section>
            {metric && (
              <Section title="Conditions">
                <TileField
                  label="Threshold type"
                  value="static"
                  items={[
                    { value: "static", label: "Static", description: "Use a value as a threshold" },
                    { value: "anomaly", label: "Anomaly detection", description: "Use a band as a threshold", disabled: true },
                  ]}
                />
                <TileField
                  label={`Whenever ${metricName} is...`}
                  columns={2}
                  value={comparison}
                  onChange={setComparison}
                  items={COMPARISONS.map((item) => ({ value: item.value, label: item.label, description: `${item.symbol} threshold` }))}
                />
                <TextField
                  label="than..."
                  description="Define the threshold value. Must be a number."
                  numeric="decimal"
                  value={threshold}
                  onChange={setThreshold}
                />
                <Details columns={1} items={[{ label: "Datapoints to alarm", value: "1 out of 1" }]} />
              </Section>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <Section title="Notification">
              {notes.length === 0 && <Box color="text-body-secondary">No notifications.</Box>}
              {notes.map((note, index) => (
                <Container
                  key={note.key}
                  header={
                    <Header
                      variant="h3"
                      actions={
                        <Button
                          ariaLabel={`Remove notification ${index + 1}`}
                          onClick={() => setNotes(notes.filter((item) => item.key !== note.key))}
                        >
                          Remove
                        </Button>
                      }
                    >
                      Notification {index + 1}
                    </Header>
                  }
                >
                  <SpaceBetween size="l">
                    <TileField
                      label="Alarm state trigger"
                      columns={3}
                      value={note.state}
                      onChange={(state) => patchNote(note.key, { state })}
                      items={[
                        { value: "ALARM", label: "In alarm", description: "The metric or expression is outside of the defined threshold." },
                        { value: "OK", label: "OK", description: "The metric or expression is within the defined threshold." },
                        {
                          value: "INSUFFICIENT_DATA",
                          label: "Insufficient data",
                          description: "The alarm has just started or not enough data is available.",
                        },
                      ]}
                    />
                    <TileField
                      label="Send a notification to the following SNS topic"
                      columns={3}
                      value={note.mode}
                      onChange={(mode) => patchNote(note.key, { mode, error: null })}
                      items={[
                        { value: "existing", label: "Select an existing SNS topic" },
                        { value: "new", label: "Create new topic" },
                        { value: "arn", label: "Use topic ARN to notify other accounts", disabled: true },
                      ]}
                    />
                    {note.mode === "existing" ? (
                      <FormField label="Send a notification to...">
                        <Choice
                          value={note.topic}
                          onChange={(topic) => patchNote(note.key, { topic })}
                          placeholder={sim.topics.length ? "Select an SNS topic" : "No topics available"}
                          options={sim.topics.map((topic) => ({ value: topic.name, label: `${topic.name} (${topic.emails.join(", ")})` }))}
                        />
                      </FormField>
                    ) : (
                      <>
                        <TextField
                          label="Create a new topic..."
                          description="The topic name must be unique. Topic names can include letters, numbers, hyphens and underscores."
                          value={note.newName}
                          onChange={(newName) => patchNote(note.key, { newName })}
                        />
                        <TextField
                          label="Email endpoints that will receive the notification..."
                          description="Add a comma-separated list of email addresses. Each address will be added as a subscription to the topic above."
                          type="email"
                          placeholder="user1@example.com, user2@example.com"
                          value={note.emails}
                          onChange={(emails) => patchNote(note.key, { emails })}
                        />
                        {note.error && <Alert type="error">{note.error}</Alert>}
                        <Box>
                          <Button
                            onClick={() => {
                              const problem = onCreateTopic({ name: note.newName, emails: note.emails });
                              patchNote(note.key, problem ? { error: problem } : { mode: "existing", topic: note.newName.trim(), error: null });
                            }}
                          >
                            Create topic
                          </Button>
                        </Box>
                      </>
                    )}
                  </SpaceBetween>
                </Container>
              ))}
              <Box>
                <Button
                  iconName="add-plus"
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
                  Add notification
                </Button>
              </Box>
            </Section>
            <Section title="Other actions">
              <SpaceBetween direction="horizontal" size="xs">
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Add Lambda action
                </Button>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Add Auto Scaling action
                </Button>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Add EC2 action
                </Button>
                <Button disabled disabledReason={NOT_IN_LAB}>
                  Add Systems Manager action
                </Button>
              </SpaceBetween>
            </Section>
          </>
        )}

        {step === 2 && (
          <Section title="Name and description">
            <TextField label="Alarm name" value={name} onChange={setName} />
            <FormField label="Alarm description - optional" description="Up to 1024 characters.">
              <Textarea rows={3} value={description} onChange={({ detail }) => setDescription(detail.value)} />
            </FormField>
          </Section>
        )}

        {step === 3 && metric && (
          <>
            <DetailsBox
              title="Step 1: Specify metric and conditions"
              items={[
                { label: "Metric", value: `${metric.metric} (${metric.tg})` },
                { label: "Statistic", value: statistic },
                { label: "Period", value: PERIODS.find((item) => Number(item.value) === period)?.label ?? `${period} seconds` },
                { label: "Conditions", value: `${metric.metric} ${comparisonSymbol(comparison)} ${threshold} for 1 datapoints` },
              ]}
            />
            <DetailsBox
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
            <DetailsBox
              title="Step 3: Add name and description"
              items={[
                { label: "Name", value: name.trim() },
                { label: "Description", value: description.trim() || "-" },
              ]}
            />
          </>
        )}
      </LabWizard>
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
    <Button key={label} onClick={onClick} disabled={!onClick} disabledReason={onClick ? undefined : NOT_IN_LAB}>
      {count === null ? label : `${label} (${count})`}
    </Button>
  );

  return (
    <Modal
      visible
      size="large"
      header="Select metric"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!choice} onClick={() => choice && onSelect(choice)}>
              Select metric
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Crumbs
          items={[
            { label: "All", onClick: level === "all" ? undefined : () => setLevel("all") },
            ...(level !== "all" ? [{ label: "ApplicationELB", onClick: level === "elb" ? undefined : () => setLevel("elb") }] : []),
            ...(level === "per-tg" ? [{ label: "Per AppELB, per TG Metrics" }] : []),
          ]}
        />
        {level === "all" && (
          <SpaceBetween size="xs">
            <Box variant="awsui-key-label">AWS namespaces</Box>
            <ColumnLayout columns={3}>
              {tile("ApplicationELB", rows.length, () => setLevel("elb"))}
              {tile("AutoScaling", null)}
              {tile("EC2", null)}
              {tile("Logs", null)}
              {tile("SNS", null)}
              {tile("Usage", null)}
            </ColumnLayout>
          </SpaceBetween>
        )}
        {level === "elb" && (
          <ColumnLayout columns={2}>
            {tile("Per AppELB Metrics", null)}
            {tile("Per AppELB, per AZ Metrics", null)}
            {tile("Per AppELB, per TG Metrics", rows.length, () => setLevel("per-tg"))}
            {tile("Per AppELB, per AZ, per TG Metrics", null)}
          </ColumnLayout>
        )}
        {level === "per-tg" && (
          <ResourceTable
            label="Metrics"
            rows={rows}
            rowKey={(row) => row.key}
            selected={selected}
            onSelect={setSelected}
            filterPlaceholder="Search for any metric, dimension, resource id or account id"
            filterText={(row) => row.metric}
            emptyTitle="No metrics"
            emptyBody="Create an Application Load Balancer first. Its metrics appear here."
            columns={[
              { id: "lb", header: "LoadBalancer", cell: (row) => <Box variant="code">{lbDimension(sim, row.lb)}</Box> },
              { id: "tg", header: "TargetGroup", cell: (row) => <Box variant="code">{tgDimension(sim, row.tg)}</Box> },
              { id: "metric", header: "Metric name", rowHeader: true, cell: (row) => row.metric },
            ]}
          />
        )}
      </SpaceBetween>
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
    <Page
      title="Resilience testing (simulated)"
      description="Modeled on AWS Fault Injection Service. Experiments here only change this simulator, never a real account."
    >
      <SpaceBetween size="l">
        {running && (
          <Alert
            type="warning"
            header={`Experiment ${running.id} is running`}
            action={
              <Button iconName="close" onClick={onStop}>
                Stop experiment
              </Button>
            }
          >
            {running.az} has no power. {plural(running.affected, "instance")} stopped. Open your load balancer&apos;s DNS name to see what
            visitors get.
          </Alert>
        )}
        <Section
          title="Start experiment: Availability Zone power interruption"
          description="Scenario: stops the instances in one Availability Zone and blocks new launches there, like a power loss in that zone."
        >
          <FormField label="Availability Zone" description="The zone to interrupt.">
            <Choice
              value={az}
              onChange={setAz}
              options={AZS.map((zone) => ({ value: zone, label: `${zone} (${plural(inZone(zone), "running instance")})` }))}
            />
          </FormField>
          <Details
            items={[
              { label: "Action", value: "aws:ec2:stop-instances" },
              { label: "Targets", value: `All Auto Scaling group instances in ${az}` },
              { label: "Duration", value: "Until you stop the experiment" },
            ]}
          />
          <Box>
            <Button
              variant="primary"
              iconName="caret-right-filled"
              disabled={Boolean(running)}
              disabledReason={running ? "An experiment is already running" : undefined}
              onClick={() => onStart(az)}
            >
              Start experiment
            </Button>
          </Box>
        </Section>
        <ResourceTable
          label="Experiments"
          title="Experiments"
          rows={sim.experiments}
          rowKey={(experiment) => experiment.id}
          emptyTitle="No experiments"
          emptyBody="Experiments you start appear here."
          columns={[
            { id: "id", header: "Experiment ID", rowHeader: true, cell: (experiment) => <Box variant="code">{experiment.id}</Box> },
            {
              id: "state",
              header: "State",
              cell: (experiment) => (
                <Status tone={experiment.state === "running" ? "pending" : "stopped"}>{experiment.state === "running" ? "Running" : "Stopped"}</Status>
              ),
            },
            { id: "target", header: "Target", cell: (experiment) => `Availability Zone ${experiment.az}` },
            { id: "affected", header: "Instances stopped", cell: (experiment) => experiment.affected },
            { id: "start", header: "Start time", cell: (experiment) => formatTime(experiment.startedAt) },
            { id: "end", header: "End time", cell: (experiment) => (experiment.endedAt ? formatTime(experiment.endedAt) : "-") },
          ]}
        />
      </SpaceBetween>
    </Page>
  );
}
