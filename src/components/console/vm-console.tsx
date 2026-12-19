"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addInboundRule,
  ALERT_MONTHLY_COST,
  AZURE_REGIONS,
  cpuSeries,
  createAlertRule,
  createInitialVmState,
  createVm,
  deleteInboundRule,
  deploymentResources,
  describeCondition,
  fastForwardWeek,
  findImage,
  findSize,
  findVm,
  firstError,
  HOURS_PER_MONTH,
  IMAGES,
  LEARNER_IP,
  METRIC_RANGES,
  money,
  monthlyCost,
  OPERATORS,
  portsInclude,
  regionName,
  resizeVm,
  RESIZE_RESTART_WARNING,
  restartVm,
  ruleEmail,
  ruleToInput,
  SERVICE_TAGS,
  SERVICES,
  SEVERITIES,
  SIGNALS,
  sizeLabel,
  sortedRules,
  startVm,
  stopVm,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  suggestedPriority,
  updateInboundRule,
  validateAlert,
  validateCreateVm,
  validateResourceGroupName,
  viewMetrics,
  vmAlertRules,
  vmLabTasks,
  vmProjectResources,
  VM_SIZES,
  type ActivityEntry,
  type AlertAggregation,
  type AlertInput,
  type AlertOperator,
  type AlertRule,
  type AzureRegion,
  type CreateVmInput,
  type InboundPort,
  type MetricRange,
  type NsgProtocol,
  type NsgRule,
  type NsgService,
  type NsgSourceType,
  type RuleInput,
  type Signal,
  type Vm,
  type VmResult,
  type VmSize,
  type VmState,
} from "@/lib/console/vm-sim";
import type { NavGroup } from "./console-shell";
import { Modal } from "./dialogs";
import { ChevronDownIcon, PlayIcon, RefreshIcon, ServerGlyph, StopIcon, TrashIcon, WarningIcon } from "./icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  formatHourly,
  LabConsoleFrame,
  MetricChart,
  nowIso,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  textareaClass,
  useConsole,
  useLabState,
  type Flash,
} from "./kit";
import { Breadcrumbs, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, StatusPill, TextInput } from "./ui";

type VmPage = "overview" | "activity" | "network" | "size" | "alerts" | "metrics";

type View =
  | { name: "list" }
  | { name: "create" }
  | { name: "deployment"; vm: string }
  | { name: "vm"; vm: string; page: VmPage }
  | { name: "create-alert"; vm: string };

type Panel = { kind: "rule"; vm: string; rule: string | null } | { kind: "stop"; vm: string } | null;

const PAGE_TITLES: Record<VmPage, string> = {
  overview: "",
  activity: "Activity log",
  network: "Network settings",
  size: "Size",
  alerts: "Alerts",
  metrics: "Metrics",
};

const REGION_LABELS: Record<AzureRegion, string> = {
  eastus: "(US) East US",
  westeurope: "(Europe) West Europe",
  southeastasia: "(Asia Pacific) Southeast Asia",
};

const formatTime = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
const shortSize = (size: VmSize | undefined) => (size ? `${size.name} (${size.vcpus} vcpu${size.vcpus === 1 ? "" : "s"}, ${size.memoryGiB} GiB memory)` : "");
const displayPorts = (ports: string) => (ports === "*" ? "Any" : ports);

export function VmConsole() {
  const [sim, setSim] = useLabState<VmState>(createInitialVmState);
  const [panel, setPanel] = useState<Panel>(null);
  const state = useConsole<View>({ name: "list" }, { entries: { vm: { name: "list" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => vmLabTasks(sim), [sim]);
  const closePanel = useCallback(() => setPanel(null), []);

  function run(result: VmResult, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    const flash: Flash = success ? { kind: "success", message: success } : null;
    if (next) {
      go(next, flash);
    } else {
      setFlash(flash);
    }
    return null;
  }

  function runOrFlash(result: VmResult, success: string) {
    const error = run(result, success);
    if (error) setFlash({ kind: "error", message: error });
  }

  const vm = "vm" in view ? findVm(sim, view.vm) : undefined;
  const inVm = Boolean(vm && (view.name === "vm" || view.name === "create-alert"));
  const page: VmPage | null = view.name === "vm" ? view.page : view.name === "create-alert" ? "alerts" : null;
  const open = (next: VmPage) => vm && go({ name: "vm", vm: vm.name, page: next });

  const navGroups: NavGroup[] =
    inVm && vm
      ? [
          {
            label: "",
            items: [
              { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
              { label: "Activity log", active: page === "activity", onSelect: () => open("activity") },
              { label: "Access control (IAM)" },
              { label: "Tags" },
              { label: "Diagnose and solve problems" },
            ],
          },
          {
            label: "Networking",
            items: [
              { label: "Network settings", active: page === "network", onSelect: () => open("network") },
              { label: "Load balancing" },
              { label: "Application security groups" },
            ],
          },
          {
            label: "Settings",
            items: [
              { label: "Disks" },
              { label: "Extensions + applications" },
              { label: "Size", active: page === "size", onSelect: () => open("size") },
              { label: "Configuration" },
            ],
          },
          {
            label: "Monitoring",
            items: [
              { label: "Insights" },
              { label: "Alerts", active: page === "alerts", onSelect: () => open("alerts") },
              { label: "Metrics", active: page === "metrics", onSelect: () => open("metrics") },
              { label: "Diagnostic settings" },
            ],
          },
          { label: "Navigate", items: [{ label: "All virtual machines", onSelect: () => go({ name: "list" }) }] },
        ]
      : [
          {
            label: "Services",
            items: [
              { label: "Virtual machines", active: true, onSelect: () => go({ name: "list" }) },
              { label: "Resource groups" },
              { label: "Virtual networks" },
              { label: "Network security groups" },
              { label: "Monitor" },
            ],
          },
          { label: "Cost Management", items: [{ label: "Cost analysis" }, { label: "Budgets" }] },
        ];

  let content: ReactNode;
  if (view.name === "list") {
    content = <VmListView sim={sim} onCreate={() => go({ name: "create" })} onOpen={(name) => go({ name: "vm", vm: name, page: "overview" })} />;
  } else if (view.name === "create") {
    content = (
      <CreateVmView
        sim={sim}
        onCancel={() => go({ name: "list" })}
        onCreate={(input) => run(createVm(sim, input, nowIso()), undefined, { name: "deployment", vm: input.name })}
      />
    );
  } else if (!vm) {
    content = (
      <Alert kind="error" title="Resource not found">
        The virtual machine no longer exists.{" "}
        <button type="button" className="font-semibold underline" onClick={() => go({ name: "list" })}>
          Go to Virtual machines
        </button>
      </Alert>
    );
  } else if (view.name === "deployment") {
    content = (
      <DeploymentComplete
        deploymentName={vm.deploymentName}
        resourceGroup={vm.resourceGroup}
        subscription={SUBSCRIPTION}
        resources={deploymentResources(vm)}
        onOpen={() => go({ name: "vm", vm: vm.name, page: "overview" })}
      />
    );
  } else if (view.name === "create-alert") {
    content = (
      <CreateAlertView
        sim={sim}
        vm={vm}
        onCancel={() => open("alerts")}
        onCreate={(input) =>
          run(createAlertRule(sim, input, nowIso()), `Successfully created alert rule '${input.name.trim()}'.`, {
            name: "vm",
            vm: vm.name,
            page: "alerts",
          })
        }
      />
    );
  } else {
    const header = (
      <ResourceHeader
        title={view.page === "overview" ? vm.name : `${vm.name} | ${PAGE_TITLES[view.page]}`}
        subtitle="Virtual machine"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[
          { label: "Home", onClick: () => go({ name: "list" }) },
          { label: "Virtual machines", onClick: () => go({ name: "list" }) },
          { label: vm.name },
        ]}
      />
    );
    let body: ReactNode;
    switch (view.page) {
      case "overview":
        body = (
          <OverviewPage
            vm={vm}
            onStart={() => runOrFlash(startVm(sim, vm.name, nowIso()), `Successfully started virtual machine '${vm.name}'.`)}
            onRestart={() => runOrFlash(restartVm(sim, vm.name, nowIso()), `Successfully restarted virtual machine '${vm.name}'.`)}
            onStop={() => setPanel({ kind: "stop", vm: vm.name })}
            onRefresh={() => setFlash(null)}
          />
        );
        break;
      case "activity":
        body = <ActivityPage entries={sim.activity} />;
        break;
      case "network":
        body = (
          <NetworkPage
            vm={vm}
            onAddRule={() => setPanel({ kind: "rule", vm: vm.name, rule: null })}
            onOpenRule={(rule) => setPanel({ kind: "rule", vm: vm.name, rule })}
          />
        );
        break;
      case "size":
        body = (
          <SizePage
            key={vm.size}
            vm={vm}
            onResize={(size) =>
              run(
                resizeVm(sim, vm.name, size, nowIso()),
                `Successfully resized virtual machine '${vm.name}' to ${size}.${vm.status === "Running" ? " The virtual machine was restarted." : ""}`,
              )
            }
          />
        );
        break;
      case "metrics":
        body = (
          <MetricsPage
            vm={vm}
            onViewRange={(range) => setSim((current) => viewMetrics(current, vm.name, range))}
            onFastForward={(range) => {
              const result = fastForwardWeek(sim, vm.name);
              if (!result.ok) {
                setFlash({ kind: "error", message: result.error });
                return;
              }
              setSim(viewMetrics(result.state, vm.name, range));
              setFlash({ kind: "info", message: "Simulated one week of traffic. Azure Monitor now has 7 days of platform metrics for this VM." });
            }}
          />
        );
        break;
      case "alerts":
        body = <AlertsPage sim={sim} vm={vm} onCreate={() => go({ name: "create-alert", vm: vm.name })} />;
        break;
    }
    content = (
      <>
        {header}
        {body}
      </>
    );
  }

  const panelVm = panel ? findVm(sim, panel.vm) : undefined;
  const panelRule = panel?.kind === "rule" && panel.rule && panelVm ? panelVm.inbound.find((rule) => rule.name === panel.rule) : undefined;

  return (
    <LabConsoleFrame
      labId="virtual-server"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel="Virtual machines"
      productIcon={<ServerGlyph width={14} height={14} />}
      navTitle={inVm && vm ? vm.name : "Virtual machines"}
      regionLabel={vm ? regionName(vm.region) : "Global"}
      navGroups={navGroups}
      resources={() => vmProjectResources(sim)}
    >
      {content}
      {panel?.kind === "rule" && panelVm && (
        <RulePanel
          key={panel.rule ?? "new"}
          vm={panelVm}
          rule={panelRule}
          onClose={closePanel}
          onSave={(input) => {
            const result = panelRule
              ? updateInboundRule(sim, panelVm.name, panelRule.name, input, nowIso())
              : addInboundRule(sim, panelVm.name, input, nowIso());
            const error = run(result, `Successfully ${panelRule ? "updated" : "created"} security rule '${input.name.trim()}'.`);
            if (!error) setPanel(null);
            return error;
          }}
          onDelete={() => {
            if (!panelRule) return;
            runOrFlash(deleteInboundRule(sim, panelVm.name, panelRule.name, nowIso()), `Successfully deleted security rule '${panelRule.name}'.`);
            setPanel(null);
          }}
        />
      )}
      {panel?.kind === "stop" && panelVm && (
        <Modal
          title={`Stop ${panelVm.name}`}
          onClose={closePanel}
          footer={
            <>
              <Button
                variant="primary"
                onClick={() => {
                  runOrFlash(stopVm(sim, panelVm.name, nowIso()), `Successfully stopped virtual machine '${panelVm.name}'.`);
                  setPanel(null);
                }}
              >
                Yes
              </Button>
              <Button onClick={closePanel}>No</Button>
            </>
          }
        >
          <p className="text-[13.5px] leading-6 text-[#334a68]">
            Do you want to stop &apos;{panelVm.name}&apos;? The VM is deallocated, so you stop paying for compute. The website is offline until you start it again.
          </p>
        </Modal>
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Menus                                                                  */
/* ---------------------------------------------------------------------- */

/** A command bar button that opens a menu, like "+ Create". */
function CommandMenu({
  label,
  items,
  align = "left",
}: {
  label: string;
  items: Array<{ label: string; onSelect?: () => void }>;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0]"
      >
        {label}
        <ChevronDownIcon width={14} height={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={`absolute ${align === "right" ? "right-0" : "left-0"} z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-[#d7e2f2] bg-white py-1 shadow-[0_12px_32px_-12px_rgb(10_10_10/0.3)]`}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              aria-disabled={!item.onSelect || undefined}
              title={item.onSelect ? undefined : "Not part of this lab"}
              onClick={() => {
                if (item.onSelect) {
                  setOpen(false);
                  item.onSelect();
                }
              }}
              className={`block w-full px-3 py-1.5 text-left text-[13px] ${
                item.onSelect ? "text-[#142d4e] hover:bg-[#edf3ff]" : "cursor-not-allowed text-[#a7b2c2]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Virtual machines list                                                  */
/* ---------------------------------------------------------------------- */

function VmListView({ sim, onCreate, onOpen }: { sim: VmState; onCreate: () => void; onOpen: (name: string) => void }) {
  return (
    <div>
      <Breadcrumbs items={[{ label: "Home" }, { label: "Virtual machines" }]} />
      <h1 className="font-[family-name:var(--font-inter)] text-[22px] font-bold leading-8 tracking-[-0.015em]">Virtual machines</h1>
      <p className="mb-3 text-[12.5px] text-[#536780]">Default Directory</p>
      <CommandBar>
        <CommandMenu
          label="+ Create"
          items={[
            { label: "Azure virtual machine", onSelect: onCreate },
            { label: "Azure virtual machine with preset configuration" },
            { label: "More VMs and related solutions" },
          ]}
        />
        <Command label="Switch to classic" />
        <Command label="Reservations" />
        <Command label="Manage view" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
        <Command label="Start" icon={<PlayIcon width={14} height={14} />} />
        <Command label="Restart" />
        <Command label="Stop" icon={<StopIcon width={14} height={14} />} />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} />
      </CommandBar>
      <DataTable<Vm>
        variant="azure"
        label="Virtual machines"
        rows={sim.vms}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={1040}
        emptyTitle="No virtual machines to display"
        emptyBody="Create a virtual machine that runs Linux or Windows. Select an image from the marketplace or use your own customized image."
        emptyAction={
          <Button variant="primary" onClick={onCreate}>
            Create
          </Button>
        }
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => onOpen(row.name)}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Type", cell: () => "Virtual machine", text: () => "Virtual machine" },
          { header: "Subscription", cell: () => SUBSCRIPTION, text: () => SUBSCRIPTION },
          { header: "Resource group", cell: (row) => row.resourceGroup, text: (row) => row.resourceGroup },
          { header: "Location", cell: (row) => regionName(row.region), text: (row) => regionName(row.region) },
          { header: "Status", cell: (row) => <PowerStatus vm={row} />, text: (row) => row.status },
          { header: "Operating system", cell: () => "Linux", text: () => "Linux" },
          { header: "Size", cell: (row) => row.size, text: (row) => row.size },
          { header: "Public IP address", cell: (row) => row.publicIp, text: (row) => row.publicIp },
        ]}
      />
    </div>
  );
}

function PowerStatus({ vm }: { vm: Vm }) {
  return <StatusIndicator tone={vm.status === "Running" ? "ok" : "stopped"}>{vm.status}</StatusIndicator>;
}

/* ---------------------------------------------------------------------- */
/* Create a virtual machine                                               */
/* ---------------------------------------------------------------------- */

type CreateTab = "basics" | "disks" | "networking" | "review";

function CreateVmView({ sim, onCancel, onCreate }: { sim: VmState; onCancel: () => void; onCreate: (input: CreateVmInput) => string | null }) {
  const [tab, setTab] = useState<CreateTab>("basics");
  const [attempted, setAttempted] = useState(false);
  const [resourceGroup, setResourceGroup] = useState(sim.resourceGroups[0] ?? "");
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState<string | null>(null);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [region, setRegion] = useState<AzureRegion>("eastus");
  const [imageId, setImageId] = useState(IMAGES[0].id);
  const [security, setSecurity] = useState("trusted");
  const [size, setSize] = useState("Standard_B1s");
  const [authType, setAuthType] = useState<"ssh" | "password">("ssh");
  const [username, setUsername] = useState("azureuser");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [keyType, setKeyType] = useState<"rsa" | "ed25519">("rsa");
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [publicInbound, setPublicInbound] = useState<"none" | "selected">("selected");
  const [ports, setPorts] = useState<InboundPort[]>(["SSH"]);
  const [keyModal, setKeyModal] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const keyName = keyDraft ?? (name ? `${name}_key` : "");
  const input: CreateVmInput = {
    name,
    resourceGroup,
    newResourceGroup: resourceGroup === newGroup,
    region,
    imageId,
    size,
    authType,
    username,
    password,
    confirmPassword,
    keyName,
    publicInbound,
    ports,
  };
  const errors = validateCreateVm(sim, input);
  const valid = firstError(errors) === null;
  const show = (error: string | null, value: string) => (attempted || value !== "" ? error : null);
  const chosenSize = findSize(size);
  const image = findImage(imageId);
  const closeKeyModal = useCallback(() => setKeyModal(false), []);

  function togglePort(port: InboundPort, on: boolean) {
    setPorts((current) => (on ? [...new Set([...current, port])] : current.filter((item) => item !== port)));
  }

  function create() {
    setKeyModal(false);
    setSubmitError(onCreate(input));
  }

  const groupOptions = [
    ...sim.resourceGroups.map((group) => ({ value: group, label: group })),
    ...(newGroup ? [{ value: newGroup, label: `(New) ${newGroup}` }] : []),
  ];
  const portsLabel = publicInbound === "none" ? "None" : ports.map((port) => `${port} (${SERVICES[port].port})`).join(", ") || "None";

  const basics = (
    <>
      <p className="text-[13px] leading-5 text-[#4b607a]">
        Create a virtual machine that runs Linux or Windows. Select an image from Azure Marketplace or use your own customized image. Complete the
        Basics tab then Review + create to provision a virtual machine with default parameters or review each tab for full customization.
      </p>
      <FormSection
        title="Project details"
        description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize and manage all your resources."
      >
        <Field id="vm-subscription" label="Subscription *">
          <Select id="vm-subscription" value="sub" onChange={() => undefined} options={[{ value: "sub", label: SUBSCRIPTION }]} disabled />
        </Field>
        <Field id="vm-rg" label="Resource group *" error={show(errors.resourceGroup, resourceGroup)}>
          <Select id="vm-rg" value={resourceGroup} onChange={setResourceGroup} options={groupOptions} />
        </Field>
        {groupDraft === null ? (
          <Button variant="link" onClick={() => setGroupDraft(newGroup ?? "")}>
            Create new
          </Button>
        ) : (
          <div className="rounded-lg border border-[#d7e2f2] bg-[#f8fafd] p-3">
            <p className="mb-2 text-[12.5px] text-[#536780]">A resource group is a container that holds related resources for an Azure solution.</p>
            <Field id="vm-rg-new" label="Name *" error={groupError}>
              <TextInput id="vm-rg-new" value={groupDraft} onChange={(event) => setGroupDraft(event.target.value)} />
            </Field>
            <div className="mt-3 flex gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  const error = validateResourceGroupName(sim, groupDraft.trim());
                  setGroupError(error);
                  if (!error) {
                    setNewGroup(groupDraft.trim());
                    setResourceGroup(groupDraft.trim());
                    setGroupDraft(null);
                  }
                }}
              >
                OK
              </Button>
              <Button
                onClick={() => {
                  setGroupDraft(null);
                  setGroupError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </FormSection>

      <FormSection title="Instance details">
        <Field id="vm-name" label="Virtual machine name *" error={show(errors.name, name)}>
          <TextInput id="vm-name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(show(errors.name, name))} />
        </Field>
        <Field id="vm-region" label="Region *">
          <Select
            id="vm-region"
            value={region}
            onChange={(value) => setRegion(value as AzureRegion)}
            options={AZURE_REGIONS.map((item) => ({ value: item.code, label: REGION_LABELS[item.code] }))}
          />
        </Field>
        <Field id="vm-availability" label="Availability options">
          <Select
            id="vm-availability"
            value="none"
            onChange={() => undefined}
            options={[
              { value: "none", label: "No infrastructure redundancy required" },
              { value: "zone", label: "Availability zone", disabled: true },
              { value: "vmss", label: "Virtual machine scale set", disabled: true },
              { value: "set", label: "Availability set", disabled: true },
            ]}
          />
        </Field>
        <Field id="vm-security" label="Security type">
          <Select
            id="vm-security"
            value={security}
            onChange={setSecurity}
            options={[
              { value: "standard", label: "Standard" },
              { value: "trusted", label: "Trusted launch virtual machines" },
              { value: "confidential", label: "Confidential virtual machines", disabled: true },
            ]}
          />
        </Field>
        <Field id="vm-image" label="Image *" error={show(errors.image, "")}>
          <Select
            id="vm-image"
            value={imageId}
            onChange={setImageId}
            options={IMAGES.map((item) => ({ value: item.id, label: item.name, disabled: item.disabled }))}
          />
        </Field>
        <RadioCards
          legend="VM architecture"
          name="vm-architecture"
          value="x64"
          onChange={() => undefined}
          options={[
            { value: "arm64", label: "Arm64", description: "Arm64 is not supported with the selected image.", disabled: true },
            { value: "x64", label: "x64" },
          ]}
        />
        <Checkbox label="Run with Azure Spot discount" checked={false} onChange={() => undefined} disabled />
        <Field id="vm-size" label="Size *" description="Simulated pay-as-you-go prices for Linux, 730 hours a month.">
          <Select id="vm-size" value={size} onChange={setSize} options={VM_SIZES.map((item) => ({ value: item.name, label: sizeLabel(item) }))} />
        </Field>
      </FormSection>

      <FormSection title="Administrator account">
        <RadioCards
          legend="Authentication type"
          name="vm-auth"
          value={authType}
          onChange={setAuthType}
          options={[
            { value: "ssh", label: "SSH public key" },
            { value: "password", label: "Password" },
          ]}
        />
        {authType === "ssh" && (
          <Alert kind="info">
            Azure now automatically generates an SSH key pair for you and allows you to store it for future use. It is a fast, simple, and secure way to
            connect to your virtual machine.
          </Alert>
        )}
        <Field id="vm-username" label="Username *" error={show(errors.username, "x")}>
          <TextInput id="vm-username" value={username} onChange={(event) => setUsername(event.target.value)} />
        </Field>
        {authType === "ssh" ? (
          <>
            <Field id="vm-key-source" label="SSH public key source">
              <Select
                id="vm-key-source"
                value="generate"
                onChange={() => undefined}
                options={[
                  { value: "generate", label: "Generate new key pair" },
                  { value: "azure", label: "Use existing key stored in Azure", disabled: true },
                  { value: "public", label: "Use existing public key", disabled: true },
                ]}
              />
            </Field>
            <RadioCards
              legend="SSH Key Type"
              name="vm-key-type"
              value={keyType}
              onChange={setKeyType}
              options={[
                { value: "rsa", label: "RSA SSH Format" },
                { value: "ed25519", label: "Ed25519 SSH Format" },
              ]}
            />
            <Field id="vm-key-name" label="Key pair name *" error={show(errors.keyName, keyName)}>
              <TextInput id="vm-key-name" value={keyName} onChange={(event) => setKeyDraft(event.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field id="vm-password" label="Password *" error={show(errors.password, password)}>
              <TextInput id="vm-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
            <Field id="vm-password-confirm" label="Confirm password *">
              <TextInput id="vm-password-confirm" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </Field>
          </>
        )}
      </FormSection>

      <FormSection
        title="Inbound port rules"
        description="Select which virtual machine network ports are accessible from the public internet. You can specify more limited or granular network access on the Networking tab."
      >
        <RadioCards
          legend="Public inbound ports *"
          name="vm-public-inbound"
          value={publicInbound}
          onChange={setPublicInbound}
          options={[
            { value: "none", label: "None" },
            { value: "selected", label: "Allow selected ports" },
          ]}
        />
        {publicInbound === "selected" ? (
          <fieldset>
            <legend className="text-[13px] font-semibold text-[#142d4e]">Select inbound ports *</legend>
            <div className="mt-2 space-y-2">
              {(["HTTP", "HTTPS", "SSH"] as InboundPort[]).map((port) => (
                <Checkbox key={port} label={`${port} (${SERVICES[port].port})`} checked={ports.includes(port)} onChange={(on) => togglePort(port, on)} />
              ))}
            </div>
            {show(errors.ports, "") && <p className="mt-1.5 text-[12.5px] text-[#b52b3a]">{errors.ports}</p>}
          </fieldset>
        ) : (
          <Alert kind="info">
            All traffic from the internet will be blocked by default. You will be able to change inbound port rules in the VM &gt; Network settings page.
          </Alert>
        )}
        {publicInbound === "selected" && ports.length > 0 && (
          <Alert kind="warning">
            This will allow all IP addresses to access your virtual machine. This is only recommended for testing. Use the Advanced controls in the
            Networking tab to create rules to limit inbound traffic to known IP addresses.
          </Alert>
        )}
      </FormSection>
    </>
  );

  const diskItems = [
    { label: "OS disk size", value: "Image default (30 GiB)" },
    { label: "OS disk type", value: "Premium SSD (locally-redundant storage)" },
    { label: "Delete with VM", value: "Enabled" },
    { label: "Key management", value: "Platform-managed key" },
    { label: "Enable Ultra Disk compatibility", value: "No" },
    { label: "Data disks", value: "None" },
  ];
  const networkItems = [
    { label: "Virtual network", value: `(new) ${name || "<vm name>"}-vnet` },
    { label: "Subnet", value: "(new) default (10.0.0.0/24)" },
    { label: "Public IP", value: `(new) ${name || "<vm name>"}-ip` },
    { label: "NIC network security group", value: "Basic" },
    { label: "Public inbound ports", value: publicInbound === "none" ? "None" : "Allow selected ports" },
    { label: "Select inbound ports", value: portsLabel },
    { label: "Delete public IP and NIC when VM is deleted", value: "Disabled" },
    { label: "Load balancing", value: "None" },
  ];

  let body: ReactNode;
  if (tab === "basics") {
    body = basics;
  } else if (tab === "disks") {
    body = (
      <>
        <p className="text-[13px] text-[#4b607a]">
          Azure VMs have one operating system disk and a temporary disk for short-term storage. The defaults are fine for this lab.
        </p>
        <DetailsCard title="Disk options" items={diskItems} columns={2} />
      </>
    );
  } else if (tab === "networking") {
    body = (
      <>
        <p className="text-[13px] text-[#4b607a]">
          Define network connectivity for your virtual machine by configuring network interface card (NIC) settings. The portal creates a new
          virtual network, public IP address and network security group for this VM. Change inbound ports on the Basics tab.
        </p>
        <DetailsCard title="Network interface" items={networkItems} columns={2} />
      </>
    );
  } else {
    body = (
      <>
        {!valid && (
          <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-[#b52b3a]">
            {Object.entries(errors)
              .filter(([, error]) => error)
              .map(([field, error]) => (
                <li key={field}>Basics: {error}</li>
              ))}
          </ul>
        )}
        <Card title="Price">
          <div className="border-t border-[#eef2f7] px-5 py-4 text-[13.5px]">
            <p className="font-semibold">1 X {size} by Microsoft</p>
            {chosenSize && (
              <p className="mt-1 text-[#334a68]">
                {formatHourly(chosenSize.price)} · about {money(chosenSize.price * HOURS_PER_MONTH)}/month (simulated pay-as-you-go price, {HOURS_PER_MONTH} hours)
              </p>
            )}
          </div>
        </Card>
        <DetailsCard
          title="Basics"
          columns={2}
          items={[
            { label: "Subscription", value: SUBSCRIPTION },
            { label: "Resource group", value: input.newResourceGroup ? `(new) ${resourceGroup}` : resourceGroup },
            { label: "Virtual machine name", value: name || "-" },
            { label: "Region", value: regionName(region) },
            { label: "Availability options", value: "No infrastructure redundancy required" },
            { label: "Security type", value: security === "trusted" ? "Trusted launch virtual machines" : "Standard" },
            { label: "Image", value: image?.name ?? "-" },
            { label: "VM architecture", value: "x64" },
            { label: "Size", value: shortSize(chosenSize) },
            { label: "Authentication type", value: authType === "ssh" ? "SSH public key" : "Password" },
            { label: "Username", value: username },
            ...(authType === "ssh" ? [{ label: "Key pair name", value: keyName }] : []),
            { label: "Public inbound ports", value: portsLabel },
          ]}
        />
        <DetailsCard title="Disks" items={diskItems.slice(0, 3)} columns={3} />
        <DetailsCard title="Networking" items={networkItems.slice(0, 4)} columns={2} />
        {submitError && <Alert kind="error">{submitError}</Alert>}
      </>
    );
  }

  return (
    <>
      <AzureCreateWizard<CreateTab>
        title="Create a virtual machine"
        breadcrumbs={[{ label: "Home", onClick: onCancel }, { label: "Virtual machines", onClick: onCancel }, { label: "Create a virtual machine" }]}
        tabs={[
          { id: "basics", label: "Basics", enabled: true },
          { id: "disks", label: "Disks", enabled: true },
          { id: "networking", label: "Networking", enabled: true },
          { id: "management", label: "Management", enabled: false },
          { id: "monitoring", label: "Monitoring", enabled: false },
          { id: "advanced", label: "Advanced", enabled: false },
          { id: "tags", label: "Tags", enabled: false },
          { id: "review", label: "Review + create", enabled: true },
        ]}
        tab={tab}
        onTab={(next) => {
          if (next === "review") setAttempted(true);
          setTab(next);
        }}
        valid={valid}
        onCreate={() => (authType === "ssh" ? setKeyModal(true) : create())}
        onCancel={onCancel}
      >
        {body}
      </AzureCreateWizard>
      {keyModal && (
        <Modal
          title="Generate new key pair"
          onClose={closeKeyModal}
          footer={
            <>
              <Button variant="primary" onClick={create}>
                Download private key and create resource
              </Button>
              <Button onClick={closeKeyModal}>Return to create a virtual machine</Button>
            </>
          }
        >
          <div className="space-y-3 text-[13.5px] leading-6 text-[#334a68]">
            <p>
              An SSH key pair contains both a public key and a private key. Azure doesn&apos;t store the private key. After the SSH key resource is
              created, you won&apos;t be able to download the private key again.
            </p>
            <p>
              Key pair: <span className="font-mono">{keyName}</span> ({keyType === "rsa" ? "RSA" : "Ed25519"}). The download is simulated; no file is
              saved.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Overview                                                               */
/* ---------------------------------------------------------------------- */

function OverviewPage({
  vm,
  onStart,
  onRestart,
  onStop,
  onRefresh,
}: {
  vm: Vm;
  onStart: () => void;
  onRestart: () => void;
  onStop: () => void;
  onRefresh: () => void;
}) {
  const running = vm.status === "Running";
  const size = findSize(vm.size);
  const image = findImage(vm.imageId);
  return (
    <>
      <CommandBar>
        <Command label="Connect" />
        <Command label="Start" icon={<PlayIcon width={14} height={14} />} onClick={onStart} disabled={running} title={running ? "The VM is already running." : undefined} />
        <Command label="Restart" icon={<RefreshIcon width={14} height={14} />} onClick={onRestart} disabled={!running} title={running ? undefined : "The VM isn't running."} />
        <Command label="Stop" icon={<StopIcon width={14} height={14} />} onClick={onStop} disabled={!running} title={running ? undefined : "The VM is already stopped."} />
        <Command label="Hibernate" />
        <Command label="Capture" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} />
        <Command label="Refresh" onClick={onRefresh} />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        columns={2}
        items={[
          { label: "Resource group", value: vm.resourceGroup },
          { label: "Status", value: <PowerStatus vm={vm} /> },
          { label: "Location", value: regionName(vm.region) },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Subscription ID", value: SUBSCRIPTION_ID },
          { label: "Operating system", value: `Linux (${image?.name.split(" - ")[0].replace("Server ", "").toLowerCase() ?? "linux"})` },
          { label: "Size", value: shortSize(size) },
          { label: "Public IP address", value: running ? vm.publicIp : "-" },
          { label: "Virtual network/subnet", value: `${vm.vnetName}/default` },
          { label: "DNS name", value: "Not configured" },
        ]}
      />
      <Tabs
        label="Overview tabs"
        active="properties"
        onChange={() => undefined}
        tabs={[
          { id: "properties", label: "Properties" },
          { id: "monitoring", label: "Monitoring", disabled: true },
          { id: "capabilities", label: "Capabilities", disabled: true },
          { id: "recommendations", label: "Recommendations", disabled: true },
          { id: "tutorials", label: "Tutorials", disabled: true },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <DetailsCard
          title="Virtual machine"
          columns={2}
          items={[
            { label: "Computer name", value: vm.name },
            { label: "Image", value: image?.name ?? vm.imageId },
            { label: "VM generation", value: "V2" },
            { label: "VM architecture", value: "x64" },
            { label: "Agent status", value: running ? "Ready" : "Not Ready" },
            { label: "Administrator username", value: vm.username },
          ]}
        />
        <DetailsCard
          title="Networking"
          columns={2}
          items={[
            { label: "Public IP address", value: running ? vm.publicIp : "-" },
            { label: "Private IP address", value: vm.privateIp },
            { label: "Virtual network/subnet", value: `${vm.vnetName}/default` },
            { label: "Network interface", value: vm.nicName },
          ]}
        />
        <DetailsCard
          title="Size"
          columns={2}
          items={[
            { label: "Size", value: vm.size },
            { label: "vCPUs", value: String(size?.vcpus ?? "") },
            { label: "RAM", value: `${size?.memoryGiB ?? ""} GiB` },
            { label: "Simulated cost", value: `${money(monthlyCost(vm.size))}/month` },
          ]}
        />
        <DetailsCard
          title="Disk"
          columns={2}
          items={[
            { label: "OS disk", value: <span className="break-all">{vm.osDiskName}</span> },
            { label: "Encryption at host", value: "Disabled" },
            { label: "Azure disk encryption", value: "Not enabled" },
            { label: "Ephemeral OS disk", value: "N/A" },
          ]}
        />
      </div>
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Activity log                                                           */
/* ---------------------------------------------------------------------- */

function ActivityPage({ entries }: { entries: ActivityEntry[] }) {
  return (
    <>
      <CommandBar>
        <Command label="Activity" />
        <Command label="Edit columns" />
        <Command label="Refresh" onClick={() => undefined} />
        <Command label="Export Activity Logs" />
      </CommandBar>
      <DataTable<ActivityEntry & { key: string }>
        variant="azure"
        label="Activity log"
        rows={entries.map((entry, index) => ({ ...entry, key: `${entries.length - index}` }))}
        rowKey={(row) => row.key}
        filterPlaceholder="Search"
        minWidth={760}
        emptyTitle="No events to display"
        columns={[
          { header: "Operation name", cell: (row) => row.operation, text: (row) => row.operation },
          { header: "Status", cell: (row) => <StatusIndicator tone="ok">{row.status}</StatusIndicator>, text: (row) => row.status },
          { header: "Time", cell: (row) => formatTime(row.time), text: (row) => row.time },
          { header: "Resource", cell: (row) => row.resource, text: (row) => row.resource },
          { header: "Event initiated by", cell: () => "learner@sandbox (simulated)" },
        ]}
      />
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Network settings                                                       */
/* ---------------------------------------------------------------------- */

const exposesSsh = (rule: NsgRule) =>
  rule.action === "Allow" && !rule.builtIn && (rule.source === "Any" || rule.source === "Internet") && portsInclude(rule.ports, 22) && rule.protocol !== "UDP";

function NetworkPage({ vm, onAddRule, onOpenRule }: { vm: Vm; onAddRule: () => void; onOpenRule: (name: string) => void }) {
  const rules = sortedRules(vm.inbound);
  return (
    <>
      <CommandBar>
        <Command label="Attach network interface" />
        <Command label="Detach network interface" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <DetailsCard
        title="Network interface / IP configuration"
        columns={2}
        items={[
          { label: "Network interface", value: `${vm.nicName} / ipconfig1 (primary)` },
          { label: "Virtual network / subnet", value: `${vm.vnetName} / default` },
          { label: "Public IP address", value: vm.status === "Running" ? vm.publicIp : "-" },
          { label: "Private IP address", value: vm.privateIp },
          { label: "Accelerated networking", value: "Disabled" },
        ]}
      />
      <Card
        title="Rules"
        description={
          <>
            Network security group <span className="font-semibold">{vm.nsgName}</span> (attached to network interface: {vm.nicName}). Impacts 0 subnets, 1
            network interfaces. Rules are processed in priority order: the lowest number that matches wins.
          </>
        }
        actions={<CommandMenu label="+ Create port rule" align="right" items={[{ label: "Inbound port rule", onSelect: onAddRule }, { label: "Outbound port rule" }]} />}
      >
        <div className="border-t border-[#eef2f7] px-5 pt-3">
          <Tabs
            label="Port rules"
            active="inbound"
            onChange={() => undefined}
            tabs={[
              { id: "inbound", label: "Inbound port rules" },
              { id: "outbound", label: "Outbound port rules", disabled: true },
            ]}
          />
        </div>
        <div className="px-5 pb-5">
          <DataTable<NsgRule>
            variant="azure"
            label="Inbound port rules"
            rows={rules}
            rowKey={(row) => row.name}
            filterPlaceholder="Filter by name"
            minWidth={820}
            columns={[
              { header: "Priority", cell: (row) => row.priority, text: (row) => String(row.priority) },
              {
                header: "Name",
                cell: (row) => (
                  <span className="inline-flex items-center gap-1.5">
                    {exposesSsh(row) && (
                      <span title="SSH port 22 is exposed to the internet.">
                        <WarningIcon width={14} height={14} className="text-[#b0661f]" aria-hidden="true" />
                        <span className="sr-only">Warning: SSH port 22 is exposed to the internet.</span>
                      </span>
                    )}
                    <RowLink onClick={() => onOpenRule(row.name)}>{row.name}</RowLink>
                  </span>
                ),
                text: (row) => row.name,
              },
              { header: "Port", cell: (row) => displayPorts(row.ports) },
              { header: "Protocol", cell: (row) => row.protocol },
              { header: "Source", cell: (row) => row.source },
              { header: "Destination", cell: () => "Any" },
              {
                header: "Action",
                cell: (row) => <StatusIndicator tone={row.action === "Allow" ? "ok" : "error"}>{row.action}</StatusIndicator>,
              },
            ]}
          />
        </div>
      </Card>
    </>
  );
}

const defaultRuleInput = (vm: Vm): RuleInput => ({
  name: "",
  priority: String(suggestedPriority(vm.inbound)),
  sourceType: "Any",
  source: "",
  sourcePorts: "*",
  service: "Custom",
  ports: "8080",
  protocol: "Any",
  action: "Allow",
  description: "",
});

function suggestedRuleName(input: RuleInput): string {
  const source = { Any: "Any", "IP Addresses": "CidrBlock", "My IP address": "MyIpAddress", "Service Tag": "Tag" }[input.sourceType];
  const service = input.service === "Custom" ? `Custom${input.ports.replace(/[^0-9]/g, "") || "Any"}` : input.service;
  return `${input.action}${source}${service}Inbound`;
}

function RulePanel({
  vm,
  rule,
  onClose,
  onSave,
  onDelete,
}: {
  vm: Vm;
  rule: NsgRule | undefined;
  onClose: () => void;
  onSave: (input: RuleInput) => string | null;
  onDelete: () => void;
}) {
  const [form, setForm] = useState<RuleInput>(() => (rule ? ruleToInput(rule) : defaultRuleInput(vm)));
  const [nameEdited, setNameEdited] = useState(Boolean(rule));
  const [error, setError] = useState<string | null>(null);
  const readOnly = Boolean(rule?.builtIn);
  const name = nameEdited ? form.name : suggestedRuleName(form);
  const update = (patch: Partial<RuleInput>) => setForm((current) => ({ ...current, ...patch }));
  const service = form.service === "Custom" ? null : SERVICES[form.service];
  const exposed =
    form.action === "Allow" &&
    form.sourceType === "Any" &&
    (service ? service.port === "22" : portsInclude(form.ports || "0", 22));

  return (
    <Modal
      side
      title={rule ? rule.name : "Add inbound security rule"}
      onClose={onClose}
      footer={
        readOnly ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button variant="primary" onClick={() => setError(onSave({ ...form, name }))}>
              {rule ? "Save" : "Add"}
            </Button>
            <Button onClick={onClose}>Cancel</Button>
            {rule && (
              <Button variant="danger" onClick={onDelete}>
                Delete
              </Button>
            )}
          </>
        )
      }
    >
      <div className="space-y-4">
        <p className="text-[12.5px] text-[#536780]">{vm.nsgName}</p>
        {readOnly && <Alert kind="info">Default security rules can&apos;t be edited or deleted. Add a rule with a lower priority number to override it.</Alert>}
        <fieldset disabled={readOnly} className="space-y-4">
          <Field id="rule-source-type" label="Source">
            <Select
              id="rule-source-type"
              value={form.sourceType}
              onChange={(value) => update({ sourceType: value as NsgSourceType, source: value === "Service Tag" ? "Internet" : "" })}
              options={[
                { value: "Any", label: "Any" },
                { value: "IP Addresses", label: "IP Addresses" },
                { value: "My IP address", label: "My IP address" },
                { value: "Service Tag", label: "Service Tag" },
                { value: "asg", label: "Application security group", disabled: true },
              ]}
            />
          </Field>
          {form.sourceType === "IP Addresses" && (
            <Field id="rule-source" label="Source IP addresses/CIDR ranges *">
              <TextInput id="rule-source" value={form.source} placeholder="10.0.0.0/24 or 1.1.1.1, 2.2.2.2" onChange={(event) => update({ source: event.target.value })} />
            </Field>
          )}
          {form.sourceType === "My IP address" && (
            <Field id="rule-source" label="Source IP addresses/CIDR ranges *">
              <TextInput id="rule-source" value={LEARNER_IP} readOnly />
            </Field>
          )}
          {form.sourceType === "Service Tag" && (
            <Field id="rule-source-tag" label="Source service tag *">
              <Select
                id="rule-source-tag"
                value={form.source}
                onChange={(value) => update({ source: value })}
                options={SERVICE_TAGS.map((tag) => ({ value: tag, label: tag }))}
              />
            </Field>
          )}
          <Field id="rule-source-ports" label="Source port ranges *">
            <TextInput id="rule-source-ports" value={form.sourcePorts} onChange={(event) => update({ sourcePorts: event.target.value })} />
          </Field>
          <Field id="rule-destination" label="Destination">
            <Select
              id="rule-destination"
              value="Any"
              onChange={() => undefined}
              options={[
                { value: "Any", label: "Any" },
                { value: "ip", label: "IP Addresses", disabled: true },
                { value: "tag", label: "Service Tag", disabled: true },
                { value: "asg", label: "Application security group", disabled: true },
              ]}
            />
          </Field>
          <Field id="rule-service" label="Service">
            <Select
              id="rule-service"
              value={form.service}
              onChange={(value) => update({ service: value as NsgService })}
              options={[
                { value: "Custom", label: "Custom" },
                { value: "HTTP", label: "HTTP" },
                { value: "HTTPS", label: "HTTPS" },
                { value: "SSH", label: "SSH" },
              ]}
            />
          </Field>
          <Field id="rule-ports" label="Destination port ranges *">
            <TextInput
              id="rule-ports"
              value={service ? service.port : form.ports}
              disabled={Boolean(service)}
              onChange={(event) => update({ ports: event.target.value })}
            />
          </Field>
          <RadioCards<NsgProtocol>
            legend="Protocol"
            name="rule-protocol"
            value={service ? service.protocol : form.protocol}
            onChange={(value) => update({ protocol: value })}
            options={(["Any", "TCP", "UDP", "ICMPv4"] as NsgProtocol[]).map((value) => ({ value, label: value, disabled: Boolean(service) }))}
          />
          <RadioCards<"Allow" | "Deny">
            legend="Action"
            name="rule-action"
            value={form.action}
            onChange={(value) => update({ action: value })}
            options={[
              { value: "Allow", label: "Allow" },
              { value: "Deny", label: "Deny" },
            ]}
          />
          <Field id="rule-priority" label="Priority *" description="Rules are processed in order: 100 to 4096. The lower the number, the higher the priority.">
            <TextInput id="rule-priority" inputMode="numeric" value={form.priority} onChange={(event) => update({ priority: event.target.value })} />
          </Field>
          <Field id="rule-name" label="Name *">
            <TextInput
              id="rule-name"
              value={name}
              disabled={Boolean(rule)}
              onChange={(event) => {
                setNameEdited(true);
                update({ name: event.target.value });
              }}
            />
          </Field>
          <Field id="rule-description" label="Description">
            <textarea id="rule-description" rows={2} className={textareaClass} value={form.description} onChange={(event) => update({ description: event.target.value })} />
          </Field>
        </fieldset>
        {exposed && !readOnly && (
          <Alert kind="warning">
            Port 22 is exposed to the internet. This is only recommended for testing. For production, limit the source to known IP addresses or use
            a private connection.
          </Alert>
        )}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Metrics                                                                */
/* ---------------------------------------------------------------------- */

function rangeLabels(covered: number): string[] {
  const ago = (minutes: number) =>
    minutes === 0 ? "Now" : minutes >= 2880 ? `${Math.round(minutes / 1440)}d ago` : minutes >= 120 ? `${Math.round(minutes / 60)}h ago` : `${minutes}m ago`;
  return [covered, (covered * 3) / 4, covered / 2, covered / 4, 0].map((value) => ago(Math.round(value)));
}

function MetricsPage({
  vm,
  onViewRange,
  onFastForward,
}: {
  vm: Vm;
  onViewRange: (range: MetricRange) => void;
  onFastForward: (range: MetricRange) => void;
}) {
  const [range, setRange] = useState<MetricRange>("24h");
  const series = cpuSeries(vm, range);
  const grain = series.grain >= 60 ? `${series.grain / 60} hour` : `${series.grain} minutes`;
  return (
    <>
      <CommandBar>
        <Command label="+ New chart" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
        <Command label="Share" />
        <Command label="Fast-forward one week (simulated)" onClick={() => onFastForward(range)} />
      </CommandBar>
      <Card>
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="metric-scope" label="Scope">
            <TextInput id="metric-scope" value={vm.name} readOnly />
          </Field>
          <Field id="metric-namespace" label="Metric Namespace">
            <Select id="metric-namespace" value="host" onChange={() => undefined} options={[{ value: "host", label: "Virtual Machine Host" }]} />
          </Field>
          <Field id="metric-name" label="Metric">
            <Select
              id="metric-name"
              value="Percentage CPU"
              onChange={() => undefined}
              options={SIGNALS.map((signal) => ({ value: signal, label: signal, disabled: signal !== "Percentage CPU" }))}
            />
          </Field>
          <Field id="metric-aggregation" label="Aggregation">
            <Select
              id="metric-aggregation"
              value="Avg"
              onChange={() => undefined}
              options={["Avg", "Min", "Max"].map((value) => ({ value, label: value, disabled: value !== "Avg" }))}
            />
          </Field>
          <Field id="metric-range" label="Time range">
            <Select
              id="metric-range"
              value={range}
              onChange={(value) => {
                setRange(value as MetricRange);
                onViewRange(value as MetricRange);
              }}
              options={(Object.keys(METRIC_RANGES) as MetricRange[]).map((key) => ({ value: key, label: METRIC_RANGES[key].label }))}
            />
          </Field>
          <Field id="metric-grain" label="Time granularity">
            <TextInput id="metric-grain" value={`Automatic (${grain})`} readOnly />
          </Field>
        </div>
      </Card>
      <div className="mt-4">
        {vm.dataMinutes === 0 ? (
          <Alert kind="info">No data for the selected time range.</Alert>
        ) : (
          <MetricChart
            title={`Avg Percentage CPU for ${vm.name}`}
            points={series.points}
            labels={rangeLabels(series.covered)}
            max={100}
            summary={
              series.average === null ? undefined : (
                <span>
                  Percentage CPU (Avg): {series.average}% · Max: {series.maximum}% · Showing{" "}
                  {series.covered >= 1440 ? `${Math.round(series.covered / 1440)} day(s)` : `${Math.round(series.covered / 60)} hour(s)`} of data on{" "}
                  {vm.size}. Simulated platform metrics for a small website.
                </span>
              )
            }
          />
        )}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Size                                                                   */
/* ---------------------------------------------------------------------- */

function SizePage({ vm, onResize }: { vm: Vm; onResize: (size: string) => string | null }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const choice = selected[0] ? findSize(selected[0]) : undefined;
  const current = monthlyCost(vm.size);
  const next = choice ? choice.price * HOURS_PER_MONTH : 0;
  return (
    <>
      <Alert kind="info">
        Current size: <span className="font-semibold">{shortSize(findSize(vm.size))}</span>, {money(current)}/month. Prices are simulated pay-as-you-go
        Linux prices for {HOURS_PER_MONTH} hours.
      </Alert>
      <div className="mt-4">
        <DataTable<VmSize>
          variant="azure"
          label="VM sizes"
          rows={VM_SIZES}
          rowKey={(row) => row.name}
          selectable
          selected={selected}
          onSelect={setSelected}
          filterPlaceholder="Search by VM size..."
          minWidth={860}
          columns={[
            {
              header: "VM Size",
              cell: (row) => (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {row.name}
                  {row.name === vm.size && <StatusPill tone="neutral">Current size</StatusPill>}
                </span>
              ),
              text: (row) => row.name,
            },
            { header: "Type", cell: (row) => row.type, text: (row) => row.type },
            { header: "vCPUs", cell: (row) => row.vcpus },
            { header: "RAM (GiB)", cell: (row) => row.memoryGiB },
            { header: "Data disks", cell: (row) => row.dataDisks },
            { header: "Max IOPS", cell: (row) => row.maxIops },
            { header: "Temporary storage (GiB)", cell: (row) => row.tempStorageGiB },
            { header: "Cost/month", cell: (row) => money(row.price * HOURS_PER_MONTH) },
          ]}
        />
      </div>
      <div className="mt-4 space-y-3">
        <Alert kind="warning">{RESIZE_RESTART_WARNING}</Alert>
        {choice && choice.name !== vm.size && (
          <p className="text-[13px] text-[#334a68]">
            {choice.name}: {money(next)}/month.{" "}
            <span className="font-semibold">
              {next < current ? `Saves ${money(current - next)}/month` : `Costs ${money(next - current)}/month more`}
            </span>{" "}
            compared with {vm.size}.
          </p>
        )}
        {error && <Alert kind="error">{error}</Alert>}
        <Button variant="primary" disabled={!choice} onClick={() => choice && setError(onResize(choice.name))}>
          Resize
        </Button>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Alerts                                                                 */
/* ---------------------------------------------------------------------- */

function AlertsPage({ sim, vm, onCreate }: { sim: VmState; vm: Vm; onCreate: () => void }) {
  const rules = vmAlertRules(sim, vm.name);
  return (
    <>
      <CommandBar>
        <CommandMenu
          label="+ Create"
          items={[{ label: "Alert rule", onSelect: onCreate }, { label: "Alert processing rule" }, { label: "Action group" }]}
        />
        <Command label="Alert rules" />
        <Command label="Action groups" />
        <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />
      </CommandBar>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Total alerts", "0"],
          ["Alert rules", String(rules.length)],
          ["Action groups", String(new Set(rules.map((rule) => rule.actionGroup).filter(Boolean)).size)],
        ].map(([label, value]) => (
          <Card key={label}>
            <div className="px-5 py-4">
              <p className="text-[12.5px] font-semibold text-[#536780]">{label}</p>
              <p className="font-[family-name:var(--font-inter)] text-[22px] font-bold">{value}</p>
            </div>
          </Card>
        ))}
      </div>
      <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[17px] font-bold">Alert rules</h2>
      <DataTable<AlertRule>
        variant="azure"
        label="Alert rules"
        rows={rules}
        rowKey={(row) => row.name}
        filterPlaceholder="Search by name"
        minWidth={900}
        emptyTitle="No alert rules"
        emptyBody="Alert rules watch a signal, like Percentage CPU, and notify you through an action group when the condition is met."
        emptyAction={
          <Button variant="primary" onClick={onCreate}>
            Create alert rule
          </Button>
        }
        columns={[
          { header: "Name", cell: (row) => <span className="font-medium">{row.name}</span>, text: (row) => row.name },
          { header: "Condition", cell: (row) => describeCondition(row), text: (row) => describeCondition(row) },
          { header: "Severity", cell: (row) => `Sev${row.severity}` },
          { header: "Target scope", cell: (row) => row.vmName },
          { header: "Signal type", cell: () => "Metrics" },
          { header: "Action", cell: (row) => (row.actionGroup ? `${row.actionGroup} (${ruleEmail(sim, row) ?? "no email"})` : "None") },
          { header: "Status", cell: (row) => <StatusIndicator tone={row.enabled ? "ok" : "stopped"}>{row.enabled ? "Enabled" : "Disabled"}</StatusIndicator> },
        ]}
      />
    </>
  );
}

type AlertTab = "scope" | "condition" | "actions" | "details" | "review";

const FREQUENCIES = [1, 5, 15, 30, 60];
const minutesLabel = (value: number) => (value === 60 ? "1 hour" : `${value} minute${value === 1 ? "" : "s"}`);

function CreateAlertView({ sim, vm, onCancel, onCreate }: { sim: VmState; vm: Vm; onCancel: () => void; onCreate: (input: AlertInput) => string | null }) {
  const [tab, setTab] = useState<AlertTab>("scope");
  const [attempted, setAttempted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [form, setForm] = useState<AlertInput>({
    vmName: vm.name,
    signal: "",
    aggregation: "Average",
    operator: "GreaterThan",
    threshold: "",
    frequencyMinutes: 1,
    windowMinutes: 5,
    actions: "none",
    actionGroupName: "",
    displayName: "",
    emailOn: false,
    email: "",
    severity: 3,
    name: "",
    description: "",
    enabled: true,
    autoResolve: true,
  });
  const update = (patch: Partial<AlertInput>) => setForm((current) => ({ ...current, ...patch }));
  const errors = validateAlert(sim, form);
  const valid = !errors.condition && !errors.actions && !errors.details;
  const preview = cpuSeries(vm, "24h");
  const threshold = Number(form.threshold);
  const condition =
    form.signal && form.threshold.trim() !== "" && Number.isFinite(threshold)
      ? describeCondition({ signal: form.signal, aggregation: form.aggregation, operator: form.operator, threshold })
      : "No condition yet";
  const tabError = (error: string | null) => (attempted && error ? <Alert kind="error">{error}</Alert> : null);

  let body: ReactNode;
  if (tab === "scope") {
    body = (
      <Card title="Select scope" description="Select the target resource you want to monitor.">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Scope" className="w-full min-w-[560px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                {["Resource", "Resource type", "Resource group", "Location"].map((header) => (
                  <th key={header} scope="col" className="px-5 py-2">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-5 py-2.5 font-medium">{vm.name}</td>
                <td className="px-5 py-2.5">Virtual machine</td>
                <td className="px-5 py-2.5">{vm.resourceGroup}</td>
                <td className="px-5 py-2.5">{regionName(vm.region)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="border-t border-[#eef2f7] px-5 py-3">
          <Button disabled title="Not part of this lab">
            Edit scope
          </Button>
        </div>
      </Card>
    );
  } else if (tab === "condition") {
    body = (
      <>
        {tabError(errors.condition)}
        <FormSection title="Signal">
          <Field id="alert-signal" label="Signal name *" description="Platform metrics for the virtual machine.">
            <Select
              id="alert-signal"
              value={form.signal}
              onChange={(value) => update({ signal: value as Signal | "" })}
              options={[{ value: "", label: "Select a signal" }, ...SIGNALS.map((signal) => ({ value: signal, label: signal }))]}
            />
          </Field>
          {form.signal === "Percentage CPU" && (
            <MetricChart
              title="Preview: Percentage CPU (Avg), last 24 hours"
              points={preview.points}
              labels={rangeLabels(preview.covered)}
              threshold={Number.isFinite(threshold) && form.threshold !== "" ? threshold : undefined}
              summary={preview.average === null ? undefined : `Average ${preview.average}% · the dashed line is your threshold`}
            />
          )}
        </FormSection>
        <FormSection title="Alert logic">
          <RadioCards
            legend="Threshold"
            name="alert-threshold-type"
            value="static"
            onChange={() => undefined}
            options={[
              { value: "static", label: "Static" },
              { value: "dynamic", label: "Dynamic", disabled: true },
            ]}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="alert-aggregation" label="Aggregation type *">
              <Select
                id="alert-aggregation"
                value={form.aggregation}
                onChange={(value) => update({ aggregation: value as AlertAggregation })}
                options={(["Average", "Maximum", "Minimum", "Total", "Count"] as AlertAggregation[]).map((value) => ({ value, label: value }))}
              />
            </Field>
            <Field id="alert-operator" label="Operator *">
              <Select
                id="alert-operator"
                value={form.operator}
                onChange={(value) => update({ operator: value as AlertOperator })}
                options={(Object.keys(OPERATORS) as AlertOperator[]).map((value) => ({ value, label: OPERATORS[value].label }))}
              />
            </Field>
            <Field id="alert-threshold" label="Threshold value *">
              <div className="flex items-center gap-2">
                <TextInput id="alert-threshold" inputMode="decimal" value={form.threshold} onChange={(event) => update({ threshold: event.target.value })} />
                <span className="text-[13px] text-[#536780]">%</span>
              </div>
            </Field>
          </div>
        </FormSection>
        <FormSection title="When to evaluate">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="alert-frequency" label="Check every *">
              <Select
                id="alert-frequency"
                value={String(form.frequencyMinutes)}
                onChange={(value) => update({ frequencyMinutes: Number(value) })}
                options={FREQUENCIES.map((value) => ({ value: String(value), label: minutesLabel(value) }))}
              />
            </Field>
            <Field id="alert-window" label="Lookback period *">
              <Select
                id="alert-window"
                value={String(form.windowMinutes)}
                onChange={(value) => update({ windowMinutes: Number(value) })}
                options={FREQUENCIES.map((value) => ({ value: String(value), label: minutesLabel(value) }))}
              />
            </Field>
          </div>
          <p className="text-[13px] text-[#334a68]">
            Estimated monthly cost (USD): <span className="font-semibold">{money(ALERT_MONTHLY_COST)}</span> (simulated)
          </p>
        </FormSection>
      </>
    );
  } else if (tab === "actions") {
    body = (
      <>
        {tabError(errors.actions)}
        <FormSection title="Actions" description="An action group is a set of notifications and actions to run when the alert fires.">
          <RadioCards<string>
            legend="Select actions"
            name="alert-actions"
            columns={1}
            value={form.actions}
            onChange={(value) => update({ actions: value === "quick" ? "quick" : "none" })}
            options={[
              { value: "none", label: "None" },
              { value: "quick", label: "Use quick actions", description: "Create an action group with an email notification." },
              { value: "groups", label: "Use action groups", disabled: true },
            ]}
          />
          {form.actions === "quick" && (
            <div className="space-y-4 rounded-lg border border-[#d7e2f2] p-4">
              <Field id="ag-name" label="Action group name *">
                <TextInput id="ag-name" value={form.actionGroupName} onChange={(event) => update({ actionGroupName: event.target.value })} />
              </Field>
              <Field id="ag-display" label="Display name *" description="Up to 12 characters. Shown in email and SMS notifications.">
                <TextInput id="ag-display" value={form.displayName} onChange={(event) => update({ displayName: event.target.value })} />
              </Field>
              <Checkbox label="Email" checked={form.emailOn} onChange={(on) => update({ emailOn: on })} />
              {form.emailOn && (
                <Field id="ag-email" label="Email address *">
                  <TextInput id="ag-email" type="email" value={form.email} onChange={(event) => update({ email: event.target.value })} />
                </Field>
              )}
              <Checkbox label="Azure mobile app notification" checked={false} onChange={() => undefined} disabled />
            </div>
          )}
        </FormSection>
      </>
    );
  } else if (tab === "details") {
    body = (
      <>
        {tabError(errors.details)}
        <FormSection title="Project details">
          <Field id="alert-subscription" label="Subscription *">
            <Select id="alert-subscription" value="sub" onChange={() => undefined} options={[{ value: "sub", label: SUBSCRIPTION }]} disabled />
          </Field>
          <Field id="alert-rg" label="Resource group *">
            <Select id="alert-rg" value={vm.resourceGroup} onChange={() => undefined} options={[{ value: vm.resourceGroup, label: vm.resourceGroup }]} disabled />
          </Field>
        </FormSection>
        <FormSection title="Alert rule details">
          <Field id="alert-severity" label="Severity *">
            <Select
              id="alert-severity"
              value={String(form.severity)}
              onChange={(value) => update({ severity: Number(value) })}
              options={SEVERITIES.map((label, index) => ({ value: String(index), label }))}
            />
          </Field>
          <Field id="alert-name" label="Alert rule name *">
            <TextInput id="alert-name" value={form.name} onChange={(event) => update({ name: event.target.value })} />
          </Field>
          <Field id="alert-description" label="Alert rule description">
            <textarea id="alert-description" rows={2} className={textareaClass} value={form.description} onChange={(event) => update({ description: event.target.value })} />
          </Field>
        </FormSection>
        <FormSection title="Advanced options">
          <Checkbox label="Enable upon creation" checked={form.enabled} onChange={(on) => update({ enabled: on })} />
          <Checkbox label="Automatically resolve alerts" checked={form.autoResolve} onChange={(on) => update({ autoResolve: on })} />
        </FormSection>
      </>
    );
  } else {
    body = (
      <>
        {!valid && (
          <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-[#b52b3a]">
            {errors.condition && <li>Condition: {errors.condition}</li>}
            {errors.actions && <li>Actions: {errors.actions}</li>}
            {errors.details && <li>Details: {errors.details}</li>}
          </ul>
        )}
        <DetailsCard
          title="Alert rule"
          columns={2}
          items={[
            { label: "Scope", value: vm.name },
            { label: "Condition", value: condition },
            { label: "Check every / lookback", value: `${minutesLabel(form.frequencyMinutes)} / ${minutesLabel(form.windowMinutes)}` },
            {
              label: "Actions",
              value: form.actions === "quick" ? `${form.actionGroupName || "-"} (email ${form.emailOn ? form.email || "-" : "off"})` : "None",
            },
            { label: "Severity", value: SEVERITIES[form.severity] },
            { label: "Alert rule name", value: form.name || "-" },
            { label: "Enable upon creation", value: form.enabled ? "Yes" : "No" },
            { label: "Estimated monthly cost (USD)", value: `${money(ALERT_MONTHLY_COST)} (simulated)` },
          ]}
        />
        {submitError && <Alert kind="error">{submitError}</Alert>}
      </>
    );
  }

  return (
    <AzureCreateWizard<AlertTab>
      title="Create an alert rule"
      breadcrumbs={[{ label: "Home", onClick: onCancel }, { label: `${vm.name} | Alerts`, onClick: onCancel }, { label: "Create an alert rule" }]}
      tabs={[
        { id: "scope", label: "Scope", enabled: true },
        { id: "condition", label: "Condition", enabled: true },
        { id: "actions", label: "Actions", enabled: true },
        { id: "details", label: "Details", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => {
        if (next === "review") setAttempted(true);
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(form))}
      onCancel={onCancel}
    >
      {body}
    </AzureCreateWizard>
  );
}
