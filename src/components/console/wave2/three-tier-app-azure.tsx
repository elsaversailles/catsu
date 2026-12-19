"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addHealthProbe,
  addPrivateEndpoint,
  addSubnet,
  ADDRESS_KINDS,
  APP_PORT,
  BACKUP_OPTIONS,
  backendHealth,
  browseGateway,
  cidrError,
  cidrsOverlap,
  formatIp,
  parseCidr,
  cidrRangeLabel,
  createAppGateway,
  createInitialThreeTierState,
  createNsg,
  createSqlDatabase,
  createVm,
  createVnet,
  DEFAULT_OUTBOUND_RULES,
  defaultCreateGatewayInput,
  defaultCreateSqlInput,
  defaultCreateVmInput,
  defaultCreateVnetInput,
  defaultNewServerInput,
  defaultProbeInput,
  defaultRuleDraft,
  defaultRuleInput,
  deleteGateway,
  deleteHealthProbe,
  deleteInboundRule,
  deleteNsg,
  deletePrivateEndpoint,
  deleteSqlDatabase,
  deleteSubnet,
  deleteVm,
  deleteVnet,
  dissociatePublicIp,
  endpointLabel,
  endpointsFor,
  findDatabase,
  findGateway,
  findNsg,
  findServer,
  findSubnet,
  findVm,
  findVnet,
  GATEWAY_TIERS,
  gatewayFrontendIp,
  gatewaySubnetError,
  HEALTH_PATH,
  inboundRules,
  LAB_ENDPOINT,
  nsgSubnets,
  PATH_CHECKS,
  portsLabel,
  PRIVATE_DNS_ZONE,
  PROTOCOLS,
  probePathFor,
  REGION_LABEL,
  regionLabel,
  REGIONS,
  RESOURCE_GROUP,
  ruleInputFrom,
  RULE_SERVICES,
  runConnectionTest,
  saveBackendPort,
  saveInboundRule,
  savePoolTargets,
  serverFqdn,
  SERVICE_TAGS,
  setPublicNetworkAccess,
  setSubnetNsg,
  SQL_AUTH_OPTIONS,
  SQL_COMPUTE,
  SQL_PORT,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  subnetCapacity,
  suggestedRuleName,
  threeTierAppAzureProjectResources,
  threeTierAppAzureTasks,
  tierLabel,
  updateSubnet,
  usesSqlLogin,
  validateCreateGateway,
  validateCreateNsg,
  validateCreateSql,
  validateCreateVm,
  validateCreateVnet,
  validateNewServer,
  validatePrivateEndpoint,
  validateRuleDraft,
  validateSubnet,
  vmPublicIp,
  VM_IMAGES,
  VM_SIZES,
  type AddressKind,
  type AppGateway,
  type BackendPool,
  type BackendSettings,
  type BackupRedundancy,
  type ConnectionInput,
  type ConnectionRun,
  type Connectivity,
  type CreateGatewayInput,
  type CreateNsgInput,
  type CreateSqlInput,
  type CreateVmInput,
  type CreateVnetInput,
  type GatewayTier,
  type NetworkSecurityGroup,
  type NewServerInput,
  type PePolicy,
  type PrivateEndpointInput,
  type ProbeInput,
  type Protocol,
  type Region,
  type RuleAction,
  type RuleDraft,
  type RuleInput,
  type SecurityRule,
  type ServiceTag,
  type SimResult,
  type SourceType,
  type SqlAuth,
  type SqlCompute,
  type SqlDatabase,
  type SqlServer,
  type SubnetInput,
  type ThreeTierState,
  type VirtualMachine,
  type VirtualNetwork,
} from "@/lib/console/wave2/three-tier-app-azure-sim";
import type { NavGroup } from "../console-shell";
import { ConfirmDialog, Modal, WebsitePreviewDialog } from "../dialogs";
import { GridIcon, NetworkGlyph, PlayIcon, PlusIcon, RefreshIcon, ServerGlyph, ShieldGlyph, TableGlyph, TrashIcon } from "../icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  PageHeading,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  Toggle,
  useConsole,
  useLabState,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

/* ---------------------------------------------------------------------- */
/* Views                                                                  */
/* ---------------------------------------------------------------------- */

type VnetPage = "overview" | "activity" | "subnets" | "devices";
type NsgPage = "overview" | "activity" | "inbound" | "outbound" | "subnets";
type DbPage = "overview" | "activity" | "connection-strings";
type ServerPage = "overview" | "activity" | "networking";
type VmPage = "overview" | "activity" | "network";
type AgwPage = "overview" | "activity" | "pools" | "settings" | "listeners" | "rules" | "probes" | "health";
type NwPage = "overview" | "connection";

type View =
  | { name: "home" }
  | { name: "vnet-list" }
  | { name: "vnet-create" }
  | { name: "vnet"; vnet: string; page: VnetPage }
  | { name: "nsg-list" }
  | { name: "nsg-create" }
  | { name: "nsg"; nsg: string; page: NsgPage }
  | { name: "sql-list" }
  | { name: "sql-create" }
  | { name: "sql-db"; db: string; page: DbPage }
  | { name: "server-list" }
  | { name: "server"; server: string; page: ServerPage }
  | { name: "vm-list" }
  | { name: "vm-create" }
  | { name: "vm"; vm: string; page: VmPage }
  | { name: "agw-list" }
  | { name: "agw-create" }
  | { name: "agw"; gateway: string; page: AgwPage }
  | { name: "nw"; page: NwPage }
  | { name: "deployment"; deployment: string; resources: Array<{ name: string; type: string }>; open: View };

type Area = "home" | "vnet" | "nsg" | "sql" | "server" | "vm" | "agw" | "nw";

type Dialog =
  | { kind: "delete-vnet"; name: string }
  | { kind: "delete-nsg"; name: string }
  | { kind: "delete-db"; name: string }
  | { kind: "delete-vm"; name: string }
  | { kind: "delete-agw"; name: string }
  | { kind: "browse"; name: string }
  | null;

type Go = (view: View) => void;
type Run = (result: SimResult, success?: string, next?: View) => string | null;

const VNET_LABEL = "Virtual networks";
const NSG_LABEL = "Network security groups";
const SQL_LABEL = "SQL databases";
const SERVER_LABEL = "SQL servers";
const VM_LABEL = "Virtual machines";
const AGW_LABEL = "Application gateways";
const NW_LABEL = "Network Watcher";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const listCrumb = (go: Go, label: string, view: View) => ({ label, onClick: () => go(view) });
const refreshCommand = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />;
const pageTitle = (name: string, page: string | null) => (page ? `${name} | ${page}` : name);
const regionOptions = REGIONS.map((region) => ({ value: region.value, label: region.label }));

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "vnet-list":
    case "vnet-create":
    case "vnet":
      return "vnet";
    case "nsg-list":
    case "nsg-create":
    case "nsg":
      return "nsg";
    case "sql-list":
    case "sql-create":
    case "sql-db":
      return "sql";
    case "server-list":
    case "server":
      return "server";
    case "vm-list":
    case "vm-create":
    case "vm":
      return "vm";
    case "agw-list":
    case "agw-create":
    case "agw":
      return "agw";
    case "nw":
      return "nw";
    case "deployment":
      return areaOf(view.open);
  }
}

const AREA_LABEL: Record<Area, string> = {
  home: "Home",
  vnet: VNET_LABEL,
  nsg: NSG_LABEL,
  sql: SQL_LABEL,
  server: SERVER_LABEL,
  vm: VM_LABEL,
  agw: AGW_LABEL,
  nw: NW_LABEL,
};
const AREA_ICON: Record<Area, ReactNode> = {
  home: <GridIcon width={14} height={14} />,
  vnet: <NetworkGlyph width={14} height={14} />,
  nsg: <ShieldGlyph width={14} height={14} />,
  sql: <TableGlyph width={14} height={14} />,
  server: <TableGlyph width={14} height={14} />,
  vm: <ServerGlyph width={14} height={14} />,
  agw: <NetworkGlyph width={14} height={14} />,
  nw: <PlayIcon width={14} height={14} />,
};

const VNET_PAGE_LABEL: Record<VnetPage, string | null> = { overview: null, activity: "Activity log", subnets: "Subnets", devices: "Connected devices" };
const NSG_PAGE_LABEL: Record<NsgPage, string | null> = {
  overview: null,
  activity: "Activity log",
  inbound: "Inbound security rules",
  outbound: "Outbound security rules",
  subnets: "Subnets",
};
const DB_PAGE_LABEL: Record<DbPage, string | null> = { overview: null, activity: "Activity log", "connection-strings": "Connection strings" };
const SERVER_PAGE_LABEL: Record<ServerPage, string | null> = { overview: null, activity: "Activity log", networking: "Networking" };
const VM_PAGE_LABEL: Record<VmPage, string | null> = { overview: null, activity: "Activity log", network: "Network settings" };
const AGW_PAGE_LABEL: Record<AgwPage, string | null> = {
  overview: null,
  activity: "Activity log",
  pools: "Backend pools",
  settings: "Backend settings",
  listeners: "Listeners",
  rules: "Rules",
  probes: "Health probes",
  health: "Backend health",
};
const NW_PAGE_LABEL: Record<NwPage, string> = { overview: "Overview", connection: "Connection troubleshoot" };

/* ---------------------------------------------------------------------- */
/* Console                                                                */
/* ---------------------------------------------------------------------- */

export function ThreeTierAppAzureConsole() {
  const [sim, setSim] = useLabState<ThreeTierState>(createInitialThreeTierState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "vnet-list" },
    {
      entries: {
        vnet: { name: "vnet-list" },
        sql: { name: "sql-list" },
        "app-gateway": { name: "agw-list" },
        vm: { name: "vm-list" },
        "network-watcher": { name: "nw", page: "overview" },
      },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => threeTierAppAzureTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run: Run = (result, success, next) => {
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
  };

  const area = areaOf(view);
  const vnet = view.name === "vnet" ? findVnet(sim, view.vnet) : undefined;
  const nsg = view.name === "nsg" ? findNsg(sim, view.nsg) : undefined;
  const db = view.name === "sql-db" ? findDatabase(sim, view.db) : undefined;
  const server = view.name === "server" ? findServer(sim, view.server) : undefined;
  const vm = view.name === "vm" ? findVm(sim, view.vm) : undefined;
  const gateway = view.name === "agw" ? findGateway(sim, view.gateway) : undefined;

  const navigate = (label: string, list: View): NavGroup => ({
    label: "Navigate",
    items: [
      { label, onSelect: () => go(list) },
      { label: NSG_LABEL, onSelect: () => go({ name: "nsg-list" }) },
      { label: "Home", onSelect: () => go({ name: "home" }) },
    ],
  });

  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (view.name === "vnet" && vnet) {
    navTitle = vnet.name;
    const item = (label: string, page: VnetPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "vnet", vnet: vnet.name, page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }] },
      {
        label: "Settings",
        items: [
          { label: "Address space" },
          item("Connected devices", "devices"),
          item("Subnets", "subnets"),
          { label: "Bastion" },
          { label: "DDoS protection" },
          { label: "Firewall" },
          { label: "DNS servers" },
          { label: "Peerings" },
          { label: "Service endpoints" },
          { label: "Private endpoints" },
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Diagnostic settings" }, { label: "Logs" }, { label: "Diagram" }] },
      navigate("All virtual networks", { name: "vnet-list" }),
    ];
  } else if (view.name === "nsg" && nsg) {
    navTitle = nsg.name;
    const item = (label: string, page: NsgPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "nsg", nsg: nsg.name, page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }] },
      {
        label: "Settings",
        items: [item("Inbound security rules", "inbound"), item("Outbound security rules", "outbound"), { label: "Network interfaces" }, item("Subnets", "subnets"), { label: "Properties" }, { label: "Locks" }],
      },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Diagnostic settings" }, { label: "Logs" }, { label: "NSG flow logs" }] },
      {
        label: "Navigate",
        items: [
          { label: "All network security groups", onSelect: () => go({ name: "nsg-list" }) },
          { label: VNET_LABEL, onSelect: () => go({ name: "vnet-list" }) },
          { label: "Home", onSelect: () => go({ name: "home" }) },
        ],
      },
    ];
  } else if (view.name === "sql-db" && db) {
    navTitle = db.name;
    const item = (label: string, page: DbPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "sql-db", db: db.name, page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }, { label: "Query editor (preview)" }] },
      { label: "Settings", items: [{ label: "Compute + storage" }, item("Connection strings", "connection-strings"), { label: "Maintenance" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Security", items: [{ label: "Auditing" }, { label: "Data Discovery & Classification" }, { label: "Dynamic Data Masking" }, { label: "Transparent data encryption" }] },
      { label: "Navigate", items: [{ label: "All SQL databases", onSelect: () => go({ name: "sql-list" }) }, { label: SERVER_LABEL, onSelect: () => go({ name: "server-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (view.name === "server" && server) {
    navTitle = server.name;
    const item = (label: string, page: ServerPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "server", server: server.name, page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }] },
      { label: "Data management", items: [{ label: "Backups" }, { label: "Failover groups" }] },
      { label: "Settings", items: [{ label: "Microsoft Entra ID" }, { label: "SQL databases" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Security", items: [item("Networking", "networking"), { label: "Microsoft Defender for Cloud" }, { label: "Auditing" }, { label: "Transparent data encryption" }, { label: "Identity" }] },
      { label: "Navigate", items: [{ label: "All SQL servers", onSelect: () => go({ name: "server-list" }) }, { label: SQL_LABEL, onSelect: () => go({ name: "sql-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (view.name === "vm" && vm) {
    navTitle = vm.name;
    const item = (label: string, page: VmPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "vm", vm: vm.name, page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }, { label: "Connect" }] },
      { label: "Networking", items: [item("Network settings", "network"), { label: "Load balancing" }, { label: "Application security groups" }] },
      { label: "Settings", items: [{ label: "Disks" }, { label: "Extensions + applications" }, { label: "Size" }, { label: "Configuration" }, { label: "Properties" }, { label: "Locks" }] },
      navigate("All virtual machines", { name: "vm-list" }),
    ];
  } else if (view.name === "agw" && gateway) {
    navTitle = gateway.name;
    const item = (label: string, page: AgwPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "agw", gateway: gateway.name, page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), item("Activity log", "activity"), { label: "Access control (IAM)" }, { label: "Tags" }, { label: "Diagnose and solve problems" }] },
      {
        label: "Settings",
        items: [
          { label: "Configuration" },
          { label: "Web application firewall" },
          item("Backend pools", "pools"),
          item("Backend settings", "settings"),
          { label: "Frontend IP configurations" },
          { label: "Private link" },
          { label: "SSL settings" },
          item("Listeners", "listeners"),
          item("Rules", "rules"),
          { label: "Rewrites" },
          item("Health probes", "probes"),
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Metrics" }, { label: "Diagnostic settings" }, { label: "Logs" }, item("Backend health", "health")] },
      navigate("All application gateways", { name: "agw-list" }),
    ];
  } else if (view.name === "nw") {
    const item = (label: string, page: NwPage) => ({ label, active: view.page === page, onSelect: () => go({ name: "nw", page }) });
    navGroups = [
      { label: "", items: [item("Overview", "overview"), { label: "Get started" }] },
      { label: "Monitoring", items: [{ label: "Topology" }, { label: "Connection monitor" }] },
      {
        label: "Network diagnostic tools",
        items: [
          { label: "IP flow verify" },
          { label: "NSG diagnostics" },
          { label: "Next hop" },
          { label: "Effective security rules" },
          { label: "VPN troubleshoot" },
          { label: "Packet capture" },
          item("Connection troubleshoot", "connection"),
        ],
      },
      { label: "Logs", items: [{ label: "Flow logs" }, { label: "Diagnostic logs" }, { label: "Traffic analytics" }] },
      { label: "Navigate", items: [{ label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else {
    navGroups = [
      {
        label: "Services",
        items: [
          { label: "Home", active: area === "home", onSelect: () => go({ name: "home" }) },
          { label: VNET_LABEL, active: area === "vnet", onSelect: () => go({ name: "vnet-list" }) },
          { label: NSG_LABEL, active: area === "nsg", onSelect: () => go({ name: "nsg-list" }) },
          { label: SQL_LABEL, active: area === "sql", onSelect: () => go({ name: "sql-list" }) },
          { label: SERVER_LABEL, active: area === "server", onSelect: () => go({ name: "server-list" }) },
          { label: VM_LABEL, active: area === "vm", onSelect: () => go({ name: "vm-list" }) },
          { label: AGW_LABEL, active: area === "agw", onSelect: () => go({ name: "agw-list" }) },
          { label: NW_LABEL, active: area === "nw", onSelect: () => go({ name: "nw", page: "overview" }) },
          { label: "Resource groups" },
          { label: "All resources" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Activity log" }, { label: "Cost Management + Billing" }] },
    ];
  }

  const deployment = (deploymentName: string, resources: Array<{ name: string; type: string }>, open: View): View => ({
    name: "deployment",
    deployment: deploymentName,
    resources,
    open,
  });

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView sim={sim} go={go} />;
      break;
    case "vnet-list":
      content = <VnetListView sim={sim} go={go} />;
      break;
    case "vnet-create":
      content = (
        <VnetCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            return run(
              createVnet(sim, input, nowIso()),
              undefined,
              deployment(`CreateVnet-${name}`, [{ name, type: "Microsoft.Network/virtualNetworks" }], { name: "vnet", vnet: name, page: "overview" }),
            );
          }}
        />
      );
      break;
    case "vnet":
      content = vnet ? (
        <VnetView key={`${vnet.name}-${view.page}`} sim={sim} vnet={vnet} page={view.page} go={go} run={run} onDelete={() => setDialog({ kind: "delete-vnet", name: vnet.name })} />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "nsg-list":
      content = <NsgListView sim={sim} go={go} />;
      break;
    case "nsg-create":
      content = (
        <NsgCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            return run(
              createNsg(sim, input, nowIso()),
              undefined,
              deployment(`Microsoft.NetworkSecurityGroup-${name}`, [{ name, type: "Microsoft.Network/networkSecurityGroups" }], { name: "nsg", nsg: name, page: "overview" }),
            );
          }}
        />
      );
      break;
    case "nsg":
      content = nsg ? (
        <NsgView key={`${nsg.name}-${view.page}`} sim={sim} nsg={nsg} page={view.page} go={go} run={run} onDelete={() => setDialog({ kind: "delete-nsg", name: nsg.name })} />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "sql-list":
      content = <SqlListView sim={sim} go={go} />;
      break;
    case "sql-create":
      content = (
        <SqlCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const serverName = input.server || input.newServer?.name.trim() || "";
            const name = input.databaseName.trim();
            const resources = [
              ...(input.server ? [] : [{ name: serverName, type: "Microsoft.Sql/servers" }]),
              { name: `${serverName}/${name}`, type: "Microsoft.Sql/servers/databases" },
              ...(input.connectivity === "private"
                ? input.privateEndpoints.flatMap((pe) => [
                    { name: pe.name.trim(), type: "Microsoft.Network/privateEndpoints" },
                    ...(pe.dnsIntegration ? [{ name: PRIVATE_DNS_ZONE, type: "Microsoft.Network/privateDnsZones" }] : []),
                  ])
                : []),
            ];
            return run(createSqlDatabase(sim, input, nowIso()), undefined, deployment(`Microsoft.SQLDatabase.newDatabaseNewServer_${name}`, resources, { name: "sql-db", db: name, page: "overview" }));
          }}
        />
      );
      break;
    case "sql-db":
      content = db ? <SqlDbView key={`${db.name}-${view.page}`} sim={sim} db={db} page={view.page} go={go} onDelete={() => setDialog({ kind: "delete-db", name: db.name })} /> : <NotFound go={go} />;
      break;
    case "server-list":
      content = <ServerListView sim={sim} go={go} />;
      break;
    case "server":
      content = server ? <ServerView key={`${server.name}-${view.page}`} sim={sim} server={server} page={view.page} go={go} run={run} /> : <NotFound go={go} />;
      break;
    case "vm-list":
      content = <VmListView sim={sim} go={go} />;
      break;
    case "vm-create":
      content = (
        <VmCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const resources = [
              { name, type: "Microsoft.Compute/virtualMachines" },
              { name: `${name}-nic`, type: "Microsoft.Network/networkInterfaces" },
              ...(input.publicIp === "new" ? [{ name: `${name}-ip`, type: "Microsoft.Network/publicIPAddresses" }] : []),
            ];
            return run(createVm(sim, input, nowIso()), undefined, deployment(`CreateVm-${name}`, resources, { name: "vm", vm: name, page: "overview" }));
          }}
        />
      );
      break;
    case "vm":
      content = vm ? <VmView key={`${vm.name}-${view.page}`} sim={sim} vm={vm} page={view.page} go={go} run={run} onDelete={() => setDialog({ kind: "delete-vm", name: vm.name })} /> : <NotFound go={go} />;
      break;
    case "agw-list":
      content = <AgwListView sim={sim} go={go} />;
      break;
    case "agw-create":
      content = (
        <AgwCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const resources = [
              { name, type: "Microsoft.Network/applicationGateways" },
              { name: input.publicIpName.trim(), type: "Microsoft.Network/publicIPAddresses" },
            ];
            return run(createAppGateway(sim, input, nowIso()), undefined, deployment(`CreateAppGw-${name}`, resources, { name: "agw", gateway: name, page: "overview" }));
          }}
        />
      );
      break;
    case "agw":
      content = gateway ? (
        <AgwView
          key={`${gateway.name}-${view.page}`}
          sim={sim}
          gateway={gateway}
          page={view.page}
          go={go}
          run={run}
          onDelete={() => setDialog({ kind: "delete-agw", name: gateway.name })}
          onBrowse={() => setDialog({ kind: "browse", name: gateway.name })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "nw":
      content = (
        <NetworkWatcherView
          key={view.page}
          sim={sim}
          page={view.page}
          go={go}
          onRun={(input) => {
            const result = runConnectionTest(sim, input, nowIso());
            if (!result.ok) {
              return { error: result.error, run: null };
            }
            setSim(result.state);
            setFlash(null);
            return { error: null, run: result.run };
          }}
        />
      );
      break;
    case "deployment":
      content = (
        <DeploymentComplete deploymentName={view.deployment} resourceGroup={RESOURCE_GROUP} subscription={SUBSCRIPTION} resources={view.resources} onOpen={() => go(view.open)} />
      );
      break;
  }

  const closeDialog = () => setDialog(null);
  const browsed = dialog?.kind === "browse" ? findGateway(sim, dialog.name) : undefined;

  return (
    <LabConsoleFrame
      labId="three-tier-app"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => threeTierAppAzureProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "delete-vnet" && (
        <ConfirmDialog
          title={`Delete ${dialog.name}`}
          description={<p>Deleting the virtual network deletes its subnets. It must not have any VMs, private endpoints or gateways in it.</p>}
          phrase={dialog.name}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            const error = run(deleteVnet(sim, dialog.name, nowIso()), `Deleted virtual network '${dialog.name}'.`, { name: "vnet-list" });
            if (error) {
              setFlash({ kind: "error", message: error });
            }
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "delete-nsg" && (
        <ConfirmDialog
          title={`Delete ${dialog.name}`}
          description={<p>The network security group and all its rules are deleted. Dissociate it from its subnets first.</p>}
          phrase={dialog.name}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            const error = run(deleteNsg(sim, dialog.name, nowIso()), `Deleted network security group '${dialog.name}'.`, { name: "nsg-list" });
            if (error) {
              setFlash({ kind: "error", message: error });
            }
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "delete-db" && (
        <ConfirmDialog
          title={`Delete ${dialog.name}`}
          description={<p>The database and its data are deleted. The server and its private endpoints stay.</p>}
          phrase={dialog.name}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteSqlDatabase(sim, dialog.name, nowIso()), `Deleted database '${dialog.name}'.`, { name: "sql-list" });
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "delete-vm" && (
        <ConfirmDialog
          title={`Delete ${dialog.name}`}
          description={<p>The VM, its disk and network interface are deleted, and it&apos;s removed from any backend pool.</p>}
          phrase={dialog.name}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteVm(sim, dialog.name, nowIso()), `Deleted virtual machine '${dialog.name}'.`, { name: "vm-list" });
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "delete-agw" && (
        <ConfirmDialog
          title={`Delete ${dialog.name}`}
          description={<p>The application gateway, its listeners, rules and backend pools are deleted. Its public IP address is released.</p>}
          phrase={dialog.name}
          confirmLabel="Delete"
          onClose={closeDialog}
          onConfirm={() => {
            run(deleteGateway(sim, dialog.name, nowIso()), `Deleted application gateway '${dialog.name}'.`, { name: "agw-list" });
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "browse" && browsed && (
        <WebsitePreviewDialog
          title="Browse site (simulated)"
          url={`http://${gatewayFrontendIp(browsed)}/`}
          provider="azure"
          response={browseGateway(sim, browsed)}
          siteTitle="Book a room"
          tagline={`Served by the app tier through ${browsed.name}. The database sits behind a private endpoint.`}
          successMessage={`The booking site loaded through ${browsed.name}.`}
          failureNote="Application Gateway has no healthy backend server to send the request to. Open Backend health to see why."
          onClose={closeDialog}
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

function ProjectDetails({ prefix, resourceGroup, onResourceGroup, error }: { prefix: string; resourceGroup: string; onResourceGroup: (value: string) => void; error?: string | null }) {
  return (
    <FormSection
      title="Project details"
      description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize and manage all your resources."
    >
      <Field id={`${prefix}-subscription`} label="Subscription">
        <Select id={`${prefix}-subscription`} value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
      </Field>
      <Field id={`${prefix}-resource-group`} label="Resource group" error={error}>
        <Select
          id={`${prefix}-resource-group`}
          value={resourceGroup}
          onChange={onResourceGroup}
          options={[
            { value: "", label: "Select a resource group" },
            { value: RESOURCE_GROUP, label: RESOURCE_GROUP },
          ]}
        />
      </Field>
    </FormSection>
  );
}

function RegionSelect({ id, value, onChange, label = "Region" }: { id: string; value: Region; onChange: (value: Region) => void; label?: string }) {
  return (
    <Field id={id} label={label}>
      <Select id={id} value={value} onChange={(next) => onChange(next as Region)} options={regionOptions} />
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

function ReviewErrors({ errors }: { errors: Array<[string, string | null]> }) {
  const list = errors.filter(([, error]) => error);
  if (list.length === 0) {
    return null;
  }
  return (
    <Alert kind="error">
      <ul className="list-disc pl-4">
        {list.map(([label, error]) => (
          <li key={label}>
            {label}: {error}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function ActivityLog({ sim, resource }: { sim: ThreeTierState; resource: string }) {
  const rows = sim.activity
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.resource === resource || entry.resource.startsWith(`${resource}/`))
    .reverse();
  return (
    <DataTable
      variant="azure"
      label="Activity log"
      rows={rows}
      rowKey={(row) => String(row.index)}
      columns={[
        { header: "Operation name", cell: (row) => row.operation, text: (row) => row.operation },
        { header: "Status", cell: () => <StatusIndicator tone="ok">Succeeded</StatusIndicator> },
        { header: "Time", cell: (row) => formatDate(row.time) },
        { header: "Event initiated by", cell: () => "Sandbox learner" },
      ]}
      emptyTitle="No events"
      emptyBody="Operations on this resource show up here."
    />
  );
}

/** A side panel form, like the portal's "Add a subnet" or "Add inbound security rule" blades. */
function SidePanel({ title, formId, submitLabel, onClose, onSubmit, children }: { title: string; formId: string; submitLabel: string; onClose: () => void; onSubmit: () => void; children: ReactNode }) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <Modal
      side
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary">
            {submitLabel}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        {children}
      </form>
    </Modal>
  );
}

/** A plain radio group with the label as its accessible name. */
function RadioRow<T extends string>({ label, name, value, options, onChange }: { label: string; name: string; value: T; options: Array<{ value: T; label: string; disabled?: boolean }>; onChange: (value: T) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-[#142d4e]">{label}</legend>
      <div role="radiogroup" aria-label={label} className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
        {options.map((option) => (
          <label key={option.value} className={`flex items-center gap-2 ${option.disabled ? "text-[#a7b2c2]" : ""}`} title={option.disabled ? "Not part of this lab" : undefined}>
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="size-4 accent-[#2453d4]"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ReadOnlyField({ id, label, value, description }: { id: string; label: string; value: string; description?: ReactNode }) {
  return (
    <Field id={id} label={label} description={description}>
      <TextInput id={id} value={value} readOnly disabled />
    </Field>
  );
}

function ListPage({
  go,
  label,
  description,
  onCreate,
  createTitle,
  children,
}: {
  go: Go;
  label: string;
  description?: ReactNode;
  onCreate?: () => void;
  createTitle?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label }]} />
      <PageHeading title={label} description={description ?? `${SUBSCRIPTION} · Default directory`} />
      <CommandBar>
        <Command label="+ Create" onClick={onCreate} title={onCreate ? undefined : createTitle} />
        <Command label="Manage view" />
        {refreshCommand}
        <Command label="Export to CSV" />
        <Command label="Open query" />
      </CommandBar>
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View | null }> = [
    { label: VNET_LABEL, icon: <NetworkGlyph width={22} height={22} />, view: { name: "vnet-list" } },
    { label: NSG_LABEL, icon: <ShieldGlyph width={22} height={22} />, view: { name: "nsg-list" } },
    { label: SQL_LABEL, icon: <TableGlyph width={22} height={22} />, view: { name: "sql-list" } },
    { label: VM_LABEL, icon: <ServerGlyph width={22} height={22} />, view: { name: "vm-list" } },
    { label: AGW_LABEL, icon: <NetworkGlyph width={22} height={22} />, view: { name: "agw-list" } },
    { label: NW_LABEL, icon: <PlayIcon width={22} height={22} />, view: { name: "nw", page: "overview" } },
  ];
  const recent: Array<{ name: string; type: string; view: View }> = [
    ...sim.vnets.map((item) => ({ name: item.name, type: "Virtual network", view: { name: "vnet", vnet: item.name, page: "overview" } as View })),
    ...sim.nsgs.map((item) => ({ name: item.name, type: "Network security group", view: { name: "nsg", nsg: item.name, page: "overview" } as View })),
    ...sim.sqlServers.map((item) => ({ name: item.name, type: "SQL server", view: { name: "server", server: item.name, page: "overview" } as View })),
    ...sim.sqlDatabases.map((item) => ({ name: item.name, type: "SQL database", view: { name: "sql-db", db: item.name, page: "overview" } as View })),
    ...sim.vms.map((item) => ({ name: item.name, type: "Virtual machine", view: { name: "vm", vm: item.name, page: "overview" } as View })),
    ...sim.gateways.map((item) => ({ name: item.name, type: "Application gateway", view: { name: "agw", gateway: item.name, page: "overview" } as View })),
  ];
  return (
    <div>
      <PageHeading title="Home" description={`${SUBSCRIPTION}. Resource group ${RESOURCE_GROUP} is ready in ${REGION_LABEL}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-2 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3 lg:grid-cols-6">
          {services.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={!item.view}
              onClick={() => item.view && go(item.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff]"
            >
              <span className="grid size-11 place-items-center rounded-lg bg-[#2453d4] text-white">{item.icon}</span>
              {item.label}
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
                <tr key={`${item.type}-${item.name}`} className="border-b border-[#eef2f7]">
                  <td className="px-5 py-2.5">
                    <RowLink onClick={() => go(item.view)}>{item.name}</RowLink>
                  </td>
                  <td className="px-3 py-2.5 text-[#334a68]">{item.type}</td>
                </tr>
              ))}
              <tr>
                <td className="px-5 py-2.5 text-[#536780]">{RESOURCE_GROUP}</td>
                <td className="px-3 py-2.5 text-[#334a68]">Resource group</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Virtual networks                                                       */
/* ---------------------------------------------------------------------- */

function VnetListView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ListPage go={go} label={VNET_LABEL} onCreate={() => go({ name: "vnet-create" })}>
      <DataTable
        variant="azure"
        label={VNET_LABEL}
        filterPlaceholder="Filter for any field..."
        rows={sim.vnets}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "vnet", vnet: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Resource group", cell: () => RESOURCE_GROUP },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Address space", cell: (row) => row.addressSpace, text: (row) => row.addressSpace },
          { header: "Subnets", cell: (row) => String(row.subnets.length) },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
        emptyTitle="No virtual networks to display"
        emptyBody="A virtual network is your private network in Azure. Create one to give each tier of the app its own subnet."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "vnet-create" })}>
            Create virtual network
          </Button>
        }
      />
    </ListPage>
  );
}

const SUBNET_SIZES = [16, 20, 22, 23, 24, 25, 26, 27, 28, 29];

/** The first free block of `bits` inside the address space, like the portal's suggestion. */
function suggestSubnet(addressSpace: string, others: Array<{ prefix: string }>, bits = 24): string {
  const space = parseCidr(addressSpace);
  if (!space || space.bits > bits) {
    return "";
  }
  const size = 2 ** (32 - bits);
  const count = 2 ** (bits - space.bits);
  for (let index = 0; index < Math.min(count, 4096); index += 1) {
    const prefix = `${formatIp(space.base + index * size)}/${bits}`;
    if (!others.some((other) => cidrsOverlap(other.prefix, prefix))) {
      return prefix;
    }
  }
  return "";
}

function SubnetPanel({
  title,
  submitLabel,
  addressSpace,
  others,
  initial,
  nameLocked = false,
  security = false,
  nsgs = [],
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  addressSpace: string;
  others: Array<{ name: string; prefix: string }>;
  initial: SubnetInput;
  nameLocked?: boolean;
  security?: boolean;
  nsgs?: string[];
  onClose: () => void;
  onSubmit: (input: SubnetInput) => string | null;
}) {
  const [name, setName] = useState(initial.name);
  const [start, setStart] = useState(initial.prefix.split("/")[0] ?? "");
  const [size, setSize] = useState(initial.prefix.split("/")[1] ?? "24");
  const [nsg, setNsg] = useState(initial.nsg ?? "");
  const [policy, setPolicy] = useState<PePolicy>(initial.privateEndpointPolicy ?? "Disabled");
  const [error, setError] = useState<string | null>(null);
  const prefix = `${start.trim()}/${size}`;
  const rangeOk = !cidrError(prefix, "subnet");

  function submit() {
    const input: SubnetInput = { name, prefix, nsg: nsg || null, privateEndpointPolicy: policy };
    const problem = validateSubnet(addressSpace, others, input) ?? onSubmit(input);
    setError(problem);
  }

  return (
    <SidePanel title={title} formId="subnet-form" submitLabel={submitLabel} onClose={onClose} onSubmit={submit}>
      <Field id="subnet-name" label="Name">
        <TextInput id="subnet-name" value={name} disabled={nameLocked} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
      </Field>
      <p className="text-[12.5px] text-[#536780]">
        IPv4 address range: <span className="font-mono">{addressSpace}</span> ({cidrRangeLabel(addressSpace) || "invalid"})
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="subnet-start" label="Starting address">
          <TextInput id="subnet-start" value={start} onChange={(event) => setStart(event.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Field id="subnet-size" label="Size">
          <Select id="subnet-size" value={size} onChange={setSize} options={SUBNET_SIZES.map((bits) => ({ value: String(bits), label: `/${bits} (${2 ** (32 - bits)} addresses)` }))} />
        </Field>
      </div>
      <KeyValue label="Subnet address range">{rangeOk ? `${cidrRangeLabel(prefix)} (${subnetCapacity(prefix)} usable addresses)` : "-"}</KeyValue>
      {security && (
        <>
          <Field id="subnet-nsg" label="Network security group" description="Filters traffic in and out of every resource in the subnet.">
            <Select id="subnet-nsg" value={nsg} onChange={setNsg} options={[{ value: "", label: "None" }, ...nsgs.map((item) => ({ value: item, label: item }))]} />
          </Field>
          <Field
            id="subnet-pe-policy"
            label="Private endpoint network policy"
            description="Private endpoints ignore the subnet's NSG rules unless this is set to Network security groups."
          >
            <Select
              id="subnet-pe-policy"
              value={policy}
              onChange={(value) => setPolicy(value as PePolicy)}
              options={[
                { value: "Disabled", label: "Disabled" },
                { value: "Enabled", label: "Network security groups" },
              ]}
            />
          </Field>
        </>
      )}
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

type VnetTab = "basics" | "security" | "ip" | "tags" | "review";

function VnetCreateView({ sim, go, onCreate }: { sim: ThreeTierState; go: Go; onCreate: (input: CreateVnetInput) => string | null }) {
  const [input, setInput] = useState<CreateVnetInput>(defaultCreateVnetInput);
  const [tab, setTab] = useState<VnetTab>("basics");
  const [panel, setPanel] = useState<{ index: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errors = validateCreateVnet(sim, input);
  const valid = errors.every(([, problem]) => !problem);
  const set = (change: Partial<CreateVnetInput>) => setInput((current) => ({ ...current, ...change }));
  const spaceError = cidrError(input.addressSpace, "address space");
  const editing = panel?.index !== null && panel?.index !== undefined ? input.subnets[panel.index] : undefined;
  const panelOthers = input.subnets.filter((_, index) => index !== panel?.index);

  return (
    <>
    <AzureCreateWizard
      title="Create virtual network"
      breadcrumbs={[homeCrumb(go), listCrumb(go, VNET_LABEL, { name: "vnet-list" }), { label: "Create virtual network" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "security", label: "Security", enabled: true },
        { id: "ip", label: "IP addresses", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={valid}
      onCreate={() => setError(onCreate(input))}
      onCancel={() => go({ name: "vnet-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-5 text-[#334a68]">
            Azure Virtual Network (VNet) is the building block for your private network in Azure. Resources in different subnets of one virtual network can reach each other, unless network security groups say otherwise.
          </p>
          <ProjectDetails prefix="vnet" resourceGroup={input.resourceGroup} onResourceGroup={(value) => set({ resourceGroup: value })} />
          <FormSection title="Instance details">
            <Field id="vnet-name" label="Virtual network name">
              <TextInput id="vnet-name" value={input.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <RegionSelect id="vnet-region" value={input.region} onChange={(region) => set({ region })} />
          </FormSection>
        </>
      )}
      {tab === "security" && (
        <FormSection title="Security" description="Extra security services for the whole virtual network. This lab secures each tier with network security groups instead, so leave these off.">
          <Checkbox label="Enable Azure Bastion" description="Connect to VMs from the portal over TLS, without public IPs. (Not part of this lab.)" checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Enable Azure Firewall" description="A managed, stateful firewall for the virtual network. (Not part of this lab.)" checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Enable Azure DDoS Network Protection" description="Extra DDoS mitigation, billed monthly. (Not part of this lab.)" checked={false} onChange={() => undefined} disabled />
        </FormSection>
      )}
      {tab === "ip" && (
        <>
          <p className="text-[13px] leading-5 text-[#334a68]">
            Configure your virtual network address space with the IPv4 addresses and subnets you need. Plan the ranges first: subnets can&apos;t overlap, and every subnet must sit inside the address space.
          </p>
          <FormSection title="IPv4 address space">
            <Field id="vnet-space" label="Address space" error={spaceError} description={spaceError ? undefined : `${cidrRangeLabel(input.addressSpace)} (${(parseCidr(input.addressSpace) ? 2 ** (32 - parseCidr(input.addressSpace)!.bits) : 0).toLocaleString("en-US")} addresses)`}>
              <TextInput id="vnet-space" value={input.addressSpace} onChange={(event) => set({ addressSpace: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold">Subnets</p>
                <Button onClick={() => setPanel({ index: null })} disabled={Boolean(spaceError)}>
                  <PlusIcon width={14} height={14} /> Add a subnet
                </Button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-[#d7e2f2]">
                <table aria-label="Subnets" className="w-full min-w-[520px] text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                      <th scope="col" className="px-4 py-2">Subnets</th>
                      <th scope="col" className="px-3 py-2">IP address range</th>
                      <th scope="col" className="px-3 py-2">Size</th>
                      <th scope="col" className="px-3 py-2">NAT gateway</th>
                      <th scope="col" className="px-3 py-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {input.subnets.map((subnet, index) => {
                      const rowError = spaceError ? null : validateSubnet(input.addressSpace.trim(), input.subnets.slice(0, index), subnet);
                      return (
                        <tr key={`${subnet.name}-${index}`} className="border-b border-[#eef2f7] last:border-b-0 align-top">
                          <td className="px-4 py-2.5 font-medium">
                            {subnet.name}
                            {rowError && <p className="mt-1 max-w-sm whitespace-normal text-[12px] font-normal text-[#b52b3a]">{rowError}</p>}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[12.5px]">{cidrRangeLabel(subnet.prefix) || subnet.prefix}</td>
                          <td className="px-3 py-2.5">/{subnet.prefix.split("/")[1]}</td>
                          <td className="px-3 py-2.5">-</td>
                          <td className="px-3 py-2.5">
                            <div className="flex gap-1">
                              <button type="button" aria-label={`Edit subnet ${subnet.name}`} onClick={() => setPanel({ index })} className="rounded px-2 py-1 text-[12.5px] font-medium text-[#2453d4] hover:bg-[#edf3ff]">
                                Edit
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete subnet ${subnet.name}`}
                                onClick={() => set({ subnets: input.subnets.filter((_, position) => position !== index) })}
                                className="grid size-7 place-items-center rounded text-[#b52b3a] hover:bg-[#fff3f4]"
                              >
                                <TrashIcon width={14} height={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {input.subnets.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-[#536780]">No subnets. Add a subnet for each tier.</p>}
              </div>
            </div>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={errors} />
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", input.resourceGroup || "-"],
              ["Name", input.name || "-"],
              ["Region", regionLabel(input.region)],
            ]}
          />
          <ReviewSection title="Security" items={[["Azure Bastion", "Disabled"], ["Azure Firewall", "Disabled"], ["Azure DDoS Network Protection", "Disabled"]]} />
          <ReviewSection
            title="IP addresses"
            items={[["Address space", input.addressSpace], ...input.subnets.map((subnet): [string, ReactNode] => [`Subnet ${subnet.name}`, subnet.prefix])]}
          />
          {error && <Alert kind="error">{error}</Alert>}
        </>
      )}
    </AzureCreateWizard>
          {panel && (
            <SubnetPanel
              key={panel.index ?? "new"}
              title={editing ? "Edit subnet" : "Add a subnet"}
              submitLabel={editing ? "Save" : "Add"}
              addressSpace={input.addressSpace.trim()}
              others={panelOthers}
              initial={editing ?? { name: "", prefix: suggestSubnet(input.addressSpace, input.subnets) || "" }}
              onClose={() => setPanel(null)}
              onSubmit={(subnet) => {
                const next = { name: subnet.name.trim(), prefix: subnet.prefix.trim() };
                set({ subnets: panel.index === null ? [...input.subnets, next] : input.subnets.map((item, index) => (index === panel.index ? next : item)) });
                setPanel(null);
                return null;
              }}
            />
          )}
    </>
  );
}

/** Private IPs in use in a subnet: VM NICs, private endpoints and gateway instances. */
function usedAddresses(sim: ThreeTierState, vnet: string, subnet: string): number {
  return (
    sim.vms.filter((vm) => vm.vnet === vnet && vm.subnet === subnet).length +
    sim.privateEndpoints.filter((pe) => pe.vnet === vnet && pe.subnet === subnet).length +
    sim.gateways.filter((gw) => gw.vnet === vnet && gw.subnet === subnet).reduce((total, gw) => total + gw.instanceIps.length, 0)
  );
}

function ResourceTitle({ title, subtitle, crumbs, icon }: { title: string; subtitle: string; crumbs: Array<{ label: string; onClick?: () => void }>; icon: ReactNode }) {
  return <ResourceHeader title={title} subtitle={subtitle} crumbs={crumbs} icon={icon} />;
}

function VnetView({ sim, vnet, page, go, run, onDelete }: { sim: ThreeTierState; vnet: VirtualNetwork; page: VnetPage; go: Go; run: Run; onDelete: () => void }) {
  const [panel, setPanel] = useState<{ subnet: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editing = panel?.subnet ? findSubnet(vnet, panel.subnet) : undefined;
  const openNsg = (name: string) => go({ name: "nsg", nsg: name, page: "overview" });
  const devices = [
    ...sim.vms.filter((vm) => vm.vnet === vnet.name).map((vm) => ({ name: `${vm.name}-nic`, type: "Network interface", ip: vm.privateIp, subnet: vm.subnet, owner: vm.name })),
    ...sim.privateEndpoints.filter((pe) => pe.vnet === vnet.name).map((pe) => ({ name: `${pe.name}.nic`, type: "Network interface", ip: pe.ip, subnet: pe.subnet, owner: pe.name })),
    ...sim.gateways.filter((gw) => gw.vnet === vnet.name).flatMap((gw) => gw.instanceIps.map((ip, index) => ({ name: `${gw.name}-instance-${index}`, type: "Application gateway", ip, subnet: gw.subnet, owner: gw.name }))),
  ];

  return (
    <div>
      <ResourceTitle
        title={pageTitle(vnet.name, VNET_PAGE_LABEL[page])}
        subtitle="Virtual network"
        crumbs={[homeCrumb(go), listCrumb(go, VNET_LABEL, { name: "vnet-list" }), { label: vnet.name }]}
        icon={<NetworkGlyph width={20} height={20} />}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Move" />
            <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
            {refreshCommand}
            <Command label="Give feedback" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Location", value: regionLabel(vnet.location) },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Subscription ID", value: SUBSCRIPTION_ID },
              { label: "Address space", value: vnet.addressSpace },
              { label: "DNS servers", value: "Azure provided DNS service" },
            ]}
          />
          <Card title="Subnets" count={vnet.subnets.length}>
            <ul className="space-y-1 border-t border-[#eef2f7] px-5 py-4 text-[13px]">
              {vnet.subnets.map((subnet) => (
                <li key={subnet.name}>
                  <span className="font-semibold">{subnet.name}</span> <span className="font-mono text-[12.5px] text-[#536780]">{subnet.prefix}</span>
                  {subnet.nsg && <span className="text-[#536780]"> · {subnet.nsg}</span>}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
      {page === "activity" && <ActivityLog sim={sim} resource={vnet.name} />}
      {page === "subnets" && (
        <>
          <CommandBar>
            <Command label="+ Subnet" onClick={() => setPanel({ subnet: null })} />
            <Command label="+ Gateway subnet" />
            {refreshCommand}
            <Command label="Manage users" />
          </CommandBar>
          {error && (
            <div className="mb-4">
              <Alert kind="error" onDismiss={() => setError(null)}>
                {error}
              </Alert>
            </div>
          )}
          <DataTable
            variant="azure"
            label="Subnets"
            filterPlaceholder="Search subnets"
            rows={vnet.subnets}
            rowKey={(row) => row.name}
            columns={[
              { header: "Name", cell: (row) => <RowLink onClick={() => setPanel({ subnet: row.name })}>{row.name}</RowLink>, text: (row) => row.name },
              { header: "IPv4", cell: (row) => <span className="font-mono text-[12.5px]">{row.prefix}</span>, text: (row) => row.prefix },
              { header: "Available IPs", cell: (row) => String(subnetCapacity(row.prefix) - usedAddresses(sim, vnet.name, row.name)) },
              { header: "Delegated to", cell: () => "-" },
              { header: "Security group", cell: (row) => (row.nsg ? <RowLink onClick={() => openNsg(row.nsg!)}>{row.nsg}</RowLink> : "-"), text: (row) => row.nsg ?? "" },
              { header: "Private endpoint policy", cell: (row) => (row.privateEndpointPolicy === "Enabled" ? "Network security groups" : "Disabled") },
              {
                header: "Actions",
                cell: (row) => (
                  <button
                    type="button"
                    aria-label={`Delete subnet ${row.name}`}
                    onClick={() => setError(run(deleteSubnet(sim, vnet.name, row.name, nowIso()), `Deleted subnet '${row.name}'.`))}
                    className="grid size-7 place-items-center rounded text-[#b52b3a] hover:bg-[#fff3f4]"
                  >
                    <TrashIcon width={14} height={14} />
                  </button>
                ),
              },
            ]}
            emptyTitle="No subnets"
          />
          {panel && (
            <SubnetPanel
              key={panel.subnet ?? "new"}
              title={editing ? editing.name : "Add a subnet"}
              submitLabel={editing ? "Save" : "Add"}
              addressSpace={vnet.addressSpace}
              others={vnet.subnets.filter((subnet) => subnet.name !== panel.subnet)}
              initial={editing ? { name: editing.name, prefix: editing.prefix, nsg: editing.nsg, privateEndpointPolicy: editing.privateEndpointPolicy } : { name: "", prefix: suggestSubnet(vnet.addressSpace, vnet.subnets) }}
              nameLocked={Boolean(editing)}
              security
              nsgs={sim.nsgs.map((item) => item.name)}
              onClose={() => setPanel(null)}
              onSubmit={(input) => {
                const problem = editing
                  ? run(updateSubnet(sim, vnet.name, editing.name, input, nowIso()), `Successfully saved subnet '${editing.name}'.`)
                  : run(addSubnet(sim, vnet.name, input, nowIso()), `Successfully added subnet '${input.name.trim()}'.`);
                if (!problem) {
                  setPanel(null);
                }
                return problem;
              }}
            />
          )}
        </>
      )}
      {page === "devices" && (
        <DataTable
          variant="azure"
          label="Connected devices"
          rows={devices}
          rowKey={(row) => row.name}
          columns={[
            { header: "Device", cell: (row) => row.name, text: (row) => row.name },
            { header: "Type", cell: (row) => row.type },
            { header: "IP address", cell: (row) => row.ip },
            { header: "Subnet", cell: (row) => row.subnet },
            { header: "Attached to", cell: (row) => row.owner },
          ]}
          emptyTitle="No connected devices"
          emptyBody="VMs, private endpoints and gateways you put in this virtual network show up here."
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Network security groups                                                */
/* ---------------------------------------------------------------------- */

function NsgListView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ListPage go={go} label={NSG_LABEL} onCreate={() => go({ name: "nsg-create" })}>
      <DataTable
        variant="azure"
        label={NSG_LABEL}
        filterPlaceholder="Filter for any field..."
        rows={sim.nsgs}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "nsg", nsg: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Resource group", cell: () => RESOURCE_GROUP },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Subnets", cell: (row) => nsgSubnets(sim, row.name).map((item) => item.subnet.name).join(", ") || "-" },
          { header: "Custom inbound rules", cell: (row) => String(row.inbound.length) },
        ]}
        emptyTitle="No network security groups to display"
        emptyBody="A network security group filters traffic with allow and deny rules. Associate one with a subnet to protect everything in it."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "nsg-create" })}>
            Create network security group
          </Button>
        }
      />
    </ListPage>
  );
}

function NsgCreateView({ sim, go, onCreate }: { sim: ThreeTierState; go: Go; onCreate: (input: CreateNsgInput) => string | null }) {
  const [input, setInput] = useState<CreateNsgInput>({ resourceGroup: "", name: "", region: "eastus" });
  const [tab, setTab] = useState<"basics" | "tags" | "review">("basics");
  const [error, setError] = useState<string | null>(null);
  const errors = validateCreateNsg(sim, input);
  const set = (change: Partial<CreateNsgInput>) => setInput((current) => ({ ...current, ...change }));
  return (
    <AzureCreateWizard
      title="Create network security group"
      breadcrumbs={[homeCrumb(go), listCrumb(go, NSG_LABEL, { name: "nsg-list" }), { label: "Create network security group" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.every(([, problem]) => !problem)}
      onCreate={() => setError(onCreate(input))}
      onCancel={() => go({ name: "nsg-list" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails prefix="nsg" resourceGroup={input.resourceGroup} onResourceGroup={(value) => set({ resourceGroup: value })} />
          <FormSection title="Instance details">
            <Field id="nsg-name" label="Name">
              <TextInput id="nsg-name" value={input.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <RegionSelect id="nsg-region" value={input.region} onChange={(region) => set({ region })} />
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={errors} />
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", input.resourceGroup || "-"],
              ["Name", input.name || "-"],
              ["Region", regionLabel(input.region)],
            ]}
          />
          {error && <Alert kind="error">{error}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

function ActionPill({ action }: { action: RuleAction }) {
  return <StatusPill tone={action === "Allow" ? "on" : "warn"}>{action}</StatusPill>;
}

function RulesTable({ label, rules, onEdit, onDelete }: { label: string; rules: SecurityRule[]; onEdit?: (rule: SecurityRule) => void; onDelete?: (rule: SecurityRule) => void }) {
  return (
    <DataTable
      variant="azure"
      label={label}
      rows={rules}
      rowKey={(row) => row.name}
      minWidth={760}
      columns={[
        { header: "Priority", cell: (row) => String(row.priority), text: (row) => String(row.priority) },
        { header: "Name", cell: (row) => (onEdit && !row.isDefault ? <RowLink onClick={() => onEdit(row)}>{row.name}</RowLink> : row.name), text: (row) => row.name },
        { header: "Port", cell: (row) => portsLabel(row.ports) },
        { header: "Protocol", cell: (row) => row.protocol },
        { header: "Source", cell: (row) => endpointLabel(row.source), text: (row) => endpointLabel(row.source) },
        { header: "Destination", cell: (row) => endpointLabel(row.destination) },
        { header: "Action", cell: (row) => <ActionPill action={row.action} /> },
        ...(onDelete
          ? [
              {
                header: "Delete",
                cell: (row: SecurityRule) =>
                  row.isDefault ? (
                    <span className="text-[12px] text-[#8b98aa]">Default</span>
                  ) : (
                    <button type="button" aria-label={`Delete rule ${row.name}`} onClick={() => onDelete(row)} className="grid size-7 place-items-center rounded text-[#b52b3a] hover:bg-[#fff3f4]">
                      <TrashIcon width={14} height={14} />
                    </button>
                  ),
              },
            ]
          : []),
      ]}
    />
  );
}

function NsgView({ sim, nsg, page, go, run, onDelete }: { sim: ThreeTierState; nsg: NetworkSecurityGroup; page: NsgPage; go: Go; run: Run; onDelete: () => void }) {
  const [rulePanel, setRulePanel] = useState<{ rule: SecurityRule | null } | null>(null);
  const [associate, setAssociate] = useState(false);
  const [hideDefaults, setHideDefaults] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const subnets = nsgSubnets(sim, nsg.name);
  const rules = hideDefaults ? nsg.inbound : inboundRules(nsg);

  return (
    <div>
      <ResourceTitle
        title={pageTitle(nsg.name, NSG_PAGE_LABEL[page])}
        subtitle="Network security group"
        crumbs={[homeCrumb(go), listCrumb(go, NSG_LABEL, { name: "nsg-list" }), { label: nsg.name }]}
        icon={<ShieldGlyph width={20} height={20} />}
      />
      {error && (
        <div className="mb-4">
          <Alert kind="error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        </div>
      )}
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Move" />
            <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
            {refreshCommand}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Location", value: regionLabel(nsg.location) },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Subscription ID", value: SUBSCRIPTION_ID },
              { label: "Custom security rules", value: `${nsg.inbound.length} inbound, 0 outbound` },
              { label: "Associated with", value: `${subnets.length} subnet${subnets.length === 1 ? "" : "s"}, 0 network interfaces` },
            ]}
          />
          <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[15px] font-bold">Inbound Security Rules</h2>
          <RulesTable label="Inbound security rules overview" rules={inboundRules(nsg)} />
          <h2 className="mb-2 mt-5 font-[family-name:var(--font-inter)] text-[15px] font-bold">Outbound Security Rules</h2>
          <RulesTable label="Outbound security rules overview" rules={DEFAULT_OUTBOUND_RULES} />
        </>
      )}
      {page === "activity" && <ActivityLog sim={sim} resource={nsg.name} />}
      {page === "inbound" && (
        <>
          <CommandBar>
            <Command label="+ Add" onClick={() => setRulePanel({ rule: null })} />
            <Command label={hideDefaults ? "Show default rules" : "Hide default rules"} onClick={() => setHideDefaults((value) => !value)} />
            {refreshCommand}
          </CommandBar>
          <div className="mb-4">
            <Alert kind="info">
              Rules are processed in priority order, lowest number first, and the first rule that matches decides. The default rules (65000 and up) can&apos;t be deleted: AllowVnetInBound lets every subnet in the virtual network in, so override it with your own rules at a lower number.
            </Alert>
          </div>
          <RulesTable
            label="Inbound security rules"
            rules={rules}
            onEdit={(rule) => setRulePanel({ rule })}
            onDelete={(rule) => setError(run(deleteInboundRule(sim, nsg.name, rule.name, nowIso()), `Deleted security rule '${rule.name}'.`))}
          />
          {rulePanel && (
            <RulePanel
              key={rulePanel.rule?.name ?? "new"}
              nsg={nsg}
              rule={rulePanel.rule}
              onClose={() => setRulePanel(null)}
              onSave={(input) => {
                const problem = run(
                  saveInboundRule(sim, nsg.name, input, nowIso(), rulePanel.rule?.name),
                  `Successfully ${rulePanel.rule ? "updated" : "created"} security rule '${input.name.trim()}'.`,
                );
                if (!problem) {
                  setRulePanel(null);
                }
                return problem;
              }}
            />
          )}
        </>
      )}
      {page === "outbound" && (
        <>
          <CommandBar>
            <Command label="+ Add" title="Outbound rules aren't part of this lab: the defaults allow outbound traffic." />
            {refreshCommand}
          </CommandBar>
          <RulesTable label="Outbound security rules" rules={DEFAULT_OUTBOUND_RULES} />
        </>
      )}
      {page === "subnets" && (
        <>
          <CommandBar>
            <Command label="+ Associate" onClick={() => setAssociate(true)} />
            {refreshCommand}
          </CommandBar>
          <DataTable
            variant="azure"
            label="Associated subnets"
            rows={subnets}
            rowKey={(row) => `${row.vnet.name}/${row.subnet.name}`}
            columns={[
              { header: "Name", cell: (row) => row.subnet.name, text: (row) => row.subnet.name },
              { header: "Address range", cell: (row) => row.subnet.prefix },
              { header: "Virtual network", cell: (row) => <RowLink onClick={() => go({ name: "vnet", vnet: row.vnet.name, page: "subnets" })}>{row.vnet.name}</RowLink> },
              {
                header: "Actions",
                cell: (row) => (
                  <Button variant="link" aria-label={`Dissociate ${row.subnet.name}`} onClick={() => setError(run(setSubnetNsg(sim, row.vnet.name, row.subnet.name, null, nowIso()), `Dissociated ${nsg.name} from ${row.subnet.name}.`))}>
                    Dissociate
                  </Button>
                ),
              },
            ]}
            emptyTitle="No subnets"
            emptyBody="Associate this network security group with a subnet so its rules filter that subnet's traffic."
          />
          {associate && (
            <AssociatePanel
              sim={sim}
              nsg={nsg}
              onClose={() => setAssociate(false)}
              onSave={(vnetName, subnetName) => {
                const problem = run(setSubnetNsg(sim, vnetName, subnetName, nsg.name, nowIso()), `Successfully associated ${nsg.name} with ${subnetName}.`);
                if (!problem) {
                  setAssociate(false);
                }
                return problem;
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function AssociatePanel({ sim, nsg, onClose, onSave }: { sim: ThreeTierState; nsg: NetworkSecurityGroup; onClose: () => void; onSave: (vnet: string, subnet: string) => string | null }) {
  const [vnetName, setVnetName] = useState(sim.vnets[0]?.name ?? "");
  const [subnetName, setSubnetName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const vnet = findVnet(sim, vnetName);
  return (
    <SidePanel
      title="Associate subnet"
      formId="associate-form"
      submitLabel="OK"
      onClose={onClose}
      onSubmit={() => setError(!vnet ? "Select a virtual network." : !subnetName ? "Select a subnet." : onSave(vnetName, subnetName))}
    >
      <p className="text-[13px] text-[#334a68]">Rules in {nsg.name} will filter traffic to and from every resource in the subnet.</p>
      <Field id="associate-vnet" label="Virtual network">
        <Select
          id="associate-vnet"
          value={vnetName}
          onChange={(value) => {
            setVnetName(value);
            setSubnetName("");
          }}
          options={[{ value: "", label: "Select a virtual network" }, ...sim.vnets.map((item) => ({ value: item.name, label: item.name }))]}
        />
      </Field>
      <Field id="associate-subnet" label="Subnet">
        <Select
          id="associate-subnet"
          value={subnetName}
          onChange={setSubnetName}
          options={[
            { value: "", label: "Select a subnet" },
            ...(vnet?.subnets ?? []).map((subnet) => ({ value: subnet.name, label: `${subnet.name} (${subnet.prefix})${subnet.nsg ? ` · ${subnet.nsg}` : ""}` })),
          ]}
        />
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

function AddressSide({
  prefix,
  label,
  kind,
  addresses,
  tag,
  onKind,
  onAddresses,
  onTag,
}: {
  prefix: string;
  label: "Source" | "Destination";
  kind: AddressKind;
  addresses: string;
  tag: ServiceTag;
  onKind: (kind: AddressKind) => void;
  onAddresses: (value: string) => void;
  onTag: (tag: ServiceTag) => void;
}) {
  return (
    <>
      <Field id={`${prefix}-kind`} label={label} description={label === "Source" ? "Where the traffic comes from." : "Where the traffic goes inside this NSG's subnets."}>
        <Select id={`${prefix}-kind`} value={kind} onChange={(value) => onKind(value as AddressKind)} options={ADDRESS_KINDS.map((item) => ({ value: item, label: item }))} />
      </Field>
      {kind === "IP Addresses" && (
        <Field id={`${prefix}-addresses`} label={`${label} IP addresses/CIDR ranges`} description="One or more addresses or ranges, separated by commas. For example 10.10.0.0/24.">
          <TextInput id={`${prefix}-addresses`} value={addresses} onChange={(event) => onAddresses(event.target.value)} placeholder="10.10.0.0/24" autoComplete="off" spellCheck={false} />
        </Field>
      )}
      {kind === "Service Tag" && (
        <Field id={`${prefix}-tag`} label={`${label} service tag`} description="VirtualNetwork means every address in the virtual network (and connected networks).">
          <Select id={`${prefix}-tag`} value={tag} onChange={(value) => onTag(value as ServiceTag)} options={SERVICE_TAGS.map((item) => ({ value: item, label: item }))} />
        </Field>
      )}
      {kind === "Application security group" && <Alert kind="warning">There are no application security groups in {RESOURCE_GROUP}.</Alert>}
    </>
  );
}

function RulePanel({ nsg, rule, onClose, onSave }: { nsg: NetworkSecurityGroup; rule: SecurityRule | null; onClose: () => void; onSave: (input: RuleInput) => string | null }) {
  const [input, setInput] = useState<RuleInput>(() => (rule ? ruleInputFrom(rule) : defaultRuleInput(nsg)));
  const [nameTouched, setNameTouched] = useState(Boolean(rule));
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<RuleInput>) => setInput((current) => ({ ...current, ...change }));
  const name = nameTouched ? input.name : suggestedRuleName(input);
  const service = RULE_SERVICES.find((item) => item.value === input.service) ?? RULE_SERVICES[0];

  return (
    <SidePanel
      title={rule ? rule.name : "Add inbound security rule"}
      formId="rule-form"
      submitLabel={rule ? "Save" : "Add"}
      onClose={onClose}
      onSubmit={() => setError(onSave({ ...input, name }))}
    >
      <p className="text-[12.5px] text-[#536780]">{nsg.name}</p>
      <AddressSide
        prefix="rule-source"
        label="Source"
        kind={input.sourceKind}
        addresses={input.sourceAddresses}
        tag={input.sourceTag}
        onKind={(sourceKind) => set({ sourceKind })}
        onAddresses={(sourceAddresses) => set({ sourceAddresses })}
        onTag={(sourceTag) => set({ sourceTag })}
      />
      <Field id="rule-source-ports" label="Source port ranges" description="Leave * : clients pick a random source port.">
        <TextInput id="rule-source-ports" value={input.sourcePorts} onChange={(event) => set({ sourcePorts: event.target.value })} autoComplete="off" />
      </Field>
      <AddressSide
        prefix="rule-destination"
        label="Destination"
        kind={input.destinationKind}
        addresses={input.destinationAddresses}
        tag={input.destinationTag}
        onKind={(destinationKind) => set({ destinationKind })}
        onAddresses={(destinationAddresses) => set({ destinationAddresses })}
        onTag={(destinationTag) => set({ destinationTag })}
      />
      <Field id="rule-service" label="Service">
        <Select
          id="rule-service"
          value={input.service}
          onChange={(value) => {
            const next = RULE_SERVICES.find((item) => item.value === value)!;
            set({ service: value, ...(next.ports ? { ports: next.ports } : {}), ...(next.protocol ? { protocol: next.protocol } : {}) });
          }}
          options={RULE_SERVICES.map((item) => ({ value: item.value, label: item.value }))}
        />
      </Field>
      <Field id="rule-ports" label="Destination port ranges" description={service.ports ? `Set by the ${service.value} service.` : "A port (8080), a range (8000-8100) or a comma-separated list."}>
        <TextInput id="rule-ports" value={input.ports} disabled={Boolean(service.ports)} onChange={(event) => set({ ports: event.target.value })} autoComplete="off" />
      </Field>
      <RadioRow label="Protocol" name="rule-protocol" value={input.protocol} onChange={(protocol: Protocol) => set({ protocol })} options={PROTOCOLS.map((item) => ({ value: item, label: item, disabled: Boolean(service.protocol) && item !== service.protocol }))} />
      <RadioRow label="Action" name="rule-action" value={input.action} onChange={(action: RuleAction) => set({ action })} options={[{ value: "Allow", label: "Allow" }, { value: "Deny", label: "Deny" }]} />
      <Field id="rule-priority" label="Priority" description="100 to 4096. Lower numbers are processed first.">
        <TextInput id="rule-priority" value={input.priority} onChange={(event) => set({ priority: event.target.value })} inputMode="numeric" autoComplete="off" />
      </Field>
      <Field id="rule-name" label="Name">
        <TextInput
          id="rule-name"
          value={name}
          disabled={Boolean(rule)}
          onChange={(event) => {
            setNameTouched(true);
            set({ name: event.target.value });
          }}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <Field id="rule-description" label="Description">
        <TextInput id="rule-description" value={input.description} onChange={(event) => set({ description: event.target.value })} autoComplete="off" />
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

/* ---------------------------------------------------------------------- */
/* Azure SQL                                                              */
/* ---------------------------------------------------------------------- */

const computeShort = (compute: SqlCompute) => SQL_COMPUTE.find((item) => item.value === compute)?.short ?? compute;

function SqlListView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ListPage go={go} label={SQL_LABEL} onCreate={() => go({ name: "sql-create" })}>
      <DataTable
        variant="azure"
        label={SQL_LABEL}
        filterPlaceholder="Filter for any field..."
        rows={sim.sqlDatabases}
        rowKey={(row) => `${row.server}/${row.name}`}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "sql-db", db: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Online</StatusIndicator> },
          { header: "Server", cell: (row) => <RowLink onClick={() => go({ name: "server", server: row.server, page: "overview" })}>{row.server}</RowLink>, text: (row) => row.server },
          { header: "Pricing tier", cell: (row) => computeShort(row.compute) },
          { header: "Location", cell: (row) => regionLabel(findServer(sim, row.server)?.location ?? "eastus") },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
        emptyTitle="No SQL databases to display"
        emptyBody="Create a single database on a logical server. In this lab the database only accepts connections through a private endpoint."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "sql-create" })}>
            Create SQL database
          </Button>
        }
      />
    </ListPage>
  );
}

function PrivateEndpointPanel({
  sim,
  location,
  pending = [],
  onClose,
  onSave,
}: {
  sim: ThreeTierState;
  location: Region;
  pending?: PrivateEndpointInput[];
  onClose: () => void;
  onSave: (input: PrivateEndpointInput) => string | null;
}) {
  const [input, setInput] = useState<PrivateEndpointInput>({ name: "", vnet: sim.vnets[0]?.name ?? "", subnet: "", dnsIntegration: true });
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<PrivateEndpointInput>) => setInput((current) => ({ ...current, ...change }));
  const vnet = findVnet(sim, input.vnet);
  return (
    <SidePanel
      title="Create private endpoint"
      formId="pe-form"
      submitLabel="OK"
      onClose={onClose}
      onSubmit={() => setError(validatePrivateEndpoint(sim, input, pending) ?? onSave(input))}
    >
      <p className="text-[13px] leading-5 text-[#334a68]">
        A private endpoint gives the server a private IP address inside your subnet. Apps in the virtual network connect to that address, and the traffic never leaves the Microsoft network.
      </p>
      <ReadOnlyField id="pe-subscription" label="Subscription" value={SUBSCRIPTION} />
      <ReadOnlyField id="pe-resource-group" label="Resource group" value={RESOURCE_GROUP} />
      <ReadOnlyField id="pe-location" label="Location" value={regionLabel(location)} />
      <Field id="pe-name" label="Name">
        <TextInput id="pe-name" value={input.name} onChange={(event) => set({ name: event.target.value })} placeholder={LAB_ENDPOINT} autoComplete="off" spellCheck={false} />
      </Field>
      <ReadOnlyField id="pe-subresource" label="Target sub-resource" value="SqlServer" />
      <Field id="pe-vnet" label="Virtual network">
        <Select
          id="pe-vnet"
          value={input.vnet}
          onChange={(value) => set({ vnet: value, subnet: "" })}
          options={[{ value: "", label: "Select a virtual network" }, ...sim.vnets.map((item) => ({ value: item.name, label: item.name }))]}
        />
      </Field>
      <Field id="pe-subnet" label="Subnet">
        <Select
          id="pe-subnet"
          value={input.subnet}
          onChange={(value) => set({ subnet: value })}
          options={[{ value: "", label: "Select a subnet" }, ...(vnet?.subnets ?? []).map((subnet) => ({ value: subnet.name, label: `${subnet.name} (${subnet.prefix})` }))]}
        />
      </Field>
      <Toggle label="Integrate with private DNS zone" checked={input.dnsIntegration} onChange={(dnsIntegration) => set({ dnsIntegration })} onLabel="Yes" offLabel="No" />
      <p className="text-[12.5px] leading-5 text-[#536780]">
        {input.dnsIntegration
          ? `Private DNS zone: (New) ${PRIVATE_DNS_ZONE}. The server's name resolves to the private IP from inside the virtual network.`
          : "Without a private DNS zone, the server's name still resolves to its public endpoint, so apps would need the private IP."}
      </p>
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

function NewServerPanel({ sim, initial, onClose, onSave }: { sim: ThreeTierState; initial: NewServerInput | null; onClose: () => void; onSave: (input: NewServerInput) => void }) {
  const [input, setInput] = useState<NewServerInput>(initial ?? defaultNewServerInput());
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<NewServerInput>) => setInput((current) => ({ ...current, ...change }));
  return (
    <SidePanel
      title="Create SQL Database Server"
      formId="server-form"
      submitLabel="OK"
      onClose={onClose}
      onSubmit={() => {
        const problem = validateNewServer(sim, input);
        setError(problem);
        if (!problem) {
          onSave(input);
        }
      }}
    >
      <Field id="server-name" label="Server name" description={input.name.trim() ? `${serverFqdn(input.name.trim())}` : ".database.windows.net"}>
        <TextInput id="server-name" value={input.name} onChange={(event) => set({ name: event.target.value })} placeholder="sql-booking-yourname" autoComplete="off" spellCheck={false} />
      </Field>
      <RegionSelect id="server-location" label="Location" value={input.location} onChange={(location) => set({ location })} />
      <RadioRow label="Authentication method" name="server-auth" value={input.auth} onChange={(auth: SqlAuth) => set({ auth })} options={SQL_AUTH_OPTIONS} />
      {input.auth !== "sql" && <ReadOnlyField id="server-entra-admin" label="Set Microsoft Entra admin" value="Sandbox learner (simulated)" />}
      {usesSqlLogin(input.auth) && (
        <>
          <Field id="server-login" label="Server admin login">
            <TextInput id="server-login" value={input.adminLogin} onChange={(event) => set({ adminLogin: event.target.value })} autoComplete="off" spellCheck={false} />
          </Field>
          <Field id="server-password" label="Password">
            <TextInput id="server-password" type="password" value={input.password} onChange={(event) => set({ password: event.target.value })} autoComplete="new-password" />
          </Field>
          <Field id="server-confirm" label="Confirm password">
            <TextInput id="server-confirm" type="password" value={input.confirmPassword} onChange={(event) => set({ confirmPassword: event.target.value })} autoComplete="new-password" />
          </Field>
        </>
      )}
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

type SqlTab = "basics" | "networking" | "security" | "additional" | "tags" | "review";
const NEW_SERVER = "__new__";

function SqlCreateView({ sim, go, onCreate }: { sim: ThreeTierState; go: Go; onCreate: (input: CreateSqlInput) => string | null }) {
  const [input, setInput] = useState<CreateSqlInput>(defaultCreateSqlInput);
  const [tab, setTab] = useState<SqlTab>("basics");
  const [serverPanel, setServerPanel] = useState(false);
  const [pePanel, setPePanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = validateCreateSql(sim, input);
  const set = (change: Partial<CreateSqlInput>) => setInput((current) => ({ ...current, ...change }));
  const serverValue = input.server || (input.newServer ? NEW_SERVER : "");
  const serverName = input.server || input.newServer?.name.trim() || "";
  const location = input.server ? (findServer(sim, input.server)?.location ?? "eastus") : (input.newServer?.location ?? "eastus");
  const publicAccess = input.connectivity === "public" ? "Enabled (selected networks)" : "Disabled";

  return (
    <>
    <AzureCreateWizard
      title="Create SQL Database"
      breadcrumbs={[homeCrumb(go), listCrumb(go, SQL_LABEL, { name: "sql-list" }), { label: "Create SQL Database" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "networking", label: "Networking", enabled: true },
        { id: "security", label: "Security", enabled: false },
        { id: "additional", label: "Additional settings", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.every(([, problem]) => !problem)}
      onCreate={() => setError(onCreate(input))}
      onCancel={() => go({ name: "sql-list" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails prefix="sql" resourceGroup={input.resourceGroup} onResourceGroup={(value) => set({ resourceGroup: value })} />
          <FormSection title="Database details" description="Enter required settings for this database, including picking a logical server and configuring the compute and storage resources.">
            <Field id="sql-db-name" label="Database name">
              <TextInput id="sql-db-name" value={input.databaseName} onChange={(event) => set({ databaseName: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <Field id="sql-server" label="Server">
              <Select
                id="sql-server"
                value={serverValue}
                onChange={(value) => set({ server: value === NEW_SERVER ? "" : value })}
                options={[
                  { value: "", label: "Select a server" },
                  ...sim.sqlServers.map((item) => ({ value: item.name, label: `${item.name} (${regionLabel(item.location)})` })),
                  ...(input.newServer ? [{ value: NEW_SERVER, label: `(new) ${input.newServer.name.trim()} (${regionLabel(input.newServer.location)})` }] : []),
                ]}
              />
            </Field>
            <div>
              <Button variant="link" onClick={() => setServerPanel(true)}>
                Create new
              </Button>
            </div>
            <RadioRow label="Want to use SQL elastic pool?" name="sql-pool" value="no" onChange={() => undefined} options={[{ value: "yes", label: "Yes", disabled: true }, { value: "no", label: "No" }]} />
            <RadioRow
              label="Workload environment"
              name="sql-workload"
              value={input.workload}
              onChange={(workload: "Development" | "Production") =>
                set(workload === "Production" ? { workload, compute: "gp-provisioned", backupRedundancy: "Geo-redundant" } : { workload, compute: "gp-serverless", backupRedundancy: "Locally-redundant" })
              }
              options={[
                { value: "Development", label: "Development" },
                { value: "Production", label: "Production" },
              ]}
            />
            <Field id="sql-compute" label="Compute + storage">
              <Select id="sql-compute" value={input.compute} onChange={(value) => set({ compute: value as SqlCompute })} options={SQL_COMPUTE.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
          </FormSection>
          <FormSection title="Backup storage redundancy">
            <RadioRow
              label="Backup storage redundancy"
              name="sql-backup"
              value={input.backupRedundancy}
              onChange={(backupRedundancy: BackupRedundancy) => set({ backupRedundancy })}
              options={BACKUP_OPTIONS.map((item) => ({ value: item, label: `${item} backup storage` }))}
            />
          </FormSection>
        </>
      )}
      {tab === "networking" && (
        <>
          <FormSection title="Network connectivity" description="Choose an option for configuring connectivity to your server via public endpoint or private endpoint. Choosing no access creates with defaults and you can configure the connection method after server creation.">
            <RadioRow
              label="Connectivity method"
              name="sql-connectivity"
              value={input.connectivity}
              onChange={(connectivity: Connectivity) => set({ connectivity })}
              options={[
                { value: "none", label: "No access" },
                { value: "public", label: "Public endpoint" },
                { value: "private", label: "Private endpoint" },
              ]}
            />
            {input.connectivity === "public" && (
              <>
                <Alert kind="warning">A public endpoint puts the server on the internet behind its firewall rules. The data tier in this lab should only be reachable from the app subnet.</Alert>
                <Toggle label="Allow Azure services and resources to access this server" checked={input.allowAzureServices} onChange={(allowAzureServices) => set({ allowAzureServices })} onLabel="Yes" offLabel="No" />
                <Toggle label="Add current client IP address" checked={input.addClientIp} onChange={(addClientIp) => set({ addClientIp })} onLabel="Yes" offLabel="No" />
              </>
            )}
          </FormSection>
          {input.connectivity === "private" && (
            <Card
              title="Private endpoints"
              description="Create a private endpoint to allow a private connection to this resource. Public network access on the server is turned off."
              className="mt-4"
              actions={
                <Button onClick={() => setPePanel(true)}>
                  <PlusIcon width={14} height={14} /> Add private endpoint
                </Button>
              }
            >
              <div className="overflow-x-auto border-t border-[#eef2f7]">
                <table aria-label="Private endpoints" className="w-full min-w-[520px] text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                      <th scope="col" className="px-5 py-2">Name</th>
                      <th scope="col" className="px-3 py-2">Resource group</th>
                      <th scope="col" className="px-3 py-2">Subnet</th>
                      <th scope="col" className="px-3 py-2">Private DNS zone</th>
                      <th scope="col" className="px-3 py-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {input.privateEndpoints.map((pe) => (
                      <tr key={pe.name} className="border-b border-[#eef2f7] last:border-b-0">
                        <td className="px-5 py-2.5 font-medium">{pe.name}</td>
                        <td className="px-3 py-2.5">{RESOURCE_GROUP}</td>
                        <td className="px-3 py-2.5">
                          {pe.vnet}/{pe.subnet}
                        </td>
                        <td className="px-3 py-2.5">{pe.dnsIntegration ? PRIVATE_DNS_ZONE : "None"}</td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            aria-label={`Remove ${pe.name}`}
                            onClick={() => set({ privateEndpoints: input.privateEndpoints.filter((item) => item.name !== pe.name) })}
                            className="grid size-7 place-items-center rounded text-[#b52b3a] hover:bg-[#fff3f4]"
                          >
                            <TrashIcon width={14} height={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {input.privateEndpoints.length === 0 && <p className="px-5 py-6 text-center text-[13px] text-[#536780]">No private endpoints yet.</p>}
              </div>
            </Card>
          )}
          <FormSection title="Connection policy">
            <ReadOnlyField id="sql-policy" label="Connection policy" value="Default - Uses Redirect policy for all client connections originating inside of Azure" />
            <ReadOnlyField id="sql-tls" label="Minimum TLS version" value="TLS 1.2" />
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={errors} />
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", input.resourceGroup || "-"],
              ["Database name", input.databaseName || "-"],
              ["Server", serverName ? `${serverName}${input.server ? "" : " (new)"}` : "-"],
              ["Authentication method", input.server ? "Existing server" : (SQL_AUTH_OPTIONS.find((item) => item.value === input.newServer?.auth)?.label ?? "-")],
              ["Compute + storage", computeShort(input.compute)],
              ["Backup storage redundancy", input.backupRedundancy],
            ]}
          />
          <ReviewSection
            title="Networking"
            items={[
              ["Connectivity method", input.connectivity === "none" ? "No access" : input.connectivity === "public" ? "Public endpoint" : "Private endpoint"],
              ["Public network access", input.server ? "Unchanged" : publicAccess],
              ["Private endpoints", input.connectivity === "private" && input.privateEndpoints.length > 0 ? input.privateEndpoints.map((pe) => `${pe.name} (${pe.vnet}/${pe.subnet})`).join(", ") : "None"],
            ]}
          />
          {error && <Alert kind="error">{error}</Alert>}
        </>
      )}
    </AzureCreateWizard>
          {serverPanel && (
            <NewServerPanel
              sim={sim}
              initial={input.newServer}
              onClose={() => setServerPanel(false)}
              onSave={(newServer) => {
                set({ newServer, server: "" });
                setServerPanel(false);
              }}
            />
          )}
          {pePanel && (
            <PrivateEndpointPanel
              sim={sim}
              location={location}
              pending={input.privateEndpoints}
              onClose={() => setPePanel(false)}
              onSave={(pe) => {
                set({ privateEndpoints: [...input.privateEndpoints, { ...pe, name: pe.name.trim() }] });
                setPePanel(false);
                return null;
              }}
            />
          )}
    </>
  );
}

function SqlDbView({ sim, db, page, go, onDelete }: { sim: ThreeTierState; db: SqlDatabase; page: DbPage; go: Go; onDelete: () => void }) {
  const server = findServer(sim, db.server);
  const fqdn = serverFqdn(db.server);
  return (
    <div>
      <ResourceTitle
        title={pageTitle(db.name, DB_PAGE_LABEL[page])}
        subtitle={`SQL database · ${db.server}`}
        crumbs={[homeCrumb(go), listCrumb(go, SQL_LABEL, { name: "sql-list" }), { label: db.name }]}
        icon={<TableGlyph width={20} height={20} />}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Copy" />
            <Command label="Restore" />
            <Command label="Export" />
            <Command label="Set server firewall" onClick={() => go({ name: "server", server: db.server, page: "networking" })} />
            <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
            {refreshCommand}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
              { label: "Location", value: regionLabel(server?.location ?? "eastus") },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Server name", value: <RowLink onClick={() => go({ name: "server", server: db.server, page: "overview" })}>{fqdn}</RowLink> },
              { label: "Pricing tier", value: computeShort(db.compute) },
              { label: "Backup storage redundancy", value: db.backupRedundancy },
              { label: "Public network access", value: server?.publicNetworkAccess ?? "-" },
              { label: "Private endpoints", value: String(endpointsFor(sim, db.server).length) },
            ]}
          />
        </>
      )}
      {page === "activity" && <ActivityLog sim={sim} resource={`${db.server}/${db.name}`} />}
      {page === "connection-strings" && (
        <Card title="ADO.NET (Microsoft Entra passwordless authentication)">
          <div className="border-t border-[#eef2f7] px-5 py-4">
            <p className="break-all font-mono text-[12.5px] text-[#142d4e]">
              Server=tcp:{fqdn},{SQL_PORT};Initial Catalog={db.name};Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;Authentication=&quot;Active Directory Default&quot;;
            </p>
            <p className="mt-3 text-[12.5px] leading-5 text-[#536780]">
              Apps keep using the server name. With a private endpoint and private DNS integration, the name resolves to the private IP from inside the virtual network.
            </p>
          </div>
        </Card>
      )}
    </div>
  );
}

function ServerListView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ListPage go={go} label={SERVER_LABEL} createTitle="In this lab, create the server from SQL databases > + Create.">
      <DataTable
        variant="azure"
        label={SERVER_LABEL}
        filterPlaceholder="Filter for any field..."
        rows={sim.sqlServers}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "server", server: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Available</StatusIndicator> },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Public network access", cell: (row) => row.publicNetworkAccess },
          { header: "Private endpoints", cell: (row) => String(endpointsFor(sim, row.name).length) },
        ]}
        emptyTitle="No SQL servers to display"
        emptyBody="A logical server is created with your first database from SQL databases > + Create."
      />
    </ListPage>
  );
}

function ServerView({ sim, server, page, go, run }: { sim: ThreeTierState; server: SqlServer; page: ServerPage; go: Go; run: Run }) {
  const [tab, setTab] = useState<"public" | "private" | "connectivity">("public");
  const [access, setAccess] = useState<"Disabled" | "Enabled">(server.publicNetworkAccess);
  const [pePanel, setPePanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endpoints = endpointsFor(sim, server.name);
  const databases = sim.sqlDatabases.filter((db) => db.server === server.name);
  return (
    <div>
      <ResourceTitle
        title={pageTitle(server.name, SERVER_PAGE_LABEL[page])}
        subtitle="SQL server"
        crumbs={[homeCrumb(go), listCrumb(go, SERVER_LABEL, { name: "server-list" }), { label: server.name }]}
        icon={<TableGlyph width={20} height={20} />}
      />
      {error && (
        <div className="mb-4">
          <Alert kind="error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        </div>
      )}
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="+ Create database" />
            <Command label="Reset password" />
            <Command label="Delete" title="Delete the database first. Not part of this lab." />
            {refreshCommand}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Status", value: <StatusIndicator tone="ok">Available</StatusIndicator> },
              { label: "Location", value: regionLabel(server.location) },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Server name", value: <span className="break-all font-mono text-[12.5px]">{serverFqdn(server.name)}</span> },
              { label: "Server admin", value: server.adminLogin ?? "-" },
              { label: "Microsoft Entra admin", value: server.auth === "sql" ? "Not configured" : "Sandbox learner (simulated)" },
              { label: "Public network access", value: <RowLink onClick={() => go({ name: "server", server: server.name, page: "networking" })}>{server.publicNetworkAccess}</RowLink> },
              { label: "Private endpoint connections", value: String(endpoints.length) },
            ]}
          />
          <Card title="SQL databases" count={databases.length}>
            <ul className="space-y-1 border-t border-[#eef2f7] px-5 py-4 text-[13px]">
              {databases.map((db) => (
                <li key={db.name}>
                  <RowLink onClick={() => go({ name: "sql-db", db: db.name, page: "overview" })}>{db.name}</RowLink> <span className="text-[#536780]">· {computeShort(db.compute)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
      {page === "activity" && <ActivityLog sim={sim} resource={server.name} />}
      {page === "networking" && (
        <>
          <Tabs
            label="Networking"
            tabs={[
              { id: "public", label: "Public access" },
              { id: "private", label: "Private access" },
              { id: "connectivity", label: "Connectivity", disabled: true },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === "public" && (
            <Card title="Public network access" description="Public network access lets clients on the internet connect through the server's firewall rules. Private endpoint connections keep working when it's disabled.">
              <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
                <RadioRow
                  label="Public network access"
                  name="server-public-access"
                  value={access}
                  onChange={setAccess}
                  options={[
                    { value: "Disabled", label: "Disable" },
                    { value: "Enabled", label: "Selected networks" },
                  ]}
                />
                {access === "Enabled" && <Alert kind="warning">The server&apos;s public endpoint is reachable from the internet. Only firewall rules stand between it and the world.</Alert>}
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    disabled={access === server.publicNetworkAccess}
                    onClick={() => setError(run(setPublicNetworkAccess(sim, server.name, access, nowIso()), `Successfully updated public network access for ${server.name} to ${access}.`))}
                  >
                    Save
                  </Button>
                  <Button disabled={access === server.publicNetworkAccess} onClick={() => setAccess(server.publicNetworkAccess)}>
                    Discard
                  </Button>
                </div>
              </div>
            </Card>
          )}
          {tab === "private" && (
            <>
              <CommandBar>
                <Command label="+ Create a private endpoint" onClick={() => setPePanel(true)} />
                {refreshCommand}
              </CommandBar>
              <DataTable
                variant="azure"
                label="Private endpoint connections"
                rows={endpoints}
                rowKey={(row) => row.name}
                columns={[
                  { header: "Connection name", cell: (row) => `${row.name}-${row.server}`, text: (row) => row.name },
                  { header: "Connection state", cell: () => <StatusIndicator tone="ok">Approved</StatusIndicator> },
                  { header: "Private endpoint", cell: (row) => row.name },
                  { header: "Subnet", cell: (row) => `${row.vnet}/${row.subnet}` },
                  { header: "Private IP", cell: (row) => row.ip },
                  { header: "Private DNS zone", cell: (row) => (row.dnsIntegration ? PRIVATE_DNS_ZONE : "None") },
                  {
                    header: "Actions",
                    cell: (row) => (
                      <button type="button" aria-label={`Delete ${row.name}`} onClick={() => setError(run(deletePrivateEndpoint(sim, row.name, nowIso()), `Deleted private endpoint '${row.name}'.`))} className="grid size-7 place-items-center rounded text-[#b52b3a] hover:bg-[#fff3f4]">
                        <TrashIcon width={14} height={14} />
                      </button>
                    ),
                  },
                ]}
                emptyTitle="No private endpoint connections"
                emptyBody="Create a private endpoint so apps in your virtual network reach the server on a private IP."
              />
              {pePanel && (
                <PrivateEndpointPanel
                  sim={sim}
                  location={server.location}
                  onClose={() => setPePanel(false)}
                  onSave={(pe) => {
                    const problem = run(addPrivateEndpoint(sim, server.name, pe, nowIso()), `Successfully created private endpoint '${pe.name.trim()}'.`);
                    if (!problem) {
                      setPePanel(false);
                    }
                    return problem;
                  }}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Virtual machines                                                       */
/* ---------------------------------------------------------------------- */

function VmListView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ListPage go={go} label={VM_LABEL} onCreate={() => go({ name: "vm-create" })}>
      <DataTable
        variant="azure"
        label={VM_LABEL}
        filterPlaceholder="Filter for any field..."
        rows={sim.vms}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "vm", vm: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Type", cell: () => "Virtual machine" },
          { header: "Resource group", cell: () => RESOURCE_GROUP },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
          { header: "Size", cell: (row) => row.size },
          { header: "Private IP address", cell: (row) => row.privateIp },
          { header: "Public IP address", cell: (row) => vmPublicIp(row) ?? "-" },
        ]}
        emptyTitle="No virtual machines to display"
        emptyBody="Create the app tier VMs in snet-app. They don't need public IP addresses: visitors reach them through Application Gateway."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "vm-create" })}>
            Create a virtual machine
          </Button>
        }
      />
    </ListPage>
  );
}

type VmTab = "basics" | "disks" | "networking" | "management" | "monitoring" | "advanced" | "tags" | "review";

function VmCreateView({ sim, go, onCreate }: { sim: ThreeTierState; go: Go; onCreate: (input: CreateVmInput) => string | null }) {
  const [input, setInput] = useState<CreateVmInput>(() => ({ ...defaultCreateVmInput(), vnet: sim.vnets[0]?.name ?? "" }));
  const [tab, setTab] = useState<VmTab>("basics");
  const [error, setError] = useState<string | null>(null);
  const errors = validateCreateVm(sim, input);
  const set = (change: Partial<CreateVmInput>) => setInput((current) => ({ ...current, ...change }));
  const name = input.name.trim();
  const vnet = findVnet(sim, input.vnet);
  const subnet = findSubnet(vnet, input.subnet);
  const networkError = errors.find(([label]) => label === "Networking > Subnet")?.[1];

  return (
    <AzureCreateWizard
      title="Create a virtual machine"
      breadcrumbs={[homeCrumb(go), listCrumb(go, VM_LABEL, { name: "vm-list" }), { label: "Create a virtual machine" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "disks", label: "Disks", enabled: false },
        { id: "networking", label: "Networking", enabled: true },
        { id: "management", label: "Management", enabled: false },
        { id: "monitoring", label: "Monitoring", enabled: false },
        { id: "advanced", label: "Advanced", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.every(([, problem]) => !problem)}
      onCreate={() => setError(onCreate(input))}
      onCancel={() => go({ name: "vm-list" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails prefix="vm" resourceGroup={input.resourceGroup} onResourceGroup={(value) => set({ resourceGroup: value })} />
          <FormSection title="Instance details">
            <Field id="vm-name" label="Virtual machine name">
              <TextInput id="vm-name" value={input.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <RegionSelect id="vm-region" value={input.region} onChange={(region) => set({ region })} />
            <ReadOnlyField id="vm-availability" label="Availability options" value="No infrastructure redundancy required" />
            <ReadOnlyField id="vm-security-type" label="Security type" value="Trusted launch virtual machines" />
            <Field id="vm-image" label="Image">
              <Select id="vm-image" value={input.image} onChange={(image) => set({ image })} options={VM_IMAGES.map((item) => ({ value: item, label: item }))} />
            </Field>
            <Field id="vm-size" label="Size">
              <Select id="vm-size" value={input.size} onChange={(size) => set({ size })} options={VM_SIZES.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
          </FormSection>
          <FormSection title="Administrator account">
            <RadioRow label="Authentication type" name="vm-auth" value="ssh" onChange={() => undefined} options={[{ value: "ssh", label: "SSH public key" }, { value: "password", label: "Password", disabled: true }]} />
            <Field id="vm-username" label="Username">
              <TextInput id="vm-username" value={input.adminUsername} onChange={(event) => set({ adminUsername: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <ReadOnlyField id="vm-key-source" label="SSH public key source" value="Generate new key pair" />
            <ReadOnlyField id="vm-key-name" label="Key pair name" value={name ? `${name}_key` : ""} />
          </FormSection>
          <FormSection title="Inbound port rules" description="Select which virtual machine network ports are accessible from the public internet.">
            <RadioRow label="Public inbound ports" name="vm-inbound" value="none" onChange={() => undefined} options={[{ value: "none", label: "None" }, { value: "selected", label: "Allow selected ports", disabled: true }]} />
            <p className="text-[12.5px] text-[#536780]">The app tier takes no traffic from the internet. The subnet&apos;s network security group decides what gets in.</p>
          </FormSection>
        </>
      )}
      {tab === "networking" && (
        <>
          <FormSection title="Network interface" description="When creating a virtual machine, a network interface will be created for you.">
            <Field id="vm-vnet" label="Virtual network">
              <Select
                id="vm-vnet"
                value={input.vnet}
                onChange={(value) => set({ vnet: value, subnet: "" })}
                options={[{ value: "", label: "Select a virtual network" }, ...sim.vnets.map((item) => ({ value: item.name, label: item.name }))]}
              />
            </Field>
            <Field id="vm-subnet" label="Subnet" error={input.subnet ? networkError : null}>
              <Select
                id="vm-subnet"
                value={input.subnet}
                onChange={(value) => set({ subnet: value })}
                options={[{ value: "", label: "Select a subnet" }, ...(vnet?.subnets ?? []).map((item) => ({ value: item.name, label: `${item.name} (${item.prefix})` }))]}
              />
            </Field>
            <Field id="vm-public-ip" label="Public IP">
              <Select
                id="vm-public-ip"
                value={input.publicIp}
                onChange={(value) => set({ publicIp: value as "new" | "none" })}
                options={[
                  { value: "new", label: name ? `(new) ${name}-ip` : "(new) Public IP" },
                  { value: "none", label: "None" },
                ]}
              />
            </Field>
            {input.publicIp === "new" && (
              <Alert kind="warning">
                This VM gets a public IP address, so it can be reached from the internet without going through Application Gateway. Choose None for the app tier.
              </Alert>
            )}
            <ReadOnlyField
              id="vm-nic-nsg"
              label="NIC network security group"
              value="None"
              description={subnet?.nsg ? `Traffic is filtered by the subnet's network security group, ${subnet.nsg}.` : "Traffic is filtered by the subnet's network security group, once you associate one."}
            />
            <Checkbox label="Delete public IP and NIC when VM is deleted" checked onChange={() => undefined} disabled />
            <ReadOnlyField id="vm-lb" label="Load balancing options" value="None (Application Gateway is set up separately)" />
          </FormSection>
          <div className="mt-4">
            <Alert kind="info">Simulated: every VM in this lab runs the booking app on port {APP_PORT}, with its health check at {HEALTH_PATH}.</Alert>
          </div>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={errors} />
          {input.publicIp === "new" && <Alert kind="warning">This VM will get a public IP address ({name || "vm"}-ip).</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", input.resourceGroup || "-"],
              ["Virtual machine name", name || "-"],
              ["Region", regionLabel(input.region)],
              ["Image", input.image],
              ["Size", input.size],
              ["Username", input.adminUsername],
              ["Public inbound ports", "None"],
            ]}
          />
          <ReviewSection
            title="Networking"
            items={[
              ["Virtual network", input.vnet || "-"],
              ["Subnet", subnet ? `${subnet.name} (${subnet.prefix})` : "-"],
              ["Public IP", input.publicIp === "new" ? `(new) ${name || "vm"}-ip` : "None"],
              ["NIC network security group", "None"],
            ]}
          />
          {error && <Alert kind="error">{error}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

function VmView({ sim, vm, page, go, run, onDelete }: { sim: ThreeTierState; vm: VirtualMachine; page: VmPage; go: Go; run: Run; onDelete: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const vnet = findVnet(sim, vm.vnet);
  const subnet = findSubnet(vnet, vm.subnet);
  const subnetNsg = subnet?.nsg ? findNsg(sim, subnet.nsg) : undefined;
  const publicIp = vmPublicIp(vm);
  return (
    <div>
      <ResourceTitle
        title={pageTitle(vm.name, VM_PAGE_LABEL[page])}
        subtitle="Virtual machine"
        crumbs={[homeCrumb(go), listCrumb(go, VM_LABEL, { name: "vm-list" }), { label: vm.name }]}
        icon={<ServerGlyph width={20} height={20} />}
      />
      {error && (
        <div className="mb-4">
          <Alert kind="error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        </div>
      )}
      {publicIp && (
        <div className="mb-4">
          <Alert kind="warning">
            {vm.name} has a public IP address ({publicIp}). An app tier VM should only be reached through Application Gateway. Dissociate it on Network settings.
          </Alert>
        </div>
      )}
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Connect" />
            <Command label="Start" />
            <Command label="Restart" />
            <Command label="Stop" />
            <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
            {refreshCommand}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Status", value: <StatusIndicator tone="ok">Running</StatusIndicator> },
              { label: "Location", value: regionLabel(vm.location) },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Operating system", value: `Linux (${vm.image.split(" - ")[0]})` },
              { label: "Size", value: vm.size },
              { label: "Public IP address", value: publicIp ?? "-" },
              { label: "Virtual network/subnet", value: <RowLink onClick={() => go({ name: "vnet", vnet: vm.vnet, page: "subnets" })}>{`${vm.vnet}/${vm.subnet}`}</RowLink> },
              { label: "Private IP address", value: vm.privateIp },
            ]}
          />
          <Alert kind="info">Booking app (simulated): listening on port {APP_PORT}, health check at {HEALTH_PATH}.</Alert>
        </>
      )}
      {page === "activity" && <ActivityLog sim={sim} resource={vm.name} />}
      {page === "network" && (
        <>
          <CommandBar>
            <Command label="Attach network interface" />
            <Command label="Detach network interface" />
            {publicIp && <Command label="Dissociate public IP" onClick={() => setError(run(dissociatePublicIp(sim, vm.name, nowIso()), `Dissociated public IP address ${vm.name}-ip from ${vm.name}-nic.`))} />}
            {refreshCommand}
          </CommandBar>
          <DetailsCard
            title={`Network interface: ${vm.name}-nic`}
            items={[
              { label: "Virtual network/subnet", value: `${vm.vnet}/${vm.subnet}` },
              { label: "Private IP address", value: vm.privateIp },
              { label: "Public IP address", value: publicIp ? `${publicIp} (${vm.publicIpName})` : "None" },
              { label: "NIC network security group", value: "None" },
              { label: "Subnet network security group", value: subnet?.nsg ? <RowLink onClick={() => go({ name: "nsg", nsg: subnet.nsg!, page: "inbound" })}>{subnet.nsg}</RowLink> : "None" },
              { label: "Accelerated networking", value: "Disabled" },
            ]}
          />
          <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[15px] font-bold">Effective inbound rules</h2>
          {subnetNsg ? (
            <RulesTable label="Effective inbound rules" rules={inboundRules(subnetNsg)} />
          ) : (
            <Alert kind="warning">No network security group filters {vm.subnet}, so all inbound traffic from inside the virtual network is allowed.</Alert>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Application gateways                                                   */
/* ---------------------------------------------------------------------- */

function AgwListView({ sim, go }: { sim: ThreeTierState; go: Go }) {
  return (
    <ListPage go={go} label={AGW_LABEL} onCreate={() => go({ name: "agw-create" })}>
      <DataTable
        variant="azure"
        label={AGW_LABEL}
        filterPlaceholder="Filter for any field..."
        rows={sim.gateways}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "agw", gateway: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Resource group", cell: () => RESOURCE_GROUP },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Tier", cell: (row) => tierLabel(row.tier) },
          { header: "Public IP address", cell: (row) => gatewayFrontendIp(row) },
          { header: "Virtual network/subnet", cell: (row) => `${row.vnet}/${row.subnet}` },
        ]}
        emptyTitle="No application gateways to display"
        emptyBody="Application Gateway is a layer 7 load balancer. It's the only part of the app that faces the internet."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "agw-create" })}>
            Create application gateway
          </Button>
        }
      />
    </ListPage>
  );
}

function PoolPanel({ sim, title, submitLabel, initial, nameLocked = false, otherNames, onClose, onSave }: { sim: ThreeTierState; title: string; submitLabel: string; initial: BackendPool; nameLocked?: boolean; otherNames: string[]; onClose: () => void; onSave: (pool: BackendPool) => string | null }) {
  const [name, setName] = useState(initial.name);
  const [empty, setEmpty] = useState<"yes" | "no">(nameLocked && initial.targets.length === 0 ? "yes" : "no");
  const [targets, setTargets] = useState<string[]>(initial.targets);
  const [error, setError] = useState<string | null>(null);

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Name: The value must not be empty.");
    } else if (otherNames.includes(trimmed)) {
      setError(`Name: A backend pool named '${trimmed}' already exists.`);
    } else if (empty === "no" && targets.length === 0) {
      setError("Select at least one target, or choose Yes for Add backend pool without targets.");
    } else {
      setError(onSave({ name: trimmed, targets: empty === "yes" ? [] : targets }));
    }
  }

  return (
    <SidePanel title={title} formId="pool-form" submitLabel={submitLabel} onClose={onClose} onSubmit={submit}>
      <p className="text-[13px] leading-5 text-[#334a68]">A backend pool is the set of servers the gateway sends requests to. It checks each one with a health probe.</p>
      <Field id="pool-name" label="Name">
        <TextInput id="pool-name" value={name} disabled={nameLocked} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
      </Field>
      <RadioRow label="Add backend pool without targets" name="pool-empty" value={empty} onChange={setEmpty} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />
      {empty === "no" && (
        <fieldset>
          <legend className="text-[13px] font-semibold">Backend targets (Target type: Virtual machine)</legend>
          <div className="mt-2 space-y-2">
            {sim.vms.length === 0 && <p className="text-[12.5px] text-[#536780]">No virtual machines yet. Create the app VMs first, or add the pool without targets and edit it later.</p>}
            {sim.vms.map((vm) => (
              <Checkbox
                key={vm.name}
                label={vm.name}
                description={`${vm.privateIp} · ${vm.subnet}`}
                checked={targets.includes(vm.name)}
                onChange={(on) => setTargets((current) => (on ? [...current, vm.name] : current.filter((item) => item !== vm.name)))}
              />
            ))}
          </div>
        </fieldset>
      )}
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

function RuleDraftPanel({ input, index, initial, onClose, onSave }: { input: CreateGatewayInput; index: number | null; initial: RuleDraft; onClose: () => void; onSave: (rule: RuleDraft) => void }) {
  const [rule, setRule] = useState<RuleDraft>(initial);
  const [tab, setTab] = useState<"listener" | "backend">("listener");
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<RuleDraft>) => setRule((current) => ({ ...current, ...change }));
  return (
    <SidePanel
      title="Add a routing rule"
      formId="routing-rule-form"
      submitLabel={index === null ? "Add" : "Save"}
      onClose={onClose}
      onSubmit={() => {
        const problem = validateRuleDraft(input, rule, index);
        setError(problem);
        if (!problem) {
          onSave(rule);
        }
      }}
    >
      <p className="text-[13px] leading-5 text-[#334a68]">A routing rule sends what a listener receives to a backend pool, using backend settings for the port and protocol on the servers.</p>
      <Field id="rr-name" label="Rule name">
        <TextInput id="rr-name" value={rule.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" spellCheck={false} />
      </Field>
      <Field id="rr-priority" label="Priority" description="1 to 20000. Lower numbers are evaluated first.">
        <TextInput id="rr-priority" value={rule.priority} onChange={(event) => set({ priority: event.target.value })} inputMode="numeric" autoComplete="off" />
      </Field>
      <Tabs
        label="Routing rule"
        tabs={[
          { id: "listener", label: "Listener" },
          { id: "backend", label: "Backend targets" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "listener" && (
        <>
          <Field id="rr-listener" label="Listener name">
            <TextInput id="rr-listener" value={rule.listenerName} onChange={(event) => set({ listenerName: event.target.value })} autoComplete="off" spellCheck={false} />
          </Field>
          <ReadOnlyField id="rr-frontend" label="Frontend IP" value="Public IPv4" />
          <RadioRow label="Protocol" name="rr-protocol" value="HTTP" onChange={() => undefined} options={[{ value: "HTTP", label: "HTTP" }, { value: "HTTPS", label: "HTTPS", disabled: true }]} />
          <Field id="rr-port" label="Port">
            <TextInput id="rr-port" value={rule.listenerPort} onChange={(event) => set({ listenerPort: event.target.value })} inputMode="numeric" autoComplete="off" />
          </Field>
          <ReadOnlyField id="rr-listener-type" label="Listener type" value="Basic" />
        </>
      )}
      {tab === "backend" && (
        <>
          <RadioRow label="Target type" name="rr-target-type" value="pool" onChange={() => undefined} options={[{ value: "pool", label: "Backend pool" }, { value: "redirect", label: "Redirection", disabled: true }]} />
          <Field id="rr-pool" label="Backend target">
            <Select id="rr-pool" value={rule.pool} onChange={(pool) => set({ pool })} options={[{ value: "", label: "Select a backend pool" }, ...input.pools.map((pool) => ({ value: pool.name, label: pool.name }))]} />
          </Field>
          <Field id="rr-settings-name" label="Backend settings name">
            <TextInput id="rr-settings-name" value={rule.settingsName} onChange={(event) => set({ settingsName: event.target.value })} autoComplete="off" spellCheck={false} />
          </Field>
          <RadioRow label="Backend protocol" name="rr-backend-protocol" value="HTTP" onChange={() => undefined} options={[{ value: "HTTP", label: "HTTP" }, { value: "HTTPS", label: "HTTPS", disabled: true }]} />
          <Field id="rr-settings-port" label="Backend port" description="The port the app listens on, on each backend server.">
            <TextInput id="rr-settings-port" value={rule.settingsPort} onChange={(event) => set({ settingsPort: event.target.value })} inputMode="numeric" autoComplete="off" />
          </Field>
          <ReadOnlyField id="rr-affinity" label="Cookie-based affinity" value="Disable" />
          <ReadOnlyField id="rr-timeout" label="Request time-out (seconds)" value="20" />
          <ReadOnlyField id="rr-override" label="Override with new host name" value="No" />
        </>
      )}
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

function PublicIpPanel({ initial, taken, onClose, onSave }: { initial: string; taken: string[]; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <SidePanel
      title="Add a public IP"
      formId="pip-form"
      submitLabel="OK"
      onClose={onClose}
      onSubmit={() => {
        const trimmed = name.trim();
        const problem = !trimmed
          ? "Name: The value must not be empty."
          : taken.includes(trimmed)
            ? `Name: Public IP address ${trimmed} is already associated with another resource.`
            : null;
        setError(problem);
        if (!problem) {
          onSave(trimmed);
        }
      }}
    >
      <Field id="pip-name" label="Name">
        <TextInput id="pip-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="pip-appgw-booking" autoComplete="off" spellCheck={false} />
      </Field>
      <ReadOnlyField id="pip-sku" label="SKU" value="Standard" />
      <ReadOnlyField id="pip-assignment" label="Assignment" value="Static" />
      <ReadOnlyField id="pip-zone" label="Availability zone" value="None" />
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

type AgwTab = "basics" | "frontends" | "backends" | "configuration" | "tags" | "review";

function AgwCreateView({ sim, go, onCreate }: { sim: ThreeTierState; go: Go; onCreate: (input: CreateGatewayInput) => string | null }) {
  const [input, setInput] = useState<CreateGatewayInput>(() => ({ ...defaultCreateGatewayInput(), vnet: sim.vnets[0]?.name ?? "" }));
  const [tab, setTab] = useState<AgwTab>("basics");
  const [pipPanel, setPipPanel] = useState(false);
  const [poolPanel, setPoolPanel] = useState<{ index: number | null } | null>(null);
  const [rulePanel, setRulePanel] = useState<{ index: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const errors = validateCreateGateway(sim, input);
  const set = (change: Partial<CreateGatewayInput>) => setInput((current) => ({ ...current, ...change }));
  const vnet = findVnet(sim, input.vnet);
  const subnetError = input.subnet ? gatewaySubnetError(sim, input.vnet, input.subnet) : null;
  const editingPool = poolPanel?.index !== null && poolPanel?.index !== undefined ? input.pools[poolPanel.index] : undefined;
  const editingRule = rulePanel?.index !== null && rulePanel?.index !== undefined ? input.rules[rulePanel.index] : undefined;

  return (
    <>
    <AzureCreateWizard
      title="Create application gateway"
      breadcrumbs={[homeCrumb(go), listCrumb(go, AGW_LABEL, { name: "agw-list" }), { label: "Create application gateway" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "frontends", label: "Frontends", enabled: true },
        { id: "backends", label: "Backends", enabled: true },
        { id: "configuration", label: "Configuration", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={errors.every(([, problem]) => !problem)}
      onCreate={() => setError(onCreate(input))}
      onCancel={() => go({ name: "agw-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-5 text-[#334a68]">
            An application gateway is a web traffic load balancer. It receives requests on a public frontend and sends them to healthy servers in a backend pool.
          </p>
          <ProjectDetails prefix="agw" resourceGroup={input.resourceGroup} onResourceGroup={(value) => set({ resourceGroup: value })} />
          <FormSection title="Instance details">
            <Field id="agw-name" label="Application gateway name">
              <TextInput id="agw-name" value={input.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" spellCheck={false} />
            </Field>
            <RegionSelect id="agw-region" value={input.region} onChange={(region) => set({ region })} />
            <Field id="agw-tier" label="Tier">
              <Select id="agw-tier" value={input.tier} onChange={(tier) => set({ tier: tier as GatewayTier })} options={GATEWAY_TIERS.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
            {input.tier === "WAF_v2" && <ReadOnlyField id="agw-waf" label="WAF policy" value={`(new) wafpol-${input.name.trim() || "gateway"}`} description="WAF V2 inspects requests for common attacks. It costs more than Standard V2." />}
            <Toggle label="Enable autoscaling" checked={input.autoscale} onChange={(autoscale) => set({ autoscale, minInstances: autoscale ? "0" : "2" })} onLabel="Yes" offLabel="No" />
            <Field id="agw-min" label={input.autoscale ? "Minimum instance count" : "Instance count"}>
              <TextInput id="agw-min" value={input.minInstances} onChange={(event) => set({ minInstances: event.target.value })} inputMode="numeric" autoComplete="off" />
            </Field>
            {input.autoscale && (
              <Field id="agw-max" label="Maximum instance count">
                <TextInput id="agw-max" value={input.maxInstances} onChange={(event) => set({ maxInstances: event.target.value })} inputMode="numeric" autoComplete="off" />
              </Field>
            )}
            <ReadOnlyField id="agw-zone" label="Availability zone" value="None" />
            <ReadOnlyField id="agw-http2" label="HTTP2" value="Disabled" />
          </FormSection>
          <FormSection title="Configure virtual network" description="Application Gateway needs its own subnet. Nothing else can go in it.">
            <Field id="agw-vnet" label="Virtual network">
              <Select
                id="agw-vnet"
                value={input.vnet}
                onChange={(value) => set({ vnet: value, subnet: "" })}
                options={[{ value: "", label: "Select a virtual network" }, ...sim.vnets.map((item) => ({ value: item.name, label: item.name }))]}
              />
            </Field>
            <Field id="agw-subnet" label="Subnet" error={subnetError}>
              <Select
                id="agw-subnet"
                value={input.subnet}
                onChange={(value) => set({ subnet: value })}
                options={[{ value: "", label: "Select a subnet" }, ...(vnet?.subnets ?? []).map((item) => ({ value: item.name, label: `${item.name} (${item.prefix})` }))]}
              />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "frontends" && (
        <FormSection title="Frontends" description="Traffic enters the application gateway through its frontend IP addresses.">
          <RadioRow
            label="Frontend IP address type"
            name="agw-frontend-type"
            value="Public"
            onChange={() => undefined}
            options={[
              { value: "Public", label: "Public" },
              { value: "Private", label: "Private", disabled: true },
              { value: "Both", label: "Both", disabled: true },
            ]}
          />
          <Field id="agw-pip" label="Public IP address">
            <Select
              id="agw-pip"
              value={input.publicIpName}
              onChange={(publicIpName) => set({ publicIpName })}
              options={[{ value: "", label: "Choose public IP address" }, ...(input.publicIpName ? [{ value: input.publicIpName, label: `(new) ${input.publicIpName}` }] : [])]}
            />
          </Field>
          <div>
            <Button variant="link" onClick={() => setPipPanel(true)}>
              Add new
            </Button>
          </div>
        </FormSection>
      )}
      {tab === "backends" && (
        <Card
          title="Backend pools"
          description="A backend pool is a collection of servers the gateway routes requests to."
          className="mt-4"
          actions={
            <Button onClick={() => setPoolPanel({ index: null })}>
              <PlusIcon width={14} height={14} /> Add a backend pool
            </Button>
          }
        >
          <div className="border-t border-[#eef2f7]">
            <table aria-label="Backend pools" className="w-full text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                  <th scope="col" className="px-5 py-2">Backend pool</th>
                  <th scope="col" className="px-3 py-2">Targets</th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {input.pools.map((pool, index) => (
                  <tr key={pool.name} className="border-b border-[#eef2f7] last:border-b-0">
                    <td className="px-5 py-2.5 font-medium">{pool.name}</td>
                    <td className="px-3 py-2.5">{pool.targets.length > 0 ? pool.targets.join(", ") : "No targets"}</td>
                    <td className="px-3 py-2.5">
                      <button type="button" aria-label={`Edit backend pool ${pool.name}`} onClick={() => setPoolPanel({ index })} className="rounded px-2 py-1 text-[12.5px] font-medium text-[#2453d4] hover:bg-[#edf3ff]">
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {input.pools.length === 0 && <p className="px-5 py-6 text-center text-[13px] text-[#536780]">No backend pools yet.</p>}
          </div>
        </Card>
      )}
      {tab === "configuration" && (
        <>
          <p className="text-[13px] leading-5 text-[#334a68]">Connect the frontend to the backend pool with a routing rule: a listener on the frontend, and backend settings for the servers.</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card title="Frontends">
              <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px]">{input.publicIpName ? `Public: (new) ${input.publicIpName}` : "No public IP address yet. Add one on Frontends."}</p>
            </Card>
            <Card
              title="Routing rules"
              actions={
                <Button onClick={() => setRulePanel({ index: null })}>
                  <PlusIcon width={14} height={14} /> Add a routing rule
                </Button>
              }
            >
              <ul className="space-y-1 border-t border-[#eef2f7] px-5 py-4 text-[13px]">
                {input.rules.length === 0 && <li className="text-[#536780]">No routing rules yet.</li>}
                {input.rules.map((rule, index) => (
                  <li key={rule.name}>
                    <button type="button" onClick={() => setRulePanel({ index })} className="font-medium text-[#2453d4] hover:underline">
                      {rule.name}
                    </button>{" "}
                    <span className="text-[#536780]">
                      HTTP {rule.listenerPort} → {rule.pool} on HTTP {rule.settingsPort}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Backend pools">
              <ul className="space-y-1 border-t border-[#eef2f7] px-5 py-4 text-[13px]">
                {input.pools.length === 0 && <li className="text-[#536780]">No backend pools yet. Add one on Backends.</li>}
                {input.pools.map((pool) => (
                  <li key={pool.name}>
                    {pool.name} <span className="text-[#536780]">({pool.targets.length} targets)</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
      {tab === "review" && (
        <>
          <ReviewErrors errors={errors} />
          <ReviewSection
            title="Basics"
            items={[
              ["Resource group", input.resourceGroup || "-"],
              ["Name", input.name || "-"],
              ["Region", regionLabel(input.region)],
              ["Tier", tierLabel(input.tier)],
              ["Autoscaling", input.autoscale ? `Yes (${input.minInstances} to ${input.maxInstances} instances)` : `No (${input.minInstances} instances)`],
              ["Virtual network/subnet", input.vnet && input.subnet ? `${input.vnet}/${input.subnet}` : "-"],
            ]}
          />
          <ReviewSection
            title="Frontends, backends and rules"
            items={[
              ["Public IP address", input.publicIpName ? `(new) ${input.publicIpName}` : "-"],
              ["Backend pools", input.pools.map((pool) => `${pool.name} (${pool.targets.join(", ") || "no targets"})`).join("; ") || "-"],
              ["Routing rules", input.rules.map((rule) => `${rule.name}: HTTP ${rule.listenerPort} → ${rule.pool}, HTTP ${rule.settingsPort}`).join("; ") || "-"],
            ]}
          />
          {error && <Alert kind="error">{error}</Alert>}
        </>
      )}
    </AzureCreateWizard>
          {pipPanel && (
            <PublicIpPanel
              initial={input.publicIpName}
              taken={[...sim.gateways.map((gw) => gw.publicIpName), ...sim.vms.flatMap((vm) => (vm.publicIpName ? [vm.publicIpName] : []))]}
              onClose={() => setPipPanel(false)}
              onSave={(publicIpName) => {
                set({ publicIpName });
                setPipPanel(false);
              }}
            />
          )}
          {poolPanel && (
            <PoolPanel
              key={poolPanel.index ?? "new"}
              sim={sim}
              title={editingPool ? "Edit backend pool" : "Add a backend pool"}
              submitLabel={editingPool ? "Save" : "Add"}
              initial={editingPool ?? { name: "", targets: [] }}
              nameLocked={Boolean(editingPool)}
              otherNames={input.pools.filter((_, index) => index !== poolPanel.index).map((pool) => pool.name)}
              onClose={() => setPoolPanel(null)}
              onSave={(pool) => {
                set({ pools: poolPanel.index === null ? [...input.pools, pool] : input.pools.map((item, index) => (index === poolPanel.index ? pool : item)) });
                setPoolPanel(null);
                return null;
              }}
            />
          )}
          {rulePanel && (
            <RuleDraftPanel
              key={rulePanel.index ?? "new"}
              input={input}
              index={rulePanel.index}
              initial={editingRule ?? defaultRuleDraft(input.pools[0]?.name ?? "")}
              onClose={() => setRulePanel(null)}
              onSave={(rule) => {
                set({ rules: rulePanel.index === null ? [...input.rules, rule] : input.rules.map((item, index) => (index === rulePanel.index ? rule : item)) });
                setRulePanel(null);
              }}
            />
          )}
    </>
  );
}

function ProbePanel({ gateway, onClose, onSave }: { gateway: AppGateway; onClose: () => void; onSave: (input: ProbeInput) => string | null }) {
  const [input, setInput] = useState<ProbeInput>(() => defaultProbeInput(gateway.settings[0]?.name ?? ""));
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<ProbeInput>) => setInput((current) => ({ ...current, ...change }));
  return (
    <SidePanel title="Add health probe" formId="probe-form" submitLabel="Add" onClose={onClose} onSubmit={() => setError(onSave(input))}>
      <p className="text-[13px] leading-5 text-[#334a68]">A custom probe tells the gateway which URL to request on each backend server. A server is healthy when it answers 200 to 399.</p>
      <Field id="probe-name" label="Name">
        <TextInput id="probe-name" value={input.name} onChange={(event) => set({ name: event.target.value })} autoComplete="off" spellCheck={false} />
      </Field>
      <RadioRow label="Protocol" name="probe-protocol" value="HTTP" onChange={() => undefined} options={[{ value: "HTTP", label: "HTTP" }, { value: "HTTPS", label: "HTTPS", disabled: true }]} />
      <Field id="probe-host" label="Host">
        <TextInput id="probe-host" value={input.host} onChange={(event) => set({ host: event.target.value })} autoComplete="off" spellCheck={false} />
      </Field>
      <RadioRow label="Pick port from backend settings" name="probe-port" value="yes" onChange={() => undefined} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No", disabled: true }]} />
      <Field id="probe-path" label="Path" description="For example /health.">
        <TextInput id="probe-path" value={input.path} onChange={(event) => set({ path: event.target.value })} autoComplete="off" spellCheck={false} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="probe-interval" label="Interval (seconds)">
          <TextInput id="probe-interval" value={input.interval} onChange={(event) => set({ interval: event.target.value })} inputMode="numeric" />
        </Field>
        <Field id="probe-timeout" label="Timeout (seconds)">
          <TextInput id="probe-timeout" value={input.timeout} onChange={(event) => set({ timeout: event.target.value })} inputMode="numeric" />
        </Field>
        <Field id="probe-threshold" label="Unhealthy threshold">
          <TextInput id="probe-threshold" value={input.unhealthyThreshold} onChange={(event) => set({ unhealthyThreshold: event.target.value })} inputMode="numeric" />
        </Field>
      </div>
      <Field id="probe-settings" label="Backend settings">
        <Select id="probe-settings" value={input.settings} onChange={(settings) => set({ settings })} options={[{ value: "", label: "Select backend settings" }, ...gateway.settings.map((item) => ({ value: item.name, label: `${item.name} (HTTP ${item.port})` }))]} />
      </Field>
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

function BackendSettingsPanel({ settings, onClose, onSave }: { settings: BackendSettings; onClose: () => void; onSave: (port: string) => string | null }) {
  const [port, setPort] = useState(String(settings.port));
  const [error, setError] = useState<string | null>(null);
  return (
    <SidePanel title={settings.name} formId="settings-form" submitLabel="Save" onClose={onClose} onSubmit={() => setError(onSave(port))}>
      <ReadOnlyField id="settings-protocol" label="Backend protocol" value="HTTP" />
      <Field id="settings-port" label="Backend port" description="The port the app listens on, on each backend server.">
        <TextInput id="settings-port" value={port} onChange={(event) => setPort(event.target.value)} inputMode="numeric" />
      </Field>
      <ReadOnlyField id="settings-probe" label="Custom probe" value={settings.probe ?? "None: the default probe requests / on the backend port"} />
      {error && <Alert kind="error">{error}</Alert>}
    </SidePanel>
  );
}

function AgwView({ sim, gateway, page, go, run, onDelete, onBrowse }: { sim: ThreeTierState; gateway: AppGateway; page: AgwPage; go: Go; run: Run; onDelete: () => void; onBrowse: () => void }) {
  const [poolPanel, setPoolPanel] = useState<string | null>(null);
  const [settingsPanel, setSettingsPanel] = useState<string | null>(null);
  const [probePanel, setProbePanel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const health = backendHealth(sim, gateway);
  const healthy = health.filter((row) => row.healthy).length;
  const frontend = gatewayFrontendIp(gateway);
  const pool = poolPanel ? gateway.pools.find((item) => item.name === poolPanel) : undefined;
  const settings = settingsPanel ? gateway.settings.find((item) => item.name === settingsPanel) : undefined;

  return (
    <div>
      <ResourceTitle
        title={pageTitle(gateway.name, AGW_PAGE_LABEL[page])}
        subtitle="Application gateway"
        crumbs={[homeCrumb(go), listCrumb(go, AGW_LABEL, { name: "agw-list" }), { label: gateway.name }]}
        icon={<NetworkGlyph width={20} height={20} />}
      />
      {error && (
        <div className="mb-4">
          <Alert kind="error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        </div>
      )}
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Start" />
            <Command label="Stop" />
            <Command label="Browse site (simulated)" onClick={onBrowse} />
            <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
            {refreshCommand}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Location", value: regionLabel(gateway.location) },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Tier", value: tierLabel(gateway.tier) },
              { label: "Virtual network/subnet", value: `${gateway.vnet}/${gateway.subnet}` },
              { label: "Frontend public IP address", value: `${frontend} (${gateway.publicIpName})` },
              { label: "Frontend private IP address", value: "-" },
              { label: "Instances", value: gateway.minInstances === gateway.maxInstances ? String(gateway.minInstances) : `Autoscale ${gateway.minInstances} to ${gateway.maxInstances}` },
              {
                label: "Backend health",
                value: (
                  <RowLink onClick={() => go({ name: "agw", gateway: gateway.name, page: "health" })}>
                    {health.length === 0 ? "No backend servers" : `${healthy} of ${health.length} healthy`}
                  </RowLink>
                ),
              },
            ]}
          />
        </>
      )}
      {page === "activity" && <ActivityLog sim={sim} resource={gateway.name} />}
      {page === "pools" && (
        <>
          <CommandBar>
            <Command label="+ Add" title="This lab uses the pool you created with the gateway." />
            {refreshCommand}
          </CommandBar>
          <DataTable
            variant="azure"
            label="Backend pools"
            rows={gateway.pools}
            rowKey={(row) => row.name}
            columns={[
              { header: "Name", cell: (row) => <RowLink onClick={() => setPoolPanel(row.name)}>{row.name}</RowLink>, text: (row) => row.name },
              { header: "Rules associated", cell: (row) => gateway.rules.filter((rule) => rule.pool === row.name).map((rule) => rule.name).join(", ") || "-" },
              { header: "Targets", cell: (row) => (row.targets.length > 0 ? `${row.targets.length}: ${row.targets.join(", ")}` : "0") },
            ]}
          />
          {pool && (
            <PoolPanel
              sim={sim}
              title="Edit backend pool"
              submitLabel="Save"
              initial={pool}
              nameLocked
              otherNames={[]}
              onClose={() => setPoolPanel(null)}
              onSave={(next) => {
                const problem = run(savePoolTargets(sim, gateway.name, pool.name, next.targets, nowIso()), `Successfully updated backend pool '${pool.name}'.`);
                if (!problem) {
                  setPoolPanel(null);
                }
                return problem;
              }}
            />
          )}
        </>
      )}
      {page === "settings" && (
        <>
          <DataTable
            variant="azure"
            label="Backend settings"
            rows={gateway.settings}
            rowKey={(row) => row.name}
            columns={[
              {
                header: "Name",
                cell: (row) => (
                  <RowLink onClick={() => setSettingsPanel(row.name)}>
                    {row.name}
                  </RowLink>
                ),
                text: (row) => row.name,
              },
              { header: "Port", cell: (row) => String(row.port) },
              { header: "Protocol", cell: (row) => row.protocol },
              { header: "Cookie based affinity", cell: () => "Disabled" },
              { header: "Custom probe", cell: (row) => row.probe ?? "No (default probe)" },
              { header: "Probe path", cell: (row) => probePathFor(gateway, row) },
            ]}
          />
          {settings && (
            <BackendSettingsPanel
              settings={settings}
              onClose={() => setSettingsPanel(null)}
              onSave={(port) => {
                const problem = run(saveBackendPort(sim, gateway.name, settings.name, port, nowIso()), `Successfully updated backend settings '${settings.name}'.`);
                if (!problem) {
                  setSettingsPanel(null);
                }
                return problem;
              }}
            />
          )}
        </>
      )}
      {page === "listeners" && (
        <DataTable
          variant="azure"
          label="Listeners"
          rows={gateway.listeners}
          rowKey={(row) => row.name}
          columns={[
            { header: "Name", cell: (row) => row.name, text: (row) => row.name },
            { header: "Protocol", cell: (row) => row.protocol },
            { header: "Port", cell: (row) => String(row.port) },
            { header: "Associated rule", cell: (row) => gateway.rules.find((rule) => rule.listener === row.name)?.name ?? "-" },
            { header: "Frontend IP", cell: () => `Public (${frontend})` },
          ]}
        />
      )}
      {page === "rules" && (
        <DataTable
          variant="azure"
          label="Rules"
          rows={gateway.rules}
          rowKey={(row) => row.name}
          columns={[
            { header: "Name", cell: (row) => row.name, text: (row) => row.name },
            { header: "Priority", cell: (row) => String(row.priority) },
            { header: "Listener", cell: (row) => row.listener },
            { header: "Backend pool", cell: (row) => row.pool },
            { header: "Backend settings", cell: (row) => row.settings },
          ]}
        />
      )}
      {page === "probes" && (
        <>
          <CommandBar>
            <Command label="+ Add" onClick={() => setProbePanel(true)} />
            {refreshCommand}
          </CommandBar>
          <div className="mb-4">
            <Alert kind="info">Backend settings without a custom probe use the default probe: GET / on the backend port, every 30 seconds.</Alert>
          </div>
          <DataTable
            variant="azure"
            label="Health probes"
            rows={gateway.probes}
            rowKey={(row) => row.name}
            columns={[
              { header: "Name", cell: (row) => row.name, text: (row) => row.name },
              { header: "Protocol", cell: (row) => row.protocol },
              { header: "Host", cell: (row) => row.host },
              { header: "Path", cell: (row) => row.path },
              { header: "Interval", cell: (row) => `${row.interval} s` },
              { header: "Used by", cell: (row) => gateway.settings.filter((item) => item.probe === row.name).map((item) => item.name).join(", ") || "-" },
              {
                header: "Actions",
                cell: (row) => (
                  <button type="button" aria-label={`Delete probe ${row.name}`} onClick={() => setError(run(deleteHealthProbe(sim, gateway.name, row.name, nowIso()), `Deleted health probe '${row.name}'.`))} className="grid size-7 place-items-center rounded text-[#b52b3a] hover:bg-[#fff3f4]">
                    <TrashIcon width={14} height={14} />
                  </button>
                ),
              },
            ]}
            emptyTitle="No custom health probes"
          />
          {probePanel && (
            <ProbePanel
              gateway={gateway}
              onClose={() => setProbePanel(false)}
              onSave={(input) => {
                const problem = run(addHealthProbe(sim, gateway.name, input, nowIso()), `Successfully added health probe '${input.name.trim()}'.`);
                if (!problem) {
                  setProbePanel(false);
                }
                return problem;
              }}
            />
          )}
        </>
      )}
      {page === "health" && (
        <>
          <CommandBar>{refreshCommand}</CommandBar>
          <DataTable
            variant="azure"
            label="Backend health"
            rows={health}
            rowKey={(row) => `${row.pool}-${row.settings}-${row.target}`}
            minWidth={820}
            columns={[
              { header: "Server (IP address)", cell: (row) => row.address, text: (row) => row.address },
              { header: "Name", cell: (row) => row.target },
              { header: "Status", cell: (row) => <StatusIndicator tone={row.healthy ? "ok" : "error"}>{row.healthy ? "Healthy" : "Unhealthy"}</StatusIndicator> },
              { header: "Details", cell: (row) => <span className="block max-w-[420px] whitespace-normal">{row.details}</span> },
              { header: "Backend pool", cell: (row) => row.pool },
              { header: "Backend settings", cell: (row) => row.settings },
            ]}
            emptyTitle="No backend servers"
            emptyBody="Add VMs to the backend pool to see their health here."
          />
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Network Watcher                                                        */
/* ---------------------------------------------------------------------- */

function NetworkWatcherView({ sim, page, go, onRun }: { sim: ThreeTierState; page: NwPage; go: Go; onRun: (input: ConnectionInput) => { error: string | null; run: ConnectionRun | null } }) {
  const [input, setInput] = useState<ConnectionInput>(() => ({
    sourceType: "vm",
    source: sim.vms[0]?.name ?? "",
    destinationType: "manual",
    destination: "",
    protocol: "TCP",
    port: "80",
  }));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConnectionRun | null>(null);
  const set = (change: Partial<ConnectionInput>) => setInput((current) => ({ ...current, ...change }));
  const gatewayIp = sim.gateways[0] ? gatewayFrontendIp(sim.gateways[0]) : null;
  const sqlName = sim.sqlServers[0] ? serverFqdn(sim.sqlServers[0].name) : null;
  const peIp = sim.privateEndpoints[0]?.ip ?? null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const outcome = onRun(input);
    setError(outcome.error);
    setResult(outcome.run);
  }

  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: NW_LABEL }]} />
      <PageHeading title={`${NW_LABEL} | ${NW_PAGE_LABEL[page]}`} description="Network Watcher" />
      {page === "overview" && (
        <>
          <p className="mb-4 max-w-3xl text-[13px] leading-5 text-[#334a68]">
            Network Watcher is turned on automatically for each region that has a virtual network. Use Connection troubleshoot to test whether one resource can reach another, and which network security group rule decides.
          </p>
          <DataTable
            variant="azure"
            label="Network Watcher instances"
            rows={[{ name: "NetworkWatcher_eastus", region: REGION_LABEL }]}
            rowKey={(row) => row.name}
            columns={[
              { header: "Name", cell: (row) => row.name, text: (row) => row.name },
              { header: "Region", cell: (row) => row.region },
              { header: "Resource group", cell: () => "NetworkWatcherRG" },
              { header: "Status", cell: () => <StatusIndicator tone="ok">Enabled</StatusIndicator> },
            ]}
          />
          <div className="mt-4">
            <Button variant="primary" onClick={() => go({ name: "nw", page: "connection" })}>
              Open Connection troubleshoot
            </Button>
          </div>
        </>
      )}
      {page === "connection" && (
        <>
          <form onSubmit={submit} noValidate>
            <FormSection title="Source" description="The simulated Internet client stands in for a visitor's browser. Real Connection troubleshoot starts from an Azure resource.">
              <Field id="cx-source-type" label="Source type">
                <Select
                  id="cx-source-type"
                  value={input.sourceType}
                  onChange={(value) => {
                    const sourceType = value as SourceType;
                    set({ sourceType, source: sourceType === "vm" ? (sim.vms[0]?.name ?? "") : sourceType === "gateway" ? (sim.gateways[0]?.name ?? "") : "" });
                  }}
                  options={[
                    { value: "vm", label: "Virtual machine" },
                    { value: "gateway", label: "Application gateway" },
                    { value: "internet", label: "Internet (simulated client)" },
                  ]}
                />
              </Field>
              {input.sourceType === "vm" && (
                <Field id="cx-source-vm" label="Source virtual machine">
                  <Select id="cx-source-vm" value={input.source} onChange={(source) => set({ source })} options={[{ value: "", label: "Select a virtual machine" }, ...sim.vms.map((vm) => ({ value: vm.name, label: `${vm.name} (${vm.privateIp})` }))]} />
                </Field>
              )}
              {input.sourceType === "gateway" && (
                <Field id="cx-source-gw" label="Source application gateway">
                  <Select id="cx-source-gw" value={input.source} onChange={(source) => set({ source })} options={[{ value: "", label: "Select an application gateway" }, ...sim.gateways.map((gw) => ({ value: gw.name, label: gw.name }))]} />
                </Field>
              )}
            </FormSection>
            <FormSection title="Destination">
              <RadioRow
                label="Destination type"
                name="cx-destination-type"
                value={input.destinationType}
                onChange={(destinationType: "vm" | "manual") => set({ destinationType, destination: destinationType === "vm" ? (sim.vms[0]?.name ?? "") : "" })}
                options={[
                  { value: "vm", label: "Select a virtual machine" },
                  { value: "manual", label: "Enter manually" },
                ]}
              />
              {input.destinationType === "vm" ? (
                <Field id="cx-dest-vm" label="Destination virtual machine">
                  <Select id="cx-dest-vm" value={input.destination} onChange={(destination) => set({ destination })} options={[{ value: "", label: "Select a virtual machine" }, ...sim.vms.map((vm) => ({ value: vm.name, label: vm.name }))]} />
                </Field>
              ) : (
                <>
                  <Field id="cx-dest" label="URI, FQDN or IP address">
                    <TextInput id="cx-dest" value={input.destination} onChange={(event) => set({ destination: event.target.value })} placeholder="10.10.2.4 or myserver.database.windows.net" autoComplete="off" spellCheck={false} />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    {gatewayIp && (
                      <Button variant="ghost" onClick={() => set({ destination: gatewayIp })}>
                        Use gateway frontend IP ({gatewayIp})
                      </Button>
                    )}
                    {peIp && (
                      <Button variant="ghost" onClick={() => set({ destination: peIp })}>
                        Use private endpoint IP ({peIp})
                      </Button>
                    )}
                    {sqlName && (
                      <Button variant="ghost" onClick={() => set({ destination: sqlName })}>
                        Use SQL server name
                      </Button>
                    )}
                  </div>
                </>
              )}
            </FormSection>
            <FormSection title="Probe settings">
              <ReadOnlyField id="cx-ip-version" label="Preferred IP version" value="IPv4" />
              <RadioRow label="Protocol" name="cx-protocol" value={input.protocol} onChange={(protocol: "TCP" | "ICMP") => set({ protocol })} options={[{ value: "TCP", label: "TCP" }, { value: "ICMP", label: "ICMP" }]} />
              {input.protocol === "TCP" && (
                <Field id="cx-port" label="Destination port">
                  <TextInput id="cx-port" value={input.port} onChange={(event) => set({ port: event.target.value })} inputMode="numeric" autoComplete="off" />
                </Field>
              )}
              <ReadOnlyField id="cx-source-port" label="Source port (optional)" value="" />
            </FormSection>
            <FormSection title="Connection diagnostic">
              <p className="text-[13px] font-semibold">Diagnostic tests</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {["Connectivity", "NSG diagnostic", "Next hop", "Port scanner"].map((label) => (
                  <Checkbox key={label} label={label} checked onChange={() => undefined} disabled />
                ))}
              </div>
            </FormSection>
            {error && (
              <div className="mt-4">
                <Alert kind="error">{error}</Alert>
              </div>
            )}
            <div className="mt-4">
              <Button type="submit" variant="primary">
                Run diagnostic tests
              </Button>
            </div>
          </form>
          {result && <ConnectionResult run={result} />}
          {sim.runs.length > 0 && (
            <Card title="Previous tests" description="Simulated history for this lab session." className="mt-4">
              <div className="border-t border-[#eef2f7]">
                <DataTable
                  variant="azure"
                  label="Previous tests"
                  rows={[...sim.runs].reverse()}
                  rowKey={(row) => String(row.id)}
                  minWidth={720}
                  columns={[
                    { header: "Source", cell: (row) => row.sourceLabel, text: (row) => row.sourceLabel },
                    { header: "Destination", cell: (row) => row.destinationLabel, text: (row) => row.destinationLabel },
                    { header: "Port", cell: (row) => (row.protocol === "TCP" ? String(row.port) : "ICMP") },
                    { header: "Result", cell: (row) => <StatusIndicator tone={row.reachable ? "ok" : "error"}>{row.reachable ? "Reachable" : "Unreachable"}</StatusIndicator> },
                    { header: "Lab path", cell: (row) => PATH_CHECKS.find((check) => check.id === row.check)?.label ?? "-" },
                  ]}
                />
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function ConnectionResult({ run }: { run: ConnectionRun }) {
  return (
    <section aria-label="Connection troubleshoot results" className="mt-4 rounded-xl border border-[#d7e2f2] bg-white">
      <div className="px-5 pb-3 pt-4">
        <h2 className="font-[family-name:var(--font-inter)] text-[17px] font-bold">Results</h2>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-semibold">Connectivity test:</span>
          <StatusIndicator tone={run.reachable ? "ok" : "error"}>{run.reachable ? "Reachable" : "Unreachable"}</StatusIndicator>
        </div>
        <p className="mt-2 text-[13px] leading-5 text-[#334a68]">{run.summary}</p>
      </div>
      <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-4">
        <KeyValue label="Source">{run.sourceLabel}</KeyValue>
        <KeyValue label="Destination">{run.destinationLabel}</KeyValue>
        <KeyValue label="Resolved IP">{run.resolvedIp ?? "-"}</KeyValue>
        <KeyValue label="Port">{run.protocol === "TCP" ? String(run.port) : "ICMP"}</KeyValue>
      </dl>
      <div className="overflow-x-auto border-t border-[#eef2f7]">
        <table aria-label="Hops" className="w-full min-w-[620px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="px-5 py-2">Hop</th>
              <th scope="col" className="px-3 py-2">Type</th>
              <th scope="col" className="px-3 py-2">IP address</th>
              <th scope="col" className="px-3 py-2">Status</th>
              <th scope="col" className="px-3 py-2">Issues</th>
            </tr>
          </thead>
          <tbody>
            {run.hops.map((hop, index) => (
              <tr key={`${hop.name}-${index}`} className="border-b border-[#eef2f7] last:border-b-0">
                <td className="px-5 py-2">{hop.name}</td>
                <td className="px-3 py-2">{hop.type}</td>
                <td className="px-3 py-2 font-mono text-[12.5px]">{hop.address}</td>
                <td className="px-3 py-2">
                  <StatusIndicator tone={hop.status === "Healthy" ? "ok" : "error"}>{hop.status}</StatusIndicator>
                </td>
                <td className="px-3 py-2">{hop.issue || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="overflow-x-auto border-t border-[#eef2f7]">
        <p className="px-5 pt-3 text-[13px] font-semibold">NSG diagnostic</p>
        <table aria-label="NSG diagnostic" className="mt-1 w-full min-w-[620px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
              <th scope="col" className="px-5 py-2">Network security group</th>
              <th scope="col" className="px-3 py-2">Applied to</th>
              <th scope="col" className="px-3 py-2">Direction</th>
              <th scope="col" className="px-3 py-2">Matched rule</th>
              <th scope="col" className="px-3 py-2">Priority</th>
              <th scope="col" className="px-3 py-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {run.rules.map((hit, index) => (
              <tr key={`${hit.nsg}-${hit.rule}-${index}`} className="border-b border-[#eef2f7] last:border-b-0">
                <td className="px-5 py-2">{hit.nsg}</td>
                <td className="px-3 py-2">{hit.attachedTo}</td>
                <td className="px-3 py-2">{hit.direction}</td>
                <td className="px-3 py-2">{hit.rule}</td>
                <td className="px-3 py-2">{hit.priority}</td>
                <td className="px-3 py-2">
                  <ActionPill action={hit.action} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {run.rules.length === 0 && <p className="px-5 py-3 text-[12.5px] text-[#536780]">No network security group rule was evaluated on this path.</p>}
      </div>
      {run.notes.length > 0 && (
        <ul className="list-disc space-y-1 border-t border-[#eef2f7] py-3 pl-9 pr-5 text-[12.5px] leading-5 text-[#334a68]">
          {run.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
