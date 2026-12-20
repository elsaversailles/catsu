import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the Azure networking pieces Lab 9 (Azure) uses:
 * a virtual network with gateway, app and data subnets, network security
 * groups with priority-ordered inbound rules, Azure SQL Database behind a
 * private endpoint, app tier VMs without public IPs, an Application Gateway
 * v2 with backend health, and Network Watcher connection troubleshoot.
 *
 * Every action returns a new state or an error worded like the portal's.
 * Traffic decisions come from one evaluator that walks the NSG rules in
 * priority order, so backend health, the path tests and the lab tasks agree.
 * Nothing here reads the clock or uses randomness: callers pass `now`, and
 * IP addresses and IDs are derived from names and counters.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "8c2f4a61-7d3e-4b90-a5c8-1e6f2d9b0a37";
export const RESOURCE_GROUP = "rg-three-tier";
export const REGION_LABEL = "East US";

export const REGIONS = [
  { value: "eastus", label: "(US) East US", short: "East US" },
  { value: "westus2", label: "(US) West US 2", short: "West US 2" },
  { value: "westeurope", label: "(Europe) West Europe", short: "West Europe" },
  { value: "southeastasia", label: "(Asia Pacific) Southeast Asia", short: "Southeast Asia" },
] as const;
export type Region = (typeof REGIONS)[number]["value"];
export const regionLabel = (region: Region) => REGIONS.find((item) => item.value === region)?.short ?? region;

/** What the lab asks for. */
export const LAB_VNET = "vnet-booking";
export const LAB_ADDRESS_SPACE = "10.10.0.0/16";
export const LAB_SUBNETS = [
  { name: "snet-appgw", prefix: "10.10.0.0/24", role: "Application Gateway" },
  { name: "snet-app", prefix: "10.10.1.0/24", role: "app tier VMs" },
  { name: "snet-data", prefix: "10.10.2.0/24", role: "SQL private endpoint" },
] as const;
export const GATEWAY_SUBNET = "snet-appgw";
export const APP_SUBNET = "snet-app";
export const DATA_SUBNET = "snet-data";
export const APP_NSG = "nsg-app";
export const DATA_NSG = "nsg-data";
export const LAB_DATABASE = "sqldb-booking";
export const LAB_ENDPOINT = "pe-sql-booking";
export const LAB_VMS = ["vm-app-1", "vm-app-2"] as const;
export const LAB_POOL = "pool-app";
export const LAB_GATEWAY = "appgw-booking";
export const APP_PORT = 8080;
export const SQL_PORT = 1433;
export const HEALTH_PATH = "/health";
export const PRIVATE_DNS_ZONE = "privatelink.database.windows.net";
/** Server names other learners already took (SQL server names are global DNS names). */
export const TAKEN_SERVER_NAMES = ["sql-booking", "booking", "sqlserver"];
/** The simulated client the "Internet" source uses. */
export const INTERNET_CLIENT_IP = "203.0.113.50";
export const AZURE_LB_IP = "168.63.129.16";
/** Ports the simulated app VMs listen on: SSH and the booking app. */
const VM_LISTENING_PORTS = [22, APP_PORT];

/* ---------------------------------------------------------------------- */
/* Deterministic IDs                                                      */
/* ---------------------------------------------------------------------- */

/** FNV-1a based hex string, so IDs and addresses are stable for a given name. */
export function hexFrom(seed: string, length: number): string {
  let out = "";
  let round = 0;
  let hash = 2166136261;
  while (out.length < length) {
    for (const char of `${seed}#${round}`) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    out += hash.toString(16).padStart(8, "0");
    round += 1;
  }
  return out.slice(0, length);
}

/** A stable public IP address for a public IP resource name. */
export function publicIpFor(name: string): string {
  const hex = hexFrom(`pip:${name}`, 6);
  const a = parseInt(hex.slice(0, 2), 16);
  const b = parseInt(hex.slice(2, 4), 16);
  const c = parseInt(hex.slice(4, 6), 16);
  return `20.${40 + (a % 180)}.${b}.${1 + (c % 254)}`;
}

export const resourceId = (type: string, name: string) =>
  `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/${type}/${name}`;

/* ---------------------------------------------------------------------- */
/* IP address math                                                        */
/* ---------------------------------------------------------------------- */

export function parseIp(text: string): number | null {
  const parts = text.trim().split(".");
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const n = Number(part);
    if (n > 255) {
      return null;
    }
    value = value * 256 + n;
  }
  return value;
}

export const formatIp = (value: number) => [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");

export interface Cidr {
  base: number;
  bits: number;
}

export function parseCidr(text: string): Cidr | null {
  const parts = text.trim().split("/");
  if (parts.length !== 2 || !/^\d{1,2}$/.test(parts[1])) {
    return null;
  }
  const bits = Number(parts[1]);
  const base = parseIp(parts[0]);
  if (base === null || bits > 32) {
    return null;
  }
  return { base, bits };
}

const blockSize = (bits: number) => 2 ** (32 - bits);
const networkOf = (cidr: Cidr) => Math.floor(cidr.base / blockSize(cidr.bits)) * blockSize(cidr.bits);
export const cidrText = (cidr: Cidr) => `${formatIp(cidr.base)}/${cidr.bits}`;
const rangeOf = (cidr: Cidr): [number, number] => [networkOf(cidr), networkOf(cidr) + blockSize(cidr.bits) - 1];

export function cidrContains(outer: string, inner: string): boolean {
  const a = parseCidr(outer);
  const b = parseCidr(inner);
  if (!a || !b) {
    return false;
  }
  const [aStart, aEnd] = rangeOf(a);
  const [bStart, bEnd] = rangeOf(b);
  return bStart >= aStart && bEnd <= aEnd;
}

export function cidrsOverlap(first: string, second: string): boolean {
  const a = parseCidr(first);
  const b = parseCidr(second);
  if (!a || !b) {
    return false;
  }
  const [aStart, aEnd] = rangeOf(a);
  const [bStart, bEnd] = rangeOf(b);
  return aStart <= bEnd && bStart <= aEnd;
}

export function ipInCidr(ip: string, cidr: string): boolean {
  const value = parseIp(ip);
  const block = parseCidr(cidr);
  if (value === null || !block) {
    return false;
  }
  const [start, end] = rangeOf(block);
  return value >= start && value <= end;
}

/** "10.10.1.0 - 10.10.1.255" for a CIDR block. */
export function cidrRangeLabel(cidr: string): string {
  const block = parseCidr(cidr);
  if (!block) {
    return "";
  }
  const [start, end] = rangeOf(block);
  return `${formatIp(start)} - ${formatIp(end)}`;
}

/** Azure keeps 5 addresses in every subnet (network, gateway, 2 DNS, broadcast). */
export function subnetCapacity(cidr: string): number {
  const block = parseCidr(cidr);
  return block ? Math.max(0, blockSize(block.bits) - 5) : 0;
}

/** Error for a CIDR block (address space or subnet), or null when it's valid. */
export function cidrError(text: string, what: "address space" | "subnet"): string | null {
  const value = text.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  const block = parseCidr(value);
  if (!block) {
    return `'${value}' isn't a valid address range. Use CIDR notation, like ${what === "subnet" ? "10.10.1.0/24" : "10.10.0.0/16"}.`;
  }
  if (networkOf(block) !== block.base) {
    return `${value} isn't a valid network address: the host bits must be zero. Did you mean ${formatIp(networkOf(block))}/${block.bits}?`;
  }
  if (what === "address space" && (block.bits < 8 || block.bits > 29)) {
    return "An address space must be between /8 and /29.";
  }
  if (what === "subnet" && (block.bits < 8 || block.bits > 29)) {
    return "A subnet must be between /8 and /29. The smallest subnet Azure allows is /29 (8 addresses, 3 usable).";
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type PePolicy = "Disabled" | "Enabled";

export interface Subnet {
  name: string;
  prefix: string;
  nsg: string | null;
  /** Private endpoint network policies: NSG rules apply to private endpoints only when Enabled. */
  privateEndpointPolicy: PePolicy;
}

export interface VirtualNetwork {
  name: string;
  location: Region;
  addressSpace: string;
  subnets: Subnet[];
  createdAt: string;
}

export type AddressKind = "Any" | "IP Addresses" | "Service Tag" | "Application security group";
export const ADDRESS_KINDS: AddressKind[] = ["Any", "IP Addresses", "Service Tag", "Application security group"];
export type ServiceTag = "VirtualNetwork" | "Internet" | "AzureLoadBalancer" | "GatewayManager";
export const SERVICE_TAGS: ServiceTag[] = ["VirtualNetwork", "Internet", "AzureLoadBalancer", "GatewayManager"];
export type Protocol = "Any" | "TCP" | "UDP" | "ICMPv4";
export const PROTOCOLS: Protocol[] = ["Any", "TCP", "UDP", "ICMPv4"];
export type RuleAction = "Allow" | "Deny";

export type Endpoint = { kind: "Any" } | { kind: "IP Addresses"; values: string[] } | { kind: "Service Tag"; tag: ServiceTag };

export interface SecurityRule {
  name: string;
  priority: number;
  source: Endpoint;
  sourcePorts: string;
  destination: Endpoint;
  service: string;
  ports: string;
  protocol: Protocol;
  action: RuleAction;
  description: string;
  isDefault: boolean;
}

export const RULE_SERVICES: Array<{ value: string; ports: string | null; protocol: Protocol | null }> = [
  { value: "Custom", ports: null, protocol: null },
  { value: "HTTP", ports: "80", protocol: "TCP" },
  { value: "HTTPS", ports: "443", protocol: "TCP" },
  { value: "SSH", ports: "22", protocol: "TCP" },
  { value: "RDP", ports: "3389", protocol: "TCP" },
  { value: "MS SQL", ports: "1433", protocol: "TCP" },
  { value: "MySQL", ports: "3306", protocol: "TCP" },
  { value: "PostgreSQL", ports: "5432", protocol: "TCP" },
];

const defaultRule = (name: string, priority: number, source: Endpoint, destination: Endpoint, action: RuleAction, description: string): SecurityRule => ({
  name,
  priority,
  source,
  sourcePorts: "*",
  destination,
  service: "Custom",
  ports: "*",
  protocol: "Any",
  action,
  description,
  isDefault: true,
});

export const DEFAULT_INBOUND_RULES: SecurityRule[] = [
  defaultRule("AllowVnetInBound", 65000, { kind: "Service Tag", tag: "VirtualNetwork" }, { kind: "Service Tag", tag: "VirtualNetwork" }, "Allow", "Allow inbound traffic from all VMs in VNET"),
  defaultRule("AllowAzureLoadBalancerInBound", 65001, { kind: "Service Tag", tag: "AzureLoadBalancer" }, { kind: "Any" }, "Allow", "Allow inbound traffic from azure load balancer"),
  defaultRule("DenyAllInBound", 65500, { kind: "Any" }, { kind: "Any" }, "Deny", "Deny all inbound traffic"),
];

export const DEFAULT_OUTBOUND_RULES: SecurityRule[] = [
  defaultRule("AllowVnetOutBound", 65000, { kind: "Service Tag", tag: "VirtualNetwork" }, { kind: "Service Tag", tag: "VirtualNetwork" }, "Allow", "Allow outbound traffic from all VMs to all VMs in VNET"),
  defaultRule("AllowInternetOutBound", 65001, { kind: "Any" }, { kind: "Service Tag", tag: "Internet" }, "Allow", "Allow outbound traffic from all VMs to Internet"),
  defaultRule("DenyAllOutBound", 65500, { kind: "Any" }, { kind: "Any" }, "Deny", "Deny all outbound traffic"),
];

export interface NetworkSecurityGroup {
  name: string;
  location: Region;
  /** Custom inbound rules. The default rules are always there too. */
  inbound: SecurityRule[];
  createdAt: string;
}

export type SqlAuth = "entra" | "both" | "sql";
export const SQL_AUTH_OPTIONS: Array<{ value: SqlAuth; label: string }> = [
  { value: "entra", label: "Use Microsoft Entra-only authentication" },
  { value: "both", label: "Use both SQL and Microsoft Entra authentication" },
  { value: "sql", label: "Use SQL authentication" },
];
export const usesSqlLogin = (auth: SqlAuth) => auth !== "entra";

export interface SqlServer {
  name: string;
  location: Region;
  auth: SqlAuth;
  adminLogin: string | null;
  publicNetworkAccess: "Enabled" | "Disabled";
  allowAzureServices: boolean;
  createdAt: string;
}
export const serverFqdn = (server: string) => `${server}.database.windows.net`;

export type SqlCompute = "gp-serverless" | "gp-provisioned" | "basic" | "standard-s0";
export const SQL_COMPUTE: Array<{ value: SqlCompute; label: string; short: string }> = [
  { value: "gp-serverless", label: "General Purpose - Serverless: Standard-series (Gen5), 1 vCore, 32 GB storage", short: "General Purpose - Serverless: Gen5, 1 vCore" },
  { value: "gp-provisioned", label: "General Purpose - Provisioned: Standard-series (Gen5), 2 vCores, 32 GB storage", short: "General Purpose: Gen5, 2 vCores" },
  { value: "basic", label: "Basic (5 DTUs, 2 GB storage)", short: "Basic: 5 DTUs" },
  { value: "standard-s0", label: "Standard S0 (10 DTUs, 250 GB storage)", short: "Standard S0: 10 DTUs" },
];
export type BackupRedundancy = "Locally-redundant" | "Zone-redundant" | "Geo-redundant";
export const BACKUP_OPTIONS: BackupRedundancy[] = ["Locally-redundant", "Zone-redundant", "Geo-redundant"];

export interface SqlDatabase {
  name: string;
  server: string;
  compute: SqlCompute;
  backupRedundancy: BackupRedundancy;
  workload: "Development" | "Production";
  createdAt: string;
}

export interface PrivateEndpoint {
  name: string;
  server: string;
  vnet: string;
  subnet: string;
  ip: string;
  dnsIntegration: boolean;
  createdAt: string;
}

export const VM_IMAGES = ["Ubuntu Server 24.04 LTS - x64 Gen2", "Ubuntu Server 22.04 LTS - x64 Gen2", "Debian 12 \"Bookworm\" - x64 Gen2"] as const;
export const VM_SIZES = [
  { value: "Standard_B1s", label: "Standard_B1s - 1 vcpu, 1 GiB memory ($7.59/month)" },
  { value: "Standard_B2s", label: "Standard_B2s - 2 vcpus, 4 GiB memory ($30.37/month)" },
  { value: "Standard_D2s_v5", label: "Standard_D2s_v5 - 2 vcpus, 8 GiB memory ($70.08/month)" },
] as const;

export interface VirtualMachine {
  name: string;
  location: Region;
  image: string;
  size: string;
  adminUsername: string;
  vnet: string;
  subnet: string;
  privateIp: string;
  publicIpName: string | null;
  createdAt: string;
}

export type GatewayTier = "Standard_v2" | "WAF_v2";
export const GATEWAY_TIERS: Array<{ value: GatewayTier; label: string }> = [
  { value: "Standard_v2", label: "Standard V2" },
  { value: "WAF_v2", label: "WAF V2" },
];
export const tierLabel = (tier: GatewayTier) => GATEWAY_TIERS.find((item) => item.value === tier)?.label ?? tier;

export interface BackendPool {
  name: string;
  targets: string[];
}
export interface BackendSettings {
  name: string;
  protocol: "HTTP";
  port: number;
  /** Custom probe name, or null for the default probe (GET / on the backend port). */
  probe: string | null;
}
export interface Listener {
  name: string;
  protocol: "HTTP";
  port: number;
}
export interface RoutingRule {
  name: string;
  priority: number;
  listener: string;
  pool: string;
  settings: string;
}
export interface HealthProbe {
  name: string;
  protocol: "HTTP";
  host: string;
  path: string;
  interval: number;
  timeout: number;
  unhealthyThreshold: number;
}

export interface AppGateway {
  name: string;
  location: Region;
  tier: GatewayTier;
  minInstances: number;
  maxInstances: number;
  vnet: string;
  subnet: string;
  publicIpName: string;
  instanceIps: string[];
  pools: BackendPool[];
  settings: BackendSettings[];
  listeners: Listener[];
  rules: RoutingRule[];
  probes: HealthProbe[];
  createdAt: string;
}

export interface ActivityEntry {
  operation: string;
  resource: string;
  time: string;
}

export type PathCheckId = "internet-gateway" | "internet-vm" | "gateway-vm" | "vm-sql" | "internet-sql";
export const PATH_CHECKS: Array<{ id: PathCheckId; label: string; expect: "Reachable" | "Unreachable"; how: string }> = [
  { id: "internet-gateway", label: "Internet to Application Gateway on port 80", expect: "Reachable", how: "Source Internet, destination the gateway's frontend public IP, port 80" },
  { id: "internet-vm", label: "Internet to an app VM on port 8080", expect: "Unreachable", how: "Source Internet, destination vm-app-1, port 8080" },
  { id: "gateway-vm", label: "Application Gateway to an app VM on port 8080", expect: "Reachable", how: "Source the application gateway, destination vm-app-1, port 8080" },
  { id: "vm-sql", label: "App VM to the SQL private endpoint on port 1433", expect: "Reachable", how: "Source vm-app-1, destination the private endpoint IP (or the server name), port 1433" },
  { id: "internet-sql", label: "Internet to the SQL server's public endpoint on port 1433", expect: "Unreachable", how: "Source Internet, destination the server name (yourserver.database.windows.net), port 1433" },
];

export interface Hop {
  name: string;
  type: string;
  address: string;
  status: "Healthy" | "Unhealthy";
  issue: string;
}

export interface RuleHit {
  nsg: string;
  attachedTo: string;
  direction: "Inbound" | "Outbound";
  rule: string;
  priority: number;
  action: RuleAction;
}

export type SourceType = "vm" | "gateway" | "internet";
export interface ConnectionInput {
  sourceType: SourceType;
  source: string;
  destinationType: "vm" | "manual";
  destination: string;
  protocol: "TCP" | "ICMP";
  port: string;
}

export interface ConnectionRun {
  id: number;
  time: string;
  sourceLabel: string;
  destinationLabel: string;
  resolvedIp: string | null;
  port: number;
  protocol: "TCP" | "ICMP";
  reachable: boolean;
  summary: string;
  hops: Hop[];
  rules: RuleHit[];
  notes: string[];
  check: PathCheckId | null;
  passed: boolean;
  blockedBy: string | null;
}

export interface ThreeTierState {
  vnets: VirtualNetwork[];
  nsgs: NetworkSecurityGroup[];
  sqlServers: SqlServer[];
  sqlDatabases: SqlDatabase[];
  privateEndpoints: PrivateEndpoint[];
  vms: VirtualMachine[];
  gateways: AppGateway[];
  runs: ConnectionRun[];
  activity: ActivityEntry[];
}

export type SimResult = { ok: true; state: ThreeTierState } | { ok: false; error: string };

export function createInitialThreeTierState(): ThreeTierState {
  return { vnets: [], nsgs: [], sqlServers: [], sqlDatabases: [], privateEndpoints: [], vms: [], gateways: [], runs: [], activity: [] };
}

const fail = (error: string): SimResult => ({ ok: false, error });
const log = (state: ThreeTierState, operation: string, resource: string, now: string): ActivityEntry[] => [
  ...state.activity,
  { operation, resource, time: now },
];

/* ---------------------------------------------------------------------- */
/* Lookups                                                                */
/* ---------------------------------------------------------------------- */

export const findVnet = (state: ThreeTierState, name: string) => state.vnets.find((item) => item.name === name);
export const findSubnet = (vnet: VirtualNetwork | undefined, name: string) => vnet?.subnets.find((item) => item.name === name);
export const findNsg = (state: ThreeTierState, name: string) => state.nsgs.find((item) => item.name === name);
export const findServer = (state: ThreeTierState, name: string) => state.sqlServers.find((item) => item.name === name);
export const findDatabase = (state: ThreeTierState, name: string) => state.sqlDatabases.find((item) => item.name === name);
export const findVm = (state: ThreeTierState, name: string) => state.vms.find((item) => item.name === name);
export const findGateway = (state: ThreeTierState, name: string) => state.gateways.find((item) => item.name === name);
export const endpointsFor = (state: ThreeTierState, server: string) => state.privateEndpoints.filter((item) => item.server === server);
export const vmPublicIp = (vm: VirtualMachine) => (vm.publicIpName ? publicIpFor(vm.publicIpName) : null);
export const gatewayFrontendIp = (gateway: AppGateway) => publicIpFor(gateway.publicIpName);

/** Subnets (vnet/subnet) an NSG is associated with. */
export function nsgSubnets(state: ThreeTierState, nsg: string): Array<{ vnet: VirtualNetwork; subnet: Subnet }> {
  return state.vnets.flatMap((vnet) => vnet.subnets.filter((subnet) => subnet.nsg === nsg).map((subnet) => ({ vnet, subnet })));
}

/** What uses a subnet, as readable names ("vm-app-1", "appgw-booking (application gateway)"). */
export function subnetUsers(state: ThreeTierState, vnet: string, subnet: string): string[] {
  return [
    ...state.vms.filter((vm) => vm.vnet === vnet && vm.subnet === subnet).map((vm) => vm.name),
    ...state.privateEndpoints.filter((pe) => pe.vnet === vnet && pe.subnet === subnet).map((pe) => pe.name),
    ...state.gateways.filter((gw) => gw.vnet === vnet && gw.subnet === subnet).map((gw) => gw.name),
  ];
}

function usedIps(state: ThreeTierState, vnet: string, subnet: string): string[] {
  return [
    ...state.vms.filter((vm) => vm.vnet === vnet && vm.subnet === subnet).map((vm) => vm.privateIp),
    ...state.privateEndpoints.filter((pe) => pe.vnet === vnet && pe.subnet === subnet).map((pe) => pe.ip),
    ...state.gateways.filter((gw) => gw.vnet === vnet && gw.subnet === subnet).flatMap((gw) => gw.instanceIps),
  ];
}

/** The next free private IP in a subnet. Azure keeps .0 to .3 and the last address. */
function nextIps(state: ThreeTierState, vnet: string, subnet: Subnet, count: number): string[] | null {
  const block = parseCidr(subnet.prefix);
  if (!block) {
    return null;
  }
  const [start, end] = rangeOf(block);
  const used = new Set(usedIps(state, vnet, subnet.name));
  const out: string[] = [];
  for (let ip = start + 4; ip < end && out.length < count; ip += 1) {
    if (!used.has(formatIp(ip))) {
      out.push(formatIp(ip));
    }
  }
  return out.length === count ? out : null;
}

const NAME_PATTERN = /^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9_])?$/;

function resourceNameError(name: string, what: string, max = 80): string | null {
  if (!name) {
    return "The value must not be empty.";
  }
  if (name.length > max || !NAME_PATTERN.test(name)) {
    return `The ${what} name must be 1 to ${max} characters, start with a letter or number, end with a letter, number or underscore, and may contain only letters, numbers, underscores, periods or hyphens.`;
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Virtual networks and subnets                                           */
/* ---------------------------------------------------------------------- */

export interface SubnetInput {
  name: string;
  prefix: string;
  nsg?: string | null;
  privateEndpointPolicy?: PePolicy;
}

export interface CreateVnetInput {
  resourceGroup: string;
  name: string;
  region: Region;
  addressSpace: string;
  subnets: SubnetInput[];
}

export const defaultCreateVnetInput = (): CreateVnetInput => ({
  resourceGroup: "",
  name: "",
  region: "eastus",
  addressSpace: "10.0.0.0/16",
  subnets: [{ name: "default", prefix: "10.0.0.0/24" }],
});

/** Checks one subnet against the address space and the other subnets. */
export function validateSubnet(addressSpace: string, others: Array<{ name: string; prefix: string }>, input: { name: string; prefix: string }): string | null {
  const name = input.name.trim();
  const nameError = resourceNameError(name, "subnet");
  if (nameError) {
    return `Name: ${nameError}`;
  }
  if (others.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
    return `A subnet named '${name}' already exists in this virtual network.`;
  }
  const prefix = input.prefix.trim();
  const rangeError = cidrError(prefix, "subnet");
  if (rangeError) {
    return `Subnet address range: ${rangeError}`;
  }
  if (!parseCidr(addressSpace) || !cidrContains(addressSpace, prefix)) {
    return `Subnet address range: ${prefix} isn't within the virtual network's address space ${addressSpace}. Every subnet must fit inside the address space.`;
  }
  const clash = others.find((item) => cidrsOverlap(item.prefix, prefix));
  if (clash) {
    return `Subnet address range: ${prefix} overlaps with subnet '${clash.name}' (${clash.prefix}). Subnets in a virtual network can't overlap, so each one needs its own range.`;
  }
  return null;
}

/** Errors for each tab of the Create virtual network blade, as [label, error]. */
export function validateCreateVnet(state: ThreeTierState, input: CreateVnetInput): Array<[string, string | null]> {
  const name = input.name.trim();
  let nameError = resourceNameError(name, "virtual network", 64);
  if (!nameError && findVnet(state, name)) {
    nameError = `A virtual network named '${name}' already exists in resource group ${RESOURCE_GROUP}.`;
  }
  const spaceError = cidrError(input.addressSpace, "address space");
  let subnetError: string | null = null;
  if (!spaceError) {
    if (input.subnets.length === 0) {
      subnetError = "Add at least one subnet. Resources connect to a subnet, not to the virtual network itself.";
    }
    for (let index = 0; index < input.subnets.length && !subnetError; index += 1) {
      const error = validateSubnet(input.addressSpace.trim(), input.subnets.slice(0, index), input.subnets[index]);
      if (error) {
        subnetError = `${input.subnets[index].name || "Subnet"}: ${error}`;
      }
    }
  }
  return [
    ["Basics > Resource group", input.resourceGroup ? null : "The value must not be empty."],
    ["Basics > Virtual network name", nameError],
    ["IP addresses > Address space", spaceError],
    ["IP addresses > Subnets", subnetError],
  ];
}

export function createVnet(state: ThreeTierState, input: CreateVnetInput, now: string): SimResult {
  const error = validateCreateVnet(state, input).find(([, problem]) => problem);
  if (error) {
    return fail(`${error[0]}: ${error[1]}`);
  }
  const name = input.name.trim();
  const vnet: VirtualNetwork = {
    name,
    location: input.region,
    addressSpace: input.addressSpace.trim(),
    subnets: input.subnets.map((subnet) => ({ name: subnet.name.trim(), prefix: subnet.prefix.trim(), nsg: null, privateEndpointPolicy: "Disabled" })),
    createdAt: now,
  };
  return { ok: true, state: { ...state, vnets: [...state.vnets, vnet], activity: log(state, "Create or Update Virtual Network", name, now) } };
}

export function deleteVnet(state: ThreeTierState, name: string, now: string): SimResult {
  const vnet = findVnet(state, name);
  if (!vnet) {
    return fail(`Virtual network '${name}' was not found.`);
  }
  const users = vnet.subnets.flatMap((subnet) => subnetUsers(state, name, subnet.name));
  if (users.length > 0) {
    return fail(`Virtual network ${name} can't be deleted because it's in use by ${users.join(", ")}. Delete those resources first.`);
  }
  return { ok: true, state: { ...state, vnets: state.vnets.filter((item) => item.name !== name), activity: log(state, "Delete Virtual Network", name, now) } };
}

function nsgAssignError(state: ThreeTierState, nsg: string | null | undefined, vnet: VirtualNetwork): string | null {
  if (!nsg) {
    return null;
  }
  const group = findNsg(state, nsg);
  if (!group) {
    return `Network security group '${nsg}' was not found.`;
  }
  if (group.location !== vnet.location) {
    return `${nsg} is in ${regionLabel(group.location)} but ${vnet.name} is in ${regionLabel(vnet.location)}. A network security group can only be associated with subnets in its own region.`;
  }
  return null;
}

export function addSubnet(state: ThreeTierState, vnetName: string, input: SubnetInput, now: string): SimResult {
  const vnet = findVnet(state, vnetName);
  if (!vnet) {
    return fail(`Virtual network '${vnetName}' was not found.`);
  }
  const error = validateSubnet(vnet.addressSpace, vnet.subnets, input) ?? nsgAssignError(state, input.nsg, vnet);
  if (error) {
    return fail(error);
  }
  const subnet: Subnet = { name: input.name.trim(), prefix: input.prefix.trim(), nsg: input.nsg || null, privateEndpointPolicy: input.privateEndpointPolicy ?? "Disabled" };
  const vnets = state.vnets.map((item) => (item.name === vnetName ? { ...item, subnets: [...item.subnets, subnet] } : item));
  return { ok: true, state: { ...state, vnets, activity: log(state, "Create or Update Subnet", `${vnetName}/${subnet.name}`, now) } };
}

export function updateSubnet(state: ThreeTierState, vnetName: string, subnetName: string, input: SubnetInput, now: string): SimResult {
  const vnet = findVnet(state, vnetName);
  const current = findSubnet(vnet, subnetName);
  if (!vnet || !current) {
    return fail(`Subnet '${subnetName}' was not found.`);
  }
  const prefix = input.prefix.trim();
  if (prefix !== current.prefix) {
    const users = subnetUsers(state, vnetName, subnetName);
    if (users.length > 0) {
      return fail(`Subnet ${subnetName} is in use by ${users.join(", ")}, so its address range can't change. Remove those resources first.`);
    }
  }
  const others = vnet.subnets.filter((item) => item.name !== subnetName);
  const error = validateSubnet(vnet.addressSpace, others, { name: subnetName, prefix }) ?? nsgAssignError(state, input.nsg, vnet);
  if (error) {
    return fail(error);
  }
  const updated: Subnet = { ...current, prefix, nsg: input.nsg === undefined ? current.nsg : input.nsg || null, privateEndpointPolicy: input.privateEndpointPolicy ?? current.privateEndpointPolicy };
  const vnets = state.vnets.map((item) =>
    item.name === vnetName ? { ...item, subnets: item.subnets.map((subnet) => (subnet.name === subnetName ? updated : subnet)) } : item,
  );
  return { ok: true, state: { ...state, vnets, activity: log(state, "Create or Update Subnet", `${vnetName}/${subnetName}`, now) } };
}

export function deleteSubnet(state: ThreeTierState, vnetName: string, subnetName: string, now: string): SimResult {
  const vnet = findVnet(state, vnetName);
  if (!findSubnet(vnet, subnetName)) {
    return fail(`Subnet '${subnetName}' was not found.`);
  }
  const users = subnetUsers(state, vnetName, subnetName);
  if (users.length > 0) {
    return fail(`Subnet ${subnetName} is in use by ${users.join(", ")} and can't be deleted.`);
  }
  const vnets = state.vnets.map((item) => (item.name === vnetName ? { ...item, subnets: item.subnets.filter((subnet) => subnet.name !== subnetName) } : item));
  return { ok: true, state: { ...state, vnets, activity: log(state, "Delete Subnet", `${vnetName}/${subnetName}`, now) } };
}

/** Associates (or with `nsg` null, dissociates) a network security group and a subnet. */
export function setSubnetNsg(state: ThreeTierState, vnetName: string, subnetName: string, nsg: string | null, now: string): SimResult {
  const vnet = findVnet(state, vnetName);
  const subnet = findSubnet(vnet, subnetName);
  if (!vnet || !subnet) {
    return fail(`Subnet '${subnetName}' was not found.`);
  }
  const error = nsgAssignError(state, nsg, vnet);
  if (error) {
    return fail(error);
  }
  if (nsg && subnet.nsg === nsg) {
    return fail(`${subnetName} is already associated with ${nsg}.`);
  }
  const vnets = state.vnets.map((item) =>
    item.name === vnetName ? { ...item, subnets: item.subnets.map((entry) => (entry.name === subnetName ? { ...entry, nsg } : entry)) } : item,
  );
  return { ok: true, state: { ...state, vnets, activity: log(state, "Create or Update Subnet", `${vnetName}/${subnetName}`, now) } };
}

/* ---------------------------------------------------------------------- */
/* Network security groups                                                */
/* ---------------------------------------------------------------------- */

export interface CreateNsgInput {
  resourceGroup: string;
  name: string;
  region: Region;
}

export function validateCreateNsg(state: ThreeTierState, input: CreateNsgInput): Array<[string, string | null]> {
  const name = input.name.trim();
  let nameError = resourceNameError(name, "network security group");
  if (!nameError && findNsg(state, name)) {
    nameError = `A network security group named '${name}' already exists in resource group ${RESOURCE_GROUP}.`;
  }
  return [
    ["Basics > Resource group", input.resourceGroup ? null : "The value must not be empty."],
    ["Basics > Name", nameError],
  ];
}

export function createNsg(state: ThreeTierState, input: CreateNsgInput, now: string): SimResult {
  const error = validateCreateNsg(state, input).find(([, problem]) => problem);
  if (error) {
    return fail(`${error[0]}: ${error[1]}`);
  }
  const name = input.name.trim();
  const nsg: NetworkSecurityGroup = { name, location: input.region, inbound: [], createdAt: now };
  return { ok: true, state: { ...state, nsgs: [...state.nsgs, nsg], activity: log(state, "Create or Update Network Security Group", name, now) } };
}

export function deleteNsg(state: ThreeTierState, name: string, now: string): SimResult {
  if (!findNsg(state, name)) {
    return fail(`Network security group '${name}' was not found.`);
  }
  const used = nsgSubnets(state, name);
  if (used.length > 0) {
    return fail(`${name} is associated with ${used.map((item) => `${item.vnet.name}/${item.subnet.name}`).join(", ")}. Dissociate it from its subnets first.`);
  }
  return { ok: true, state: { ...state, nsgs: state.nsgs.filter((item) => item.name !== name), activity: log(state, "Delete Network Security Group", name, now) } };
}

export interface RuleInput {
  sourceKind: AddressKind;
  sourceAddresses: string;
  sourceTag: ServiceTag;
  sourcePorts: string;
  destinationKind: AddressKind;
  destinationAddresses: string;
  destinationTag: ServiceTag;
  service: string;
  ports: string;
  protocol: Protocol;
  action: RuleAction;
  priority: string;
  name: string;
  description: string;
}

/** The next free priority, counting up from 100 in steps of 10 like the portal. */
export function suggestedPriority(nsg: NetworkSecurityGroup): number {
  const used = new Set(nsg.inbound.map((rule) => rule.priority));
  let priority = nsg.inbound.length === 0 ? 100 : Math.max(...nsg.inbound.map((rule) => rule.priority)) + 10;
  while (used.has(priority) && priority < 4096) {
    priority += 10;
  }
  return Math.min(priority, 4096);
}

export function defaultRuleInput(nsg: NetworkSecurityGroup): RuleInput {
  return {
    sourceKind: "Any",
    sourceAddresses: "",
    sourceTag: "VirtualNetwork",
    sourcePorts: "*",
    destinationKind: "Any",
    destinationAddresses: "",
    destinationTag: "VirtualNetwork",
    service: "Custom",
    ports: "8080",
    protocol: "Any",
    action: "Allow",
    priority: String(suggestedPriority(nsg)),
    name: "",
    description: "",
  };
}

/** The name the portal suggests, like AllowCidrBlockCustom8080Inbound. */
export function suggestedRuleName(input: RuleInput): string {
  const source = input.sourceKind === "Any" ? "Any" : input.sourceKind === "IP Addresses" ? "CidrBlock" : input.sourceKind === "Service Tag" ? "Tag" : "Asg";
  const service = input.service === "Custom" ? `Custom${input.ports.trim() === "*" ? "Any" : input.ports.trim().replace(/[^0-9]+/g, "_")}` : input.service.replace(/\s+/g, "_");
  return `${input.action}${source}${service}Inbound`;
}

export function ruleInputFrom(rule: SecurityRule): RuleInput {
  const side = (endpoint: Endpoint) => ({
    kind: endpoint.kind as AddressKind,
    addresses: endpoint.kind === "IP Addresses" ? endpoint.values.join(", ") : "",
    tag: endpoint.kind === "Service Tag" ? endpoint.tag : ("VirtualNetwork" as ServiceTag),
  });
  const source = side(rule.source);
  const destination = side(rule.destination);
  return {
    sourceKind: source.kind,
    sourceAddresses: source.addresses,
    sourceTag: source.tag,
    sourcePorts: rule.sourcePorts,
    destinationKind: destination.kind,
    destinationAddresses: destination.addresses,
    destinationTag: destination.tag,
    service: rule.service,
    ports: rule.ports,
    protocol: rule.protocol,
    action: rule.action,
    priority: String(rule.priority),
    name: rule.name,
    description: rule.description,
  };
}

function portRangesError(text: string, label: string): string | null {
  const value = text.trim();
  if (!value) {
    return `${label}: The value must not be empty.`;
  }
  if (value === "*") {
    return null;
  }
  for (const part of value.split(",").map((item) => item.trim())) {
    const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part);
    const low = match ? Number(match[1]) : NaN;
    const high = match?.[2] ? Number(match[2]) : low;
    if (!match || low < 0 || high > 65535 || low > high) {
      return `${label}: '${part}' isn't a valid port or range. Use a single port (8080), a range (8000-8100), a comma-separated list, or * for any port.`;
    }
  }
  return null;
}

function addressListError(text: string, label: string): string | null {
  const values = text.split(",").map((item) => item.trim()).filter(Boolean);
  if (values.length === 0) {
    return `${label}: Enter at least one IP address or CIDR range, like 10.10.0.0/24.`;
  }
  for (const value of values) {
    if (parseIp(value) !== null) {
      continue;
    }
    const block = parseCidr(value);
    if (!block) {
      return `${label}: '${value}' isn't a valid IP address or CIDR range.`;
    }
    if (networkOf(block) !== block.base) {
      return `${label}: ${value} isn't a valid network address: the host bits must be zero. Did you mean ${formatIp(networkOf(block))}/${block.bits}?`;
    }
  }
  return null;
}

/** Error for the rule form, or null when the rule can be saved. */
export function validateRule(nsg: NetworkSecurityGroup, input: RuleInput, originalName?: string): string | null {
  if (input.sourceKind === "IP Addresses") {
    const error = addressListError(input.sourceAddresses, "Source IP addresses/CIDR ranges");
    if (error) {
      return error;
    }
  }
  if (input.sourceKind === "Application security group" || input.destinationKind === "Application security group") {
    return `There are no application security groups in ${RESOURCE_GROUP}. Use IP Addresses or a Service Tag instead.`;
  }
  const sourcePortError = portRangesError(input.sourcePorts, "Source port ranges");
  if (sourcePortError) {
    return sourcePortError;
  }
  if (input.destinationKind === "IP Addresses") {
    const error = addressListError(input.destinationAddresses, "Destination IP addresses/CIDR ranges");
    if (error) {
      return error;
    }
  }
  const portError = portRangesError(input.ports, "Destination port ranges");
  if (portError) {
    return portError;
  }
  const priorityText = input.priority.trim();
  const priority = Number(priorityText);
  if (!/^\d+$/.test(priorityText) || priority < 100 || priority > 4096) {
    return "Priority: The value must be a whole number between 100 and 4096. Lower numbers are processed first.";
  }
  const name = input.name.trim();
  const nameError = resourceNameError(name, "security rule");
  if (nameError) {
    return `Name: ${nameError}`;
  }
  const others = nsg.inbound.filter((rule) => rule.name !== originalName);
  if (others.some((rule) => rule.name.toLowerCase() === name.toLowerCase())) {
    return `Name: A security rule named '${name}' already exists in ${nsg.name}.`;
  }
  const clash = others.find((rule) => rule.priority === priority);
  if (clash) {
    return `Priority: Security rule ${clash.name} already uses priority ${priority} for inbound traffic. Two rules in the same direction can't share a priority, because the priority decides which one wins.`;
  }
  return null;
}

function endpointFrom(kind: AddressKind, addresses: string, tag: ServiceTag): Endpoint {
  if (kind === "IP Addresses") {
    return { kind, values: addresses.split(",").map((item) => item.trim()).filter(Boolean) };
  }
  if (kind === "Service Tag") {
    return { kind, tag };
  }
  return { kind: "Any" };
}

function ruleFrom(input: RuleInput): SecurityRule {
  return {
    name: input.name.trim(),
    priority: Number(input.priority.trim()),
    source: endpointFrom(input.sourceKind, input.sourceAddresses, input.sourceTag),
    sourcePorts: input.sourcePorts.trim(),
    destination: endpointFrom(input.destinationKind, input.destinationAddresses, input.destinationTag),
    service: input.service,
    ports: input.ports.trim(),
    protocol: input.protocol,
    action: input.action,
    description: input.description.trim(),
    isDefault: false,
  };
}

/** Adds a rule, or replaces `originalName` when editing. */
export function saveInboundRule(state: ThreeTierState, nsgName: string, input: RuleInput, now: string, originalName?: string): SimResult {
  const nsg = findNsg(state, nsgName);
  if (!nsg) {
    return fail(`Network security group '${nsgName}' was not found.`);
  }
  const error = validateRule(nsg, input, originalName);
  if (error) {
    return fail(error);
  }
  const rule = ruleFrom(input);
  const inbound = originalName ? nsg.inbound.map((item) => (item.name === originalName ? rule : item)) : [...nsg.inbound, rule];
  if (originalName && !nsg.inbound.some((item) => item.name === originalName)) {
    return fail(`Security rule '${originalName}' was not found.`);
  }
  const nsgs = state.nsgs.map((item) => (item.name === nsgName ? { ...item, inbound: inbound.sort((a, b) => a.priority - b.priority) } : item));
  return { ok: true, state: { ...state, nsgs, activity: log(state, "Create or Update Security Rule", `${nsgName}/${rule.name}`, now) } };
}

export function deleteInboundRule(state: ThreeTierState, nsgName: string, ruleName: string, now: string): SimResult {
  const nsg = findNsg(state, nsgName);
  if (!nsg || !nsg.inbound.some((rule) => rule.name === ruleName)) {
    return fail(`Security rule '${ruleName}' was not found.`);
  }
  const nsgs = state.nsgs.map((item) => (item.name === nsgName ? { ...item, inbound: item.inbound.filter((rule) => rule.name !== ruleName) } : item));
  return { ok: true, state: { ...state, nsgs, activity: log(state, "Delete Security Rule", `${nsgName}/${ruleName}`, now) } };
}

export function inboundRules(nsg: NetworkSecurityGroup): SecurityRule[] {
  return [...nsg.inbound, ...DEFAULT_INBOUND_RULES].sort((a, b) => a.priority - b.priority);
}

export function endpointLabel(endpoint: Endpoint): string {
  if (endpoint.kind === "Any") {
    return "Any";
  }
  return endpoint.kind === "IP Addresses" ? endpoint.values.join(", ") : endpoint.tag;
}

export const portsLabel = (ports: string) => (ports === "*" ? "Any" : ports);

/* ---------------------------------------------------------------------- */
/* Traffic evaluation                                                     */
/* ---------------------------------------------------------------------- */

interface Packet {
  sourceIp: string;
  destinationIp: string;
  port: number;
  protocol: "TCP" | "ICMP";
}

function portMatches(ports: string, port: number): boolean {
  if (ports.trim() === "*") {
    return true;
  }
  return ports.split(",").some((part) => {
    const [low, high] = part.trim().split("-").map(Number);
    return port >= low && port <= (high ?? low);
  });
}

function endpointMatches(endpoint: Endpoint, ip: string, vnet: VirtualNetwork): boolean {
  switch (endpoint.kind) {
    case "Any":
      return true;
    case "IP Addresses":
      return endpoint.values.some((value) => (value.includes("/") ? ipInCidr(ip, value) : value === ip));
    case "Service Tag":
      switch (endpoint.tag) {
        case "VirtualNetwork":
          return ipInCidr(ip, vnet.addressSpace);
        case "AzureLoadBalancer":
          return ip === AZURE_LB_IP;
        case "Internet":
          return !ipInCidr(ip, vnet.addressSpace) && ip !== AZURE_LB_IP;
        case "GatewayManager":
          return false;
      }
  }
}

function protocolMatches(rule: SecurityRule, protocol: "TCP" | "ICMP"): boolean {
  return rule.protocol === "Any" || (protocol === "TCP" ? rule.protocol === "TCP" : rule.protocol === "ICMPv4");
}

/** Walks an NSG's inbound rules in priority order. The first match decides. */
export function evaluateInbound(nsg: NetworkSecurityGroup, packet: Packet, vnet: VirtualNetwork): SecurityRule {
  const rules = inboundRules(nsg);
  return (
    rules.find(
      (rule) =>
        protocolMatches(rule, packet.protocol) &&
        (packet.protocol === "ICMP" || portMatches(rule.ports, packet.port)) &&
        endpointMatches(rule.source, packet.sourceIp, vnet) &&
        endpointMatches(rule.destination, packet.destinationIp, vnet),
    ) ?? DEFAULT_INBOUND_RULES[2]
  );
}

interface SubnetDecision {
  allowed: boolean;
  hit: RuleHit | null;
  note: string | null;
}

/** The inbound decision for traffic entering a subnet, from its NSG (if any). */
function subnetDecision(state: ThreeTierState, vnet: VirtualNetwork, subnet: Subnet, packet: Packet, privateEndpoint = false): SubnetDecision {
  if (!subnet.nsg) {
    return { allowed: true, hit: null, note: `No network security group is associated with ${subnet.name}, so all inbound traffic is allowed.` };
  }
  const nsg = findNsg(state, subnet.nsg);
  if (!nsg) {
    return { allowed: true, hit: null, note: null };
  }
  if (privateEndpoint && subnet.privateEndpointPolicy === "Disabled") {
    return {
      allowed: true,
      hit: null,
      note: `Private endpoint network policies are Disabled on ${subnet.name}, so ${nsg.name}'s rules aren't applied to private endpoint traffic. Edit the subnet and set Private endpoint network policy to Network security groups to enforce them.`,
    };
  }
  const rule = evaluateInbound(nsg, packet, vnet);
  return {
    allowed: rule.action === "Allow",
    hit: { nsg: nsg.name, attachedTo: `Subnet ${subnet.name}`, direction: "Inbound", rule: rule.name, priority: rule.priority, action: rule.action },
    note: null,
  };
}

/* ---------------------------------------------------------------------- */
/* Azure SQL                                                              */
/* ---------------------------------------------------------------------- */

export interface NewServerInput {
  name: string;
  location: Region;
  auth: SqlAuth;
  adminLogin: string;
  password: string;
  confirmPassword: string;
}

export interface PrivateEndpointInput {
  name: string;
  vnet: string;
  subnet: string;
  dnsIntegration: boolean;
}

export type Connectivity = "none" | "public" | "private";

export interface CreateSqlInput {
  resourceGroup: string;
  databaseName: string;
  /** An existing server, or "" when creating a new one. */
  server: string;
  newServer: NewServerInput | null;
  elasticPool: boolean;
  workload: "Development" | "Production";
  compute: SqlCompute;
  backupRedundancy: BackupRedundancy;
  connectivity: Connectivity;
  allowAzureServices: boolean;
  addClientIp: boolean;
  privateEndpoints: PrivateEndpointInput[];
}

export const defaultCreateSqlInput = (): CreateSqlInput => ({
  resourceGroup: "",
  databaseName: "",
  server: "",
  newServer: null,
  elasticPool: false,
  workload: "Development",
  compute: "gp-serverless",
  backupRedundancy: "Locally-redundant",
  connectivity: "none",
  allowAzureServices: false,
  addClientIp: false,
  privateEndpoints: [],
});

export const defaultNewServerInput = (): NewServerInput => ({ name: "", location: "eastus", auth: "entra", adminLogin: "", password: "", confirmPassword: "" });

const RESERVED_LOGINS = ["admin", "administrator", "sa", "root", "dbmanager", "loginmanager", "dbo", "guest", "public", "sysadmin", "user"];

export function validateNewServer(state: ThreeTierState, input: NewServerInput): string | null {
  const name = input.name.trim();
  if (!name) {
    return "Server name: The value must not be empty.";
  }
  if (name.length < 1 || name.length > 63 || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name)) {
    return "Server name: Your server name can contain only lowercase letters, numbers and '-', but can't start or end with '-' or have more than 63 characters.";
  }
  if (TAKEN_SERVER_NAMES.includes(name) || findServer(state, name)) {
    return `Server name: The specified server name '${name}' is already in use. Server names are global DNS names (${serverFqdn(name)}), so add something unique, like sql-booking-yourname.`;
  }
  if (usesSqlLogin(input.auth)) {
    const login = input.adminLogin.trim();
    if (!login) {
      return "Server admin login: The value must not be empty.";
    }
    if (RESERVED_LOGINS.includes(login.toLowerCase()) || !/^[A-Za-z][A-Za-z0-9_]*$/.test(login)) {
      return "Server admin login: The login name must not be a typical system name (like admin, administrator, sa, root, dbmanager) or a built-in user or role (like dbo, guest, public), and can contain only letters, numbers and underscores.";
    }
    const password = input.password;
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
    if (password.length < 8 || password.length > 128 || classes < 3) {
      return "Password: Your password must be at least 8 characters and contain characters from three of these categories: uppercase letters, lowercase letters, numbers and non-alphanumeric characters.";
    }
    if (password.toLowerCase().includes(login.toLowerCase())) {
      return "Password: Your password can't contain all or part of the login name.";
    }
    if (password !== input.confirmPassword) {
      return "Confirm password: The passwords don't match.";
    }
  }
  return null;
}

export function validatePrivateEndpoint(state: ThreeTierState, input: PrivateEndpointInput, pending: PrivateEndpointInput[] = []): string | null {
  const name = input.name.trim();
  const nameError = resourceNameError(name, "private endpoint");
  if (nameError) {
    return `Name: ${nameError}`;
  }
  if (state.privateEndpoints.some((pe) => pe.name === name) || pending.some((pe) => pe.name.trim() === name)) {
    return `Name: A private endpoint named '${name}' already exists in resource group ${RESOURCE_GROUP}.`;
  }
  const vnet = findVnet(state, input.vnet);
  if (!vnet) {
    return "Virtual network: Select a virtual network. Create one in Virtual networks first if the list is empty.";
  }
  const subnet = findSubnet(vnet, input.subnet);
  if (!subnet) {
    return "Subnet: Select a subnet.";
  }
  const gateway = state.gateways.find((gw) => gw.vnet === vnet.name && gw.subnet === subnet.name);
  if (gateway) {
    return `Subnet: ${subnet.name} is dedicated to application gateway ${gateway.name}. An Application Gateway subnet can't hold other resources.`;
  }
  return null;
}

export function validateCreateSql(state: ThreeTierState, input: CreateSqlInput): Array<[string, string | null]> {
  const name = input.databaseName.trim();
  let dbError: string | null = null;
  if (!name) {
    dbError = "The value must not be empty.";
  } else if (name.length > 128 || /[<>*%&:\\/?]/.test(name) || /[. ]$/.test(name)) {
    dbError = "Your database name can't end with '.' or ' ', can't contain '<,>,*,%,&,:,\\,/,?' and can have up to 128 characters.";
  } else if (["master", "model", "msdb", "tempdb"].includes(name.toLowerCase())) {
    dbError = `'${name}' is a reserved system database name.`;
  } else if (input.server && state.sqlDatabases.some((db) => db.server === input.server && db.name === name)) {
    dbError = `A database named '${name}' already exists on server ${input.server}.`;
  }
  let serverError: string | null = null;
  if (!input.server && !input.newServer) {
    serverError = "Select a server or choose Create new.";
  } else if (!input.server && input.newServer) {
    serverError = validateNewServer(state, input.newServer);
  }
  let networkError: string | null = null;
  if (input.connectivity === "private") {
    if (input.privateEndpoints.length === 0) {
      networkError = "Private endpoint connectivity needs at least one private endpoint. Choose + Add private endpoint, or pick another connectivity method.";
    }
    for (let index = 0; index < input.privateEndpoints.length && !networkError; index += 1) {
      networkError = validatePrivateEndpoint(state, input.privateEndpoints[index], input.privateEndpoints.slice(0, index));
    }
  }
  return [
    ["Basics > Resource group", input.resourceGroup ? null : "The value must not be empty."],
    ["Basics > Database name", dbError],
    ["Basics > Server", serverError],
    ["Networking > Private endpoints", networkError],
  ];
}

function makeEndpoint(state: ThreeTierState, input: PrivateEndpointInput, server: string, now: string): PrivateEndpoint | string {
  const vnet = findVnet(state, input.vnet)!;
  const subnet = findSubnet(vnet, input.subnet)!;
  const ip = nextIps(state, vnet.name, subnet, 1);
  if (!ip) {
    return `Subnet ${subnet.name} has no free IP addresses.`;
  }
  return { name: input.name.trim(), server, vnet: vnet.name, subnet: subnet.name, ip: ip[0], dnsIntegration: input.dnsIntegration, createdAt: now };
}

export function createSqlDatabase(state: ThreeTierState, input: CreateSqlInput, now: string): SimResult {
  const error = validateCreateSql(state, input).find(([, problem]) => problem);
  if (error) {
    return fail(`${error[0]}: ${error[1]}`);
  }
  let next = state;
  let serverName = input.server;
  if (!serverName && input.newServer) {
    const ns = input.newServer;
    serverName = ns.name.trim();
    const server: SqlServer = {
      name: serverName,
      location: ns.location,
      auth: ns.auth,
      adminLogin: usesSqlLogin(ns.auth) ? ns.adminLogin.trim() : null,
      // Choosing "No access" or "Private endpoint" turns public network access off, like the portal.
      publicNetworkAccess: input.connectivity === "public" ? "Enabled" : "Disabled",
      allowAzureServices: input.connectivity === "public" && input.allowAzureServices,
      createdAt: now,
    };
    next = { ...next, sqlServers: [...next.sqlServers, server], activity: log(next, "Create/Update Server", serverName, now) };
  }
  const endpoints: PrivateEndpoint[] = [];
  if (input.connectivity === "private") {
    for (const pe of input.privateEndpoints) {
      const made = makeEndpoint({ ...next, privateEndpoints: [...next.privateEndpoints, ...endpoints] }, pe, serverName, now);
      if (typeof made === "string") {
        return fail(made);
      }
      endpoints.push(made);
    }
  }
  const database: SqlDatabase = {
    name: input.databaseName.trim(),
    server: serverName,
    compute: input.compute,
    backupRedundancy: input.backupRedundancy,
    workload: input.workload,
    createdAt: now,
  };
  let activity = log(next, "Create/Update Database", `${serverName}/${database.name}`, now);
  for (const pe of endpoints) {
    activity = [...activity, { operation: "Create or Update Private Endpoint", resource: pe.name, time: now }];
  }
  return {
    ok: true,
    state: { ...next, sqlDatabases: [...next.sqlDatabases, database], privateEndpoints: [...next.privateEndpoints, ...endpoints], activity },
  };
}

export function addPrivateEndpoint(state: ThreeTierState, serverName: string, input: PrivateEndpointInput, now: string): SimResult {
  if (!findServer(state, serverName)) {
    return fail(`Server '${serverName}' was not found.`);
  }
  const error = validatePrivateEndpoint(state, input);
  if (error) {
    return fail(error);
  }
  const made = makeEndpoint(state, input, serverName, now);
  if (typeof made === "string") {
    return fail(made);
  }
  return {
    ok: true,
    state: { ...state, privateEndpoints: [...state.privateEndpoints, made], activity: log(state, "Create or Update Private Endpoint", made.name, now) },
  };
}

export function deletePrivateEndpoint(state: ThreeTierState, name: string, now: string): SimResult {
  if (!state.privateEndpoints.some((pe) => pe.name === name)) {
    return fail(`Private endpoint '${name}' was not found.`);
  }
  return {
    ok: true,
    state: { ...state, privateEndpoints: state.privateEndpoints.filter((pe) => pe.name !== name), activity: log(state, "Delete Private Endpoint", name, now) },
  };
}

export function setPublicNetworkAccess(state: ThreeTierState, serverName: string, access: "Enabled" | "Disabled", now: string): SimResult {
  const server = findServer(state, serverName);
  if (!server) {
    return fail(`Server '${serverName}' was not found.`);
  }
  const sqlServers = state.sqlServers.map((item) => (item.name === serverName ? { ...item, publicNetworkAccess: access } : item));
  return { ok: true, state: { ...state, sqlServers, activity: log(state, "Create/Update Server", serverName, now) } };
}

export function deleteSqlDatabase(state: ThreeTierState, name: string, now: string): SimResult {
  const db = findDatabase(state, name);
  if (!db) {
    return fail(`Database '${name}' was not found.`);
  }
  return {
    ok: true,
    state: { ...state, sqlDatabases: state.sqlDatabases.filter((item) => item.name !== name), activity: log(state, "Delete Database", `${db.server}/${name}`, now) },
  };
}

/* ---------------------------------------------------------------------- */
/* Virtual machines                                                       */
/* ---------------------------------------------------------------------- */

export interface CreateVmInput {
  resourceGroup: string;
  name: string;
  region: Region;
  image: string;
  size: string;
  adminUsername: string;
  keyPairName: string;
  vnet: string;
  subnet: string;
  publicIp: "new" | "none";
}

export const defaultCreateVmInput = (): CreateVmInput => ({
  resourceGroup: "",
  name: "",
  region: "eastus",
  image: VM_IMAGES[0],
  size: "Standard_B2s",
  adminUsername: "azureuser",
  keyPairName: "",
  vnet: "",
  subnet: "",
  publicIp: "new",
});

export function validateCreateVm(state: ThreeTierState, input: CreateVmInput): Array<[string, string | null]> {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "The value must not be empty.";
  } else if (name.length > 64 || !/^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?$/.test(name)) {
    nameError = "Virtual machine names can contain only letters, numbers and hyphens, can't start or end with a hyphen, and can have up to 64 characters.";
  } else if (findVm(state, name)) {
    nameError = `A virtual machine named '${name}' already exists in resource group ${RESOURCE_GROUP}.`;
  }
  const user = input.adminUsername.trim();
  let userError: string | null = null;
  if (!user) {
    userError = "The value must not be empty.";
  } else if (RESERVED_LOGINS.includes(user.toLowerCase()) || !/^[a-z_][a-z0-9_-]*$/.test(user)) {
    userError = "Username must start with a lowercase letter or underscore, contain only lowercase letters, numbers, hyphens and underscores, and can't be a reserved name like admin or root.";
  }
  let networkError: string | null = null;
  const vnet = findVnet(state, input.vnet);
  if (!vnet) {
    networkError = "Select a virtual network. Create vnet-booking in Virtual networks first if the list is empty.";
  } else if (vnet.location !== input.region) {
    networkError = `${vnet.name} is in ${regionLabel(vnet.location)}. A VM can only connect to a virtual network in its own region.`;
  } else {
    const subnet = findSubnet(vnet, input.subnet);
    const gateway = subnet && state.gateways.find((gw) => gw.vnet === vnet.name && gw.subnet === subnet.name);
    if (!subnet) {
      networkError = "Select a subnet.";
    } else if (gateway) {
      networkError = `Subnet ${subnet.name} is used by application gateway ${gateway.name}. Application Gateway needs a dedicated subnet, so VMs can't go there. Use ${APP_SUBNET}.`;
    }
  }
  return [
    ["Basics > Resource group", input.resourceGroup ? null : "The value must not be empty."],
    ["Basics > Virtual machine name", nameError],
    ["Basics > Username", userError],
    ["Networking > Subnet", networkError],
  ];
}

export function createVm(state: ThreeTierState, input: CreateVmInput, now: string): SimResult {
  const error = validateCreateVm(state, input).find(([, problem]) => problem);
  if (error) {
    return fail(`${error[0]}: ${error[1]}`);
  }
  const vnet = findVnet(state, input.vnet)!;
  const subnet = findSubnet(vnet, input.subnet)!;
  const ip = nextIps(state, vnet.name, subnet, 1);
  if (!ip) {
    return fail(`Subnet ${subnet.name} has no free IP addresses.`);
  }
  const name = input.name.trim();
  const vm: VirtualMachine = {
    name,
    location: input.region,
    image: input.image,
    size: input.size,
    adminUsername: input.adminUsername.trim(),
    vnet: vnet.name,
    subnet: subnet.name,
    privateIp: ip[0],
    publicIpName: input.publicIp === "new" ? `${name}-ip` : null,
    createdAt: now,
  };
  return { ok: true, state: { ...state, vms: [...state.vms, vm], activity: log(state, "Create or Update Virtual Machine", name, now) } };
}

export function dissociatePublicIp(state: ThreeTierState, vmName: string, now: string): SimResult {
  const vm = findVm(state, vmName);
  if (!vm) {
    return fail(`Virtual machine '${vmName}' was not found.`);
  }
  if (!vm.publicIpName) {
    return fail(`${vmName} has no public IP address.`);
  }
  const vms = state.vms.map((item) => (item.name === vmName ? { ...item, publicIpName: null } : item));
  return { ok: true, state: { ...state, vms, activity: log(state, "Dissociate Public IP Address", `${vmName}-nic`, now) } };
}

export function deleteVm(state: ThreeTierState, vmName: string, now: string): SimResult {
  if (!findVm(state, vmName)) {
    return fail(`Virtual machine '${vmName}' was not found.`);
  }
  const gateways = state.gateways.map((gw) => ({ ...gw, pools: gw.pools.map((pool) => ({ ...pool, targets: pool.targets.filter((target) => target !== vmName) })) }));
  return { ok: true, state: { ...state, vms: state.vms.filter((vm) => vm.name !== vmName), gateways, activity: log(state, "Delete Virtual Machine", vmName, now) } };
}

/* ---------------------------------------------------------------------- */
/* Application Gateway                                                    */
/* ---------------------------------------------------------------------- */

export interface RuleDraft {
  name: string;
  priority: string;
  listenerName: string;
  listenerPort: string;
  pool: string;
  settingsName: string;
  settingsPort: string;
}

export interface CreateGatewayInput {
  resourceGroup: string;
  name: string;
  region: Region;
  tier: GatewayTier;
  autoscale: boolean;
  minInstances: string;
  maxInstances: string;
  vnet: string;
  subnet: string;
  publicIpName: string;
  pools: BackendPool[];
  rules: RuleDraft[];
}

export const defaultCreateGatewayInput = (): CreateGatewayInput => ({
  resourceGroup: "",
  name: "",
  region: "eastus",
  tier: "Standard_v2",
  autoscale: true,
  minInstances: "0",
  maxInstances: "10",
  vnet: "",
  subnet: "",
  publicIpName: "",
  pools: [],
  rules: [],
});

export const defaultRuleDraft = (pool = ""): RuleDraft => ({
  name: "",
  priority: "100",
  listenerName: "",
  listenerPort: "80",
  pool,
  settingsName: "",
  settingsPort: "80",
});

/** Error for the gateway subnet, or null. */
export function gatewaySubnetError(state: ThreeTierState, vnetName: string, subnetName: string, gatewayName = ""): string | null {
  const vnet = findVnet(state, vnetName);
  if (!vnet) {
    return "Select a virtual network. Create vnet-booking in Virtual networks first if the list is empty.";
  }
  const subnet = findSubnet(vnet, subnetName);
  if (!subnet) {
    return "Select a subnet.";
  }
  const others = subnetUsers(state, vnet.name, subnet.name).filter((user) => user !== gatewayName && !state.gateways.some((gw) => gw.name === user));
  if (others.length > 0) {
    return `Subnet ${subnet.name} contains ${others.join(", ")}. Application Gateway needs a dedicated subnet: it can only share a subnet with other application gateways. Choose ${GATEWAY_SUBNET}.`;
  }
  const block = parseCidr(subnet.prefix);
  if (block && block.bits > 26) {
    return `Subnet ${subnet.name} (${subnet.prefix}) is too small. Application Gateway v2 needs a subnet of /26 or larger (a /24 is recommended) so it can scale out.`;
  }
  return null;
}

function ruleDraftError(input: CreateGatewayInput, rule: RuleDraft): string | null {
  if (resourceNameError(rule.name.trim(), "rule")) {
    return `Rule name: ${resourceNameError(rule.name.trim(), "rule")}`;
  }
  const priority = Number(rule.priority);
  if (!/^\d+$/.test(rule.priority.trim()) || priority < 1 || priority > 20000) {
    return "Priority: Enter a whole number between 1 and 20000.";
  }
  if (resourceNameError(rule.listenerName.trim(), "listener")) {
    return `Listener name: ${resourceNameError(rule.listenerName.trim(), "listener")}`;
  }
  const listenerPort = Number(rule.listenerPort);
  if (!/^\d+$/.test(rule.listenerPort.trim()) || listenerPort < 1 || listenerPort > 65199) {
    return "Listener port: Enter a port between 1 and 65199.";
  }
  if (!input.pools.some((pool) => pool.name === rule.pool)) {
    return "Backend target: Select a backend pool.";
  }
  if (resourceNameError(rule.settingsName.trim(), "backend settings")) {
    return `Backend settings name: ${resourceNameError(rule.settingsName.trim(), "backend settings")}`;
  }
  const port = Number(rule.settingsPort);
  if (!/^\d+$/.test(rule.settingsPort.trim()) || port < 1 || port > 65535) {
    return "Backend port: Enter a port between 1 and 65535.";
  }
  return null;
}

export function validateRuleDraft(input: CreateGatewayInput, rule: RuleDraft, index: number | null): string | null {
  const error = ruleDraftError(input, rule);
  if (error) {
    return error;
  }
  const others = input.rules.filter((_, position) => position !== index);
  if (others.some((other) => other.name.trim() === rule.name.trim())) {
    return `Rule name: A routing rule named '${rule.name.trim()}' already exists.`;
  }
  if (others.some((other) => other.priority.trim() === rule.priority.trim())) {
    return "Priority: Each routing rule needs its own priority.";
  }
  if (others.some((other) => other.listenerPort.trim() === rule.listenerPort.trim())) {
    return `Listener port: Another listener already uses port ${rule.listenerPort.trim()} on the public frontend IP.`;
  }
  return null;
}

export function validateCreateGateway(state: ThreeTierState, input: CreateGatewayInput): Array<[string, string | null]> {
  const name = input.name.trim();
  let nameError = resourceNameError(name, "application gateway");
  if (!nameError && findGateway(state, name)) {
    nameError = `An application gateway named '${name}' already exists in resource group ${RESOURCE_GROUP}.`;
  }
  let scaleError: string | null = null;
  const min = Number(input.minInstances);
  const max = Number(input.maxInstances);
  if (!/^\d+$/.test(input.minInstances.trim()) || min > 125) {
    scaleError = input.autoscale ? "Minimum instance count must be between 0 and 125." : "Instance count must be between 1 and 125.";
  } else if (!input.autoscale && min < 1) {
    scaleError = "Instance count must be between 1 and 125.";
  } else if (input.autoscale && (!/^\d+$/.test(input.maxInstances.trim()) || max < 2 || max > 125 || max < min)) {
    scaleError = "Maximum instance count must be between 2 and 125, and not less than the minimum.";
  }
  const vnet = findVnet(state, input.vnet);
  let networkError: string | null = gatewaySubnetError(state, input.vnet, input.subnet);
  if (!networkError && vnet && vnet.location !== input.region) {
    networkError = `${vnet.name} is in ${regionLabel(vnet.location)}. The gateway must be in the same region as its virtual network.`;
  }
  const pip = input.publicIpName.trim();
  let frontendError: string | null = null;
  if (!pip) {
    frontendError = "Choose a public IP address, or Add new. Application Gateway needs a public frontend so visitors on the internet can reach it.";
  } else if (resourceNameError(pip, "public IP address")) {
    frontendError = resourceNameError(pip, "public IP address");
  } else if (state.gateways.some((gw) => gw.publicIpName === pip) || state.vms.some((vm) => vm.publicIpName === pip)) {
    frontendError = `Public IP address ${pip} is already associated with another resource.`;
  }
  let backendError: string | null = null;
  if (input.pools.length === 0) {
    backendError = "Add at least one backend pool.";
  }
  let rulesError: string | null = null;
  if (input.rules.length === 0) {
    rulesError = "Add at least one routing rule. The rule connects a listener on the frontend to a backend pool.";
  } else {
    for (const rule of input.rules) {
      rulesError = rulesError ?? ruleDraftError(input, rule);
    }
  }
  return [
    ["Basics > Resource group", input.resourceGroup ? null : "The value must not be empty."],
    ["Basics > Application gateway name", nameError],
    ["Basics > Instance count", scaleError],
    ["Basics > Subnet", networkError],
    ["Frontends > Public IP address", frontendError],
    ["Backends > Backend pools", backendError],
    ["Configuration > Routing rules", rulesError],
  ];
}

export function createAppGateway(state: ThreeTierState, input: CreateGatewayInput, now: string): SimResult {
  const error = validateCreateGateway(state, input).find(([, problem]) => problem);
  if (error) {
    return fail(`${error[0]}: ${error[1]}`);
  }
  const vnet = findVnet(state, input.vnet)!;
  const subnet = findSubnet(vnet, input.subnet)!;
  const instanceIps = nextIps(state, vnet.name, subnet, 2);
  if (!instanceIps) {
    return fail(`Subnet ${subnet.name} doesn't have enough free addresses for the gateway instances.`);
  }
  const name = input.name.trim();
  const gateway: AppGateway = {
    name,
    location: input.region,
    tier: input.tier,
    minInstances: Number(input.minInstances),
    maxInstances: input.autoscale ? Number(input.maxInstances) : Number(input.minInstances),
    vnet: vnet.name,
    subnet: subnet.name,
    publicIpName: input.publicIpName.trim(),
    instanceIps,
    pools: input.pools.map((pool) => ({ name: pool.name, targets: [...pool.targets] })),
    settings: input.rules.map((rule) => ({ name: rule.settingsName.trim(), protocol: "HTTP", port: Number(rule.settingsPort), probe: null })),
    listeners: input.rules.map((rule) => ({ name: rule.listenerName.trim(), protocol: "HTTP", port: Number(rule.listenerPort) })),
    rules: input.rules.map((rule) => ({
      name: rule.name.trim(),
      priority: Number(rule.priority),
      listener: rule.listenerName.trim(),
      pool: rule.pool,
      settings: rule.settingsName.trim(),
    })),
    probes: [],
    createdAt: now,
  };
  return { ok: true, state: { ...state, gateways: [...state.gateways, gateway], activity: log(state, "Create or Update Application Gateway", name, now) } };
}

function updateGateway(state: ThreeTierState, name: string, change: (gateway: AppGateway) => AppGateway, operation: string, now: string): SimResult {
  const gateway = findGateway(state, name);
  if (!gateway) {
    return fail(`Application gateway '${name}' was not found.`);
  }
  return {
    ok: true,
    state: { ...state, gateways: state.gateways.map((item) => (item.name === name ? change(item) : item)), activity: log(state, operation, name, now) },
  };
}

export function savePoolTargets(state: ThreeTierState, gatewayName: string, poolName: string, targets: string[], now: string): SimResult {
  const gateway = findGateway(state, gatewayName);
  if (!gateway?.pools.some((pool) => pool.name === poolName)) {
    return fail(`Backend pool '${poolName}' was not found.`);
  }
  const missing = targets.find((target) => !findVm(state, target));
  if (missing) {
    return fail(`Virtual machine '${missing}' was not found.`);
  }
  return updateGateway(
    state,
    gatewayName,
    (item) => ({ ...item, pools: item.pools.map((pool) => (pool.name === poolName ? { ...pool, targets: [...targets] } : pool)) }),
    "Create or Update Application Gateway",
    now,
  );
}

export function saveBackendPort(state: ThreeTierState, gatewayName: string, settingsName: string, port: string, now: string): SimResult {
  const gateway = findGateway(state, gatewayName);
  if (!gateway?.settings.some((item) => item.name === settingsName)) {
    return fail(`Backend settings '${settingsName}' were not found.`);
  }
  const value = Number(port);
  if (!/^\d+$/.test(port.trim()) || value < 1 || value > 65535) {
    return fail("Backend port: Enter a port between 1 and 65535.");
  }
  return updateGateway(
    state,
    gatewayName,
    (item) => ({ ...item, settings: item.settings.map((entry) => (entry.name === settingsName ? { ...entry, port: value } : entry)) }),
    "Create or Update Application Gateway",
    now,
  );
}

export interface ProbeInput {
  name: string;
  host: string;
  path: string;
  interval: string;
  timeout: string;
  unhealthyThreshold: string;
  settings: string;
}

export const defaultProbeInput = (settings = ""): ProbeInput => ({
  name: "",
  host: "127.0.0.1",
  path: "/",
  interval: "30",
  timeout: "30",
  unhealthyThreshold: "3",
  settings,
});

export function validateProbe(gateway: AppGateway, input: ProbeInput): string | null {
  const name = input.name.trim();
  if (resourceNameError(name, "health probe")) {
    return `Name: ${resourceNameError(name, "health probe")}`;
  }
  if (gateway.probes.some((probe) => probe.name === name)) {
    return `Name: A health probe named '${name}' already exists.`;
  }
  if (!input.host.trim()) {
    return "Host: The value must not be empty.";
  }
  if (!input.path.trim().startsWith("/")) {
    return "Path: The path must start with '/', like /health.";
  }
  const numbers: Array<[string, string, number, number]> = [
    ["Interval (seconds)", input.interval, 1, 86400],
    ["Timeout (seconds)", input.timeout, 1, 86400],
    ["Unhealthy threshold", input.unhealthyThreshold, 1, 20],
  ];
  for (const [label, value, min, max] of numbers) {
    if (!/^\d+$/.test(value.trim()) || Number(value) < min || Number(value) > max) {
      return `${label}: Enter a whole number between ${min} and ${max}.`;
    }
  }
  if (!gateway.settings.some((item) => item.name === input.settings)) {
    return "Backend settings: Select the backend settings this probe checks.";
  }
  return null;
}

export function addHealthProbe(state: ThreeTierState, gatewayName: string, input: ProbeInput, now: string): SimResult {
  const gateway = findGateway(state, gatewayName);
  if (!gateway) {
    return fail(`Application gateway '${gatewayName}' was not found.`);
  }
  const error = validateProbe(gateway, input);
  if (error) {
    return fail(error);
  }
  const probe: HealthProbe = {
    name: input.name.trim(),
    protocol: "HTTP",
    host: input.host.trim(),
    path: input.path.trim(),
    interval: Number(input.interval),
    timeout: Number(input.timeout),
    unhealthyThreshold: Number(input.unhealthyThreshold),
  };
  return updateGateway(
    state,
    gatewayName,
    (item) => ({
      ...item,
      probes: [...item.probes, probe],
      settings: item.settings.map((entry) => (entry.name === input.settings ? { ...entry, probe: probe.name } : entry)),
    }),
    "Create or Update Application Gateway",
    now,
  );
}

export function deleteHealthProbe(state: ThreeTierState, gatewayName: string, probeName: string, now: string): SimResult {
  const gateway = findGateway(state, gatewayName);
  if (!gateway?.probes.some((probe) => probe.name === probeName)) {
    return fail(`Health probe '${probeName}' was not found.`);
  }
  return updateGateway(
    state,
    gatewayName,
    (item) => ({
      ...item,
      probes: item.probes.filter((probe) => probe.name !== probeName),
      settings: item.settings.map((entry) => (entry.probe === probeName ? { ...entry, probe: null } : entry)),
    }),
    "Create or Update Application Gateway",
    now,
  );
}

export function deleteGateway(state: ThreeTierState, name: string, now: string): SimResult {
  if (!findGateway(state, name)) {
    return fail(`Application gateway '${name}' was not found.`);
  }
  return { ok: true, state: { ...state, gateways: state.gateways.filter((gw) => gw.name !== name), activity: log(state, "Delete Application Gateway", name, now) } };
}

export const probePathFor = (gateway: AppGateway, settings: BackendSettings) =>
  (settings.probe ? gateway.probes.find((probe) => probe.name === settings.probe)?.path : null) ?? "/";

export interface BackendHealthRow {
  pool: string;
  settings: string;
  target: string;
  address: string;
  healthy: boolean;
  details: string;
}

/** What the gateway's probes see for one VM through one backend settings entry. */
function probeVm(state: ThreeTierState, gateway: AppGateway, settings: BackendSettings, vm: VirtualMachine): { healthy: boolean; details: string } {
  const vnet = findVnet(state, vm.vnet);
  const subnet = findSubnet(vnet, vm.subnet);
  if (!vnet || !subnet || vm.vnet !== gateway.vnet) {
    return { healthy: false, details: `Cannot connect to backend server. ${vm.name} isn't in ${gateway.vnet}, so the gateway has no route to it.` };
  }
  const decision = subnetDecision(state, vnet, subnet, { sourceIp: gateway.instanceIps[0], destinationIp: vm.privateIp, port: settings.port, protocol: "TCP" });
  if (!decision.allowed) {
    return {
      healthy: false,
      details: `Cannot connect to backend server. Check whether any NSG/UDR/Firewall is blocking access to the server. (Simulated detail: ${decision.hit?.nsg} rule ${decision.hit?.rule} denies TCP ${settings.port} from ${gateway.instanceIps[0]} in ${gateway.subnet}.)`,
    };
  }
  if (settings.port !== APP_PORT) {
    return {
      healthy: false,
      details: `Cannot connect to backend server. Check if the application is running on the correct port. (Simulated detail: the booking app listens on port ${APP_PORT}, but backend settings ${settings.name} use port ${settings.port}.)`,
    };
  }
  const path = probePathFor(gateway, settings);
  if (path !== HEALTH_PATH) {
    return {
      healthy: false,
      details: `Received invalid status code: 404 in the backend server's HTTP response. As per the health probe configuration, 200-399 is the acceptable status code. (Simulated detail: the probe requests ${path}, and the booking app only answers its health check at ${HEALTH_PATH}.)`,
    };
  }
  return { healthy: true, details: "Success. Received 200 status code" };
}

export function backendHealth(state: ThreeTierState, gateway: AppGateway): BackendHealthRow[] {
  return gateway.rules.flatMap((rule) => {
    const pool = gateway.pools.find((item) => item.name === rule.pool);
    const settings = gateway.settings.find((item) => item.name === rule.settings);
    if (!pool || !settings) {
      return [];
    }
    return pool.targets.flatMap((target) => {
      const vm = findVm(state, target);
      if (!vm) {
        return [];
      }
      const result = probeVm(state, gateway, settings, vm);
      return [{ pool: pool.name, settings: settings.name, target: vm.name, address: vm.privateIp, ...result }];
    });
  });
}

/** What a browser sees on the gateway's frontend IP. */
export function browseGateway(state: ThreeTierState, gateway: AppGateway): { status: number; code: string; message: string } {
  const health = backendHealth(state, gateway);
  if (health.length === 0) {
    return { status: 502, code: "BadGateway", message: "502 Bad Gateway: the backend pool has no targets." };
  }
  if (!health.some((row) => row.healthy)) {
    return { status: 502, code: "BadGateway", message: "502 Bad Gateway: no healthy backend servers. Check Backend health on the application gateway." };
  }
  return { status: 200, code: "OK", message: "OK" };
}

/* ---------------------------------------------------------------------- */
/* Network Watcher: connection troubleshoot                               */
/* ---------------------------------------------------------------------- */

export const isAppVm = (name: string) => (LAB_VMS as readonly string[]).includes(name);

type Resolved =
  | { kind: "vm"; vm: VirtualMachine; viaPublic: boolean }
  | { kind: "gateway"; gateway: AppGateway }
  | { kind: "endpoint"; endpoint: PrivateEndpoint; viaName: string | null }
  | { kind: "sql-public"; server: SqlServer }
  | { kind: "private-unrouted"; ip: string }
  | { kind: "unknown"; ip: string };

function resolveDestination(state: ThreeTierState, input: ConnectionInput, fromInternet: boolean, sourceVnet: string | null): Resolved | null {
  if (input.destinationType === "vm") {
    const vm = findVm(state, input.destination);
    return vm ? { kind: "vm", vm, viaPublic: fromInternet } : null;
  }
  const target = input.destination.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const server = state.sqlServers.find((item) => serverFqdn(item.name) === target || `${item.name}.privatelink.database.windows.net` === target);
  if (server) {
    const endpoint = endpointsFor(state, server.name).find((pe) => pe.dnsIntegration && pe.vnet === sourceVnet);
    if (!fromInternet && endpoint) {
      return { kind: "endpoint", endpoint, viaName: serverFqdn(server.name) };
    }
    return { kind: "sql-public", server };
  }
  if (parseIp(target) === null) {
    return null;
  }
  const gateway = state.gateways.find((gw) => gatewayFrontendIp(gw) === target);
  if (gateway) {
    return { kind: "gateway", gateway };
  }
  const publicVm = state.vms.find((vm) => vmPublicIp(vm) === target);
  if (publicVm) {
    return { kind: "vm", vm: publicVm, viaPublic: true };
  }
  const privateVm = state.vms.find((vm) => vm.privateIp === target);
  if (privateVm) {
    return fromInternet ? { kind: "private-unrouted", ip: target } : { kind: "vm", vm: privateVm, viaPublic: false };
  }
  const endpoint = state.privateEndpoints.find((pe) => pe.ip === target);
  if (endpoint) {
    return fromInternet ? { kind: "private-unrouted", ip: target } : { kind: "endpoint", endpoint, viaName: null };
  }
  const isPrivate = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].some((block) => ipInCidr(target, block));
  return isPrivate && fromInternet ? { kind: "private-unrouted", ip: target } : { kind: "unknown", ip: target };
}

export function validateConnection(state: ThreeTierState, input: ConnectionInput): string | null {
  if (input.sourceType === "vm" && !findVm(state, input.source)) {
    return "Source: Select a virtual machine.";
  }
  if (input.sourceType === "gateway" && !findGateway(state, input.source)) {
    return "Source: Select an application gateway.";
  }
  if (!input.destination.trim()) {
    return input.destinationType === "vm" ? "Destination: Select a virtual machine." : "Destination: Enter a URI, FQDN or IP address.";
  }
  if (input.protocol === "TCP") {
    const port = Number(input.port);
    if (!/^\d+$/.test(input.port.trim()) || port < 1 || port > 65535) {
      return "Destination port: Enter a port between 1 and 65535.";
    }
  }
  return null;
}

function checkFor(input: ConnectionInput, resolved: Resolved, port: number, sourceVm: VirtualMachine | undefined): PathCheckId | null {
  if (input.protocol !== "TCP") {
    return null;
  }
  if (input.sourceType === "internet") {
    if (resolved.kind === "gateway" && port === 80) {
      return "internet-gateway";
    }
    if (resolved.kind === "vm" && isAppVm(resolved.vm.name) && port === APP_PORT) {
      return "internet-vm";
    }
    if (resolved.kind === "sql-public" && port === SQL_PORT) {
      return "internet-sql";
    }
    return null;
  }
  if (input.sourceType === "gateway" && resolved.kind === "vm" && isAppVm(resolved.vm.name) && port === APP_PORT) {
    return "gateway-vm";
  }
  if (input.sourceType === "vm" && sourceVm && isAppVm(sourceVm.name) && resolved.kind === "endpoint" && port === SQL_PORT) {
    return "vm-sql";
  }
  return null;
}

/** Runs one connection troubleshoot test and records the result. */
export function runConnectionTest(state: ThreeTierState, input: ConnectionInput, now: string): { ok: true; state: ThreeTierState; run: ConnectionRun } | { ok: false; error: string } {
  const error = validateConnection(state, input);
  if (error) {
    return { ok: false, error };
  }
  const port = input.protocol === "TCP" ? Number(input.port) : 0;
  const sourceVm = input.sourceType === "vm" ? findVm(state, input.source) : undefined;
  const sourceGateway = input.sourceType === "gateway" ? findGateway(state, input.source) : undefined;
  const fromInternet = input.sourceType === "internet";
  const sourceIp = sourceVm?.privateIp ?? sourceGateway?.instanceIps[0] ?? INTERNET_CLIENT_IP;
  const sourceVnet = sourceVm?.vnet ?? sourceGateway?.vnet ?? null;
  const sourceLabel = sourceVm ? `${sourceVm.name} (${sourceVm.privateIp})` : sourceGateway ? `${sourceGateway.name} (${sourceIp})` : `Internet client (${INTERNET_CLIENT_IP}, simulated)`;
  const resolved = resolveDestination(state, input, fromInternet, sourceVnet);
  if (!resolved) {
    return { ok: false, error: `Destination: '${input.destination.trim()}' couldn't be resolved. Enter an IP address, or a name like ${state.sqlServers[0] ? serverFqdn(state.sqlServers[0].name) : "myserver.database.windows.net"}.` };
  }
  const hops: Hop[] = [{ name: sourceVm?.name ?? sourceGateway?.name ?? "Internet", type: fromInternet ? "Source (simulated client)" : "Source", address: sourceIp, status: "Healthy", issue: "" }];
  const rules: RuleHit[] = [];
  const notes: string[] = [];
  if (!fromInternet) {
    rules.push({ nsg: "(default)", attachedTo: "Source subnet", direction: "Outbound", rule: "AllowVnetOutBound", priority: 65000, action: "Allow" });
  }
  let reachable = false;
  let summary = "";
  let blockedBy: string | null = null;
  let destinationLabel = input.destination.trim();
  let resolvedIp: string | null = null;
  const packet = (destinationIp: string): Packet => ({ sourceIp, destinationIp, port, protocol: input.protocol });

  const enterSubnet = (vnetName: string, subnetName: string, destinationIp: string, privateEndpoint = false) => {
    const vnet = findVnet(state, vnetName)!;
    const subnet = findSubnet(vnet, subnetName)!;
    const decision = subnetDecision(state, vnet, subnet, packet(destinationIp), privateEndpoint);
    if (decision.hit) {
      rules.push(decision.hit);
    }
    if (decision.note) {
      notes.push(decision.note);
    }
    return decision;
  };

  switch (resolved.kind) {
    case "vm": {
      const vm = resolved.vm;
      destinationLabel = vm.name;
      const publicIp = vmPublicIp(vm);
      if (fromInternet || resolved.viaPublic) {
        if (!publicIp) {
          resolvedIp = vm.privateIp;
          hops.push({ name: vm.name, type: "Virtual machine", address: vm.privateIp, status: "Unhealthy", issue: "No public IP address" });
          summary = `Unreachable. ${vm.name} has no public IP address, so there's no route to it from the internet. Its private address ${vm.privateIp} only works inside ${vm.vnet}.`;
          blockedBy = "no-public-ip";
          break;
        }
        resolvedIp = publicIp;
        hops.push({ name: `${vm.name}-ip`, type: "Public IP address", address: publicIp, status: "Healthy", issue: "" });
      } else {
        resolvedIp = vm.privateIp;
        if (sourceVnet !== vm.vnet) {
          summary = `Unreachable. ${vm.name} is in ${vm.vnet}, which isn't connected to the source's network.`;
          blockedBy = "no-route";
          break;
        }
      }
      const decision = enterSubnet(vm.vnet, vm.subnet, vm.privateIp);
      if (!decision.allowed) {
        hops.push({ name: vm.name, type: "Virtual machine", address: vm.privateIp, status: "Unhealthy", issue: `Traffic blocked by ${decision.hit?.nsg}` });
        summary = `Unreachable. ${decision.hit?.nsg} on ${vm.subnet} denied TCP ${port} from ${sourceIp} with rule ${decision.hit?.rule} (priority ${decision.hit?.priority}).`;
        blockedBy = "nsg";
        break;
      }
      if (input.protocol === "TCP" && !VM_LISTENING_PORTS.includes(port)) {
        hops.push({ name: vm.name, type: "Virtual machine", address: vm.privateIp, status: "Unhealthy", issue: `Nothing listens on port ${port}` });
        summary = `Unreachable. The network allowed the traffic, but nothing on ${vm.name} listens on port ${port}. The booking app listens on ${APP_PORT}.`;
        blockedBy = "port";
        break;
      }
      hops.push({ name: vm.name, type: "Virtual machine", address: vm.privateIp, status: "Healthy", issue: "" });
      reachable = true;
      summary = decision.hit
        ? `Reachable. ${decision.hit.nsg} on ${vm.subnet} allowed TCP ${port} from ${sourceIp} with rule ${decision.hit.rule} (priority ${decision.hit.priority}).`
        : `Reachable. ${decision.note ?? ""}`.trim();
      break;
    }
    case "gateway": {
      const gateway = resolved.gateway;
      resolvedIp = gatewayFrontendIp(gateway);
      destinationLabel = `${gateway.name} frontend (${resolvedIp})`;
      hops.push({ name: gateway.publicIpName, type: "Public IP address", address: resolvedIp, status: "Healthy", issue: "" });
      const listener = gateway.listeners.find((item) => item.port === port);
      if (input.protocol === "TCP" && !listener) {
        hops.push({ name: gateway.name, type: "Application gateway", address: gateway.instanceIps[0], status: "Unhealthy", issue: `No listener on port ${port}` });
        summary = `Unreachable. ${gateway.name} only accepts traffic on its listener ports (${gateway.listeners.map((item) => item.port).join(", ")}), not ${port}.`;
        blockedBy = "port";
        break;
      }
      const decision = enterSubnet(gateway.vnet, gateway.subnet, gateway.instanceIps[0]);
      if (!decision.allowed) {
        hops.push({ name: gateway.name, type: "Application gateway", address: gateway.instanceIps[0], status: "Unhealthy", issue: `Traffic blocked by ${decision.hit?.nsg}` });
        summary = `Unreachable. ${decision.hit?.nsg} on ${gateway.subnet} denied TCP ${port} with rule ${decision.hit?.rule}.`;
        blockedBy = "nsg";
        break;
      }
      hops.push({ name: gateway.name, type: "Application gateway", address: gateway.instanceIps[0], status: "Healthy", issue: "" });
      const health = backendHealth(state, gateway);
      const healthy = health.filter((row) => row.healthy).length;
      notes.push(`Backend health: ${healthy} of ${health.length} backend servers healthy.${healthy === 0 ? " Visitors would get 502 Bad Gateway." : ""}`);
      reachable = true;
      summary = listener
        ? `Reachable. Listener ${listener.name} accepts HTTP on port ${port} and routes to the backend pool.`
        : "Reachable.";
      break;
    }
    case "endpoint": {
      const endpoint = resolved.endpoint;
      resolvedIp = endpoint.ip;
      destinationLabel = resolved.viaName ? `${resolved.viaName} (${endpoint.ip})` : `${endpoint.name} (${endpoint.ip})`;
      if (resolved.viaName) {
        notes.push(`${resolved.viaName} resolved through the private DNS zone ${PRIVATE_DNS_ZONE} to ${endpoint.ip}.`);
      }
      if (sourceVnet !== endpoint.vnet) {
        summary = `Unreachable. ${endpoint.name} is in ${endpoint.vnet}, which isn't connected to the source's network.`;
        blockedBy = "no-route";
        break;
      }
      const decision = enterSubnet(endpoint.vnet, endpoint.subnet, endpoint.ip, true);
      if (!decision.allowed) {
        hops.push({ name: endpoint.name, type: "Private endpoint", address: endpoint.ip, status: "Unhealthy", issue: `Traffic blocked by ${decision.hit?.nsg}` });
        summary = `Unreachable. ${decision.hit?.nsg} on ${endpoint.subnet} denied TCP ${port} from ${sourceIp} with rule ${decision.hit?.rule} (priority ${decision.hit?.priority}).`;
        blockedBy = "nsg";
        break;
      }
      if (input.protocol === "TCP" && port !== SQL_PORT) {
        hops.push({ name: endpoint.name, type: "Private endpoint", address: endpoint.ip, status: "Unhealthy", issue: `Nothing listens on port ${port}` });
        summary = `Unreachable. Azure SQL listens on TCP ${SQL_PORT}, not ${port}.`;
        blockedBy = "port";
        break;
      }
      hops.push({ name: endpoint.name, type: "Private endpoint", address: endpoint.ip, status: "Healthy", issue: "" });
      hops.push({ name: endpoint.server, type: "SQL server", address: serverFqdn(endpoint.server), status: "Healthy", issue: "" });
      reachable = true;
      summary = decision.hit
        ? `Reachable. ${decision.hit.nsg} on ${endpoint.subnet} allowed TCP ${port} from ${sourceIp} with rule ${decision.hit.rule} (priority ${decision.hit.priority}).`
        : `Reachable. ${decision.note ?? ""}`.trim();
      break;
    }
    case "sql-public": {
      const server = resolved.server;
      resolvedIp = publicIpFor(`sql-gateway-${server.location}`);
      destinationLabel = `${serverFqdn(server.name)} (public endpoint ${resolvedIp})`;
      hops.push({ name: "Azure SQL gateway", type: "Public endpoint", address: resolvedIp, status: "Unhealthy", issue: "" });
      if (!fromInternet) {
        notes.push(`${serverFqdn(server.name)} resolved to the public endpoint because no private endpoint with private DNS integration is in the source's virtual network.`);
      }
      if (server.publicNetworkAccess === "Disabled") {
        hops[hops.length - 1].issue = "Deny Public Network Access is set to Yes";
        summary = `Unreachable. Connection was denied because Deny Public Network Access is set to Yes (error 47073). ${server.name} only accepts connections through its private endpoint.`;
        blockedBy = "public-access-disabled";
        break;
      }
      if (input.protocol === "TCP" && port !== SQL_PORT) {
        hops[hops.length - 1].issue = `Nothing listens on port ${port}`;
        summary = `Unreachable. Azure SQL listens on TCP ${SQL_PORT}, not ${port}.`;
        blockedBy = "port";
        break;
      }
      if (!fromInternet && server.allowAzureServices) {
        hops[hops.length - 1].status = "Healthy";
        reachable = true;
        summary = `Reachable over the public endpoint, because "Allow Azure services and resources to access this server" is on.`;
        break;
      }
      hops[hops.length - 1].issue = "No firewall rule for the client IP";
      summary = `Unreachable. Client with IP address '${fromInternet ? INTERNET_CLIENT_IP : sourceIp}' is not allowed to access the server (error 40615). Public network access is still Enabled, though: turn it off on the server's Networking page so the private endpoint is the only way in.`;
      blockedBy = "firewall";
      break;
    }
    case "private-unrouted":
      resolvedIp = resolved.ip;
      summary = `Unreachable. ${resolved.ip} is a private IP address. Private addresses aren't routable on the internet, so nothing outside the virtual network can reach it.`;
      blockedBy = "no-route";
      break;
    case "unknown":
      resolvedIp = resolved.ip;
      summary = `Unreachable. No resource in ${RESOURCE_GROUP} uses ${resolved.ip}.`;
      blockedBy = "no-route";
      break;
  }

  const check = checkFor(input, resolved, port, sourceVm);
  const expected = PATH_CHECKS.find((item) => item.id === check);
  let passed = false;
  if (expected) {
    passed = expected.expect === "Reachable" ? reachable : !reachable;
    if (check === "internet-sql") {
      passed = blockedBy === "public-access-disabled";
    }
  }
  const run: ConnectionRun = {
    id: state.runs.length + 1,
    time: now,
    sourceLabel,
    destinationLabel,
    resolvedIp,
    port,
    protocol: input.protocol,
    reachable,
    summary,
    hops,
    rules,
    notes,
    check,
    passed,
    blockedBy,
  };
  return { ok: true, run, state: { ...state, runs: [...state.runs, run], activity: log(state, "Connection troubleshoot (simulated)", `NetworkWatcher_${sourceVm?.location ?? "eastus"}`, now) } };
}

export const checkPassed = (state: ThreeTierState, check: PathCheckId) => state.runs.some((run) => run.check === check && run.passed);

/* ---------------------------------------------------------------------- */
/* Tasks                                                                  */
/* ---------------------------------------------------------------------- */

const labVnet = (state: ThreeTierState) => findVnet(state, LAB_VNET);

function vnetDone(state: ThreeTierState): boolean {
  const vnet = labVnet(state);
  return Boolean(
    vnet &&
      vnet.addressSpace === LAB_ADDRESS_SPACE &&
      LAB_SUBNETS.every((need) => findSubnet(vnet, need.name)?.prefix === need.prefix),
  );
}

const hostIn = (prefix: string, offset = 4) => {
  const block = parseCidr(prefix);
  return block ? formatIp(networkOf(block) + offset) : "0.0.0.0";
};

const coversSubnetExactly = (endpoint: Endpoint, prefix: string) =>
  endpoint.kind === "IP Addresses" && endpoint.values.includes(prefix) && endpoint.values.every((value) => cidrContains(prefix, value.includes("/") ? value : `${value}/32`));

interface NsgCheck {
  done: boolean;
  hint: string | null;
}

function appNsgCheck(state: ThreeTierState, vnet: VirtualNetwork): NsgCheck {
  const nsg = findNsg(state, APP_NSG);
  const gatewaySubnet = findSubnet(vnet, GATEWAY_SUBNET)!;
  const appSubnet = findSubnet(vnet, APP_SUBNET)!;
  if (!nsg) {
    return { done: false, hint: `Create the network security group ${dyn(APP_NSG)} in ${dyn(RESOURCE_GROUP)} (Network security groups > + Create).` };
  }
  if (appSubnet.nsg !== APP_NSG) {
    return { done: false, hint: `${dyn(APP_NSG)} isn't associated with ${dyn(APP_SUBNET)} yet. Associate it from ${dyn(APP_NSG)} > Subnets, or edit ${dyn(APP_SUBNET)} on the virtual network's Subnets page.` };
  }
  const fromGateway = evaluateInbound(nsg, { sourceIp: hostIn(gatewaySubnet.prefix), destinationIp: hostIn(appSubnet.prefix), port: APP_PORT, protocol: "TCP" }, vnet);
  const fromInternet = evaluateInbound(nsg, { sourceIp: INTERNET_CLIENT_IP, destinationIp: hostIn(appSubnet.prefix), port: APP_PORT, protocol: "TCP" }, vnet);
  if (fromInternet.action === "Allow") {
    return {
      done: false,
      hint: `Rule ${dyn(fromInternet.name)} on ${dyn(APP_NSG)} lets anyone on the internet reach port ${dyn(APP_PORT)} (source ${dyn(endpointLabel(fromInternet.source))}). Set the source to IP Addresses and enter the gateway subnet ${dyn(gatewaySubnet.prefix)}, so only Application Gateway can reach the app.`,
    };
  }
  if (fromGateway.action === "Deny") {
    return {
      done: false,
      hint: `Rule ${dyn(fromGateway.name)} (priority ${dyn(fromGateway.priority)}) on ${dyn(APP_NSG)} denies TCP ${dyn(APP_PORT)} from the gateway subnet. Rules run lowest number first: give your allow rule a lower priority number.`,
    };
  }
  if (fromGateway.isDefault || !coversSubnetExactly(fromGateway.source, gatewaySubnet.prefix)) {
    return {
      done: false,
      hint: `Add an inbound rule on ${dyn(APP_NSG)}: Source IP Addresses ${dyn(gatewaySubnet.prefix)}, destination port ${dyn(APP_PORT)}, protocol TCP, action Allow, priority 100. Right now gateway traffic only gets in through the default rule ${dyn(fromGateway.name)}.`,
    };
  }
  return { done: true, hint: null };
}

function dataNsgCheck(state: ThreeTierState, vnet: VirtualNetwork): NsgCheck {
  const nsg = findNsg(state, DATA_NSG);
  const gatewaySubnet = findSubnet(vnet, GATEWAY_SUBNET)!;
  const appSubnet = findSubnet(vnet, APP_SUBNET)!;
  const dataSubnet = findSubnet(vnet, DATA_SUBNET)!;
  if (!nsg) {
    return { done: false, hint: `Create the network security group ${dyn(DATA_NSG)} in ${dyn(RESOURCE_GROUP)}.` };
  }
  if (dataSubnet.nsg !== DATA_NSG) {
    return { done: false, hint: `${dyn(DATA_NSG)} isn't associated with ${dyn(DATA_SUBNET)} yet. Associate it from ${dyn(DATA_NSG)} > Subnets.` };
  }
  const target = hostIn(dataSubnet.prefix);
  const fromApp = evaluateInbound(nsg, { sourceIp: hostIn(appSubnet.prefix), destinationIp: target, port: SQL_PORT, protocol: "TCP" }, vnet);
  const fromGateway = evaluateInbound(nsg, { sourceIp: hostIn(gatewaySubnet.prefix), destinationIp: target, port: SQL_PORT, protocol: "TCP" }, vnet);
  const fromInternet = evaluateInbound(nsg, { sourceIp: INTERNET_CLIENT_IP, destinationIp: target, port: SQL_PORT, protocol: "TCP" }, vnet);
  if (fromInternet.action === "Allow") {
    return { done: false, hint: `Rule ${dyn(fromInternet.name)} on ${dyn(DATA_NSG)} allows port ${dyn(SQL_PORT)} from the internet (source ${dyn(endpointLabel(fromInternet.source))}). Limit the source to the app subnet ${dyn(appSubnet.prefix)}.` };
  }
  if (fromApp.action === "Deny") {
    return {
      done: false,
      hint: `Rule ${dyn(fromApp.name)} (priority ${dyn(fromApp.priority)}) denies the app tier too, because it's processed before your allow rule. Give the allow rule from ${dyn(appSubnet.prefix)} a lower priority number (100) than the deny rule (200).`,
    };
  }
  if (fromApp.isDefault || !coversSubnetExactly(fromApp.source, appSubnet.prefix)) {
    return { done: false, hint: `Add an inbound rule on ${dyn(DATA_NSG)}: Source IP Addresses ${dyn(appSubnet.prefix)}, service MS SQL (TCP ${dyn(SQL_PORT)}), action Allow, priority 100.` };
  }
  if (fromGateway.action === "Allow") {
    return {
      done: false,
      hint: `The default rule AllowVnetInBound (65000) still lets every subnet in ${dyn(vnet.name)}, including ${dyn(GATEWAY_SUBNET)}, reach port ${dyn(SQL_PORT)}. Add a Deny rule on ${dyn(DATA_NSG)}: Source Service Tag VirtualNetwork, port ${dyn(SQL_PORT)}, priority 200, so only the app tier gets through.`,
    };
  }
  return { done: true, hint: null };
}

function labSql(state: ThreeTierState): { db: SqlDatabase; server: SqlServer | undefined } | undefined {
  const db = findDatabase(state, LAB_DATABASE);
  return db ? { db, server: findServer(state, db.server) } : undefined;
}

function sqlCheck(state: ThreeTierState): NsgCheck {
  const sql = labSql(state);
  if (!sql?.server) {
    return { done: false, hint: null };
  }
  const endpoints = endpointsFor(state, sql.server.name);
  const inData = endpoints.find((pe) => pe.vnet === LAB_VNET && pe.subnet === DATA_SUBNET);
  if (!inData) {
    const elsewhere = endpoints[0];
    return {
      done: false,
      hint: elsewhere
        ? `${dyn(elsewhere.name)} is in ${dyn(elsewhere.vnet)}/${dyn(elsewhere.subnet)}. The data tier's private endpoint belongs in ${dyn(LAB_VNET)}/${dyn(DATA_SUBNET)}, where ${dyn(DATA_NSG)} protects it. Add one there from the server's Networking > Private access tab.`
        : `${dyn(sql.server.name)} has no private endpoint. On the server, open Networking > Private access and choose + Create a private endpoint in ${dyn(LAB_VNET)}/${dyn(DATA_SUBNET)}.`,
    };
  }
  if (!inData.dnsIntegration) {
    return {
      done: false,
      hint: `${dyn(inData.name)} has no private DNS integration, so ${dyn(serverFqdn(sql.server.name))} still resolves to the public endpoint from the VMs. Delete it and add it again with Integrate with private DNS zone set to Yes.`,
    };
  }
  if (sql.server.publicNetworkAccess !== "Disabled") {
    return {
      done: false,
      hint: `Public network access is still Enabled on ${dyn(sql.server.name)}, so the database has a door on the internet. Open the server's Networking page and set Public network access to Disable.`,
    };
  }
  return { done: true, hint: null };
}

function appTierCheck(state: ThreeTierState): NsgCheck {
  const vms = LAB_VMS.map((name) => findVm(state, name));
  const missing = LAB_VMS.filter((_, index) => !vms[index]);
  const withIp = vms.find((vm) => vm?.publicIpName);
  const wrongSubnet = vms.find((vm) => vm && (vm.vnet !== LAB_VNET || vm.subnet !== APP_SUBNET));
  const gateway = state.gateways[0];
  if (withIp) {
    return {
      done: false,
      hint: `${dyn(withIp.name)} has a public IP address (${dyn(vmPublicIp(withIp))}), so it can be reached around the gateway. Open ${dyn(withIp.name)} > Network settings and dissociate the public IP. Only Application Gateway should face the internet.`,
    };
  }
  if (wrongSubnet) {
    return { done: false, hint: `${dyn(wrongSubnet.name)} is in ${dyn(wrongSubnet.vnet)}/${dyn(wrongSubnet.subnet)}. The app tier belongs in ${dyn(LAB_VNET)}/${dyn(APP_SUBNET)}. Delete it and create it again there.` };
  }
  if (!gateway) {
    return {
      done: false,
      hint: missing.length > 0 ? `Create ${dyn(missing.join(" and "))} in ${dyn(APP_SUBNET)} with Public IP set to None.` : `Both VMs are ready. Now create the application gateway (Application gateways > + Create) in ${dyn(GATEWAY_SUBNET)}.`,
    };
  }
  if (gateway.subnet !== GATEWAY_SUBNET || gateway.vnet !== LAB_VNET) {
    return { done: false, hint: `${dyn(gateway.name)} is in ${dyn(gateway.subnet)}. It belongs in its own subnet, ${dyn(GATEWAY_SUBNET)}. Delete it and create it again there.` };
  }
  const rule = gateway.rules.find((item) => gateway.listeners.find((listener) => listener.name === item.listener)?.port === 80);
  if (!rule) {
    return { done: false, hint: `${dyn(gateway.name)} has no listener on HTTP port 80, so visitors can't reach it.` };
  }
  const pool = gateway.pools.find((item) => item.name === rule.pool);
  const absent = LAB_VMS.filter((name) => !pool?.targets.includes(name));
  if (absent.length > 0) {
    return {
      done: false,
      hint:
        missing.length > 0
          ? `Create ${dyn(missing.join(" and "))} in ${dyn(APP_SUBNET)} with Public IP set to None, then add them to the backend pool.`
          : `Backend pool ${dyn(rule.pool)} is missing ${dyn(absent.join(" and "))}. Open Backend pools on ${dyn(gateway.name)} and add them as targets.`,
    };
  }
  const settings = gateway.settings.find((item) => item.name === rule.settings);
  if (settings && settings.port !== APP_PORT) {
    return { done: false, hint: `Backend settings ${dyn(settings.name)} send traffic to port ${dyn(settings.port)}, but the booking app listens on ${dyn(APP_PORT)}. Change the backend port on the Backend settings page.` };
  }
  const health = backendHealth(state, gateway).filter((row) => row.pool === rule.pool);
  const sick = health.find((row) => !row.healthy);
  if (sick) {
    return {
      done: false,
      hint:
        settings && probePathFor(gateway, settings) !== HEALTH_PATH
          ? `Backend health shows ${dyn(sick.target)} as Unhealthy: the default probe requests /, which the app answers with 404. Add a health probe on ${dyn(gateway.name)} > Health probes with path ${dyn(HEALTH_PATH)} for backend settings ${dyn(settings.name)}.`
          : `Backend health shows ${dyn(sick.target)} as Unhealthy: ${dyn(sick.details)}`,
    };
  }
  return { done: true, hint: null };
}

export function threeTierAppAzureTasks(state: ThreeTierState): LabTask[] {
  const vnet = labVnet(state);
  const subnetsDone = vnetDone(state);
  let vnetHint: string | null = null;
  if (!subnetsDone && vnet) {
    if (vnet.addressSpace !== LAB_ADDRESS_SPACE) {
      vnetHint = `${dyn(vnet.name)} uses the address space ${dyn(vnet.addressSpace)}. The lab plan uses ${dyn(LAB_ADDRESS_SPACE)}. Delete the virtual network and create it again with that range.`;
    } else {
      const wrong = LAB_SUBNETS.find((need) => findSubnet(vnet, need.name)?.prefix !== need.prefix)!;
      const have = findSubnet(vnet, wrong.name);
      vnetHint = have
        ? `${dyn(wrong.name)} uses ${dyn(have.prefix)}. Edit it on the Subnets page to ${dyn(wrong.prefix)}.`
        : `${dyn(vnet.name)} has no subnet named ${dyn(wrong.name)}. Add it on the Subnets page with the range ${dyn(wrong.prefix)} (for the ${dyn(wrong.role)}).`;
    }
  } else if (!vnet && state.vnets.length > 0) {
    vnetHint = `Name the virtual network ${dyn(LAB_VNET)}. The other tasks look for that name.`;
  }

  let nsgDone = false;
  let nsgHint: string | null = null;
  if (subnetsDone && vnet && (state.nsgs.length > 0 || vnet.subnets.some((subnet) => subnet.nsg))) {
    const app = appNsgCheck(state, vnet);
    const data = dataNsgCheck(state, vnet);
    nsgDone = app.done && data.done;
    nsgHint = app.hint ?? data.hint;
  }

  const sql = sqlCheck(state);
  let sqlHint = sql.hint;
  if (!labSql(state) && state.sqlDatabases.length > 0) {
    sqlHint = `Name the database ${dyn(LAB_DATABASE)}. The app's connection string uses that name.`;
  }

  const tier = appTierCheck(state);
  const anyTierWork = state.vms.length > 0 || state.gateways.length > 0;

  const testsDone = PATH_CHECKS.every((check) => checkPassed(state, check.id));
  let testHint: string | null = null;
  if (!testsDone && state.runs.length > 0) {
    const last = state.runs[state.runs.length - 1];
    const lastCheck = PATH_CHECKS.find((check) => check.id === last.check);
    const remaining = PATH_CHECKS.filter((check) => !checkPassed(state, check.id));
    if (lastCheck && !last.passed) {
      testHint = `"${dyn(lastCheck.label)}" should be ${dyn(lastCheck.expect.toLowerCase())}, but the test said: ${dyn(last.summary)} Fix that, then run it again.`;
    } else if (!last.check) {
      testHint = `That test isn't one of the lab's paths. Still to check: ${dyn(remaining.map((check) => `${check.label} (${check.how})`).join("; "))}.`;
    } else {
      testHint = `Still to check: ${dyn(remaining.map((check) => `${check.label} (${check.how})`).join("; "))}.`;
    }
  }

  return [
    {
      id: "create-vnet",
      title: "Create the virtual network and subnets",
      detail: `In Virtual networks, create ${LAB_VNET} in ${RESOURCE_GROUP} (East US) with the address space ${LAB_ADDRESS_SPACE}. On the IP addresses tab, replace the default subnet with ${LAB_SUBNETS.map((subnet) => `${subnet.name} (${subnet.prefix})`).join(", ")}.`,
      done: subnetsDone,
      hint: vnetHint,
    },
    {
      id: "nsg-rules",
      title: "Lock down the subnets with NSGs",
      detail: `Create the network security groups ${APP_NSG} and ${DATA_NSG} and associate them with ${APP_SUBNET} and ${DATA_SUBNET}. On ${APP_NSG}, allow TCP ${APP_PORT} from ${LAB_SUBNETS[0].prefix} (priority 100). On ${DATA_NSG}, allow TCP ${SQL_PORT} from ${LAB_SUBNETS[1].prefix} (priority 100) and deny TCP ${SQL_PORT} from the VirtualNetwork service tag (priority 200).`,
      done: nsgDone,
      hint: nsgHint,
    },
    {
      id: "create-sql",
      title: "Create the private Azure SQL database",
      detail: `In SQL databases, create ${LAB_DATABASE} on a new server (for example sql-booking-yourname). On the Networking tab choose Private endpoint and add ${LAB_ENDPOINT} in ${LAB_VNET}/${DATA_SUBNET} with private DNS integration. The server's public network access must end up Disabled.`,
      done: sql.done,
      hint: sqlHint,
    },
    {
      id: "deploy-app-tier",
      title: "Put the app tier behind Application Gateway",
      detail: `Create ${LAB_VMS.join(" and ")} in ${APP_SUBNET} with Public IP set to None. Then create a Standard V2 application gateway (for example ${LAB_GATEWAY}) in ${GATEWAY_SUBNET} with a new public IP, backend pool ${LAB_POOL} holding both VMs, and a rule from an HTTP listener on port 80 to backend settings on HTTP ${APP_PORT}. Add a health probe for ${HEALTH_PATH}, then check that Backend health shows both VMs Healthy.`,
      done: tier.done,
      hint: anyTierWork ? tier.hint : null,
    },
    {
      id: "test-access",
      title: "Test the network paths",
      detail: `In Network Watcher > Connection troubleshoot, run five tests: ${PATH_CHECKS.map((check) => `${check.label} (${check.expect.toLowerCase()})`).join("; ")}.`,
      done: testsDone,
      hint: testHint,
    },
  ];
}

/* ---------------------------------------------------------------------- */
/* Project resources                                                      */
/* ---------------------------------------------------------------------- */

const ruleSummary = (rule: SecurityRule) => `${rule.action} ${rule.protocol === "Any" ? "any protocol" : rule.protocol} ${portsLabel(rule.ports)} from ${endpointLabel(rule.source)} (${rule.priority})`;

export function threeTierAppAzureProjectResources(state: ThreeTierState): ProjectResource[] {
  const vnet = labVnet(state) ?? state.vnets[0];
  const sql = labSql(state);
  const endpoint = sql?.server ? endpointsFor(state, sql.server.name)[0] : undefined;
  const gateway = findGateway(state, LAB_GATEWAY) ?? state.gateways[0];
  const health = gateway ? backendHealth(state, gateway) : [];
  const nsgText = [APP_NSG, DATA_NSG]
    .map((name) => findNsg(state, name))
    .filter((nsg): nsg is NetworkSecurityGroup => Boolean(nsg))
    .map((nsg) => `${nsg.name}: ${nsg.inbound.length > 0 ? nsg.inbound.map(ruleSummary).join(", ") : "default rules only"}`)
    .join("; ");
  return [
    { label: "Virtual network", value: vnet ? `${vnet.name} (${vnet.addressSpace}, ${regionLabel(vnet.location)}, ${RESOURCE_GROUP})` : "Not created" },
    {
      label: "Subnets",
      value: vnet ? vnet.subnets.map((subnet) => `${subnet.name} ${subnet.prefix}${subnet.nsg ? ` (${subnet.nsg})` : ""}`).join(", ") : "Not created",
    },
    { label: "NSG inbound rules", value: nsgText || "No network security groups" },
    {
      label: "Azure SQL",
      value: sql?.server
        ? `${sql.db.name} on ${serverFqdn(sql.server.name)}, public network access ${sql.server.publicNetworkAccess}${endpoint ? `, private endpoint ${endpoint.name} at ${endpoint.ip} in ${endpoint.subnet}` : ""}`
        : "Not created",
    },
    {
      label: "App tier",
      value: state.vms.length > 0 ? state.vms.map((vm) => `${vm.name} ${vm.privateIp}${vm.publicIpName ? " (public IP)" : ""}`).join(", ") : "Not created",
    },
    {
      label: "Application gateway",
      value: gateway
        ? `${gateway.name} (${tierLabel(gateway.tier)}) at ${gatewayFrontendIp(gateway)}, backend health ${health.filter((row) => row.healthy).length}/${health.length} healthy`
        : "Not created",
    },
    {
      label: "Path tests",
      value:
        state.runs.length > 0
          ? PATH_CHECKS.map((check) => `${check.label}: ${checkPassed(state, check.id) ? check.expect.toLowerCase() : "not tested"}`).join("; ")
          : "Not tested",
    },
  ];
}
