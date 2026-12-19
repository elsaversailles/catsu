"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  ALERT_AGGREGATIONS,
  ALERT_SIGNALS,
  alertCondition,
  alertFired,
  addHealthProbe,
  AUTOSCALE_METRICS,
  averageCpu,
  browseSite,
  buildRule,
  cancelZoneOutage,
  cpuSeries,
  createAlertRule,
  createInitialVmssState,
  createLoadBalancer,
  createScaleSet,
  defaultAlertRuleInput,
  defaultCreateLbInput,
  defaultCreateScaleSetInput,
  defaultNewLbInput,
  defaultRuleInput,
  deleteHealthProbe,
  deleteLoadBalancer,
  deleteScaleSet,
  ERROR_TAB,
  findLoadBalancer,
  findProbe,
  findScaleSet,
  findSize,
  healthProbeStatus,
  IMAGE,
  instanceHealth,
  instanceStatus,
  MAX_INSTANCES,
  OPERATORS,
  operationLabel,
  operatorLabel,
  operatorSymbol,
  poolMembers,
  poolOf,
  REGION_LABEL,
  RESOURCE_GROUP,
  runningExperiment,
  saveAutoscale,
  saveBackendPool,
  saveLbRule,
  SCALE_OPERATIONS,
  setHealthAndRepair,
  setManualScale,
  SEVERITIES,
  signalValue,
  siteUrl,
  sizeLabel,
  startZoneOutage,
  STATISTICS,
  SUBSCRIPTION,
  validateAlertRule,
  validateCreateLb,
  validateCreateScaleSet,
  validateNewLb,
  validateRule,
  VM_SIZES,
  vmssLabTasks,
  vmssProjectResources,
  VNET,
  ZONES,
  type AlertAggregation,
  type AlertRuleInput,
  type AlertSignal,
  type AlertTab,
  type AutoscaleMetric,
  type AutoscaleRule,
  type AutoscaleRuleInput,
  type AutoscaleSetting,
  type CreateLbInput,
  type CreateScaleSetErrors,
  type CreateScaleSetInput,
  type HealthProtocol,
  type LoadBalancer,
  type NewLbInput,
  type Operator,
  type Orchestration,
  type ScaleOperation,
  type ScaleSet,
  type ScalingMode,
  type SecurityType,
  type Severity,
  type SiteResponse,
  type Statistic,
  type VmssResult,
  type VmssState,
  type Zone,
} from "@/lib/console/vmss-sim";
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { BellIcon, ChevronDownIcon, GridIcon, NetworkGlyph, PlayIcon, PlusIcon, RefreshIcon, ServerGlyph, ShieldGlyph, StopIcon, TrashIcon } from "./icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  formatHourly,
  formatMonthly,
  LabConsoleFrame,
  MetricChart,
  nowIso,
  PageHeading,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  useConsole,
  useLabState,
} from "./kit";
import { Breadcrumbs, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "./ui";

type SetPage = "overview" | "instances" | "networking" | "scaling" | "health";
type LbPage = "overview" | "frontend" | "backend" | "probes" | "rules" | "alerts";

type View =
  | { name: "home" }
  | { name: "vmss-list" }
  | { name: "create-vmss" }
  | { name: "deployment"; deployment: string; resource: string; kind: "vmss" | "lb"; resources: Array<{ name: string; type: string }> }
  | { name: "vmss"; set: string; page: SetPage }
  | { name: "lb-list" }
  | { name: "create-lb" }
  | { name: "lb"; lb: string; page: LbPage }
  | { name: "create-alert"; lb: string }
  | { name: "chaos" };

type Dialog =
  | { kind: "browse"; lb: string; url: string; response: SiteResponse }
  | { kind: "probe"; lb: string }
  | { kind: "rule"; lb: string; rule: string | null }
  | { kind: "pool"; lb: string; pool: string | null }
  | { kind: "delete-vmss"; set: string }
  | { kind: "delete-lb"; lb: string }
  | null;

type Go = (view: View) => void;

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const setsCrumb = (go: Go) => ({ label: "Virtual machine scale sets", onClick: () => go({ name: "vmss-list" }) });
const lbsCrumb = (go: Go) => ({ label: "Load balancers", onClick: () => go({ name: "lb-list" }) });

const zonesText = (zones: Zone[]) => (zones.length === 0 ? "None" : zones.join(", "));
const toInt = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
const refresh = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />;

export function ScaleSetConsole() {
  const [sim, setSim] = useLabState<VmssState>(createInitialVmssState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "home" }, {
    entries: { vmss: { name: "vmss-list" }, lb: { name: "lb-list" }, chaos: { name: "chaos" } },
    isHome: (view) => view.name === "home",
  });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => vmssLabTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: VmssResult, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    if (next) {
      go(next, success ? { kind: "success", message: success } : null);
    } else {
      setFlash(success ? { kind: "success", message: success } : null);
    }
    return null;
  }

  function browse(lbName: string) {
    const lb = findLoadBalancer(sim, lbName);
    if (!lb) {
      return;
    }
    const result = browseSite(sim, lbName);
    setSim(result.state);
    setDialog({ kind: "browse", lb: lbName, url: siteUrl(lb), response: result.response });
  }

  const set = view.name === "vmss" ? findScaleSet(sim, view.set) : undefined;
  const lb = view.name === "lb" || view.name === "create-alert" ? findLoadBalancer(sim, view.lb) : undefined;

  let navTitle = "Cloud Sim portal";
  let navGroups: NavGroup[];
  if (view.name === "vmss" && set) {
    navTitle = set.name;
    const open = (page: SetPage) => go({ name: "vmss", set: set.name, page });
    const page = view.page;
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
        ],
      },
      {
        label: "Settings",
        items: [
          { label: "Instances", active: page === "instances", onSelect: () => open("instances") },
          { label: "Networking", active: page === "networking", onSelect: () => open("networking") },
          { label: "Scaling", active: page === "scaling", onSelect: () => open("scaling") },
          { label: "Disks" },
          { label: "Operating system" },
          { label: "Security" },
          { label: "Health and repair", active: page === "health", onSelect: () => open("health") },
          { label: "Configuration" },
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All scale sets", onSelect: () => go({ name: "vmss-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if ((view.name === "lb" || view.name === "create-alert") && lb) {
    navTitle = lb.name;
    const open = (page: LbPage) => go({ name: "lb", lb: lb.name, page });
    const page = view.name === "lb" ? view.page : "alerts";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
        ],
      },
      {
        label: "Settings",
        items: [
          { label: "Frontend IP configuration", active: page === "frontend", onSelect: () => open("frontend") },
          { label: "Backend pools", active: page === "backend", onSelect: () => open("backend") },
          { label: "Health probes", active: page === "probes", onSelect: () => open("probes") },
          { label: "Load balancing rules", active: page === "rules", onSelect: () => open("rules") },
          { label: "Inbound NAT rules" },
          { label: "Outbound rules" },
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      {
        label: "Monitoring",
        items: [
          { label: "Insights" },
          { label: "Alerts", active: page === "alerts", onSelect: () => open("alerts") },
          { label: "Metrics" },
          { label: "Diagnostic settings" },
          { label: "Logs" },
        ],
      },
      { label: "Navigate", items: [{ label: "All load balancers", onSelect: () => go({ name: "lb-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else {
    const name = view.name;
    navGroups = [
      {
        label: "Services",
        items: [
          { label: "Home", active: name === "home", onSelect: () => go({ name: "home" }) },
          { label: "Virtual machine scale sets", active: name === "vmss-list" || name === "create-vmss", onSelect: () => go({ name: "vmss-list" }) },
          { label: "Load balancers", active: name === "lb-list" || name === "create-lb", onSelect: () => go({ name: "lb-list" }) },
          { label: "Chaos Studio (simulated)", active: name === "chaos", onSelect: () => go({ name: "chaos" }) },
          { label: "Virtual machines" },
          { label: "Virtual networks" },
          { label: "Resource groups" },
          { label: "Application gateways" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Activity log" }, { label: "Cost Management + Billing" }] },
    ];
  }

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView sim={sim} go={go} />;
      break;
    case "vmss-list":
      content = <ScaleSetListView sim={sim} go={go} />;
      break;
    case "create-vmss":
      content = (
        <CreateScaleSetView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const resources = [{ name, type: "Microsoft.Compute/virtualMachineScaleSets" }];
            if (input.lbMode === "azure" && input.newLb && input.newLb.name === input.lbName) {
              resources.push({ name: input.newLb.name.trim(), type: "Microsoft.Network/loadBalancers" });
              if (input.newLb.type === "Public") {
                resources.push({ name: `${input.newLb.name.trim()}-publicip`, type: "Microsoft.Network/publicIPAddresses" });
              }
            }
            resources.push({ name: `${VNET.name}-nic01`, type: "Network interface configuration" });
            return run(createScaleSet(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `CreateVmss-${name}`,
              resource: name,
              kind: "vmss",
              resources,
            });
          }}
        />
      );
      break;
    case "deployment":
      content = (
        <DeploymentComplete
          deploymentName={view.deployment}
          resourceGroup={RESOURCE_GROUP}
          subscription={SUBSCRIPTION}
          resources={view.resources}
          onOpen={() =>
            go(view.kind === "vmss" ? { name: "vmss", set: view.resource, page: "overview" } : { name: "lb", lb: view.resource, page: "overview" })
          }
        />
      );
      break;
    case "vmss":
      content = set ? (
        <ScaleSetView
          key={`${set.name}-${view.page}`}
          sim={sim}
          set={set}
          page={view.page}
          go={go}
          onDelete={() => setDialog({ kind: "delete-vmss", set: set.name })}
          onManualScale={(count) => run(setManualScale(sim, set.name, count), `Successfully updated the instance count of '${set.name}' to ${count}.`)}
          onSaveAutoscale={(setting) => run(saveAutoscale(sim, set.name, setting), `Successfully saved the autoscale setting '${setting.name.trim()}'.`)}
          onSaveHealth={(input) => run(setHealthAndRepair(sim, set.name, input), `Successfully saved health and repair settings for '${set.name}'.`)}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "lb-list":
      content = <LoadBalancerListView sim={sim} go={go} />;
      break;
    case "create-lb":
      content = (
        <CreateLoadBalancerView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const resources = [{ name, type: "Microsoft.Network/loadBalancers" }];
            if (input.type === "Public") {
              resources.push({ name: input.publicIpName.trim(), type: "Microsoft.Network/publicIPAddresses" });
            }
            return run(createLoadBalancer(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `CreateLoadBalancer-${name}`,
              resource: name,
              kind: "lb",
              resources,
            });
          }}
        />
      );
      break;
    case "lb":
      content = lb ? (
        <LoadBalancerView
          sim={sim}
          lb={lb}
          page={view.page}
          go={go}
          onBrowse={() => browse(lb.name)}
          onDelete={() => setDialog({ kind: "delete-lb", lb: lb.name })}
          onAddProbe={() => setDialog({ kind: "probe", lb: lb.name })}
          onDeleteProbe={(probe) => {
            const error = run(deleteHealthProbe(sim, lb.name, probe), `Deleted health probe '${probe}'.`);
            if (error) {
              setFlash({ kind: "error", message: error });
            }
          }}
          onRule={(rule) => setDialog({ kind: "rule", lb: lb.name, rule })}
          onPool={(pool) => setDialog({ kind: "pool", lb: lb.name, pool })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "create-alert":
      content = lb ? (
        <CreateAlertView
          sim={sim}
          lb={lb}
          go={go}
          onCreate={(input) =>
            run(createAlertRule(sim, input, nowIso()), `Successfully created alert rule '${input.name.trim()}'.`, { name: "lb", lb: lb.name, page: "alerts" })
          }
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "chaos":
      content = (
        <ChaosView
          sim={sim}
          go={go}
          onStart={(zone) => {
            const result = startZoneOutage(sim, zone, nowIso());
            if (!result.ok) {
              setFlash({ kind: "error", message: result.error });
              return;
            }
            const experiment = runningExperiment(result.state)!;
            run(
              result,
              `Experiment started. Zone ${zone} is down: ${experiment.affected} instance${experiment.affected === 1 ? "" : "s"} stopped responding.`,
            );
          }}
          onCancel={() => run(cancelZoneOutage(sim, nowIso()), "Experiment cancelled. The zone is back and its instances are running again.")}
        />
      );
      break;
  }

  const closeDialog = () => setDialog(null);
  const dialogLb = dialog && "lb" in dialog ? findLoadBalancer(sim, dialog.lb) : undefined;

  return (
    <LabConsoleFrame
      labId="high-availability"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel="Virtual Machine Scale Sets"
      productIcon={<NetworkGlyph width={14} height={14} />}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => vmssProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "browse" && <BrowseDialog url={dialog.url} response={dialog.response} onClose={closeDialog} />}
      {dialog?.kind === "probe" && dialogLb && (
        <ProbePanel
          lb={dialogLb}
          onClose={closeDialog}
          onAdd={(input) => {
            const error = run(addHealthProbe(sim, dialogLb.name, input), `Successfully added health probe '${input.name.trim()}'.`);
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "rule" && dialogLb && (
        <RulePanel
          lb={dialogLb}
          ruleName={dialog.rule}
          onClose={closeDialog}
          onSave={(input) => {
            const name = dialog.rule ?? input.name.trim();
            const error = run(
              saveLbRule(sim, dialogLb.name, input, dialog.rule),
              dialog.rule ? `Successfully saved load balancing rule '${name}'.` : `Successfully added load balancing rule '${name}'.`,
            );
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "pool" && dialogLb && (
        <PoolPanel
          sim={sim}
          lb={dialogLb}
          poolName={dialog.pool}
          onClose={closeDialog}
          onSave={(input) => {
            const error = run(
              saveBackendPool(sim, dialogLb.name, input, Boolean(dialog.pool)),
              `Successfully saved backend pool '${input.name.trim()}'.`,
            );
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "delete-vmss" && (
        <ConfirmDialog
          title={`Delete ${dialog.set}`}
          description={<p>Deleting the scale set deletes all of its VM instances. It is removed from any load balancer backend pool.</p>}
          phrase={dialog.set}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteScaleSet(sim, dialog.set), `Deleted virtual machine scale set '${dialog.set}'.`, { name: "vmss-list" });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete-lb" && (
        <ConfirmDialog
          title={`Delete ${dialog.lb}`}
          description={<p>Deleting the load balancer removes its frontend IP configuration, backend pools, health probes, rules and alert rules.</p>}
          phrase={dialog.lb}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteLoadBalancer(sim, dialog.lb), `Deleted load balancer '${dialog.lb}'.`, { name: "lb-list" });
            setDialog(null);
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared pieces                                                          */
/* ---------------------------------------------------------------------- */

function NotFound({ go }: { go: Go }) {
  return (
    <Alert kind="error" title="Resource not found">
      The resource no longer exists.{" "}
      <button type="button" className="font-semibold underline" onClick={() => go({ name: "home" })}>
        Go to Home
      </button>
    </Alert>
  );
}

/** A command with a dropdown, like "+ Create" on the Alerts page. */
function CommandMenu({ label, items }: { label: string; items: Array<{ label: string; onClick?: () => void }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0]"
      >
        {label}
        <ChevronDownIcon width={14} height={14} />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-20 mt-1 min-w-[200px] rounded-lg border border-[#d7e2f2] bg-white py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={!item.onClick}
              title={item.onClick ? undefined : "Not part of this lab"}
              onClick={() => {
                setOpen(false);
                item.onClick?.();
              }}
              className="block w-full px-3 py-1.5 text-left text-[13px] text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectDetails() {
  return (
    <FormSection title="Project details" description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize and manage all your resources.">
      <Field id="subscription" label="Subscription">
        <Select id="subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
      </Field>
      <Field id="resource-group" label="Resource group">
        <Select id="resource-group" value={RESOURCE_GROUP} onChange={() => undefined} options={[{ value: RESOURCE_GROUP, label: RESOURCE_GROUP }]} />
      </Field>
    </FormSection>
  );
}

function RegionField({ id }: { id: string }) {
  return (
    <Field id={id} label="Region">
      <Select
        id={id}
        value="eastus"
        onChange={() => undefined}
        options={[
          { value: "eastus", label: "(US) East US" },
          { value: "westus2", label: "(US) West US 2", disabled: true },
          { value: "westeurope", label: "(Europe) West Europe", disabled: true },
          { value: "southeastasia", label: "(Asia Pacific) Southeast Asia", disabled: true },
        ]}
      />
    </Field>
  );
}

function ReviewSection({ title, items }: { title: string; items: Array<[string, ReactNode]> }) {
  return (
    <Card title={title} className="mt-4">
      <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
        {items.map(([label, value]) => (
          <KeyValue key={label} label={label}>
            {value}
          </KeyValue>
        ))}
      </dl>
    </Card>
  );
}

function NumberInput({ id, value, onChange, invalid }: { id: string; value: string; onChange: (value: string) => void; invalid?: boolean }) {
  return (
    <TextInput
      id={id}
      inputMode="numeric"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-invalid={invalid || undefined}
      autoComplete="off"
    />
  );
}

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ sim, go }: { sim: VmssState; go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View | null }> = [
    { label: "Virtual machine scale sets", icon: <ServerGlyph width={22} height={22} />, view: { name: "vmss-list" } },
    { label: "Load balancers", icon: <NetworkGlyph width={22} height={22} />, view: { name: "lb-list" } },
    { label: "Chaos Studio (simulated)", icon: <ShieldGlyph width={22} height={22} />, view: { name: "chaos" } },
    { label: "Monitor", icon: <BellIcon width={22} height={22} />, view: null },
    { label: "Resource groups", icon: <GridIcon width={22} height={22} />, view: null },
    { label: "Virtual networks", icon: <NetworkGlyph width={22} height={22} />, view: null },
  ];
  const recent = [
    ...sim.scaleSets.map((item) => ({ name: item.name, type: "Virtual machine scale set", view: { name: "vmss", set: item.name, page: "overview" } as View })),
    ...sim.loadBalancers.map((item) => ({ name: item.name, type: "Load balancer", view: { name: "lb", lb: item.name, page: "overview" } as View })),
  ];
  return (
    <div>
      <PageHeading title="Home" description={`${SUBSCRIPTION}. Resource group ${RESOURCE_GROUP} and virtual network ${VNET.name} (${VNET.cidr}) are ready in ${REGION_LABEL}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-2 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3 lg:grid-cols-6">
          {services.map((service) => (
            <button
              key={service.label}
              type="button"
              disabled={!service.view}
              title={service.view ? undefined : "Not part of this lab"}
              onClick={() => service.view && go(service.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              <span className={`grid size-11 place-items-center rounded-lg ${service.view ? "bg-[#2453d4] text-white" : "bg-[#eef2f7] text-[#a7b2c2]"}`}>
                {service.icon}
              </span>
              {service.label}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Resources" description="Recent">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Recent resources" className="w-full min-w-[420px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Name</th>
                <th scope="col" className="px-3 py-2">Type</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((item) => (
                <tr key={item.name} className="border-b border-[#eef2f7] last:border-b-0">
                  <td className="px-5 py-2.5">
                    <RowLink onClick={() => go(item.view)}>{item.name}</RowLink>
                  </td>
                  <td className="px-3 py-2.5 text-[#334a68]">{item.type}</td>
                </tr>
              ))}
              <tr className="border-b border-[#eef2f7] last:border-b-0">
                <td className="px-5 py-2.5 text-[#536780]">{RESOURCE_GROUP}</td>
                <td className="px-3 py-2.5 text-[#334a68]">Resource group</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 text-[#536780]">{VNET.name}</td>
                <td className="px-3 py-2.5 text-[#334a68]">Virtual network</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Virtual machine scale sets                                             */
/* ---------------------------------------------------------------------- */

function ScaleSetListView({ sim, go }: { sim: VmssState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Virtual machine scale sets" }]} />
      <PageHeading title="Virtual machine scale sets" description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "create-vmss" })} />
        <Command label="Manage view" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Assign tags" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Virtual machine scale sets"
        rows={sim.scaleSets}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={820}
        emptyTitle="No virtual machine scale sets to display"
        emptyBody="A scale set runs identical VM instances that you can spread across availability zones and grow or shrink with demand."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "create-vmss" })}>
            Create
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "vmss", set: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Resource group", text: (row) => row.resourceGroup, cell: (row) => row.resourceGroup },
          { header: "Location", text: () => REGION_LABEL, cell: () => REGION_LABEL },
          { header: "Orchestration mode", text: (row) => row.orchestration, cell: (row) => row.orchestration },
          { header: "Instances", cell: (row) => row.capacity },
          { header: "Availability zones", text: (row) => zonesText(row.zones), cell: (row) => zonesText(row.zones) },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
      />
    </div>
  );
}

const ERROR_FIELDS: Record<keyof CreateScaleSetErrors, string> = {
  name: "Virtual machine scale set name",
  adminUsername: "Username",
  password: "Password",
  keyPairName: "Key pair name",
  instanceCount: "Instance count",
  loadBalancer: "Load balancing",
  health: "Health",
};

type VmssTab = "basics" | "spot" | "disks" | "networking" | "management" | "health" | "advanced" | "tags" | "review";

function CreateScaleSetView({
  sim,
  go,
  onCreate,
}: {
  sim: VmssState;
  go: Go;
  onCreate: (input: CreateScaleSetInput) => string | null;
}) {
  const defaults = defaultCreateScaleSetInput();
  const [tab, setTab] = useState<VmssTab>("basics");
  const [name, setName] = useState("");
  const [zones, setZones] = useState<Zone[]>([]);
  const [orchestration, setOrchestration] = useState<Orchestration>(defaults.orchestration);
  const [securityType, setSecurityType] = useState<SecurityType>(defaults.securityType);
  const [scalingMode, setScalingMode] = useState<ScalingMode>("manual");
  const [count, setCount] = useState("2");
  const [minimum, setMinimum] = useState("1");
  const [maximum, setMaximum] = useState("10");
  const [size, setSize] = useState(defaults.size);
  const [authType, setAuthType] = useState<"ssh" | "password">("ssh");
  const [username, setUsername] = useState(defaults.adminUsername);
  const [keyPair, setKeyPair] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [lbMode, setLbMode] = useState<"none" | "azure">("none");
  const [lbName, setLbName] = useState("");
  const [pool, setPool] = useState("");
  const [newLb, setNewLb] = useState<NewLbInput | null>(null);
  const [lbPanel, setLbPanel] = useState(false);
  const [healthOn, setHealthOn] = useState(false);
  const [healthProtocol, setHealthProtocol] = useState<HealthProtocol>("HTTP");
  const [healthPort, setHealthPort] = useState("80");
  const [healthPath, setHealthPath] = useState("/");
  const [repairs, setRepairs] = useState(false);
  const [grace, setGrace] = useState("30");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const keyPairName = keyPair ?? (name.trim() ? `${name.trim()}_key` : "");
  const existingLb = findLoadBalancer(sim, lbName);
  const input: CreateScaleSetInput = {
    name,
    zones,
    orchestration,
    securityType,
    scalingMode,
    instanceCount: toInt(count),
    autoscaleMin: toInt(minimum),
    autoscaleMax: toInt(maximum),
    size,
    authType,
    adminUsername: username,
    keyPairName,
    password,
    confirmPassword,
    lbMode,
    lbName,
    backendPool: newLb && newLb.name === lbName ? "bepool" : pool,
    newLb,
    health: { enabled: healthOn, protocol: healthProtocol, port: toInt(healthPort), path: healthPath },
    automaticRepairs: repairs,
    repairGracePeriod: toInt(grace),
  };
  const errors = validateCreateScaleSet(sim, input);
  const valid = Object.values(errors).every((error) => !error);
  const show = (key: keyof CreateScaleSetErrors) => (visited ? errors[key] : null);
  const vmSize = findSize(size);
  const instanceTotal = scalingMode === "none" ? 0 : Number.isFinite(input.instanceCount) ? input.instanceCount : 0;

  const enabled = new Set<VmssTab>(["basics", "networking", "health", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["spot", "Spot"],
      ["disks", "Disks"],
      ["networking", "Networking"],
      ["management", "Management"],
      ["health", "Health"],
      ["advanced", "Advanced"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[VmssTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));

  function changeTab(next: VmssTab) {
    if (next === "review") {
      setVisited(true);
    }
    setTab(next);
  }

  const lbOptions = [
    { value: "", label: "Select a load balancer" },
    ...sim.loadBalancers.map((item) => ({ value: item.name, label: item.name })),
    ...(newLb ? [{ value: newLb.name, label: `(new) ${newLb.name}` }] : []),
  ];

  return (
    <>
      <AzureCreateWizard<VmssTab>
        title="Create a virtual machine scale set"
        breadcrumbs={[homeCrumb(go), setsCrumb(go), { label: "Create a virtual machine scale set" }]}
        tabs={tabs}
        tab={tab}
        onTab={changeTab}
        valid={valid}
        onCreate={() => setSubmitError(onCreate(input))}
        onCancel={() => go({ name: "vmss-list" })}
      >
        {tab === "basics" && (
          <>
            <p className="text-[13px] leading-6 text-[#334a68]">
              Azure virtual machine scale sets let you create and manage a group of load balanced VMs. The number of VM instances can
              automatically increase or decrease in response to demand or a defined schedule.
            </p>
            <ProjectDetails />
            <FormSection title="Scale set details">
              <Field
                id="vmss-name"
                label="Virtual machine scale set name"
                error={show("name")}
              >
                <TextInput
                  id="vmss-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSubmitError(null);
                  }}
                  placeholder="vmss-web"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(show("name")) || undefined}
                />
              </Field>
              <RegionField id="vmss-region" />
              <fieldset>
                <legend className="text-[13px] font-semibold text-[#142d4e]">Availability zone</legend>
                <p className="mt-0.5 text-[12.5px] leading-5 text-[#536780]">
                  Leave every zone clear for a regional scale set, or pick the zones Azure spreads the instances across.
                </p>
                <div className="mt-2 flex flex-wrap gap-4">
                  {ZONES.map((zone) => (
                    <Checkbox
                      key={zone}
                      label={`Zone ${zone}`}
                      checked={zones.includes(zone)}
                      onChange={(on) => setZones((current) => (on ? ZONES.filter((item) => item === zone || current.includes(item)) : current.filter((item) => item !== zone)))}
                    />
                  ))}
                </div>
                <div className="mt-3">
                  {zones.length >= 2 ? (
                    <Alert kind="info">
                      Zone-redundant: instances are spread evenly across zones {zones.join(", ")}. Each zone is a separate datacenter with its own
                      power, cooling and network, so one zone failing leaves the others running.
                    </Alert>
                  ) : zones.length === 1 ? (
                    <Alert kind="warning">
                      Zonal: every instance runs in zone {zones[0]}. If that zone has an outage, all of them go down. Select two or more zones for
                      zone redundancy. You can&apos;t change the zones after the scale set is created.
                    </Alert>
                  ) : (
                    <Alert kind="info">
                      No infrastructure redundancy required: Azure chooses where the instances run, which can be the same datacenter. Zones
                      can&apos;t be added after the scale set is created.
                    </Alert>
                  )}
                </div>
              </fieldset>
            </FormSection>
            <FormSection title="Orchestration">
              <RadioCards<Orchestration>
                legend="Orchestration mode"
                name="orchestration"
                value={orchestration}
                onChange={setOrchestration}
                options={[
                  {
                    value: "Flexible",
                    label: "Flexible",
                    badge: "Recommended",
                    description: "Achieve high availability at scale with identical or multiple virtual machine types.",
                  },
                  { value: "Uniform", label: "Uniform", description: "Optimized for large scale stateless workloads with identical instances." },
                ]}
              />
              <Field id="security-type" label="Security type">
                <Select
                  id="security-type"
                  value={securityType}
                  onChange={(value) => setSecurityType(value as SecurityType)}
                  options={[
                    { value: "Standard", label: "Standard" },
                    { value: "TrustedLaunch", label: "Trusted launch virtual machines" },
                    { value: "Confidential", label: "Confidential virtual machines", disabled: true },
                  ]}
                />
              </Field>
            </FormSection>
            <FormSection title="Scaling">
              <RadioCards<ScalingMode>
                legend="Scaling mode"
                name="scaling-mode"
                value={scalingMode}
                onChange={setScalingMode}
                columns={1}
                options={[
                  { value: "manual", label: "Manually update the capacity", description: "Maintain a fixed number of instances." },
                  { value: "autoscale", label: "Autoscaling", description: "Scale the capacity in or out based on CPU, with limits you set." },
                  { value: "none", label: "No scaling profile", description: "Create the scale set without instances, and add VMs later." },
                ]}
              />
              {scalingMode === "manual" && (
                <Field id="instance-count" label="Instance count" description={`From 0 to ${MAX_INSTANCES} in this sandbox.`} error={show("instanceCount")}>
                  <NumberInput id="instance-count" value={count} onChange={setCount} invalid={Boolean(show("instanceCount"))} />
                </Field>
              )}
              {scalingMode === "autoscale" && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field id="autoscale-default" label="Default instance count">
                    <NumberInput id="autoscale-default" value={count} onChange={setCount} />
                  </Field>
                  <Field id="autoscale-min" label="Minimum">
                    <NumberInput id="autoscale-min" value={minimum} onChange={setMinimum} />
                  </Field>
                  <Field id="autoscale-max" label="Maximum">
                    <NumberInput id="autoscale-max" value={maximum} onChange={setMaximum} />
                  </Field>
                  {show("instanceCount") && (
                    <div className="sm:col-span-3">
                      <Alert kind="error">{show("instanceCount")}</Alert>
                    </div>
                  )}
                  <p className="text-[12.5px] text-[#536780] sm:col-span-3">
                    Adds scale out (CPU greater than 70%, increase by 1) and scale in (CPU less than 30%, decrease by 1) rules you can edit later.
                  </p>
                </div>
              )}
            </FormSection>
            <FormSection title="Instance details">
              <Field id="vmss-image" label="Image">
                <Select
                  id="vmss-image"
                  value={IMAGE}
                  onChange={() => undefined}
                  options={[
                    { value: IMAGE, label: IMAGE },
                    { value: "ubuntu-22", label: "Ubuntu Server 22.04 LTS - x64 Gen2", disabled: true },
                    { value: "windows-2022", label: "Windows Server 2022 Datacenter: Azure Edition - x64 Gen2", disabled: true },
                  ]}
                />
              </Field>
              <p className="-mt-3 text-[12.5px] text-[#536780]">The image runs a small web server on port 80 (configured by the lab).</p>
              <Field
                id="vmss-size"
                label="Size"
                description={`Simulated pay-as-you-go price: ${formatHourly(vmSize.price)} per instance (${formatMonthly(vmSize.price)}/month).`}
              >
                <Select id="vmss-size" value={size} onChange={setSize} options={VM_SIZES.map((item) => ({ value: item.name, label: sizeLabel(item) }))} />
              </Field>
            </FormSection>
            <FormSection title="Administrator account">
              <RadioCards<"ssh" | "password">
                legend="Authentication type"
                name="auth-type"
                value={authType}
                onChange={setAuthType}
                options={[
                  { value: "ssh", label: "SSH public key" },
                  { value: "password", label: "Password" },
                ]}
              />
              <Field id="admin-username" label="Username" error={show("adminUsername")}>
                <TextInput
                  id="admin-username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="off"
                  aria-invalid={Boolean(show("adminUsername")) || undefined}
                />
              </Field>
              {authType === "ssh" ? (
                <>
                  <Field id="ssh-source" label="SSH public key source">
                    <Select
                      id="ssh-source"
                      value="generate"
                      onChange={() => undefined}
                      options={[
                        { value: "generate", label: "Generate new key pair" },
                        { value: "existing", label: "Use existing key stored in Azure", disabled: true },
                        { value: "public", label: "Use existing public key", disabled: true },
                      ]}
                    />
                  </Field>
                  <Field id="key-pair-name" label="Key pair name" error={show("keyPairName")}>
                    <TextInput id="key-pair-name" value={keyPairName} onChange={(event) => setKeyPair(event.target.value)} autoComplete="off" />
                  </Field>
                </>
              ) : (
                <>
                  <Field id="admin-password" label="Password" error={show("password")}>
                    <TextInput id="admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
                  </Field>
                  <Field id="admin-password-confirm" label="Confirm password">
                    <TextInput
                      id="admin-password-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                </>
              )}
            </FormSection>
          </>
        )}

        {tab === "networking" && (
          <>
            <p className="text-[13px] leading-6 text-[#334a68]">
              Define network connectivity for your scale set by configuring network interface card (NIC) settings. You can also place the scale set
              behind a load balancer.
            </p>
            <FormSection title="Virtual network configuration">
              <Field id="vnet" label="Virtual network">
                <Select id="vnet" value={VNET.name} onChange={() => undefined} options={[{ value: VNET.name, label: `${VNET.name} (${VNET.cidr})` }]} />
              </Field>
              <div className="overflow-x-auto rounded-lg border border-[#d7e2f2]">
                <table aria-label="Network interfaces" className="w-full min-w-[520px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                      <th scope="col" className="px-3 py-2">Name</th>
                      <th scope="col" className="px-3 py-2">Subnet</th>
                      <th scope="col" className="px-3 py-2">Public IP address</th>
                      <th scope="col" className="px-3 py-2">NIC network security group</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="px-3 py-2">{VNET.name}-nic01</td>
                      <td className="px-3 py-2">
                        {VNET.subnet} ({VNET.subnetCidr})
                      </td>
                      <td className="px-3 py-2">Disabled</td>
                      <td className="px-3 py-2">Basic</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </FormSection>
            <FormSection title="Load balancing" description="You can place this scale set in the backend pool of an existing Azure load balancing solution.">
              <RadioCards<"none" | "azure" | "appgw">
                legend="Load balancing options"
                name="lb-mode"
                value={lbMode}
                onChange={(value) => value !== "appgw" && setLbMode(value)}
                columns={1}
                options={[
                  { value: "none", label: "None" },
                  {
                    value: "azure",
                    label: "Azure load balancer",
                    description: "Supports all TCP/UDP network traffic, port-forwarding, and outbound flows.",
                  },
                  {
                    value: "appgw",
                    label: "Application gateway",
                    description: "Web traffic load balancer for HTTP/HTTPS with URL-based routing and SSL termination.",
                    disabled: true,
                  },
                ]}
              />
              {lbMode === "azure" && (
                <>
                  <div>
                    <Field id="select-lb" label="Select a load balancer" error={show("loadBalancer")}>
                      <Select
                        id="select-lb"
                        value={lbName}
                        onChange={(value) => {
                          setLbName(value);
                          setPool(findLoadBalancer(sim, value)?.pools.find((item) => !item.scaleSet)?.name ?? "");
                        }}
                        options={lbOptions}
                      />
                    </Field>
                    <Button variant="link" className="mt-1" onClick={() => setLbPanel(true)}>
                      Create a load balancer
                    </Button>
                  </div>
                  {lbName && (
                    <Field id="select-pool" label="Select a backend pool">
                      {existingLb ? (
                        <Select
                          id="select-pool"
                          value={pool}
                          onChange={setPool}
                          options={[{ value: "", label: "Select a backend pool" }, ...existingLb.pools.map((item) => ({ value: item.name, label: item.name }))]}
                        />
                      ) : (
                        <Select id="select-pool" value="bepool" onChange={() => undefined} options={[{ value: "bepool", label: "(new) bepool" }]} />
                      )}
                    </Field>
                  )}
                </>
              )}
            </FormSection>
          </>
        )}

        {tab === "health" && (
          <>
            <FormSection
              title="Health"
              description="Application health monitoring checks each instance by calling the app. Unhealthy instances can be repaired automatically."
            >
              <Checkbox
                label="Enable application health monitoring"
                description="Uses the application health extension on each instance."
                checked={healthOn}
                onChange={setHealthOn}
              />
              {healthOn && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field id="health-protocol" label="Protocol">
                    <Select
                      id="health-protocol"
                      value={healthProtocol}
                      onChange={(value) => setHealthProtocol(value as HealthProtocol)}
                      options={["HTTP", "HTTPS", "TCP"].map((value) => ({ value, label: value }))}
                    />
                  </Field>
                  <Field id="health-port" label="Port number">
                    <NumberInput id="health-port" value={healthPort} onChange={setHealthPort} />
                  </Field>
                  {healthProtocol !== "TCP" && (
                    <Field id="health-path" label="Path">
                      <TextInput id="health-path" value={healthPath} onChange={(event) => setHealthPath(event.target.value)} autoComplete="off" />
                    </Field>
                  )}
                </div>
              )}
            </FormSection>
            <FormSection title="Recovery">
              <Checkbox
                label="Automatic repairs"
                description="Replaces instances that the health monitoring reports as unhealthy, after the grace period."
                checked={repairs}
                onChange={setRepairs}
              />
              {repairs && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="repair-action" label="Repair action">
                    <Select
                      id="repair-action"
                      value="Replace"
                      onChange={() => undefined}
                      options={[
                        { value: "Replace", label: "Replace" },
                        { value: "Restart", label: "Restart", disabled: true },
                        { value: "Reimage", label: "Reimage", disabled: true },
                      ]}
                    />
                  </Field>
                  <Field id="repair-grace" label="Grace period (min)" description="From 10 to 90 minutes.">
                    <NumberInput id="repair-grace" value={grace} onChange={setGrace} />
                  </Field>
                </div>
              )}
              {show("health") && <Alert kind="error">{show("health")}</Alert>}
            </FormSection>
          </>
        )}

        {tab === "review" && (
          <>
            {!valid && (
              <Alert kind="error">
                <ul className="list-disc pl-4">
                  {(Object.keys(errors) as Array<keyof CreateScaleSetErrors>)
                    .filter((key) => errors[key])
                    .map((key) => (
                      <li key={key}>
                        {ERROR_TAB[key] === "basics" ? "Basics" : ERROR_TAB[key] === "networking" ? "Networking" : "Health"} &gt; {ERROR_FIELDS[key]}:{" "}
                        {errors[key]}
                      </li>
                    ))}
                </ul>
              </Alert>
            )}
            <Card title="Cost" className="mt-1">
              <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
                {instanceTotal} × {vmSize.name}: simulated price {formatHourly(vmSize.price * instanceTotal)} ({formatMonthly(vmSize.price * instanceTotal)}/month).
                Nothing is billed in this lab.
              </p>
            </Card>
            <ReviewSection
              title="Basics"
              items={[
                ["Subscription", SUBSCRIPTION],
                ["Resource group", RESOURCE_GROUP],
                ["Virtual machine scale set name", name.trim() || "-"],
                ["Region", REGION_LABEL],
                ["Availability zone", zones.length ? zones.map((zone) => `Zone ${zone}`).join(", ") : "None"],
                ["Orchestration mode", orchestration],
                ["Security type", securityType === "TrustedLaunch" ? "Trusted launch virtual machines" : "Standard"],
                [
                  "Scaling",
                  scalingMode === "manual"
                    ? `Manual, ${count} instance${count === "1" ? "" : "s"}`
                    : scalingMode === "autoscale"
                      ? `Autoscaling, default ${count}, min ${minimum}, max ${maximum}`
                      : "No scaling profile",
                ],
                ["Image", IMAGE],
                ["Size", sizeLabel(vmSize)],
                ["Username", username],
              ]}
            />
            <ReviewSection
              title="Networking"
              items={[
                ["Virtual network", VNET.name],
                ["Load balancer", lbMode === "azure" && lbName ? `${lbName}${newLb?.name === lbName ? " (new)" : ""}` : "None"],
                ["Backend pool", lbMode === "azure" && lbName ? input.backendPool || "-" : "-"],
              ]}
            />
            <ReviewSection
              title="Health"
              items={[
                ["Application health monitoring", healthOn ? `Enabled, ${healthProtocol} port ${healthPort}${healthProtocol === "TCP" ? "" : ` ${healthPath}`}` : "Disabled"],
                ["Automatic repairs", repairs ? `Enabled, grace period ${grace} min` : "Disabled"],
              ]}
            />
            {submitError && <Alert kind="error">{submitError}</Alert>}
          </>
        )}
      </AzureCreateWizard>

      {lbPanel && (
        <NewLbPanel
          sim={sim}
          initial={newLb ?? defaultNewLbInput(name)}
          onClose={() => setLbPanel(false)}
          onCreate={(lbInput) => {
            setNewLb(lbInput);
            setLbName(lbInput.name);
            setLbPanel(false);
          }}
        />
      )}
    </>
  );
}

function NewLbPanel({
  sim,
  initial,
  onClose,
  onCreate,
}: {
  sim: VmssState;
  initial: NewLbInput;
  onClose: () => void;
  onCreate: (input: NewLbInput) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [type, setType] = useState(initial.type);
  const [protocol, setProtocol] = useState(initial.protocol);
  const [frontendPort, setFrontendPort] = useState(String(initial.frontendPort));
  const [backendPort, setBackendPort] = useState(String(initial.backendPort));
  const [natStart, setNatStart] = useState(String(initial.natFrontendPortStart));
  const [natBackend, setNatBackend] = useState(String(initial.natBackendPort));
  const [error, setError] = useState<string | null>(null);

  function create() {
    const input: NewLbInput = {
      name: name.trim(),
      type,
      protocol,
      frontendPort: toInt(frontendPort),
      backendPort: toInt(backendPort),
      natFrontendPortStart: toInt(natStart),
      natBackendPort: toInt(natBackend),
    };
    const problem = validateNewLb(sim, input);
    setError(problem);
    if (!problem) {
      onCreate(input);
    }
  }

  return (
    <Modal
      title="Create a load balancer"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={create}>
            Create
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[12.5px] leading-5 text-[#536780]">
          Azure creates a Standard load balancer with a frontend IP, a backend pool for the scale set, a TCP health probe, a load balancing rule
          and an inbound NAT rule.
        </p>
        <Field id="new-lb-name" label="Load balancer name">
          <TextInput id="new-lb-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <RadioCards<"Public" | "Internal">
          legend="Type"
          name="new-lb-type"
          value={type}
          onChange={setType}
          options={[
            { value: "Public", label: "Public" },
            { value: "Internal", label: "Internal" },
          ]}
        />
        <RadioCards<"TCP" | "UDP">
          legend="Protocol"
          name="new-lb-protocol"
          value={protocol}
          onChange={setProtocol}
          options={[
            { value: "TCP", label: "TCP" },
            { value: "UDP", label: "UDP" },
          ]}
        />
        <p className="text-[13px] font-semibold">Rules</p>
        <p className="-mt-3 text-[12.5px] font-semibold text-[#536780]">Load balancer rule</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="new-lb-frontend-port" label="Frontend port">
            <NumberInput id="new-lb-frontend-port" value={frontendPort} onChange={setFrontendPort} />
          </Field>
          <Field id="new-lb-backend-port" label="Backend port">
            <NumberInput id="new-lb-backend-port" value={backendPort} onChange={setBackendPort} />
          </Field>
        </div>
        <p className="text-[12.5px] font-semibold text-[#536780]">Inbound NAT rule</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="new-lb-nat-start" label="Frontend port range start">
            <NumberInput id="new-lb-nat-start" value={natStart} onChange={setNatStart} />
          </Field>
          <Field id="new-lb-nat-backend" label="Backend port (NAT)">
            <NumberInput id="new-lb-nat-backend" value={natBackend} onChange={setNatBackend} />
          </Field>
        </div>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* A scale set                                                            */
/* ---------------------------------------------------------------------- */

const PAGE_TITLES: Record<SetPage, string> = {
  overview: "",
  instances: "Instances",
  networking: "Networking",
  scaling: "Scaling",
  health: "Health and repair",
};

function ScaleSetView({
  sim,
  set,
  page,
  go,
  onDelete,
  onManualScale,
  onSaveAutoscale,
  onSaveHealth,
}: {
  sim: VmssState;
  set: ScaleSet;
  page: SetPage;
  go: Go;
  onDelete: () => void;
  onManualScale: (count: number) => string | null;
  onSaveAutoscale: (setting: AutoscaleSetting) => string | null;
  onSaveHealth: (input: { health: ScaleSet["health"]; automaticRepairs: boolean; repairGracePeriod: number }) => string | null;
}) {
  const title = PAGE_TITLES[page] ? `${set.name} | ${PAGE_TITLES[page]}` : set.name;
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle="Virtual machine scale set"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), setsCrumb(go), { label: set.name }]}
      />
      {page === "overview" && <ScaleSetOverview sim={sim} set={set} go={go} onDelete={onDelete} />}
      {page === "instances" && <InstancesPage set={set} />}
      {page === "networking" && <ScaleSetNetworking sim={sim} set={set} go={go} />}
      {page === "scaling" && <ScalingPage set={set} onManualScale={onManualScale} onSaveAutoscale={onSaveAutoscale} />}
      {page === "health" && <HealthRepairPage set={set} onSave={onSaveHealth} />}
    </div>
  );
}

function ScaleSetOverview({ sim, set, go, onDelete }: { sim: VmssState; set: ScaleSet; go: Go; onDelete: () => void }) {
  const size = findSize(set.size);
  const running = set.instances.filter((instance) => instanceStatus(instance) === "Running").length;
  const front = poolOf(sim, set.name);
  const cpu = averageCpu(set);
  return (
    <>
      <CommandBar>
        <Command label="Start" icon={<PlayIcon width={14} height={14} />} />
        <Command label="Restart" />
        <Command label="Stop" icon={<StopIcon width={14} height={14} />} />
        <Command label="Reimage" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        <Command label="Upgrade" />
        {refresh}
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Resource group", value: set.resourceGroup },
          { label: "Status", value: `${running} out of ${set.instances.length} running` },
          { label: "Location", value: REGION_LABEL },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Availability zones", value: zonesText(set.zones) },
          { label: "Orchestration mode", value: set.orchestration },
          { label: "Operating system", value: "Linux (ubuntu 24.04)" },
          { label: "Size", value: `${size.name} (${size.vcpus} vcpu${size.vcpus === 1 ? "" : "s"}, ${size.memoryGiB} GiB memory)` },
          { label: "Instances", value: `${set.capacity} (${running} running)` },
          { label: "Scaling", value: set.autoscale ? "Custom autoscale" : "Manual scale" },
          {
            label: "Load balancer",
            value: front ? (
              <RowLink onClick={() => go({ name: "lb", lb: front.lb.name, page: "overview" })}>{front.lb.name}</RowLink>
            ) : (
              "None"
            ),
          },
          { label: "Public IP address", value: front && front.lb.type === "Public" ? front.lb.frontend.ip : "-" },
          { label: "Created", value: formatDate(set.createdAt) },
          { label: "Simulated price", value: `${formatHourly(size.price * set.capacity)} for ${set.capacity} instance${set.capacity === 1 ? "" : "s"}` },
        ]}
      />
      <MetricChart
        title="CPU (average)"
        points={cpuSeries(set)}
        labels={["60 min ago", "30 min ago", "Now"]}
        summary={cpu === null ? "No running instances." : `Percentage CPU, average across working instances: ${cpu}% (simulated)`}
      />
    </>
  );
}

function InstancesPage({ set }: { set: ScaleSet }) {
  return (
    <>
      <CommandBar>
        <Command label="Start" icon={<PlayIcon width={14} height={14} />} />
        <Command label="Restart" />
        <Command label="Stop" icon={<StopIcon width={14} height={14} />} />
        <Command label="Reimage" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} />
        <Command label="Upgrade" />
        <Command label="Protect" />
        {refresh}
      </CommandBar>
      <DataTable
        variant="azure"
        label="Instances"
        rows={set.instances}
        rowKey={(row) => row.name}
        filterPlaceholder="Search virtual machine instances"
        minWidth={760}
        emptyTitle="No instances"
        emptyBody="Set the instance count in Scaling to add VM instances."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium text-[#142d4e]">{row.name}</span> },
          { header: "Computer name", text: (row) => row.computerName, cell: (row) => row.computerName },
          {
            header: "Status",
            text: (row) => instanceStatus(row),
            cell: (row) => {
              const status = instanceStatus(row);
              return <StatusIndicator tone={status === "Running" ? "ok" : status === "Deleting" ? "pending" : "error"}>{status}</StatusIndicator>;
            },
          },
          {
            header: "Health state",
            text: (row) => instanceHealth(set, row) ?? "",
            cell: (row) => {
              const health = instanceHealth(set, row);
              return health ? <StatusIndicator tone={health === "Healthy" ? "ok" : "error"}>{health}</StatusIndicator> : <span className="text-[#8b98aa]">-</span>;
            },
          },
          { header: "Provisioning state", text: (row) => row.provisioning, cell: (row) => row.provisioning },
          { header: "Availability zone", text: (row) => row.zone ?? "", cell: (row) => row.zone ?? "-" },
        ]}
      />
      {!set.health.enabled && (
        <p className="mt-2 text-[12.5px] text-[#536780]">Health state is empty because application health monitoring is off (Health and repair).</p>
      )}
    </>
  );
}

function ScaleSetNetworking({ sim, set, go }: { sim: VmssState; set: ScaleSet; go: Go }) {
  const front = poolOf(sim, set.name);
  return (
    <>
      <CommandBar>
        <Command label="Attach network interface" />
        <Command label="Load balancing" onClick={() => go({ name: "lb-list" })} />
        {refresh}
      </CommandBar>
      <DetailsCard
        title={`Network interface: ${VNET.name}-nic01`}
        items={[
          { label: "Virtual network", value: VNET.name },
          { label: "Subnet", value: `${VNET.subnet} (${VNET.subnetCidr})` },
          { label: "Public IP address", value: "Disabled" },
        ]}
      />
      <Card title="Load balancing">
        <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
          {front ? (
            <dl className="grid gap-4 sm:grid-cols-3">
              <KeyValue label="Load balancer">
                <RowLink onClick={() => go({ name: "lb", lb: front.lb.name, page: "overview" })}>{front.lb.name}</RowLink>
              </KeyValue>
              <KeyValue label="Backend pool">{front.pool.name}</KeyValue>
              <KeyValue label="Frontend IP address">{front.lb.frontend.ip}</KeyValue>
            </dl>
          ) : (
            <p>
              This scale set isn&apos;t behind a load balancer. Open a load balancer&apos;s Backend pools page to add it, or create a load balancer.
            </p>
          )}
        </div>
      </Card>
    </>
  );
}

function ruleSummary(rule: AutoscaleRule): string {
  return `(${rule.aggregation}) ${rule.metric} ${operatorSymbol(rule.operator)} ${rule.threshold}`;
}

function ScalingPage({
  set,
  onManualScale,
  onSaveAutoscale,
}: {
  set: ScaleSet;
  onManualScale: (count: number) => string | null;
  onSaveAutoscale: (setting: AutoscaleSetting) => string | null;
}) {
  const current = set.autoscale;
  const [mode, setMode] = useState<"manual" | "custom">(current ? "custom" : "manual");
  const [count, setCount] = useState(String(set.capacity));
  const [settingName, setSettingName] = useState(current?.name ?? `${set.name}-Autoscale`);
  const [scaleMode, setScaleMode] = useState<"metric" | "count">(current?.scaleMode ?? "metric");
  const [rules, setRules] = useState<AutoscaleRule[]>(current?.rules ?? []);
  const [minimum, setMinimum] = useState(String(current?.minimum ?? set.capacity));
  const [maximum, setMaximum] = useState(String(current?.maximum ?? set.capacity));
  const [defaultCount, setDefaultCount] = useState(String(current?.default ?? set.capacity));
  const [fixedCount, setFixedCount] = useState(String(current?.fixedCount ?? set.capacity));
  const [panel, setPanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextId, setNextId] = useState(1);

  function save() {
    if (mode === "manual") {
      setError(onManualScale(toInt(count)));
      return;
    }
    setError(
      onSaveAutoscale({
        name: settingName,
        scaleMode,
        rules,
        minimum: toInt(minimum),
        maximum: toInt(maximum),
        default: toInt(defaultCount),
        fixedCount: toInt(fixedCount),
      }),
    );
  }

  const hasScaleIn = rules.some((rule) => !rule.operation.startsWith("Increase"));

  return (
    <>
      <CommandBar>
        <Command label="Save" onClick={save} />
        <Command label="Discard" onClick={() => undefined} />
        {refresh}
        <Command label="Logs" />
      </CommandBar>
      <Tabs
        label="Scaling"
        active="configure"
        onChange={() => undefined}
        tabs={[
          { id: "configure", label: "Configure" },
          { id: "history", label: "Run history", disabled: true },
          { id: "json", label: "JSON", disabled: true },
          { id: "notify", label: "Notify", disabled: true },
        ]}
      />
      <Card title="Choose how to scale your resource" className="mb-4">
        <div className="border-t border-[#eef2f7] px-5 py-4">
          <RadioCards<"manual" | "custom">
            legend="Scaling method"
            name="scale-method"
            value={mode}
            onChange={(value) => {
              setMode(value);
              setError(null);
            }}
            options={[
              { value: "manual", label: "Manual scale", description: "Maintain a fixed instance count." },
              { value: "custom", label: "Custom autoscale", description: "Scale on any schedule, based on any metrics." },
            ]}
          />
        </div>
      </Card>

      {mode === "manual" ? (
        <Card title="Manual scale" className="mb-4">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <Field id="manual-count" label="Instance count" description={`From 0 to ${MAX_INSTANCES} in this sandbox.`}>
              <NumberInput id="manual-count" value={count} onChange={setCount} />
            </Field>
            {current && (
              <p className="mt-3 text-[12.5px] text-[#536780]">Saving manual scale turns off the custom autoscale setting {current.name}.</p>
            )}
          </div>
        </Card>
      ) : (
        <>
          <Card className="mb-4">
            <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
              <Field id="autoscale-name" label="Autoscale setting name">
                <TextInput id="autoscale-name" value={settingName} onChange={(event) => setSettingName(event.target.value)} autoComplete="off" />
              </Field>
              <Field id="autoscale-rg" label="Resource group">
                <Select id="autoscale-rg" value={RESOURCE_GROUP} onChange={() => undefined} options={[{ value: RESOURCE_GROUP, label: RESOURCE_GROUP }]} disabled />
              </Field>
              <Checkbox label="Predictive autoscale" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
            </div>
          </Card>
          <Card title="Default" description="Auto created default scale condition" className="mb-4">
            <div className="space-y-5 border-t border-[#eef2f7] px-5 py-4">
              <Alert kind="warning">
                The very last or default recurrence rule cannot be deleted. Instead, you can disable autoscale to turn off autoscale.
              </Alert>
              <RadioCards<"metric" | "count">
                legend="Scale mode"
                name="scale-mode"
                value={scaleMode}
                onChange={setScaleMode}
                options={[
                  { value: "metric", label: "Scale based on a metric" },
                  { value: "count", label: "Scale to a specific instance count" },
                ]}
              />
              {scaleMode === "metric" ? (
                <>
                  <div>
                    <p className="text-[13px] font-semibold">Rules</p>
                    {rules.length === 0 ? (
                      <p className="mt-1 text-[13px] text-[#536780]">
                        No metric rules defined; click Add a rule to scale out and scale in your instances based on rules.
                      </p>
                    ) : (
                      <div className="mt-2 overflow-x-auto rounded-lg border border-[#d7e2f2]">
                        <table aria-label="Scale rules" className="w-full min-w-[560px] text-left text-[13px]">
                          <thead>
                            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                              <th scope="col" className="px-3 py-2">Scale out / in</th>
                              <th scope="col" className="px-3 py-2">When</th>
                              <th scope="col" className="px-3 py-2">Action</th>
                              <th scope="col" className="px-3 py-2">
                                <span className="sr-only">Delete</span>
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rules.map((rule) => (
                              <tr key={rule.id} className="border-b border-[#eef2f7] last:border-b-0">
                                <td className="px-3 py-2 font-medium">{rule.operation.startsWith("Increase") ? "Scale out" : "Scale in"}</td>
                                <td className="px-3 py-2">
                                  {ruleSummary(rule)} for {rule.duration} minutes
                                </td>
                                <td className="px-3 py-2">
                                  {operationLabel(rule.operation)} {rule.count}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    aria-label={`Delete rule: ${ruleSummary(rule)}`}
                                    onClick={() => setRules((items) => items.filter((item) => item.id !== rule.id))}
                                    className="grid size-7 place-items-center rounded-md text-[#4b607a] hover:bg-[#eef2f7]"
                                  >
                                    <TrashIcon width={14} height={14} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <Button variant="link" className="mt-2" onClick={() => setPanel(true)}>
                      <PlusIcon width={14} height={14} /> Add a rule
                    </Button>
                    {rules.length > 0 && !hasScaleIn && (
                      <div className="mt-2">
                        <Alert kind="warning">It is recommended to have at least one scale in rule. Without one, the instance count never comes back down.</Alert>
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold">Instance limits</p>
                    <div className="mt-2 grid gap-4 sm:grid-cols-3">
                      <Field id="limit-min" label="Minimum">
                        <NumberInput id="limit-min" value={minimum} onChange={setMinimum} />
                      </Field>
                      <Field id="limit-max" label="Maximum">
                        <NumberInput id="limit-max" value={maximum} onChange={setMaximum} />
                      </Field>
                      <Field id="limit-default" label="Default">
                        <NumberInput id="limit-default" value={defaultCount} onChange={setDefaultCount} />
                      </Field>
                    </div>
                  </div>
                </>
              ) : (
                <Field id="fixed-count" label="Instance count">
                  <NumberInput id="fixed-count" value={fixedCount} onChange={setFixedCount} />
                </Field>
              )}
              <KeyValue label="Schedule">This scale condition is executed when none of the other scale condition(s) match.</KeyValue>
            </div>
          </Card>
          <div className="mb-4">
            <Button disabled title="Not part of this lab">
              + Add a scale condition
            </Button>
          </div>
        </>
      )}
      {error && <Alert kind="error">{error}</Alert>}

      {panel && (
        <ScaleRulePanel
          set={set}
          onClose={() => setPanel(false)}
          onAdd={(rule) => {
            setRules((items) => [...items, buildRule(rule, `rule-${nextId}`)]);
            setNextId((value) => value + 1);
            setPanel(false);
          }}
        />
      )}
    </>
  );
}

function ScaleRulePanel({ set, onClose, onAdd }: { set: ScaleSet; onClose: () => void; onAdd: (rule: AutoscaleRuleInput) => void }) {
  const defaults = defaultRuleInput();
  const [metric, setMetric] = useState<AutoscaleMetric>(defaults.metric);
  const [statistic, setStatistic] = useState<Statistic>(defaults.statistic);
  const [operator, setOperator] = useState<Operator>(defaults.operator);
  const [threshold, setThreshold] = useState(defaults.threshold);
  const [duration, setDuration] = useState(String(defaults.duration));
  const [aggregation, setAggregation] = useState<Statistic>(defaults.aggregation);
  const [operation, setOperation] = useState<ScaleOperation>(defaults.operation);
  const [cooldown, setCooldown] = useState(String(defaults.cooldown));
  const [count, setCount] = useState(String(defaults.count));
  const [error, setError] = useState<string | null>(null);
  const cpu = averageCpu(set);

  function add() {
    const input: AutoscaleRuleInput = {
      metric,
      statistic,
      operator,
      threshold,
      duration: toInt(duration),
      aggregation,
      operation,
      count: toInt(count),
      cooldown: toInt(cooldown),
    };
    const problem = validateRule(input);
    setError(problem);
    if (!problem) {
      onAdd(input);
    }
  }

  return (
    <Modal
      title="Scale rule"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={add}>
            Add
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="metric-source" label="Metric source">
          <Select
            id="metric-source"
            value="current"
            onChange={() => undefined}
            options={[
              { value: "current", label: `Current resource (${set.name})` },
              { value: "storage", label: "Storage queue", disabled: true },
              { value: "servicebus", label: "Service Bus queue", disabled: true },
              { value: "other", label: "Other resource", disabled: true },
            ]}
          />
        </Field>
        <KeyValue label="Resource type">Virtual machine scale sets</KeyValue>
        <p className="text-[13px] font-semibold">Criteria</p>
        <Field id="metric-namespace" label="Metric namespace">
          <Select id="metric-namespace" value="host" onChange={() => undefined} options={[{ value: "host", label: "Virtual Machine Host" }]} />
        </Field>
        <Field id="metric-name" label="Metric name" description={metric === "Percentage CPU" && cpu !== null ? `Current average: ${cpu}% (simulated)` : undefined}>
          <Select id="metric-name" value={metric} onChange={(value) => setMetric(value as AutoscaleMetric)} options={AUTOSCALE_METRICS.map((value) => ({ value, label: value }))} />
        </Field>
        <KeyValue label="Time grain (minutes)">1</KeyValue>
        <Field id="time-grain-statistic" label="Time grain statistic">
          <Select id="time-grain-statistic" value={statistic} onChange={(value) => setStatistic(value as Statistic)} options={STATISTICS.map((value) => ({ value, label: value }))} />
        </Field>
        <Field id="rule-operator" label="Operator">
          <Select id="rule-operator" value={operator} onChange={(value) => setOperator(value as Operator)} options={OPERATORS.map((item) => ({ value: item.value, label: item.label }))} />
        </Field>
        <Field id="rule-threshold" label={`Metric threshold to trigger scale action${metric === "Percentage CPU" ? " (%)" : ""}`}>
          <TextInput id="rule-threshold" inputMode="decimal" value={threshold} onChange={(event) => setThreshold(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="rule-duration" label="Duration (minutes)">
          <NumberInput id="rule-duration" value={duration} onChange={setDuration} />
        </Field>
        <Field id="time-aggregation" label="Time aggregation">
          <Select id="time-aggregation" value={aggregation} onChange={(value) => setAggregation(value as Statistic)} options={STATISTICS.map((value) => ({ value, label: value }))} />
        </Field>
        <p className="text-[13px] font-semibold">Action</p>
        <Field id="rule-operation" label="Operation">
          <Select
            id="rule-operation"
            value={operation}
            onChange={(value) => setOperation(value as ScaleOperation)}
            options={SCALE_OPERATIONS.map((item) => ({ value: item.value, label: item.label }))}
          />
        </Field>
        <Field id="rule-cooldown" label="Cool down (minutes)">
          <NumberInput id="rule-cooldown" value={cooldown} onChange={setCooldown} />
        </Field>
        <Field id="rule-count" label={operation.includes("Percent") ? "Percentage" : "Instance count"}>
          <NumberInput id="rule-count" value={count} onChange={setCount} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function HealthRepairPage({
  set,
  onSave,
}: {
  set: ScaleSet;
  onSave: (input: { health: ScaleSet["health"]; automaticRepairs: boolean; repairGracePeriod: number }) => string | null;
}) {
  const [enabled, setEnabled] = useState(set.health.enabled);
  const [protocol, setProtocol] = useState<HealthProtocol>(set.health.protocol);
  const [port, setPort] = useState(String(set.health.port));
  const [path, setPath] = useState(set.health.path || "/");
  const [repairs, setRepairs] = useState(set.automaticRepairs);
  const [grace, setGrace] = useState(String(set.repairGracePeriod));
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <CommandBar>
        <Command
          label="Save"
          onClick={() =>
            setError(onSave({ health: { enabled, protocol, port: toInt(port), path }, automaticRepairs: repairs, repairGracePeriod: toInt(grace) }))
          }
        />
        <Command label="Discard" onClick={() => undefined} />
      </CommandBar>
      <Card title="Application health monitoring" className="mb-4">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <Checkbox label="Enable application health monitoring" checked={enabled} onChange={setEnabled} />
          {enabled && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="hr-protocol" label="Protocol">
                <Select id="hr-protocol" value={protocol} onChange={(value) => setProtocol(value as HealthProtocol)} options={["HTTP", "HTTPS", "TCP"].map((value) => ({ value, label: value }))} />
              </Field>
              <Field id="hr-port" label="Port number">
                <NumberInput id="hr-port" value={port} onChange={setPort} />
              </Field>
              {protocol !== "TCP" && (
                <Field id="hr-path" label="Path">
                  <TextInput id="hr-path" value={path} onChange={(event) => setPath(event.target.value)} autoComplete="off" />
                </Field>
              )}
            </div>
          )}
        </div>
      </Card>
      <Card title="Automatic repair policy" className="mb-4">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <Checkbox
            label="Enable automatic repairs"
            description="Replaces instances that application health monitoring reports as unhealthy."
            checked={repairs}
            onChange={setRepairs}
          />
          {repairs && (
            <Field id="hr-grace" label="Grace period (minutes)" description="From 10 to 90 minutes.">
              <NumberInput id="hr-grace" value={grace} onChange={setGrace} />
            </Field>
          )}
        </div>
      </Card>
      {error && <Alert kind="error">{error}</Alert>}
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Load balancers                                                         */
/* ---------------------------------------------------------------------- */

function LoadBalancerListView({ sim, go }: { sim: VmssState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Load balancers" }]} />
      <PageHeading title="Load balancers" description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "create-lb" })} />
        <Command label="Manage view" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Assign tags" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Load balancers"
        rows={sim.loadBalancers}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        emptyTitle="No load balancers to display"
        emptyBody="A load balancer spreads incoming traffic across healthy instances in its backend pool."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "create-lb" })}>
            Create load balancer
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "lb", lb: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Resource group", text: (row) => row.resourceGroup, cell: (row) => row.resourceGroup },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "SKU", cell: (row) => row.sku },
          { header: "Type", text: (row) => row.type, cell: (row) => row.type },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
      />
    </div>
  );
}

type LbWizardTab = "basics" | "frontend" | "backend" | "inbound" | "outbound" | "tags" | "review";

function CreateLoadBalancerView({ sim, go, onCreate }: { sim: VmssState; go: Go; onCreate: (input: CreateLbInput) => string | null }) {
  const [tab, setTab] = useState<LbWizardTab>("basics");
  const [form, setForm] = useState<CreateLbInput>(defaultCreateLbInput);
  const [ipTouched, setIpTouched] = useState(false);
  const [ports, setPorts] = useState({ frontend: "80", backend: "80", probe: "80", interval: "5" });
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const input: CreateLbInput = {
    ...form,
    publicIpName: ipTouched ? form.publicIpName : form.name.trim() ? `${form.name.trim()}-ip` : "",
    frontendPort: toInt(ports.frontend),
    backendPort: toInt(ports.backend),
    probePort: toInt(ports.probe),
    probeInterval: toInt(ports.interval),
  };
  const errors = validateCreateLb(sim, input);
  const valid = Object.values(errors).every((error) => !error);
  const update = (change: Partial<CreateLbInput>) => setForm((current) => ({ ...current, ...change }));
  const show = (key: keyof typeof errors) => (visited || tab === "review" ? errors[key] : null);

  const enabled = new Set<LbWizardTab>(["basics", "frontend", "backend", "inbound", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["frontend", "Frontend IP configuration"],
      ["backend", "Backend pools"],
      ["inbound", "Inbound rules"],
      ["outbound", "Outbound rules"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[LbWizardTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));

  return (
    <AzureCreateWizard<LbWizardTab>
      title="Create load balancer"
      breadcrumbs={[homeCrumb(go), lbsCrumb(go), { label: "Create load balancer" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(input))}
      onCancel={() => go({ name: "lb-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Azure Load Balancer is a layer 4 load balancer that distributes incoming traffic among healthy virtual machine instances. Health probes
            monitor the instances, and traffic isn&apos;t sent to instances that fail them.
          </p>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field id="lb-name" label="Name" error={show("basics")}>
              <TextInput id="lb-name" value={form.name} onChange={(event) => update({ name: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <RegionField id="lb-region" />
            <RadioCards<"Standard" | "Gateway" | "Basic">
              legend="SKU"
              name="lb-sku"
              value="Standard"
              onChange={() => undefined}
              columns={3}
              options={[
                { value: "Standard", label: "Standard", description: "Zone-redundant, with a 99.99% SLA." },
                { value: "Gateway", label: "Gateway", description: "For network virtual appliances.", disabled: true },
                { value: "Basic", label: "Basic", description: "Retired.", disabled: true },
              ]}
            />
            <RadioCards<"Public" | "Internal">
              legend="Type"
              name="lb-type"
              value={form.type}
              onChange={(type) => update({ type })}
              options={[
                { value: "Public", label: "Public", description: "Reachable from the internet through a public IP address." },
                { value: "Internal", label: "Internal", description: "Only reachable from inside the virtual network." },
              ]}
            />
            <RadioCards<"Regional" | "Global">
              legend="Tier"
              name="lb-tier"
              value="Regional"
              onChange={() => undefined}
              options={[
                { value: "Regional", label: "Regional" },
                { value: "Global", label: "Global", disabled: true },
              ]}
            />
          </FormSection>
        </>
      )}
      {tab === "frontend" && (
        <FormSection title="Frontend IP configuration" description="A frontend IP configuration is the address clients connect to.">
          <Field id="frontend-name" label="Name">
            <TextInput id="frontend-name" value={form.frontendName} onChange={(event) => update({ frontendName: event.target.value })} autoComplete="off" />
          </Field>
          {form.type === "Public" ? (
            <Field id="public-ip-name" label="Public IP address" description="Create new. A Standard, zone-redundant static public IP address." error={show("frontend")}>
              <TextInput
                id="public-ip-name"
                value={input.publicIpName}
                onChange={(event) => {
                  setIpTouched(true);
                  update({ publicIpName: event.target.value });
                }}
                autoComplete="off"
              />
            </Field>
          ) : (
            <KeyValue label="Virtual network">{`${VNET.name} / ${VNET.subnet}`}</KeyValue>
          )}
          {form.type === "Internal" && show("frontend") && <Alert kind="error">{show("frontend")}</Alert>}
        </FormSection>
      )}
      {tab === "backend" && (
        <FormSection title="Backend pools" description="A backend pool is the set of instances that receive the traffic.">
          <Field id="pool-name" label="Name" error={show("backend")}>
            <TextInput id="pool-name" value={form.poolName} onChange={(event) => update({ poolName: event.target.value })} autoComplete="off" />
          </Field>
          <KeyValue label="Virtual network">{VNET.name}</KeyValue>
          <KeyValue label="Backend Pool Configuration">NIC</KeyValue>
          <Field id="pool-vmss" label="Virtual machine scale set">
            <Select
              id="pool-vmss"
              value={form.scaleSet}
              onChange={(scaleSet) => update({ scaleSet })}
              options={[{ value: "", label: "None (add later)" }, ...sim.scaleSets.map((item) => ({ value: item.name, label: item.name }))]}
            />
          </Field>
        </FormSection>
      )}
      {tab === "inbound" && (
        <FormSection title="Load balancing rule" description="A rule sends traffic arriving on a frontend port to the backend pool, using a health probe to skip unhealthy instances.">
          <Checkbox label="Add a load balancing rule" checked={form.addRule} onChange={(addRule) => update({ addRule })} />
          {form.addRule && (
            <>
              <Field id="rule-name" label="Name">
                <TextInput id="rule-name" value={form.ruleName} onChange={(event) => update({ ruleName: event.target.value })} autoComplete="off" />
              </Field>
              <KeyValue label="Protocol">TCP</KeyValue>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="rule-port" label="Port">
                  <NumberInput id="rule-port" value={ports.frontend} onChange={(frontend) => setPorts((value) => ({ ...value, frontend }))} />
                </Field>
                <Field id="rule-backend-port" label="Backend port">
                  <NumberInput id="rule-backend-port" value={ports.backend} onChange={(backend) => setPorts((value) => ({ ...value, backend }))} />
                </Field>
              </div>
              <p className="text-[13px] font-semibold">Health probe (create new)</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="new-probe-name" label="Name">
                  <TextInput id="new-probe-name" value={form.probeName} onChange={(event) => update({ probeName: event.target.value })} autoComplete="off" />
                </Field>
                <Field id="new-probe-protocol" label="Protocol">
                  <Select
                    id="new-probe-protocol"
                    value={form.probeProtocol}
                    onChange={(value) => update({ probeProtocol: value as HealthProtocol })}
                    options={["TCP", "HTTP", "HTTPS"].map((value) => ({ value, label: value }))}
                  />
                </Field>
                <Field id="new-probe-port" label="Port">
                  <NumberInput id="new-probe-port" value={ports.probe} onChange={(probe) => setPorts((value) => ({ ...value, probe }))} />
                </Field>
                {form.probeProtocol !== "TCP" && (
                  <Field id="new-probe-path" label="Path">
                    <TextInput id="new-probe-path" value={form.probePath} onChange={(event) => update({ probePath: event.target.value })} autoComplete="off" />
                  </Field>
                )}
                <Field id="new-probe-interval" label="Interval (seconds)">
                  <NumberInput id="new-probe-interval" value={ports.interval} onChange={(interval) => setPorts((value) => ({ ...value, interval }))} />
                </Field>
              </div>
            </>
          )}
          {show("inbound") && <Alert kind="error">{show("inbound")}</Alert>}
        </FormSection>
      )}
      {tab === "review" && (
        <>
          {!valid && (
            <Alert kind="error">
              <ul className="list-disc pl-4">
                {(Object.keys(errors) as Array<keyof typeof errors>)
                  .filter((key) => errors[key])
                  .map((key) => (
                    <li key={key}>{errors[key]}</li>
                  ))}
              </ul>
            </Alert>
          )}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Name", form.name.trim() || "-"],
              ["Region", REGION_LABEL],
              ["SKU", "Standard"],
              ["Type", form.type],
              ["Tier", "Regional"],
            ]}
          />
          <ReviewSection
            title="Configuration"
            items={[
              ["Frontend IP configuration", `${form.frontendName}${form.type === "Public" ? ` (${input.publicIpName || "-"})` : ""}`],
              ["Backend pool", `${form.poolName}${form.scaleSet ? `: ${form.scaleSet}` : ""}`],
              [
                "Load balancing rule",
                form.addRule
                  ? `${form.ruleName}: TCP ${ports.frontend} to ${ports.backend}, probe ${form.probeName} (${form.probeProtocol}:${ports.probe}${form.probeProtocol === "TCP" ? "" : form.probePath})`
                  : "None",
              ],
            ]}
          />
          {submitError && <Alert kind="error">{submitError}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

const LB_PAGE_TITLES: Record<LbPage, string> = {
  overview: "",
  frontend: "Frontend IP configuration",
  backend: "Backend pools",
  probes: "Health probes",
  rules: "Load balancing rules",
  alerts: "Alerts",
};

function LoadBalancerView({
  sim,
  lb,
  page,
  go,
  onBrowse,
  onDelete,
  onAddProbe,
  onDeleteProbe,
  onRule,
  onPool,
}: {
  sim: VmssState;
  lb: LoadBalancer;
  page: LbPage;
  go: Go;
  onBrowse: () => void;
  onDelete: () => void;
  onAddProbe: () => void;
  onDeleteProbe: (probe: string) => void;
  onRule: (rule: string | null) => void;
  onPool: (pool: string | null) => void;
}) {
  const title = LB_PAGE_TITLES[page] ? `${lb.name} | ${LB_PAGE_TITLES[page]}` : lb.name;
  return (
    <div>
      <ResourceHeader
        title={title}
        subtitle="Load balancer"
        icon={<NetworkGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), lbsCrumb(go), { label: lb.name }]}
      />
      {page === "overview" && <LbOverview sim={sim} lb={lb} go={go} onBrowse={onBrowse} onDelete={onDelete} />}
      {page === "frontend" && <FrontendPage lb={lb} />}
      {page === "backend" && <BackendPoolsPage sim={sim} lb={lb} onPool={onPool} />}
      {page === "probes" && <ProbesPage lb={lb} onAdd={onAddProbe} onDelete={onDeleteProbe} />}
      {page === "rules" && <RulesPage lb={lb} onRule={onRule} />}
      {page === "alerts" && <AlertsPage sim={sim} lb={lb} go={go} />}
    </div>
  );
}

function LbOverview({ sim, lb, go, onBrowse, onDelete }: { sim: VmssState; lb: LoadBalancer; go: Go; onBrowse: () => void; onDelete: () => void }) {
  const status = healthProbeStatus(sim, lb.name);
  const firstRule = lb.rules[0];
  const firstProbe = lb.probes[0];
  const sets = lb.pools.filter((pool) => pool.scaleSet).length;
  return (
    <>
      <CommandBar>
        <Command label="Browse" onClick={onBrowse} title={`Open http://${lb.frontend.ip}/ in a simulated browser`} />
        <Command label="Move" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
        {refresh}
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Resource group", value: lb.resourceGroup },
          { label: "Backend pool", value: `${lb.pools[0]?.name ?? "-"} (${sets} virtual machine scale set${sets === 1 ? "" : "s"})` },
          { label: "Location", value: REGION_LABEL },
          { label: "Health probe", value: firstProbe ? `${firstProbe.name} (${firstProbe.protocol}:${firstProbe.port}${firstProbe.path})` : "-" },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Load balancing rule", value: firstRule ? `${firstRule.name} (${firstRule.protocol}/${firstRule.frontendPort})` : "-" },
          { label: "SKU", value: `${lb.sku} (${lb.tier})` },
          { label: "Inbound NAT rules", value: lb.natRules.length ? `${lb.natRules.length} (${lb.natRules[0].frontendPortStart}+ to ${lb.natRules[0].backendPort})` : "-" },
          { label: lb.type === "Public" ? "Public IP address" : "Private IP address", value: lb.frontend.ip },
          { label: "Type", value: lb.type },
        ]}
      />
      <Card title="Health Probe Status" description="Percent of backend instances that answer their health probe (simulated)." className="mb-4">
        <div className="flex flex-wrap items-center gap-4 border-t border-[#eef2f7] px-5 py-4">
          <p className="font-[family-name:var(--font-inter)] text-[28px] font-bold">{status === null ? "-" : `${status}%`}</p>
          <Button onClick={() => go({ name: "lb", lb: lb.name, page: "backend" })}>View backend pools</Button>
        </div>
      </Card>
    </>
  );
}

function FrontendPage({ lb }: { lb: LoadBalancer }) {
  return (
    <>
      <CommandBar>
        <Command label="+ Add" />
        {refresh}
      </CommandBar>
      <DataTable
        variant="azure"
        label="Frontend IP configurations"
        rows={[lb.frontend]}
        rowKey={(row) => row.name}
        minWidth={520}
        columns={[
          { header: "Name", cell: (row) => <span className="font-medium">{row.name}</span> },
          { header: "IP address", cell: (row) => `${row.ip}${row.publicIpName ? ` (${row.publicIpName})` : ""}` },
          { header: "Rules count", cell: () => lb.rules.length + lb.natRules.length },
        ]}
      />
    </>
  );
}

function BackendPoolsPage({ sim, lb, onPool }: { sim: VmssState; lb: LoadBalancer; onPool: (pool: string | null) => void }) {
  return (
    <>
      <CommandBar>
        <Command label="+ Add" icon={<PlusIcon width={14} height={14} />} onClick={() => onPool(null)} />
        {refresh}
      </CommandBar>
      <div className="space-y-4">
        {lb.pools.map((pool) => {
          const members = poolMembers(sim, lb, pool.name);
          const rule = lb.rules.find((item) => item.backendPool === pool.name);
          return (
            <Card
              key={pool.name}
              title={pool.name}
              description={`${pool.scaleSet ? `Virtual machine scale set: ${pool.scaleSet}` : "No virtual machine scale set"} · Health probe: ${rule?.probe ?? "none"}`}
              actions={
                <Button onClick={() => onPool(pool.name)} aria-label={`Edit backend pool ${pool.name}`}>
                  Edit
                </Button>
              }
            >
              <div className="border-t border-[#eef2f7]">
                <DataTable
                  variant="azure"
                  label={`Backend pool ${pool.name}`}
                  rows={members}
                  rowKey={(row) => row.instance.name}
                  minWidth={720}
                  emptyTitle="No instances"
                  emptyBody="Edit the pool and select a virtual machine scale set."
                  columns={[
                    { header: "Name", cell: (row) => row.instance.name },
                    { header: "Resource name", cell: (row) => row.scaleSet },
                    { header: "Resource status", cell: (row) => instanceStatus(row.instance) },
                    { header: "IP address", cell: (row) => row.instance.privateIp },
                    { header: "Availability zone", cell: (row) => row.instance.zone ?? "-" },
                    {
                      header: "Health probe status",
                      cell: (row) =>
                        row.probeUp === null ? (
                          <span className="text-[#8b98aa]">-</span>
                        ) : (
                          <StatusIndicator tone={row.probeUp ? "ok" : "error"}>{row.probeUp ? "Up" : "Down"}</StatusIndicator>
                        ),
                    },
                  ]}
                />
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

function PoolPanel({
  sim,
  lb,
  poolName,
  onClose,
  onSave,
}: {
  sim: VmssState;
  lb: LoadBalancer;
  poolName: string | null;
  onClose: () => void;
  onSave: (input: { name: string; scaleSet: string }) => string | null;
}) {
  const existing = poolName ? lb.pools.find((pool) => pool.name === poolName) : undefined;
  const [name, setName] = useState(poolName ?? "");
  const [scaleSet, setScaleSet] = useState(existing?.scaleSet ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={poolName ? poolName : "Add backend pool"}
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onSave({ name, scaleSet }))}>
            {poolName ? "Save" : "Add"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="pool-panel-name" label="Name">
          <TextInput id="pool-panel-name" value={name} onChange={(event) => setName(event.target.value)} disabled={Boolean(poolName)} autoComplete="off" />
        </Field>
        <KeyValue label="Virtual network">{VNET.name}</KeyValue>
        <KeyValue label="Backend Pool Configuration">NIC</KeyValue>
        <Field id="pool-panel-vmss" label="Virtual machine scale set" description="Every instance in the scale set joins the pool, including ones added later.">
          <Select
            id="pool-panel-vmss"
            value={scaleSet}
            onChange={setScaleSet}
            options={[{ value: "", label: "None" }, ...sim.scaleSets.map((item) => ({ value: item.name, label: item.name }))]}
          />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function ProbesPage({ lb, onAdd, onDelete }: { lb: LoadBalancer; onAdd: () => void; onDelete: (probe: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <>
      <CommandBar>
        <Command label="+ Add" icon={<PlusIcon width={14} height={14} />} onClick={onAdd} />
        {refresh}
        <Command
          label="Delete"
          icon={<TrashIcon width={14} height={14} />}
          disabled={selected.length === 0}
          onClick={() => {
            onDelete(selected[0]);
            setSelected([]);
          }}
        />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Health probes"
        rows={lb.probes}
        rowKey={(row) => row.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Filter by name..."
        minWidth={640}
        emptyTitle="No health probes"
        emptyBody="A health probe lets the load balancer skip instances that stop answering."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium">{row.name}</span> },
          { header: "Protocol", text: (row) => row.protocol, cell: (row) => row.protocol },
          { header: "Port", cell: (row) => row.port },
          { header: "Path", cell: (row) => row.path || "-" },
          { header: "Interval", cell: (row) => `${row.interval} seconds` },
          {
            header: "Used by",
            cell: (row) => {
              const users = lb.rules.filter((rule) => rule.probe === row.name).map((rule) => rule.name);
              return users.length ? users.join(", ") : "Not used";
            },
          },
        ]}
      />
    </>
  );
}

function ProbePanel({ lb, onClose, onAdd }: { lb: LoadBalancer; onClose: () => void; onAdd: (input: { name: string; protocol: HealthProtocol; port: number; path: string; interval: number }) => string | null }) {
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<HealthProtocol>("TCP");
  const [port, setPort] = useState("80");
  const [path, setPath] = useState("/");
  const [interval, setProbeInterval] = useState("5");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Add health probe"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onAdd({ name, protocol, port: toInt(port), path, interval: toInt(interval) }))}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[12.5px] leading-5 text-[#536780]">{lb.name}</p>
        <Field id="probe-name" label="Name">
          <TextInput id="probe-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <KeyValue label="IP version">IPv4</KeyValue>
        <Field id="probe-protocol" label="Protocol" description="HTTP and HTTPS probes check that the app answers with 200 OK; TCP only checks that the port accepts a connection.">
          <Select id="probe-protocol" value={protocol} onChange={(value) => setProtocol(value as HealthProtocol)} options={["TCP", "HTTP", "HTTPS"].map((value) => ({ value, label: value }))} />
        </Field>
        <Field id="probe-port" label="Port">
          <NumberInput id="probe-port" value={port} onChange={setPort} />
        </Field>
        {protocol !== "TCP" && (
          <Field id="probe-path" label="Path">
            <TextInput id="probe-path" value={path} onChange={(event) => setPath(event.target.value)} autoComplete="off" />
          </Field>
        )}
        <Field id="probe-interval" label="Interval (seconds)">
          <NumberInput id="probe-interval" value={interval} onChange={setProbeInterval} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function RulesPage({ lb, onRule }: { lb: LoadBalancer; onRule: (rule: string | null) => void }) {
  return (
    <>
      <CommandBar>
        <Command label="+ Add" icon={<PlusIcon width={14} height={14} />} onClick={() => onRule(null)} />
        {refresh}
      </CommandBar>
      <DataTable
        variant="azure"
        label="Load balancing rules"
        rows={lb.rules}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter by name..."
        minWidth={680}
        emptyTitle="No load balancing rules"
        emptyBody="Add a rule to send traffic from a frontend port to the backend pool."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => onRule(row.name)}>{row.name}</RowLink> },
          { header: "Frontend IP configuration", cell: (row) => row.frontend },
          { header: "Load balancing rule", cell: (row) => `${row.protocol}/${row.frontendPort} to ${row.backendPort}` },
          { header: "Backend pool", cell: (row) => row.backendPool },
          {
            header: "Health probe",
            cell: (row) => {
              const probe = findProbe(lb, row.probe);
              return probe ? `${probe.name} (${probe.protocol}:${probe.port}${probe.path})` : "None";
            },
          },
        ]}
      />
    </>
  );
}

function RulePanel({
  lb,
  ruleName,
  onClose,
  onSave,
}: {
  lb: LoadBalancer;
  ruleName: string | null;
  onClose: () => void;
  onSave: (input: { name: string; backendPool: string; protocol: "TCP" | "UDP"; frontendPort: number; backendPort: number; probe: string; idleTimeout: number }) => string | null;
}) {
  const rule = ruleName ? lb.rules.find((item) => item.name === ruleName) : undefined;
  const [name, setName] = useState(rule?.name ?? "");
  const [pool, setPool] = useState(rule?.backendPool ?? lb.pools[0]?.name ?? "");
  const [protocol, setProtocol] = useState<"TCP" | "UDP">(rule?.protocol ?? "TCP");
  const [port, setPort] = useState(String(rule?.frontendPort ?? ""));
  const [backendPort, setBackendPort] = useState(String(rule?.backendPort ?? ""));
  const [probe, setProbe] = useState(rule?.probe ?? "");
  const [idle, setIdle] = useState(String(rule?.idleTimeout ?? 4));
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title={ruleName ?? "Add load balancing rule"}
      side
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            onClick={() =>
              setError(onSave({ name, backendPool: pool, protocol, frontendPort: toInt(port), backendPort: toInt(backendPort), probe, idleTimeout: toInt(idle) }))
            }
          >
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[12.5px] leading-5 text-[#536780]">
          A load balancing rule distributes incoming traffic sent to a frontend IP address and port to the backend pool. Only instances that the
          health probe marks healthy receive new traffic.
        </p>
        <Field id="lbrule-name" label="Name">
          <TextInput id="lbrule-name" value={name} onChange={(event) => setName(event.target.value)} disabled={Boolean(ruleName)} autoComplete="off" />
        </Field>
        <KeyValue label="IP version">IPv4</KeyValue>
        <Field id="lbrule-frontend" label="Frontend IP address">
          <Select id="lbrule-frontend" value={lb.frontend.name} onChange={() => undefined} options={[{ value: lb.frontend.name, label: `${lb.frontend.name} (${lb.frontend.ip})` }]} />
        </Field>
        <Field id="lbrule-pool" label="Backend pool">
          <Select id="lbrule-pool" value={pool} onChange={setPool} options={lb.pools.map((item) => ({ value: item.name, label: item.name }))} />
        </Field>
        <RadioCards<"TCP" | "UDP">
          legend="Protocol"
          name="lbrule-protocol"
          value={protocol}
          onChange={setProtocol}
          options={[
            { value: "TCP", label: "TCP" },
            { value: "UDP", label: "UDP" },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="lbrule-port" label="Port">
            <NumberInput id="lbrule-port" value={port} onChange={setPort} />
          </Field>
          <Field id="lbrule-backend-port" label="Backend port">
            <NumberInput id="lbrule-backend-port" value={backendPort} onChange={setBackendPort} />
          </Field>
        </div>
        <Field id="lbrule-probe" label="Health probe">
          <Select
            id="lbrule-probe"
            value={probe}
            onChange={setProbe}
            options={[{ value: "", label: "Select a health probe" }, ...lb.probes.map((item) => ({ value: item.name, label: `${item.name} (${item.protocol}:${item.port}${item.path})` }))]}
          />
        </Field>
        <KeyValue label="Session persistence">None</KeyValue>
        <Field id="lbrule-idle" label="Idle timeout (minutes)">
          <NumberInput id="lbrule-idle" value={idle} onChange={setIdle} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Alerts                                                                 */
/* ---------------------------------------------------------------------- */

const severityLabel = (severity: Severity) => SEVERITIES.find((item) => item.value === severity)!.label;

function AlertsPage({ sim, lb, go }: { sim: VmssState; lb: LoadBalancer; go: Go }) {
  const rules = sim.alertRules.filter((rule) => rule.scope === lb.name);
  const fired = rules.filter((rule) => alertFired(sim, rule));
  return (
    <>
      <CommandBar>
        <CommandMenu
          label="+ Create"
          items={[{ label: "Alert rule", onClick: () => go({ name: "create-alert", lb: lb.name }) }, { label: "Action group" }, { label: "Alert processing rule" }]}
        />
        <Command label="Alert rules" />
        <Command label="Action groups" />
        {refresh}
      </CommandBar>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card>
          <div className="px-5 py-4">
            <p className="text-[12.5px] font-semibold text-[#536780]">Total alerts</p>
            <p className="font-[family-name:var(--font-inter)] text-[24px] font-bold">{fired.length}</p>
          </div>
        </Card>
        <Card>
          <div className="px-5 py-4">
            <p className="text-[12.5px] font-semibold text-[#536780]">Alert rules</p>
            <p className="font-[family-name:var(--font-inter)] text-[24px] font-bold">{rules.length}</p>
          </div>
        </Card>
        <Card>
          <div className="px-5 py-4">
            <p className="text-[12.5px] font-semibold text-[#536780]">Health Probe Status now</p>
            <p className="font-[family-name:var(--font-inter)] text-[24px] font-bold">
              {healthProbeStatus(sim, lb.name) === null ? "-" : `${healthProbeStatus(sim, lb.name)}%`}
            </p>
          </div>
        </Card>
      </div>
      {fired.length > 0 && (
        <div className="mb-4">
          <DataTable
            variant="azure"
            label="Fired alerts"
            rows={fired}
            rowKey={(row) => row.name}
            minWidth={600}
            columns={[
              { header: "Name", cell: (row) => <span className="font-medium">{row.name}</span> },
              { header: "Severity", cell: (row) => <StatusPill tone={row.severity <= 1 ? "warn" : "neutral"}>{`Sev${row.severity}`}</StatusPill> },
              { header: "Alert condition", cell: () => <StatusIndicator tone="error">Fired</StatusIndicator> },
              { header: "Affected resource", cell: (row) => row.scope },
              { header: "Notified", cell: (row) => row.actionGroup?.emails.join(", ") ?? "No action group" },
            ]}
          />
        </div>
      )}
      <Card title="Alert rules" count={rules.length}>
        <div className="border-t border-[#eef2f7]">
          <DataTable
            variant="azure"
            label="Alert rules"
            rows={rules}
            rowKey={(row) => row.name}
            minWidth={760}
            emptyTitle="No alert rules"
            emptyBody="Choose + Create > Alert rule to get notified when something needs your attention."
            columns={[
              { header: "Name", cell: (row) => <span className="font-medium">{row.name}</span> },
              { header: "Condition", cell: (row) => alertCondition(row) },
              { header: "Severity", cell: (row) => severityLabel(row.severity) },
              { header: "Target scope", cell: (row) => row.scope },
              { header: "Signal type", cell: () => "Metrics" },
              { header: "Status", cell: (row) => (row.enabled ? "Enabled" : "Disabled") },
            ]}
          />
        </div>
      </Card>
    </>
  );
}

type AlertWizardTab = AlertTab | "tags" | "review";

function CreateAlertView({ sim, lb, go, onCreate }: { sim: VmssState; lb: LoadBalancer; go: Go; onCreate: (input: AlertRuleInput) => string | null }) {
  const [tab, setTab] = useState<AlertWizardTab>("scope");
  const [form, setForm] = useState<AlertRuleInput>(() => defaultAlertRuleInput(lb.name));
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateAlertRule(sim, form);
  const valid = Object.values(errors).every((error) => !error);
  const update = (change: Partial<AlertRuleInput>) => setForm((current) => ({ ...current, ...change }));
  const show = (key: AlertTab) => (visited ? errors[key] : null);
  const signal = ALERT_SIGNALS.find((item) => item.value === form.signal);
  const current = form.signal ? signalValue(sim, lb.name, form.signal) : null;
  const actions = form.useQuickActions ? "quick" : "none";

  const enabled = new Set<AlertWizardTab>(["scope", "condition", "actions", "details", "review"]);
  const tabs = (
    [
      ["scope", "Scope"],
      ["condition", "Condition"],
      ["actions", "Actions"],
      ["details", "Details"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[AlertWizardTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));

  return (
    <AzureCreateWizard<AlertWizardTab>
      title="Create an alert rule"
      breadcrumbs={[homeCrumb(go), lbsCrumb(go), { label: lb.name, onClick: () => go({ name: "lb", lb: lb.name, page: "alerts" }) }, { label: "Create an alert rule" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(form))}
      onCancel={() => go({ name: "lb", lb: lb.name, page: "alerts" })}
    >
      {tab === "scope" && (
        <FormSection title="Select a resource" description="The alert rule watches this resource.">
          <div className="overflow-x-auto rounded-lg border border-[#d7e2f2]">
            <table aria-label="Scope" className="w-full min-w-[480px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                  <th scope="col" className="px-3 py-2">Resource</th>
                  <th scope="col" className="px-3 py-2">Resource type</th>
                  <th scope="col" className="px-3 py-2">Location</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="px-3 py-2 font-medium">{lb.name}</td>
                  <td className="px-3 py-2">Load balancer</td>
                  <td className="px-3 py-2">{REGION_LABEL}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <Button disabled title="Not part of this lab">
            Edit scope
          </Button>
        </FormSection>
      )}
      {tab === "condition" && (
        <>
          <FormSection title="Condition">
            <Field id="signal-name" label="Signal name" error={!form.signal ? show("condition") : null}>
              <Select
                id="signal-name"
                value={form.signal ?? ""}
                onChange={(value) => update({ signal: (value || null) as AlertSignal | null })}
                options={[{ value: "", label: "Select a signal" }, ...ALERT_SIGNALS.map((item) => ({ value: item.value, label: item.value }))]}
              />
            </Field>
            {signal && <p className="-mt-3 text-[12.5px] text-[#536780]">{signal.description}.</p>}
          </FormSection>
          {signal && (
            <FormSection title="Alert logic" description={current === null ? "No data yet for this signal." : `Current value: ${current}${signal.unit === "%" ? "%" : ` ${signal.unit}`} (simulated)`}>
              <Field id="threshold-type" label="Threshold">
                <Select
                  id="threshold-type"
                  value="Static"
                  onChange={() => undefined}
                  options={[
                    { value: "Static", label: "Static" },
                    { value: "Dynamic", label: "Dynamic", disabled: true },
                  ]}
                />
              </Field>
              <Field id="aggregation-type" label="Aggregation type">
                <Select
                  id="aggregation-type"
                  value={form.aggregation}
                  onChange={(value) => update({ aggregation: value as AlertAggregation })}
                  options={ALERT_AGGREGATIONS.map((value) => ({ value, label: value }))}
                />
              </Field>
              <Field id="alert-operator" label="Operator">
                <Select
                  id="alert-operator"
                  value={form.operator}
                  onChange={(value) => update({ operator: value as Operator })}
                  options={OPERATORS.slice(0, 4).map((item) => ({ value: item.value, label: item.label }))}
                />
              </Field>
              <KeyValue label="Unit">{signal.unit === "%" ? "Percent" : signal.unit}</KeyValue>
              <Field id="threshold-value" label="Threshold value" error={form.signal ? show("condition") : null}>
                <TextInput id="threshold-value" inputMode="decimal" value={form.threshold} onChange={(event) => update({ threshold: event.target.value })} autoComplete="off" />
              </Field>
            </FormSection>
          )}
          <FormSection title="When to evaluate">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="check-every" label="Check every">
                <Select
                  id="check-every"
                  value={String(form.frequency)}
                  onChange={(value) => update({ frequency: Number(value) })}
                  options={[1, 5, 15, 30, 60].map((value) => ({ value: String(value), label: value === 60 ? "1 hour" : `${value} minute${value === 1 ? "" : "s"}` }))}
                />
              </Field>
              <Field id="lookback" label="Lookback period">
                <Select
                  id="lookback"
                  value={String(form.lookback)}
                  onChange={(value) => update({ lookback: Number(value) })}
                  options={[1, 5, 15, 30, 60].map((value) => ({ value: String(value), label: value === 60 ? "1 hour" : `${value} minute${value === 1 ? "" : "s"}` }))}
                />
              </Field>
            </div>
          </FormSection>
        </>
      )}
      {tab === "actions" && (
        <FormSection title="Actions" description="An action group says who is notified, and how, when the alert fires.">
          <RadioCards<"none" | "quick" | "groups">
            legend="Select actions"
            name="alert-actions"
            value={actions}
            onChange={(value) => value !== "groups" && update({ useQuickActions: value === "quick" })}
            columns={1}
            options={[
              { value: "quick", label: "Use quick actions (preview)", description: "Create an action group with an email notification here." },
              { value: "groups", label: "Use action groups", description: "This subscription has no action groups yet.", disabled: true },
              { value: "none", label: "None" },
            ]}
          />
          {form.useQuickActions && (
            <>
              <Field id="action-group-name" label="Action group name">
                <TextInput id="action-group-name" value={form.actionGroupName} onChange={(event) => update({ actionGroupName: event.target.value })} autoComplete="off" />
              </Field>
              <Field id="action-display-name" label="Display name" description="Up to 12 characters. Shown in email and SMS notifications.">
                <TextInput id="action-display-name" value={form.displayName} onChange={(event) => update({ displayName: event.target.value })} autoComplete="off" />
              </Field>
              <Checkbox label="Email" checked={form.email} onChange={(email) => update({ email })} />
              {form.email && (
                <Field id="action-email" label="Email address">
                  <TextInput id="action-email" type="email" value={form.emailAddress} onChange={(event) => update({ emailAddress: event.target.value })} autoComplete="off" />
                </Field>
              )}
              <Checkbox label="Azure mobile app notification" checked={false} onChange={() => undefined} disabled />
            </>
          )}
          {show("actions") && <Alert kind="error">{show("actions")}</Alert>}
        </FormSection>
      )}
      {tab === "details" && (
        <>
          <FormSection title="Project details">
            <KeyValue label="Subscription">{SUBSCRIPTION}</KeyValue>
            <KeyValue label="Resource group">{RESOURCE_GROUP}</KeyValue>
          </FormSection>
          <FormSection title="Alert rule details">
            <Field id="alert-severity" label="Severity">
              <Select
                id="alert-severity"
                value={String(form.severity)}
                onChange={(value) => update({ severity: Number(value) as Severity })}
                options={SEVERITIES.map((item) => ({ value: String(item.value), label: item.label }))}
              />
            </Field>
            <Field id="alert-name" label="Alert rule name" error={show("details")}>
              <TextInput id="alert-name" value={form.name} onChange={(event) => update({ name: event.target.value })} autoComplete="off" />
            </Field>
            <Field id="alert-description" label="Alert rule description">
              <TextInput id="alert-description" value={form.description} onChange={(event) => update({ description: event.target.value })} autoComplete="off" />
            </Field>
            <KeyValue label="Region">Global</KeyValue>
            <Checkbox label="Enable upon creation" checked={form.enabled} onChange={(on) => update({ enabled: on })} />
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {!valid && (
            <Alert kind="error">
              <ul className="list-disc pl-4">
                {(Object.keys(errors) as AlertTab[])
                  .filter((key) => errors[key])
                  .map((key) => (
                    <li key={key}>{errors[key]}</li>
                  ))}
              </ul>
            </Alert>
          )}
          <ReviewSection
            title="Alert rule"
            items={[
              ["Scope", lb.name],
              ["Condition", form.signal ? `${form.aggregation} ${form.signal} ${operatorLabel(form.operator).toLowerCase()} ${form.threshold || "-"}` : "-"],
              ["Evaluation", `Check every ${form.frequency} min, lookback ${form.lookback} min`],
              ["Actions", form.useQuickActions ? `${form.actionGroupName || "-"}: email ${form.email ? form.emailAddress || "-" : "off"}` : "None"],
              ["Severity", severityLabel(form.severity)],
              ["Alert rule name", form.name.trim() || "-"],
            ]}
          />
          {submitError && <Alert kind="error">{submitError}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

/* ---------------------------------------------------------------------- */
/* Chaos Studio (simulated)                                               */
/* ---------------------------------------------------------------------- */

function ChaosView({ sim, go, onStart, onCancel }: { sim: VmssState; go: Go; onStart: (zone: Zone) => void; onCancel: () => void }) {
  const [zone, setZone] = useState<Zone>("1");
  const running = runningExperiment(sim);
  const last = sim.experiments[0];
  const inZone = (target: Zone) => sim.scaleSets.reduce((sum, set) => sum + set.instances.filter((instance) => instance.hostZone === target && instance.provisioning === "Succeeded").length, 0);
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Chaos Studio (simulated)" }, { label: "Experiments" }]} />
      <PageHeading
        title="Chaos Studio (simulated) | Experiments"
        description="A stand-in for a chaos experiment. It pretends a zone in East US has failed so you can watch how your setup reacts. Nothing real is affected."
      />
      <CommandBar>
        <Command label="Start" icon={<PlayIcon width={14} height={14} />} onClick={running ? undefined : () => onStart(zone)} disabled={Boolean(running)} />
        <Command label="Cancel" icon={<StopIcon width={14} height={14} />} onClick={running ? onCancel : undefined} disabled={!running} />
        {refresh}
      </CommandBar>
      <DataTable
        variant="azure"
        label="Experiments"
        rows={[{ name: "Zone down" }]}
        rowKey={(row) => row.name}
        minWidth={560}
        columns={[
          { header: "Name", cell: (row) => <span className="font-medium">{row.name}</span> },
          {
            header: "Status",
            cell: () =>
              running ? <StatusIndicator tone="error">Running</StatusIndicator> : <StatusIndicator tone="stopped">{last ? last.state : "Not started"}</StatusIndicator>,
          },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Last run", cell: () => (last ? formatDate(last.startedAt) : "-") },
        ]}
      />
      <Card title="Zone down" description="Fault: every VM instance in the selected zone stops responding (simulated power and network loss)." className="mt-4">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <Field id="chaos-zone" label="Availability zone">
            <Select
              id="chaos-zone"
              value={running?.zone ?? zone}
              disabled={Boolean(running)}
              onChange={(value) => setZone(value as Zone)}
              options={ZONES.map((item) => ({ value: item, label: `Zone ${item} (${inZone(item)} instance${inZone(item) === 1 ? "" : "s"})` }))}
            />
          </Field>
          {running ? (
            <Alert kind="warning" title={`Zone ${running.zone} is down`}>
              {running.affected} instance{running.affected === 1 ? "" : "s"} stopped responding. Check the scale set&apos;s Instances page and the load balancer&apos;s
              Backend pools, then choose Browse on the load balancer. Choose Cancel to end the outage.
            </Alert>
          ) : (
            <p className="text-[13px] text-[#334a68]">Choose Start in the command bar to take the zone down.</p>
          )}
        </div>
      </Card>
      {sim.experiments.length > 0 && (
        <div className="mt-4">
          <DataTable
            variant="azure"
            label="Run history"
            rows={sim.experiments}
            rowKey={(row) => row.id}
            minWidth={640}
            columns={[
              { header: "Run ID", cell: (row) => <span className="font-mono text-[12.5px]">{row.id}</span> },
              { header: "Zone", cell: (row) => row.zone },
              { header: "Status", cell: (row) => row.state },
              { header: "Instances affected", cell: (row) => row.affected },
              { header: "Started", cell: (row) => formatDate(row.startedAt) },
              { header: "Ended", cell: (row) => (row.endedAt ? formatDate(row.endedAt) : "-") },
            ]}
          />
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Simulated browser                                                      */
/* ---------------------------------------------------------------------- */

function BrowseDialog({ url, response, onClose }: { url: string; response: SiteResponse; onClose: () => void }) {
  return (
    <Modal title="Browse" onClose={onClose} wide>
      <div className="overflow-hidden rounded-xl border border-[#d7e2f2]">
        <div className="border-b border-[#d7e2f2] bg-[#f5f7fb] px-3 py-2">
          <span className="block truncate rounded-md bg-white px-2 py-1 font-mono text-[11.5px] text-[#536780] ring-1 ring-[#d7e2f2]">{url}</span>
        </div>
        {response.ok ? (
          <div className="space-y-2 bg-white p-6">
            <p className="text-[13px] text-[#007048]">200 OK. The load balancer sent the request to a healthy instance.</p>
            <p className="font-[family-name:var(--font-inter)] text-[22px] font-bold">High availability lab web app</p>
            <p className="text-[13.5px] text-[#334a68]">
              Served by <span className="font-mono">{response.computerName}</span> ({response.instance})
              {response.zone ? ` in zone ${response.zone}` : ""}.
            </p>
          </div>
        ) : (
          <div className="space-y-3 bg-white p-6">
            <p className="font-[family-name:var(--font-inter)] text-[22px] font-bold">This site can&apos;t be reached</p>
            <p className="font-mono text-[12.5px] text-[#334a68]">{response.code}</p>
            <p className="border-t border-[#d7e2f2] pt-3 text-[12.5px] leading-5 text-[#536780]">{response.reason}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
