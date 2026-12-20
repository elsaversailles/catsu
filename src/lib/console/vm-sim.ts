import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Azure Virtual Machines and Azure
 * Monitor that Lab 5 uses: creating a VM and the resources that come with it,
 * network security group (NSG) inbound rules, starting and stopping, resizing,
 * a deterministic week of CPU metrics and a metric alert rule. Every action
 * returns a new state or an error worded like the portal's.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription (simulated)";
export const SUBSCRIPTION_ID = "00000000-1111-2222-3333-444444444444";
/** The learner's simulated public IP address, used for "My IP address". */
export const LEARNER_IP = "203.0.113.25";
/** A stranger on the internet, used to check whether a port is open to everyone. */
const INTERNET_PROBE = "198.51.100.7";
export const HOURS_PER_MONTH = 730;
export const REQUESTED_SIZE = "Standard_D4s_v5";
export const RIGHT_SIZES = ["Standard_B1ms", "Standard_B2s"];
export const DEFAULT_RESOURCE_GROUP = "rg-portfolio-labs";

export const AZURE_REGIONS = [
  { code: "eastus", name: "East US" },
  { code: "westeurope", name: "West Europe" },
  { code: "southeastasia", name: "Southeast Asia" },
] as const;

export type AzureRegion = (typeof AZURE_REGIONS)[number]["code"];
export const regionName = (code: string) => AZURE_REGIONS.find((region) => region.code === code)?.name ?? code;

export interface VmSize {
  name: string;
  /** "D4s v5": the short name the pricing page uses. */
  short: string;
  type: string;
  vcpus: number;
  memoryGiB: number;
  dataDisks: number;
  maxIops: number;
  tempStorageGiB: number;
  /** Simulated pay-as-you-go Linux price, USD per hour. */
  price: number;
}

export const VM_SIZES: VmSize[] = [
  { name: "Standard_B1s", short: "B1s", type: "General purpose", vcpus: 1, memoryGiB: 1, dataDisks: 2, maxIops: 320, tempStorageGiB: 4, price: 0.0104 },
  { name: "Standard_B1ms", short: "B1ms", type: "General purpose", vcpus: 1, memoryGiB: 2, dataDisks: 2, maxIops: 640, tempStorageGiB: 4, price: 0.0207 },
  { name: "Standard_B2s", short: "B2s", type: "General purpose", vcpus: 2, memoryGiB: 4, dataDisks: 4, maxIops: 1280, tempStorageGiB: 8, price: 0.0416 },
  { name: "Standard_D2s_v5", short: "D2s v5", type: "General purpose", vcpus: 2, memoryGiB: 8, dataDisks: 4, maxIops: 3750, tempStorageGiB: 0, price: 0.096 },
  { name: "Standard_D4s_v5", short: "D4s v5", type: "General purpose", vcpus: 4, memoryGiB: 16, dataDisks: 8, maxIops: 6400, tempStorageGiB: 0, price: 0.192 },
];

export const findSize = (name: string) => VM_SIZES.find((size) => size.name === name);
export const monthlyCost = (size: string) => (findSize(size)?.price ?? 0) * HOURS_PER_MONTH;
export const money = (value: number) => `$${value.toFixed(2)}`;
export const sizeLabel = (size: VmSize) =>
  `${size.name} - ${size.vcpus} vcpu${size.vcpus === 1 ? "" : "s"}, ${size.memoryGiB} GiB memory (${money(size.price * HOURS_PER_MONTH)}/month)`;

export interface VmImage {
  id: string;
  name: string;
  publisher: string;
  offer: string;
  os: string;
  disabled?: boolean;
}

export const IMAGES: VmImage[] = [
  { id: "ubuntu-24_04-lts", name: "Ubuntu Server 24.04 LTS - x64 Gen2", publisher: "canonical", offer: "ubuntu-24_04-lts", os: "Linux (ubuntu 24.04)" },
  { id: "ubuntu-22_04-lts", name: "Ubuntu Server 22.04 LTS - x64 Gen2", publisher: "canonical", offer: "0001-com-ubuntu-server-jammy", os: "Linux (ubuntu 22.04)" },
  { id: "debian-12", name: "Debian 12 \"Bookworm\" - x64 Gen2", publisher: "debian", offer: "debian-12", os: "Linux (debian 12)" },
  { id: "windows-2022", name: "Windows Server 2022 Datacenter: Azure Edition - x64 Gen2", publisher: "microsoftwindowsserver", offer: "windowsserver", os: "Windows", disabled: true },
];

export const findImage = (id: string) => IMAGES.find((image) => image.id === id);

/* ---------------------------------------------------------------------- */
/* State                                                                  */
/* ---------------------------------------------------------------------- */

export type NsgSourceType = "Any" | "IP Addresses" | "My IP address" | "Service Tag";
export type NsgProtocol = "Any" | "TCP" | "UDP" | "ICMPv4";
export type NsgService = "Custom" | "HTTP" | "HTTPS" | "SSH";
export const SERVICE_TAGS = ["Internet", "VirtualNetwork", "AzureLoadBalancer"] as const;

export const SERVICES: Record<Exclude<NsgService, "Custom">, { port: string; protocol: NsgProtocol }> = {
  HTTP: { port: "80", protocol: "TCP" },
  HTTPS: { port: "443", protocol: "TCP" },
  SSH: { port: "22", protocol: "TCP" },
};

export interface NsgRule {
  name: string;
  priority: number;
  sourceType: NsgSourceType;
  /** "Any", a service tag, or a comma-separated list of IPs/CIDR ranges. */
  source: string;
  sourcePorts: string;
  /** "*" or a comma-separated list of ports and ranges. */
  ports: string;
  protocol: NsgProtocol;
  action: "Allow" | "Deny";
  description: string;
  /** Default rules can't be edited or deleted. */
  builtIn?: boolean;
}

export type VmPowerState = "Running" | "Stopped (deallocated)";

export interface Vm {
  name: string;
  resourceGroup: string;
  region: AzureRegion;
  imageId: string;
  size: string;
  /** The size the VM was created with. */
  createdSize: string;
  /** The public inbound ports chosen on the Basics tab. */
  createdPorts: InboundPort[];
  status: VmPowerState;
  authType: "ssh" | "password";
  username: string;
  keyName: string | null;
  publicIp: string;
  privateIp: string;
  nicName: string;
  nsgName: string;
  vnetName: string;
  osDiskName: string;
  deploymentName: string;
  inbound: NsgRule[];
  /** Simulated minutes of platform metrics. */
  dataMinutes: number;
  /** Which size was active from which minute, for CPU scaling. */
  sizeHistory: Array<{ fromMinute: number; size: string }>;
  weekReviewed: boolean;
  createdAt: string;
}

export type AlertOperator = "GreaterThan" | "GreaterThanOrEqual" | "LessThan" | "LessThanOrEqual";
export type AlertAggregation = "Average" | "Maximum" | "Minimum" | "Total" | "Count";

export const OPERATORS: Record<AlertOperator, { label: string; text: string }> = {
  GreaterThan: { label: "Greater than", text: "greater than" },
  GreaterThanOrEqual: { label: "Greater than or equal to", text: "greater than or equal to" },
  LessThan: { label: "Less than", text: "less than" },
  LessThanOrEqual: { label: "Less than or equal to", text: "less than or equal to" },
};

export const SIGNALS = ["Percentage CPU", "Available Memory Bytes", "Network In Total", "Network Out Total", "Disk Read Bytes"] as const;
export type Signal = (typeof SIGNALS)[number];

export const SEVERITIES = ["0 - Critical", "1 - Error", "2 - Warning", "3 - Informational", "4 - Verbose"] as const;

export interface ActionGroup {
  name: string;
  displayName: string;
  email: string | null;
}

export interface AlertRule {
  name: string;
  vmName: string;
  resourceGroup: string;
  signal: Signal;
  aggregation: AlertAggregation;
  operator: AlertOperator;
  threshold: number;
  frequencyMinutes: number;
  windowMinutes: number;
  actionGroup: string | null;
  severity: number;
  description: string;
  enabled: boolean;
  autoResolve: boolean;
  createdAt: string;
}

export interface ActivityEntry {
  operation: string;
  resource: string;
  status: "Succeeded" | "Failed";
  time: string;
}

export interface VmState {
  resourceGroups: string[];
  vms: Vm[];
  alertRules: AlertRule[];
  actionGroups: ActionGroup[];
  activity: ActivityEntry[];
  counter: number;
}

export type VmResult = { ok: true; state: VmState } | { ok: false; error: string };

const ok = (state: VmState): VmResult => ({ ok: true, state });
const fail = (error: string): VmResult => ({ ok: false, error });

const hex = (seed: number, length: number) => {
  let out = "";
  let value = seed * 2654435761;
  for (let index = 0; index < length; index += 1) {
    value = (value * 1103515245 + 12345) % 2147483648;
    out += (value % 16).toString(16);
  }
  return out;
};

export function createInitialVmState(): VmState {
  return {
    resourceGroups: [DEFAULT_RESOURCE_GROUP],
    vms: [],
    alertRules: [],
    actionGroups: [],
    activity: [],
    counter: 0,
  };
}

export const findVm = (state: VmState, name: string) => state.vms.find((vm) => vm.name === name);
export const vmAlertRules = (state: VmState, vmName: string) => state.alertRules.filter((rule) => rule.vmName === vmName);

const log = (state: VmState, operation: string, resource: string, time: string): ActivityEntry[] => [
  { operation, resource, status: "Succeeded", time },
  ...state.activity,
];

/* ---------------------------------------------------------------------- */
/* IP helpers and rule evaluation                                         */
/* ---------------------------------------------------------------------- */

function parseIpv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
    return null;
  }
  return parts.reduce((total, part) => total * 256 + Number(part), 0);
}

/** An IPv4 address or CIDR range, like 203.0.113.25 or 10.0.0.0/24. */
export function isValidAddress(value: string): boolean {
  const [ip, bits, extra] = value.trim().split("/");
  if (extra !== undefined || parseIpv4(ip) === null) {
    return false;
  }
  return bits === undefined || (/^\d{1,2}$/.test(bits) && Number(bits) <= 32);
}

export function addressIncludes(range: string, ip: string): boolean {
  const [base, bits = "32"] = range.trim().split("/");
  const start = parseIpv4(base);
  const address = parseIpv4(ip);
  if (start === null || address === null) {
    return false;
  }
  const size = 2 ** (32 - Number(bits));
  return Math.floor(start / size) === Math.floor(address / size);
}

function sourceIncludes(rule: NsgRule, ip: string): boolean {
  if (rule.source === "Any" || rule.source === "*" || rule.source === "Internet") {
    return true;
  }
  if (rule.sourceType === "Service Tag") {
    return false;
  }
  return rule.source.split(",").some((part) => addressIncludes(part, ip));
}

export function portsInclude(ports: string, port: number): boolean {
  if (ports.trim() === "*") {
    return true;
  }
  return ports.split(",").some((part) => {
    const [from, to] = part.trim().split("-").map(Number);
    return port >= from && port <= (to ?? from);
  });
}

export const sortedRules = (rules: NsgRule[]) => [...rules].sort((a, b) => a.priority - b.priority);

/** The rule that decides whether `ip` reaches TCP `port`: the matching rule with the lowest priority number. */
export function decidingRule(rules: NsgRule[], port: number, ip = INTERNET_PROBE): NsgRule | undefined {
  return sortedRules(rules).find(
    (rule) => (rule.protocol === "Any" || rule.protocol === "TCP") && portsInclude(rule.ports, port) && sourceIncludes(rule, ip),
  );
}

/** Whether a stranger on the internet can reach a TCP port on the VM. */
export function portOpenToInternet(rules: NsgRule[], port: number): boolean {
  return decidingRule(rules, port)?.action === "Allow";
}

const DEFAULT_RULES: NsgRule[] = [
  { name: "AllowVnetInBound", priority: 65000, sourceType: "Service Tag", source: "VirtualNetwork", sourcePorts: "*", ports: "*", protocol: "Any", action: "Allow", description: "Allow inbound traffic from all VMs in VNET", builtIn: true },
  { name: "AllowAzureLoadBalancerInBound", priority: 65001, sourceType: "Service Tag", source: "AzureLoadBalancer", sourcePorts: "*", ports: "*", protocol: "Any", action: "Allow", description: "Allow inbound traffic from azure load balancer", builtIn: true },
  { name: "DenyAllInBound", priority: 65500, sourceType: "Any", source: "Any", sourcePorts: "*", ports: "*", protocol: "Any", action: "Deny", description: "Deny all inbound traffic", builtIn: true },
];

/* ---------------------------------------------------------------------- */
/* Name validation                                                        */
/* ---------------------------------------------------------------------- */

export function validateVmName(state: VmState, name: string, resourceGroup: string): string | null {
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length > 64) {
    return "The value must be between 1 and 64 characters long.";
  }
  if (/[^A-Za-z0-9._-]/.test(name)) {
    return "Virtual machine name cannot contain non-ASCII or special characters.";
  }
  if (name.startsWith("_") || /[.-]$/.test(name)) {
    return "Virtual machine name cannot begin with '_' or end with '.' or '-'.";
  }
  if (/^\d+$/.test(name)) {
    return "Virtual machine name cannot contain only numbers.";
  }
  if (state.vms.some((vm) => vm.resourceGroup === resourceGroup && vm.name.toLowerCase() === name.toLowerCase())) {
    return `A virtual machine named '${name}' already exists in resource group '${resourceGroup}'.`;
  }
  return null;
}

export function validateResourceGroupName(state: VmState, name: string): string | null {
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length > 90 || !/^[\w.()-]+$/.test(name) || name.endsWith(".")) {
    return "Resource group names only allow alphanumeric characters, periods, underscores, hyphens and parenthesis and cannot end in a period.";
  }
  if (state.resourceGroups.some((group) => group.toLowerCase() === name.toLowerCase())) {
    return "A resource group with this name already exists.";
  }
  return null;
}

const RESERVED_USERNAMES = ["admin", "administrator", "root", "guest", "test", "user", "sys", "support", "owner", "azureadmin"];

export function validateUsername(name: string): string | null {
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length > 64) {
    return "The value must be between 1 and 64 characters long.";
  }
  if (!/^[a-z_][a-z0-9_-]*$/i.test(name)) {
    return "Username must only contain letters, numbers, hyphens, and underscores and may not start with a hyphen or number.";
  }
  if (RESERVED_USERNAMES.includes(name.toLowerCase())) {
    return "The specified username is reserved. Choose a different value.";
  }
  return null;
}

export function validatePassword(password: string, confirm: string): string | null {
  if (password.length < 12 || password.length > 72) {
    return "The value must be between 12 and 72 characters long.";
  }
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  if (classes < 3) {
    return "Password must have 3 of the following: 1 lower case character, 1 upper case character, 1 number, and 1 special character.";
  }
  if (password !== confirm) {
    return "Password and confirm password must match.";
  }
  return null;
}

export function validateKeyName(name: string): string | null {
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length > 128 || !/^[A-Za-z0-9][\w.-]*$/.test(name) || /[.-]$/.test(name)) {
    return "The name must begin with a letter or number, end with a letter, number or underscore, and may contain only letters, numbers, underscores, periods, or hyphens.";
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Creating a VM                                                          */
/* ---------------------------------------------------------------------- */

export type InboundPort = "HTTP" | "HTTPS" | "SSH";

export interface CreateVmInput {
  name: string;
  resourceGroup: string;
  /** True when the resource group is created with the VM. */
  newResourceGroup: boolean;
  region: AzureRegion;
  imageId: string;
  size: string;
  authType: "ssh" | "password";
  username: string;
  password: string;
  confirmPassword: string;
  keyName: string;
  publicInbound: "none" | "selected";
  ports: InboundPort[];
}

export interface CreateVmErrors {
  name: string | null;
  resourceGroup: string | null;
  username: string | null;
  password: string | null;
  keyName: string | null;
  ports: string | null;
  image: string | null;
  size: string | null;
}

export function validateCreateVm(state: VmState, input: CreateVmInput): CreateVmErrors {
  const resourceGroup = input.newResourceGroup
    ? validateResourceGroupName(state, input.resourceGroup)
    : state.resourceGroups.includes(input.resourceGroup)
      ? null
      : "The value must not be empty.";
  const image = findImage(input.imageId);
  return {
    name: validateVmName(state, input.name, input.resourceGroup),
    resourceGroup,
    username: validateUsername(input.username),
    password: input.authType === "password" ? validatePassword(input.password, input.confirmPassword) : null,
    keyName: input.authType === "ssh" ? validateKeyName(input.keyName) : null,
    ports: input.publicInbound === "selected" && input.ports.length === 0 ? "Select at least one inbound port." : null,
    image: !image || image.disabled ? "Select an image." : null,
    size: findSize(input.size) ? null : "Select a size.",
  };
}

export const firstError = (errors: CreateVmErrors) => Object.values(errors).find((error) => error !== null) ?? null;

const PORT_ORDER: InboundPort[] = ["SSH", "HTTP", "HTTPS"];
const PORT_PRIORITY: Record<InboundPort, number> = { SSH: 300, HTTP: 320, HTTPS: 340 };

export const deploymentStamp = (now: string) => now.replace(/\D/g, "").slice(0, 14);

export function createVm(state: VmState, input: CreateVmInput, now: string): VmResult {
  const error = firstError(validateCreateVm(state, input));
  if (error) {
    return fail(error);
  }
  const counter = state.counter + 1;
  const index = state.vms.length;
  const name = input.name;
  const image = findImage(input.imageId)!;
  const inbound: NsgRule[] = [];
  if (input.publicInbound === "selected") {
    for (const port of PORT_ORDER.filter((item) => input.ports.includes(item))) {
      inbound.push({
        name: port,
        priority: PORT_PRIORITY[port],
        sourceType: "Any",
        source: "Any",
        sourcePorts: "*",
        ports: SERVICES[port].port,
        protocol: "TCP",
        action: "Allow",
        description: "",
      });
    }
  }
  const vm: Vm = {
    name,
    resourceGroup: input.resourceGroup,
    region: input.region,
    imageId: input.imageId,
    size: input.size,
    createdSize: input.size,
    createdPorts: input.publicInbound === "selected" ? [...input.ports] : [],
    status: "Running",
    authType: input.authType,
    username: input.username,
    keyName: input.authType === "ssh" ? input.keyName : null,
    publicIp: `20.${115 + index}.${42 + index * 3}.${187 + index}`,
    privateIp: `10.0.0.${4 + index}`,
    nicName: `${name}${100 + (counter * 37) % 900}`.slice(0, 80),
    nsgName: `${name}-nsg`,
    vnetName: `${name}-vnet`,
    osDiskName: `${name}_OsDisk_1_${hex(counter, 32)}`,
    deploymentName: `CreateVm-${image.publisher}.${image.offer}-server-${deploymentStamp(now)}`,
    inbound: [...inbound, ...DEFAULT_RULES],
    // About an hour of datapoints by the time the learner opens the VM.
    dataMinutes: 60,
    sizeHistory: [{ fromMinute: 0, size: input.size }],
    weekReviewed: false,
    createdAt: now,
  };
  return ok({
    ...state,
    counter,
    resourceGroups: input.newResourceGroup ? [...state.resourceGroups, input.resourceGroup] : state.resourceGroups,
    vms: [...state.vms, vm],
    activity: log(state, "Create or Update Virtual Machine", name, now),
  });
}

/** The resources a VM deployment creates, as the deployment page lists them. */
export function deploymentResources(vm: Vm): Array<{ name: string; type: string }> {
  return [
    ...(vm.keyName ? [{ name: vm.keyName, type: "Microsoft.Compute/sshPublicKeys" }] : []),
    { name: `${vm.name}-ip`, type: "Microsoft.Network/publicIpAddresses" },
    { name: vm.nsgName, type: "Microsoft.Network/networkSecurityGroups" },
    { name: vm.vnetName, type: "Microsoft.Network/virtualNetworks" },
    { name: vm.nicName, type: "Microsoft.Network/networkInterfaces" },
    { name: vm.name, type: "Microsoft.Compute/virtualMachines" },
    { name: vm.osDiskName, type: "Microsoft.Compute/disks" },
  ];
}

function updateVm(state: VmState, name: string, patch: (vm: Vm) => Vm | string): VmResult {
  const vm = findVm(state, name);
  if (!vm) {
    return fail(`The Resource 'Microsoft.Compute/virtualMachines/${name}' was not found.`);
  }
  const next = patch(vm);
  if (typeof next === "string") {
    return fail(next);
  }
  return ok({ ...state, vms: state.vms.map((item) => (item.name === name ? next : item)) });
}

const withLog = (result: VmResult, operation: string, resource: string, now: string): VmResult =>
  result.ok ? ok({ ...result.state, activity: log(result.state, operation, resource, now) }) : result;

/* ---------------------------------------------------------------------- */
/* Power state                                                            */
/* ---------------------------------------------------------------------- */

export function stopVm(state: VmState, name: string, now: string): VmResult {
  return withLog(
    updateVm(state, name, (vm) =>
      vm.status !== "Running" ? `The virtual machine '${name}' is already stopped.` : { ...vm, status: "Stopped (deallocated)" },
    ),
    "Deallocate Virtual Machine",
    name,
    now,
  );
}

export function startVm(state: VmState, name: string, now: string): VmResult {
  return withLog(
    updateVm(state, name, (vm) => (vm.status === "Running" ? `The virtual machine '${name}' is already running.` : { ...vm, status: "Running" })),
    "Start Virtual Machine",
    name,
    now,
  );
}

export function restartVm(state: VmState, name: string, now: string): VmResult {
  return withLog(
    updateVm(state, name, (vm) => (vm.status !== "Running" ? `Cannot restart '${name}' because it is not running. Start it instead.` : vm)),
    "Restart Virtual Machine",
    name,
    now,
  );
}

/* ---------------------------------------------------------------------- */
/* Resizing                                                               */
/* ---------------------------------------------------------------------- */

export const RESIZE_RESTART_WARNING = "If the virtual machine is currently running, changing its size will cause it to be restarted.";

export function resizeVm(state: VmState, name: string, size: string, now: string): VmResult {
  if (!findSize(size)) {
    return fail("Select a size.");
  }
  return withLog(
    updateVm(state, name, (vm) =>
      vm.size === size
        ? `The virtual machine '${name}' is already size ${size}. Select a different size.`
        : { ...vm, size, sizeHistory: [...vm.sizeHistory, { fromMinute: vm.dataMinutes, size }] },
    ),
    "Create or Update Virtual Machine",
    name,
    now,
  );
}

/* ---------------------------------------------------------------------- */
/* NSG inbound rules                                                      */
/* ---------------------------------------------------------------------- */

export interface RuleInput {
  name: string;
  priority: string;
  sourceType: NsgSourceType;
  /** CIDR list for IP Addresses, tag for Service Tag; ignored for Any. */
  source: string;
  sourcePorts: string;
  service: NsgService;
  ports: string;
  protocol: NsgProtocol;
  action: "Allow" | "Deny";
  description: string;
}

const RULE_NAME = /^[A-Za-z0-9](?:[\w.-]{0,78}[\w])?$/;

function validPortList(value: string): boolean {
  if (value.trim() === "*") {
    return true;
  }
  return value.split(",").every((part) => {
    const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part.trim());
    if (!match) return false;
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    return from <= 65535 && to <= 65535 && from <= to;
  });
}

export function resolveRule(input: RuleInput): NsgRule {
  const service = input.service === "Custom" ? null : SERVICES[input.service];
  const source =
    input.sourceType === "Any"
      ? "Any"
      : input.sourceType === "My IP address"
        ? LEARNER_IP
        : input.source
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .join(",");
  return {
    name: input.name.trim(),
    priority: Number(input.priority),
    sourceType: input.sourceType,
    source,
    sourcePorts: input.sourcePorts.trim(),
    ports: service ? service.port : input.ports.replace(/\s/g, ""),
    protocol: service ? service.protocol : input.protocol,
    action: input.action,
    description: input.description,
  };
}

/** Validates a rule against the other inbound rules. `original` is the rule being edited. */
export function validateRule(rules: NsgRule[], input: RuleInput, original?: string): string | null {
  const name = input.name.trim();
  if (!name) {
    return "Name: The value must not be empty.";
  }
  if (!RULE_NAME.test(name)) {
    return "Name: The name must begin with a letter or number, end with a letter, number or underscore, and may contain only letters, numbers, underscores, periods, or hyphens.";
  }
  const others = rules.filter((rule) => rule.name !== original);
  if (others.some((rule) => rule.name.toLowerCase() === name.toLowerCase())) {
    return `Name: A security rule named '${name}' already exists in this network security group.`;
  }
  const priority = Number(input.priority);
  if (!/^\d+$/.test(input.priority.trim()) || priority < 100 || priority > 4096) {
    return "Priority: The value must be between 100 and 4096.";
  }
  const clash = others.find((rule) => rule.priority === priority);
  if (clash) {
    return `Priority: Security rule '${clash.name}' already uses priority ${priority}. Rules in the same direction must have unique priorities.`;
  }
  if (input.sourceType === "IP Addresses") {
    const parts = input.source.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0) {
      return "Source IP addresses/CIDR ranges: The value must not be empty.";
    }
    const bad = parts.find((part) => !isValidAddress(part));
    if (bad) {
      return `Source IP addresses/CIDR ranges: Invalid argument: '${bad}' is not a valid IP address or CIDR range. Use a format like ${LEARNER_IP} or 10.0.0.0/24.`;
    }
  }
  if (input.sourceType === "Service Tag" && !(SERVICE_TAGS as readonly string[]).includes(input.source)) {
    return "Source service tag: Select a service tag.";
  }
  if (!validPortList(input.sourcePorts)) {
    return "Source port ranges: Enter * or a port, a range like 1024-65535, or a comma-separated list.";
  }
  if (input.service === "Custom" && !validPortList(input.ports)) {
    return "Destination port ranges: Enter * or a port from 0 to 65535, a range like 8000-8080, or a comma-separated list.";
  }
  if (input.description.length > 140) {
    return "Description: The value must be 140 characters or fewer.";
  }
  return null;
}

export function addInboundRule(state: VmState, vmName: string, input: RuleInput, now: string): VmResult {
  return withLog(
    updateVm(state, vmName, (vm) => validateRule(vm.inbound, input) ?? { ...vm, inbound: [...vm.inbound, resolveRule(input)] }),
    "Create or Update Security Rule",
    input.name.trim(),
    now,
  );
}

export function updateInboundRule(state: VmState, vmName: string, original: string, input: RuleInput, now: string): VmResult {
  return withLog(
    updateVm(state, vmName, (vm) => {
      const rule = vm.inbound.find((item) => item.name === original);
      if (!rule) return `The security rule '${original}' was not found.`;
      if (rule.builtIn) return "Default security rules can't be changed. Add a rule with a lower priority number to override it.";
      return validateRule(vm.inbound, input, original) ?? { ...vm, inbound: vm.inbound.map((item) => (item.name === original ? resolveRule(input) : item)) };
    }),
    "Create or Update Security Rule",
    input.name.trim(),
    now,
  );
}

export function deleteInboundRule(state: VmState, vmName: string, ruleName: string, now: string): VmResult {
  return withLog(
    updateVm(state, vmName, (vm) => {
      const rule = vm.inbound.find((item) => item.name === ruleName);
      if (!rule) return `The security rule '${ruleName}' was not found.`;
      if (rule.builtIn) return "Default security rules can't be deleted.";
      return { ...vm, inbound: vm.inbound.filter((item) => item.name !== ruleName) };
    }),
    "Delete Security Rule",
    ruleName,
    now,
  );
}

/** The input that edits an existing rule in the side panel. */
export function ruleToInput(rule: NsgRule): RuleInput {
  const service = (Object.keys(SERVICES) as Array<keyof typeof SERVICES>).find(
    (key) => SERVICES[key].port === rule.ports && SERVICES[key].protocol === rule.protocol,
  );
  return {
    name: rule.name,
    priority: String(rule.priority),
    sourceType: rule.sourceType,
    source: rule.sourceType === "Any" ? "" : rule.source,
    sourcePorts: rule.sourcePorts,
    service: service ?? "Custom",
    ports: rule.ports,
    protocol: rule.protocol,
    action: rule.action,
    description: rule.description,
  };
}

/** The next free priority after the custom rules, like the portal suggests. */
export function suggestedPriority(rules: NsgRule[]): number {
  const custom = rules.filter((rule) => !rule.builtIn).map((rule) => rule.priority);
  let next = custom.length ? Math.max(...custom) + 10 : 300;
  while (custom.includes(next)) next += 10;
  return Math.min(next, 4096);
}

/* ---------------------------------------------------------------------- */
/* Metrics                                                                */
/* ---------------------------------------------------------------------- */

export const WEEK_MINUTES = 7 * 24 * 60;

export type MetricRange = "1h" | "4h" | "12h" | "24h" | "48h" | "3d" | "7d";

export const METRIC_RANGES: Record<MetricRange, { label: string; minutes: number; grain: number }> = {
  "1h": { label: "Last hour", minutes: 60, grain: 5 },
  "4h": { label: "Last 4 hours", minutes: 240, grain: 5 },
  "12h": { label: "Last 12 hours", minutes: 720, grain: 15 },
  "24h": { label: "Last 24 hours", minutes: 1440, grain: 30 },
  "48h": { label: "Last 48 hours", minutes: 2880, grain: 60 },
  "3d": { label: "Last 3 days", minutes: 4320, grain: 60 },
  "7d": { label: "Last 7 days", minutes: WEEK_MINUTES, grain: 60 },
};

/**
 * Work the small website needs, in fractions of one vCPU, scaled to the size
 * it ran on: on 4 vCPUs that is about 3-6% most of the time, with an evening
 * peak on some days that stays under 12%.
 */
export function cpuAt(minute: number, vcpus = 4): number {
  const hour = Math.floor(minute / 60);
  const daily = 4.4 + 1.4 * Math.sin(((hour % 24) - 8) * (Math.PI / 12));
  const jitter = (((minute / 5) * 7919) % 97) / 97 - 0.5;
  const day = Math.floor(hour / 24);
  const peak = hour % 24 === 20 && day % 2 === 1 ? 4.6 : 0;
  return Math.min(100, Math.round(((daily + jitter + peak) * 4) / vcpus * 10) / 10);
}

function vcpusAt(vm: Pick<Vm, "sizeHistory">, minute: number): number {
  const entry = [...vm.sizeHistory].reverse().find((item) => item.fromMinute <= minute);
  return findSize(entry?.size ?? REQUESTED_SIZE)?.vcpus ?? 4;
}

export interface MetricSeries {
  points: number[];
  average: number | null;
  maximum: number | null;
  grain: number;
  /** Minutes of data actually covered. */
  covered: number;
}

export function cpuSeries(vm: Pick<Vm, "dataMinutes" | "sizeHistory">, range: MetricRange): MetricSeries {
  const { minutes, grain } = METRIC_RANGES[range];
  const covered = Math.min(minutes, vm.dataMinutes);
  const raw: number[] = [];
  for (let minute = vm.dataMinutes - covered; minute < vm.dataMinutes; minute += 5) {
    raw.push(cpuAt(minute, vcpusAt(vm, minute)));
  }
  if (raw.length === 0) {
    return { points: [], average: null, maximum: null, grain, covered };
  }
  const size = grain / 5;
  const points: number[] = [];
  for (let start = 0; start < raw.length; start += size) {
    const bucket = raw.slice(start, start + size);
    points.push(Math.round((bucket.reduce((sum, value) => sum + value, 0) / bucket.length) * 10) / 10);
  }
  const average = Math.round((raw.reduce((sum, value) => sum + value, 0) / raw.length) * 10) / 10;
  return { points, average, maximum: Math.max(...raw), grain, covered };
}

export function fastForwardWeek(state: VmState, name: string): VmResult {
  return updateVm(state, name, (vm) =>
    vm.status !== "Running" ? "The virtual machine is stopped (deallocated), so it isn't reporting metrics. Start it first." : { ...vm, dataMinutes: vm.dataMinutes + WEEK_MINUTES },
  );
}

/** Records which time range the learner looked at on the Metrics page. */
export function viewMetrics(state: VmState, name: string, range: MetricRange): VmState {
  const vm = findVm(state, name);
  if (!vm || vm.weekReviewed || range !== "7d" || vm.dataMinutes < WEEK_MINUTES) {
    return state;
  }
  return { ...state, vms: state.vms.map((item) => (item.name === name ? { ...item, weekReviewed: true } : item)) };
}

/* ---------------------------------------------------------------------- */
/* Alert rules                                                            */
/* ---------------------------------------------------------------------- */

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Simulated price of one metric time series monitored each month. */
export const ALERT_MONTHLY_COST = 0.1;

export interface AlertInput {
  vmName: string;
  signal: Signal | "";
  aggregation: AlertAggregation;
  operator: AlertOperator;
  threshold: string;
  frequencyMinutes: number;
  windowMinutes: number;
  actions: "none" | "quick";
  actionGroupName: string;
  displayName: string;
  emailOn: boolean;
  email: string;
  severity: number;
  name: string;
  description: string;
  enabled: boolean;
  autoResolve: boolean;
}

export interface AlertErrors {
  condition: string | null;
  actions: string | null;
  details: string | null;
}

export function validateAlert(state: VmState, input: AlertInput): AlertErrors {
  let condition: string | null = null;
  const threshold = Number(input.threshold);
  if (!input.signal) {
    condition = "Select a signal.";
  } else if (input.threshold.trim() === "" || !Number.isFinite(threshold)) {
    condition = "Threshold value: The value must be a number.";
  } else if (input.signal === "Percentage CPU" && (threshold < 0 || threshold > 100)) {
    condition = "Threshold value: Percentage CPU is a percentage. Enter a value from 0 to 100.";
  } else if (input.windowMinutes < input.frequencyMinutes) {
    condition = "The lookback period must be greater than or equal to the frequency.";
  }

  let actions: string | null = null;
  if (input.actions === "quick") {
    const groupName = input.actionGroupName.trim();
    if (!groupName) {
      actions = "Action group name: The value must not be empty.";
    } else if (groupName.length > 260 || /[<>*%&:\\?+/]/.test(groupName)) {
      actions = "Action group name: The name can be up to 260 characters and can't contain <>*%&:\\?+/.";
    } else if (state.actionGroups.some((group) => group.name.toLowerCase() === groupName.toLowerCase())) {
      actions = `Action group name: An action group named '${groupName}' already exists.`;
    } else if (!input.displayName.trim()) {
      actions = "Display name: The value must not be empty.";
    } else if (input.displayName.trim().length > 12) {
      actions = "Display name: The value must be between 1 and 12 characters long.";
    } else if (!input.emailOn) {
      actions = "Select at least one notification type.";
    } else if (!EMAIL_PATTERN.test(input.email.trim())) {
      actions = "Email: Enter a valid email address.";
    }
  }

  let details: string | null = null;
  const name = input.name.trim();
  if (!name) {
    details = "Alert rule name: The value must not be empty.";
  } else if (name.length > 260 || /[<>*%{}&:\\?+/#|]/.test(name)) {
    details = "Alert rule name: The name can be up to 260 characters and can't contain <>*%{}&:\\?+/#|.";
  } else if (state.alertRules.some((rule) => rule.resourceGroup === findVm(state, input.vmName)?.resourceGroup && rule.name.toLowerCase() === name.toLowerCase())) {
    details = `Alert rule name: An alert rule named '${name}' already exists in this resource group.`;
  } else if (input.description.length > 2048) {
    details = "Alert rule description: The value must be 2048 characters or fewer.";
  }
  return { condition, actions, details };
}

export function createAlertRule(state: VmState, input: AlertInput, now: string): VmResult {
  const vm = findVm(state, input.vmName);
  if (!vm) {
    return fail(`The Resource 'Microsoft.Compute/virtualMachines/${input.vmName}' was not found.`);
  }
  const errors = validateAlert(state, input);
  const error = errors.condition ?? errors.actions ?? errors.details;
  if (error) {
    return fail(error);
  }
  let actionGroups = state.actionGroups;
  let actionGroup: string | null = null;
  if (input.actions === "quick") {
    actionGroup = input.actionGroupName.trim();
    actionGroups = [...actionGroups, { name: actionGroup, displayName: input.displayName.trim(), email: input.emailOn ? input.email.trim() : null }];
  }
  const rule: AlertRule = {
    name: input.name.trim(),
    vmName: vm.name,
    resourceGroup: vm.resourceGroup,
    signal: input.signal as Signal,
    aggregation: input.aggregation,
    operator: input.operator,
    threshold: Number(input.threshold),
    frequencyMinutes: input.frequencyMinutes,
    windowMinutes: input.windowMinutes,
    actionGroup,
    severity: input.severity,
    description: input.description,
    enabled: input.enabled,
    autoResolve: input.autoResolve,
    createdAt: now,
  };
  return ok({
    ...state,
    actionGroups,
    alertRules: [...state.alertRules, rule],
    activity: log(state, "Create or update metric alert", rule.name, now),
  });
}

export const describeCondition = (rule: Pick<AlertRule, "signal" | "aggregation" | "operator" | "threshold">) =>
  `Whenever the ${rule.aggregation.toLowerCase()} ${rule.signal.toLowerCase()} is ${OPERATORS[rule.operator].text} ${rule.threshold}${rule.signal === "Percentage CPU" ? "%" : ""}`;

export function ruleEmail(state: VmState, rule: AlertRule): string | null {
  return state.actionGroups.find((group) => group.name === rule.actionGroup)?.email ?? null;
}

export function goodAlert(state: VmState, rule: AlertRule): boolean {
  const email = ruleEmail(state, rule);
  return (
    rule.signal === "Percentage CPU" &&
    (rule.operator === "GreaterThan" || rule.operator === "GreaterThanOrEqual") &&
    rule.threshold >= 70 &&
    rule.threshold <= 90 &&
    Boolean(email && EMAIL_PATTERN.test(email))
  );
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

/** The VM the lab follows: the most recent one. */
export const labVm = (state: VmState): Vm | undefined => state.vms[state.vms.length - 1];

export function vmLabTasks(state: VmState): LabTask[] {
  const vm = labVm(state);
  const httpOpen = Boolean(vm && portOpenToInternet(vm.inbound, 80));
  const sshOpen = Boolean(vm && portOpenToInternet(vm.inbound, 22));
  // HTTP counts if it was allowed at creation or opened afterwards.
  const created = Boolean(vm && vm.createdSize === REQUESTED_SIZE && (httpOpen || vm.createdPorts.includes("HTTP")));

  let createHint: string | null = null;
  if (vm && !created) {
    if (vm.createdSize !== REQUESTED_SIZE) {
      createHint = `Your teammate asked for ${dyn(REQUESTED_SIZE)}. Create the VM at that size; you'll resize it later using real metrics.`;
    } else if (!httpOpen) {
      createHint = "Visitors can't reach the website. Allow HTTP (80) from the internet, for example with an inbound port rule on the VM's Network settings page.";
    }
  }

  const sshDone = Boolean(vm && created && !sshOpen && httpOpen);
  let sshHint: string | null = null;
  if (vm && created && !httpOpen) {
    sshHint = `${sshOpen ? "HTTP (80) is closed" : "SSH is closed, but HTTP (80) is closed too"}. Add an inbound rule that allows HTTP from Any so visitors can reach the site.`;
  } else if (vm && created && sshOpen) {
    const rule = decidingRule(vm.inbound, 22);
    sshHint =
      rule && rule.ports !== "22"
        ? `The rule '${dyn(rule.name)}' allows port 22 from the internet because it covers ${dyn(rule.ports === "*" ? "every port" : rule.ports)}. Narrow or delete it.`
        : `SSH (22) is still open to any source. Change the rule's source to My IP address (${dyn(LEARNER_IP)}) or delete it.`;
  }

  const reviewDone = Boolean(vm?.weekReviewed);
  const reviewHint =
    vm && !reviewDone && vm.dataMinutes >= WEEK_MINUTES ? "You have a week of data now. Choose Last 7 days as the time range." : null;

  const resized = Boolean(vm && RIGHT_SIZES.includes(vm.size) && vm.status === "Running");
  let sizeHint: string | null = null;
  if (vm && !resized) {
    if (vm.size === "Standard_D2s_v5") {
      sizeHint = "Standard_D2s_v5 is still oversized for a VM that never goes above 12% CPU on 4 vCPUs. Choose Standard_B1ms or Standard_B2s.";
    } else if (vm.size === "Standard_B1s") {
      sizeHint = "Standard_B1s has only 1 GiB of memory, which is too tight for this web server. Choose Standard_B1ms or Standard_B2s.";
    } else if (RIGHT_SIZES.includes(vm.size)) {
      sizeHint = "The new size is set, but the VM is stopped. Start it so the website is back online.";
    }
  }

  const rules = vm ? vmAlertRules(state, vm.name) : [];
  const alertDone = rules.some((rule) => goodAlert(state, rule));
  let alertHint: string | null = null;
  const draft = rules[rules.length - 1];
  if (draft && !alertDone) {
    if (draft.signal !== "Percentage CPU") {
      alertHint = "The alert rule should watch the Percentage CPU signal.";
    } else if (draft.operator === "LessThan" || draft.operator === "LessThanOrEqual") {
      alertHint = "The alert should fire when CPU is high, so use Greater than or Greater than or equal to.";
    } else if (draft.threshold < 70 || draft.threshold > 90) {
      alertHint = `A threshold of ${dyn(draft.threshold)}% doesn't match the lab. Use 80%.`;
    } else {
      alertHint = "The alert rule has no email action. Create a new rule and use quick actions with your email address.";
    }
  }

  return [
    {
      id: "create-vm",
      title: "Create the requested VM",
      detail: `Your teammate asked for a ${REQUESTED_SIZE} "to be safe" for a small website. Create it as requested with Ubuntu Server 24.04 LTS and allow HTTP (80) as an inbound port.`,
      done: created,
      hint: createHint,
    },
    {
      id: "restrict-ssh",
      title: "Close SSH to the internet",
      detail: `On the VM's Network settings page, change the SSH (22) inbound rule so its source is My IP address (${LEARNER_IP}), or delete it. Keep HTTP (80) open.`,
      done: sshDone,
      hint: sshHint,
    },
    {
      id: "review-cpu",
      title: "Review a week of CPU metrics",
      detail: "On the VM's Metrics page, fast-forward one week and set the time range to Last 7 days. Note the average and maximum Percentage CPU.",
      done: reviewDone,
      hint: reviewHint,
    },
    {
      id: "resize-vm",
      title: "Resize the VM",
      detail: "On the Size page, compare the monthly costs and resize to Standard_B1ms or Standard_B2s. Make sure the VM is running afterwards.",
      done: resized,
      hint: sizeHint,
    },
    {
      id: "cpu-alert",
      title: "Add a CPU alert rule",
      detail: "From Alerts, create an alert rule on Percentage CPU (Average) greater than 80% that emails you through a quick action.",
      done: alertDone,
      hint: alertHint,
    },
  ];
}

export function vmProjectResources(state: VmState): ProjectResource[] {
  const vm = labVm(state);
  if (!vm) {
    return [{ label: "Virtual machine", value: "None" }];
  }
  const rules = vm.inbound
    .filter((rule) => !rule.builtIn)
    .map((rule) => `${rule.priority} ${rule.name}: ${rule.action} ${rule.protocol} ${rule.ports} from ${rule.source}`);
  const week = cpuSeries({ dataMinutes: Math.min(vm.dataMinutes, vm.sizeHistory[1]?.fromMinute ?? vm.dataMinutes), sizeHistory: vm.sizeHistory }, "7d");
  const before = monthlyCost(vm.createdSize);
  const after = monthlyCost(vm.size);
  const alert = vmAlertRules(state, vm.name).find((rule) => goodAlert(state, rule));
  return [
    {
      label: "Virtual machine",
      value: `${vm.name} in ${vm.resourceGroup} (${regionName(vm.region)}), ${findImage(vm.imageId)?.name ?? vm.imageId}`,
    },
    { label: "Resources created with the VM", value: deploymentResources(vm).map((item) => item.name).join(", ") },
    { label: "Network security group inbound rules", value: rules.join("; ") || "None" },
    {
      label: `Percentage CPU (1 week on ${vm.createdSize})`,
      value: week.average === null ? "No data" : `Average ${week.average}%, maximum ${week.maximum}%`,
    },
    {
      label: "Resizing",
      value: `${vm.createdSize} (${money(before)}/month) to ${vm.size} (${money(after)}/month), saving ${money(before - after)}/month (simulated prices)`,
    },
    {
      label: "Alert rule",
      value: alert ? `${alert.name}: ${describeCondition(alert)}, emails ${ruleEmail(state, alert)}` : "None",
    },
  ];
}
