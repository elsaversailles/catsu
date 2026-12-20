import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon VPC, Amazon EC2, Elastic
 * Load Balancing and Amazon RDS that Lab 9 (secure three-tier app, AWS) uses:
 * the "VPC and more" wizard, route tables and NAT gateways, chained security
 * groups, a Multi-AZ RDS for MySQL database in a DB subnet group, EC2 app
 * instances behind an Application Load Balancer and target group, and
 * Reachability Analyzer paths with explanations.
 *
 * Every action returns a new state or an error worded like the console's.
 * IDs are derived from a counter, so runs are deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const ACCOUNT_ID = "123456789012";
export const AZS = ["us-east-1a", "us-east-1b", "us-east-1c"] as const;
export type Az = (typeof AZS)[number];
/** The learner's simulated public IP address, used by "My IP". */
export const MY_IP = "203.0.113.25/32";
export const APP_PORT = 8080;
export const DB_PORT = 3306;
export const APP_INSTANCES = ["app-1", "app-2"] as const;

/* ------------------------------------------------------------------------ */
/* Types                                                                     */
/* ------------------------------------------------------------------------ */

export interface Vpc {
  id: string;
  name: string;
  cidr: string;
  isDefault: boolean;
  dnsHostnames: boolean;
  dnsResolution: boolean;
}

export interface Subnet {
  id: string;
  name: string;
  vpcId: string;
  cidr: string;
  az: Az;
  autoAssignPublicIp: boolean;
}

export interface Route {
  destination: string;
  /** "local", an internet gateway id, a NAT gateway id or a VPC endpoint id. */
  target: string;
}

export interface RouteTable {
  id: string;
  name: string;
  vpcId: string;
  main: boolean;
  routes: Route[];
  subnetIds: string[];
}

export interface InternetGateway {
  id: string;
  name: string;
  vpcId: string;
}

export interface NatGateway {
  id: string;
  name: string;
  vpcId: string;
  subnetId: string;
  connectivity: "public" | "private";
  state: "Pending" | "Available";
  publicIp: string | null;
  privateIp: string;
  allocationId: string | null;
}

export interface VpcEndpoint {
  id: string;
  name: string;
  vpcId: string;
  service: string;
}

export type RuleType = "custom-tcp" | "all-tcp" | "http" | "https" | "ssh" | "mysql" | "postgresql" | "all";

export const RULE_TYPES: Record<RuleType, { label: string; protocol: string; port: string | null }> = {
  "custom-tcp": { label: "Custom TCP", protocol: "TCP", port: null },
  "all-tcp": { label: "All TCP", protocol: "TCP", port: "0 - 65535" },
  http: { label: "HTTP", protocol: "TCP", port: "80" },
  https: { label: "HTTPS", protocol: "TCP", port: "443" },
  ssh: { label: "SSH", protocol: "TCP", port: "22" },
  mysql: { label: "MYSQL/Aurora", protocol: "TCP", port: "3306" },
  postgresql: { label: "PostgreSQL", protocol: "TCP", port: "5432" },
  all: { label: "All traffic", protocol: "All", port: "All" },
};

export type RuleSource = { kind: "cidr"; cidr: string } | { kind: "sg"; groupId: string };

export interface InboundRule {
  id: string;
  type: RuleType;
  fromPort: number;
  toPort: number;
  source: RuleSource;
  description: string;
}

/** What the inbound rules editor sends: a type, a port range and a CIDR or security group. */
export interface RuleInput {
  id?: string;
  type: RuleType;
  portRange: string;
  source: string;
  description: string;
}

export interface SecurityGroup {
  id: string;
  name: string;
  description: string;
  vpcId: string;
  isDefault: boolean;
  inbound: InboundRule[];
}

export interface DbSubnetGroup {
  name: string;
  description: string;
  vpcId: string;
  subnetIds: string[];
}

export type DbTemplate = "production" | "dev-test" | "free-tier";
export type DbDeployment = "multi-az-instance" | "single-az";

export interface Database {
  identifier: string;
  engine: "MySQL";
  engineVersion: string;
  template: DbTemplate;
  deployment: DbDeployment;
  instanceClass: string;
  storageGb: number;
  masterUsername: string;
  credentials: "secrets-manager" | "self-managed";
  vpcId: string;
  subnetGroup: string;
  publicAccess: boolean;
  securityGroupIds: string[];
  port: number;
  status: "Creating" | "Modifying" | "Available";
  endpoint: string;
  primaryAz: Az;
  secondaryAz: Az | null;
  eniId: string;
  privateIp: string;
}

export interface Instance {
  id: string;
  name: string;
  instanceType: string;
  ami: string;
  vpcId: string;
  subnetId: string;
  az: Az;
  privateIp: string;
  publicIp: string | null;
  securityGroupIds: string[];
  userData: string;
  /** False when the user data script couldn't download the app (no route to the internet at boot). */
  appInstalled: boolean;
  state: "Running";
}

export interface TargetGroup {
  name: string;
  arn: string;
  targetType: "instance";
  protocol: "HTTP";
  port: number;
  vpcId: string;
  healthPath: string;
  targets: Array<{ instanceId: string; port: number }>;
}

export interface Listener {
  protocol: "HTTP";
  port: number;
  targetGroupArn: string;
}

export interface LoadBalancer {
  name: string;
  arn: string;
  scheme: "internet-facing" | "internal";
  vpcId: string;
  subnetIds: string[];
  securityGroupIds: string[];
  listeners: Listener[];
  state: "Provisioning" | "Active";
  dnsName: string;
  eniId: string;
  privateIp: string;
}

export interface PathAnalysis {
  id: string;
  name: string;
  sourceId: string;
  destinationId: string;
  port: number;
  /** Labels kept so the table still reads well if a resource is deleted. */
  sourceLabel: string;
  destinationLabel: string;
  status: "Succeeded";
  reachable: boolean;
  hops: string[];
  explanation: string | null;
  analysisCount: number;
}

export interface ThreeTierState {
  counter: number;
  vpcs: Vpc[];
  subnets: Subnet[];
  routeTables: RouteTable[];
  internetGateways: InternetGateway[];
  natGateways: NatGateway[];
  endpoints: VpcEndpoint[];
  elasticIps: string[];
  securityGroups: SecurityGroup[];
  subnetGroups: DbSubnetGroup[];
  databases: Database[];
  instances: Instance[];
  targetGroups: TargetGroup[];
  loadBalancers: LoadBalancer[];
  paths: PathAnalysis[];
  siteVisits: Array<{ status: number }>;
}

export type SimResult = { ok: true; state: ThreeTierState } | { ok: false; error: string };

const fail = (error: string): SimResult => ({ ok: false, error });
const done = (state: ThreeTierState): SimResult => ({ ok: true, state });
const clone = (state: ThreeTierState): ThreeTierState => JSON.parse(JSON.stringify(state)) as ThreeTierState;

/* ------------------------------------------------------------------------ */
/* Deterministic ids and addresses                                           */
/* ------------------------------------------------------------------------ */

function fnv(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function fakeHex(seed: string, length = 16): string {
  let out = "";
  for (let index = 0; out.length < length; index += 1) {
    out += fnv(`${seed}#${index}`).toString(16).padStart(8, "0");
  }
  return out.slice(0, length);
}

/** Bumps the draft's counter and returns an id like vpc-0a1b2c3d4e5f67890. */
function newId(draft: ThreeTierState, prefix: string): string {
  draft.counter += 1;
  return `${prefix}-0${fakeHex(`${prefix}:${draft.counter}`, 16)}`;
}

function fakePublicIp(seed: string): string {
  const hash = fnv(seed);
  return `54.${(hash >>> 16) & 0xff}.${(hash >>> 8) & 0xff}.${(hash & 0xfd) + 1}`;
}

/* ------------------------------------------------------------------------ */
/* CIDR helpers                                                              */
/* ------------------------------------------------------------------------ */

export function ipToInt(ip: string): number | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (!match) {
    return null;
  }
  const parts = match.slice(1, 5).map(Number);
  if (parts.some((part) => part > 255)) {
    return null;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

export function intToIp(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff).join(".");
}

const maskFor = (prefix: number) => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);

export function parseCidr(text: string): { base: number; prefix: number } | null {
  const [ip, bits, extra] = text.trim().split("/");
  if (extra !== undefined || bits === undefined || !/^\d{1,2}$/.test(bits)) {
    return null;
  }
  const base = ipToInt(ip);
  const prefix = Number(bits);
  if (base === null || prefix > 32) {
    return null;
  }
  return { base, prefix };
}

/** The network address for a CIDR whose host bits are set, like 10.0.1.5/16 → 10.0.0.0/16. */
function networkOf(cidr: { base: number; prefix: number }): number {
  return (cidr.base & maskFor(cidr.prefix)) >>> 0;
}

export function cidrContainsIp(cidr: string, ip: string): boolean {
  const range = parseCidr(cidr);
  const address = ipToInt(ip);
  if (!range || address === null) {
    return false;
  }
  return ((address & maskFor(range.prefix)) >>> 0) === networkOf(range);
}

function cidrWithin(inner: string, outer: string): boolean {
  const a = parseCidr(inner);
  const b = parseCidr(outer);
  return Boolean(a && b && a.prefix >= b.prefix && ((a.base & maskFor(b.prefix)) >>> 0) === networkOf(b));
}

const PRIVATE_RANGES = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"];
/** True when a rule's CIDR lets in addresses on the internet (not only private ranges). */
export function cidrIncludesInternet(cidr: string): boolean {
  return !PRIVATE_RANGES.some((range) => cidrWithin(cidr, range));
}

/* ------------------------------------------------------------------------ */
/* Initial state: the account's default VPC                                  */
/* ------------------------------------------------------------------------ */

export const DEFAULT_VPC_ID = "vpc-0d1e2f3a4b5c60718";

export function createInitialThreeTierState(): ThreeTierState {
  const subnets: Subnet[] = (["us-east-1a", "us-east-1b", "us-east-1c"] as Az[]).map((az, index) => ({
    id: `subnet-0${fakeHex(`default-subnet-${az}`, 16)}`,
    name: "",
    vpcId: DEFAULT_VPC_ID,
    cidr: `172.31.${index * 16}.0/20`,
    az,
    autoAssignPublicIp: true,
  }));
  const igwId = `igw-0${fakeHex("default-igw", 16)}`;
  return {
    counter: 0,
    vpcs: [{ id: DEFAULT_VPC_ID, name: "", cidr: "172.31.0.0/16", isDefault: true, dnsHostnames: true, dnsResolution: true }],
    subnets,
    routeTables: [
      {
        id: `rtb-0${fakeHex("default-rtb", 16)}`,
        name: "",
        vpcId: DEFAULT_VPC_ID,
        main: true,
        routes: [
          { destination: "172.31.0.0/16", target: "local" },
          { destination: "0.0.0.0/0", target: igwId },
        ],
        subnetIds: [],
      },
    ],
    internetGateways: [{ id: igwId, name: "", vpcId: DEFAULT_VPC_ID }],
    natGateways: [],
    endpoints: [],
    elasticIps: [],
    securityGroups: [defaultGroup(`sg-0${fakeHex("default-sg", 16)}`, DEFAULT_VPC_ID)],
    subnetGroups: [],
    databases: [],
    instances: [],
    targetGroups: [],
    loadBalancers: [],
    paths: [],
    siteVisits: [],
  };
}

function defaultGroup(id: string, vpcId: string): SecurityGroup {
  return {
    id,
    name: "default",
    description: "default VPC security group",
    vpcId,
    isDefault: true,
    inbound: [{ id: `sgr-0${fakeHex(`${id}-self`, 16)}`, type: "all", fromPort: 0, toPort: 65535, source: { kind: "sg", groupId: id }, description: "" }],
  };
}

/* ------------------------------------------------------------------------ */
/* Lookups                                                                   */
/* ------------------------------------------------------------------------ */

export const findVpc = (state: ThreeTierState, id: string) => state.vpcs.find((vpc) => vpc.id === id);
export const findSubnet = (state: ThreeTierState, id: string) => state.subnets.find((subnet) => subnet.id === id);
export const findGroup = (state: ThreeTierState, id: string) => state.securityGroups.find((group) => group.id === id);
export const findInstance = (state: ThreeTierState, id: string) => state.instances.find((instance) => instance.id === id);
export const findTargetGroup = (state: ThreeTierState, arn: string) => state.targetGroups.find((group) => group.arn === arn);
export const findLoadBalancer = (state: ThreeTierState, name: string) => state.loadBalancers.find((lb) => lb.name === name);
export const findDatabase = (state: ThreeTierState, identifier: string) => state.databases.find((db) => db.identifier === identifier);

export const subnetsIn = (state: ThreeTierState, vpcId: string) => state.subnets.filter((subnet) => subnet.vpcId === vpcId);
export const groupsIn = (state: ThreeTierState, vpcId: string) => state.securityGroups.filter((group) => group.vpcId === vpcId);

/** "booking-vpc" or the id, for tables and messages. */
export const vpcLabel = (vpc: Vpc) => (vpc.name ? `${vpc.id} (${vpc.name})` : vpc.id);
export const subnetLabel = (subnet: Subnet) => subnet.name || subnet.id;
export const groupNames = (state: ThreeTierState, ids: string[]) =>
  ids.map((id) => findGroup(state, id)?.name ?? id).join(", ");

/** The route table that applies to a subnet: its explicit association, or the VPC's main table. */
export function routeTableFor(state: ThreeTierState, subnetId: string): RouteTable | undefined {
  const subnet = findSubnet(state, subnetId);
  return (
    state.routeTables.find((table) => table.subnetIds.includes(subnetId)) ??
    state.routeTables.find((table) => table.vpcId === subnet?.vpcId && table.main)
  );
}

const defaultRoute = (table: RouteTable | undefined) => table?.routes.find((route) => route.destination === "0.0.0.0/0");

/** A subnet is public when its route table sends 0.0.0.0/0 to an internet gateway. */
export function isPublicSubnet(state: ThreeTierState, subnetId: string): boolean {
  const subnet = findSubnet(state, subnetId);
  const target = defaultRoute(routeTableFor(state, subnetId))?.target ?? "";
  return Boolean(subnet && state.internetGateways.some((igw) => igw.id === target && igw.vpcId === subnet.vpcId));
}

function natWorks(state: ThreeTierState, natId: string): boolean {
  const nat = state.natGateways.find((item) => item.id === natId);
  return Boolean(nat && nat.state === "Available" && nat.connectivity === "public" && isPublicSubnet(state, nat.subnetId));
}

/** True when the subnet's default route goes to a working NAT gateway. */
export function hasNatRoute(state: ThreeTierState, subnetId: string): boolean {
  const target = defaultRoute(routeTableFor(state, subnetId))?.target ?? "";
  return target.startsWith("nat-") && natWorks(state, target);
}

/** Whether a resource in this subnet can reach the internet (for software updates). */
function hasInternet(state: ThreeTierState, subnetId: string, publicIp: boolean): boolean {
  return hasNatRoute(state, subnetId) || (publicIp && isPublicSubnet(state, subnetId));
}

export function targetLabel(state: ThreeTierState, target: string): string {
  if (target === "local") return "local";
  const nat = state.natGateways.find((item) => item.id === target);
  if (nat) return nat.name ? `${nat.id} (${nat.name})` : nat.id;
  const igw = state.internetGateways.find((item) => item.id === target);
  if (igw) return igw.name ? `${igw.id} (${igw.name})` : igw.id;
  return target;
}

/* ------------------------------------------------------------------------ */
/* Create VPC                                                                */
/* ------------------------------------------------------------------------ */

export type NatOption = "none" | "1az" | "per-az";

export interface VpcAndMoreInput {
  nameTag: string;
  autoGenerate: boolean;
  cidr: string;
  azs: Az[];
  publicSubnets: number;
  privateSubnets: number;
  nat: NatOption;
  s3Endpoint: boolean;
  dnsHostnames: boolean;
  dnsResolution: boolean;
}

function validateVpcCidr(text: string): string | null {
  const cidr = parseCidr(text);
  if (!cidr) {
    return `${text.trim() || "The IPv4 CIDR block"} isn't a valid IPv4 CIDR block. Use the form 10.0.0.0/16.`;
  }
  if (cidr.prefix < 16 || cidr.prefix > 28) {
    return "The CIDR block size must be between /16 and /28.";
  }
  if (networkOf(cidr) !== cidr.base) {
    return `${text.trim()} has host bits set. Did you mean ${intToIp(networkOf(cidr))}/${cidr.prefix}?`;
  }
  return null;
}

/** The subnets "VPC and more" would create, in the order the preview lists them. */
export function planSubnets(input: Pick<VpcAndMoreInput, "nameTag" | "autoGenerate" | "cidr" | "azs" | "publicSubnets" | "privateSubnets">) {
  const cidr = parseCidr(input.cidr);
  const plan: Array<{ name: string; tier: "public" | "private"; az: Az; cidr: string }> = [];
  if (!cidr || cidr.prefix > 24 || input.azs.length === 0) {
    return plan;
  }
  const size = 2 ** (32 - (cidr.prefix + 4));
  const base = networkOf(cidr);
  const half = 8 * size;
  const tag = input.nameTag.trim();
  const named = (text: string) => (input.autoGenerate && tag ? `${tag}-${text}` : "");
  for (let index = 0; index < input.publicSubnets; index += 1) {
    const az = input.azs[index % input.azs.length];
    plan.push({ name: named(`subnet-public${index + 1}-${az}`), tier: "public", az, cidr: `${intToIp(base + index * size)}/${cidr.prefix + 4}` });
  }
  for (let index = 0; index < input.privateSubnets; index += 1) {
    const az = input.azs[index % input.azs.length];
    plan.push({ name: named(`subnet-private${index + 1}-${az}`), tier: "private", az, cidr: `${intToIp(base + half + index * size)}/${cidr.prefix + 4}` });
  }
  return plan;
}

function addVpc(draft: ThreeTierState, name: string, cidr: string, dnsHostnames: boolean, dnsResolution: boolean): Vpc {
  const vpc: Vpc = { id: newId(draft, "vpc"), name, cidr, isDefault: false, dnsHostnames, dnsResolution };
  draft.vpcs.push(vpc);
  draft.routeTables.push({ id: newId(draft, "rtb"), name: "", vpcId: vpc.id, main: true, routes: [{ destination: cidr, target: "local" }], subnetIds: [] });
  draft.securityGroups.push(defaultGroup(newId(draft, "sg"), vpc.id));
  return vpc;
}

export function createVpcOnly(state: ThreeTierState, input: { name: string; cidr: string }): SimResult {
  const error = validateVpcCidr(input.cidr);
  if (error) {
    return fail(error);
  }
  const draft = clone(state);
  addVpc(draft, input.name.trim(), input.cidr.trim(), false, true);
  return done(draft);
}

export function createVpcAndMore(state: ThreeTierState, input: VpcAndMoreInput): SimResult {
  const cidrError = validateVpcCidr(input.cidr);
  if (cidrError) {
    return fail(cidrError);
  }
  if (parseCidr(input.cidr)!.prefix > 24) {
    return fail("VPC and more needs a CIDR block of /24 or larger so it can split it into subnets.");
  }
  if (new Set(input.azs).size !== input.azs.length || input.azs.length === 0) {
    return fail("Choose a different Availability Zone for each zone.");
  }
  if (input.nat !== "none" && (input.publicSubnets === 0 || input.privateSubnets === 0)) {
    return fail("NAT gateways need at least one public subnet to live in and one private subnet to serve.");
  }
  const tag = input.nameTag.trim();
  const named = (text: string) => (input.autoGenerate && tag ? `${tag}-${text}` : "");
  const draft = clone(state);
  const vpc = addVpc(draft, input.autoGenerate ? named("vpc") : tag, input.cidr.trim(), input.dnsHostnames, input.dnsResolution);
  const plan = planSubnets(input);
  const created = plan.map((item) => {
    const subnet: Subnet = { id: newId(draft, "subnet"), name: item.name, vpcId: vpc.id, cidr: item.cidr, az: item.az, autoAssignPublicIp: false };
    draft.subnets.push(subnet);
    return { ...item, subnet };
  });
  const publics = created.filter((item) => item.tier === "public");
  const privates = created.filter((item) => item.tier === "private");
  let igwId: string | null = null;
  if (publics.length > 0) {
    igwId = newId(draft, "igw");
    draft.internetGateways.push({ id: igwId, name: named("igw"), vpcId: vpc.id });
    draft.routeTables.push({
      id: newId(draft, "rtb"),
      name: named("rtb-public"),
      vpcId: vpc.id,
      main: false,
      routes: [
        { destination: vpc.cidr, target: "local" },
        { destination: "0.0.0.0/0", target: igwId },
      ],
      subnetIds: publics.map((item) => item.subnet.id),
    });
  }
  const nats: NatGateway[] = [];
  if (input.nat !== "none") {
    const hosts = input.nat === "1az" ? publics.slice(0, 1) : publics.slice(0, input.azs.length);
    hosts.forEach((host, index) => {
      const allocationId = newId(draft, "eipalloc");
      const nat: NatGateway = {
        id: newId(draft, "nat"),
        name: named(`nat-public${index + 1}-${host.az}`),
        vpcId: vpc.id,
        subnetId: host.subnet.id,
        connectivity: "public",
        state: "Available",
        publicIp: fakePublicIp(allocationId),
        privateIp: intToIp(parseCidr(host.subnet.cidr)!.base + 20 + index),
        allocationId,
      };
      nats.push(nat);
      draft.natGateways.push(nat);
    });
  }
  let endpointId: string | null = null;
  if (input.s3Endpoint) {
    endpointId = newId(draft, "vpce");
    draft.endpoints.push({ id: endpointId, name: named("vpce-s3"), vpcId: vpc.id, service: `com.amazonaws.${REGION}.s3` });
  }
  privates.forEach((item, index) => {
    const routes: Route[] = [{ destination: vpc.cidr, target: "local" }];
    const nat = nats.find((candidate) => findSubnet(draft, candidate.subnetId)?.az === item.az) ?? nats[0];
    if (nat) {
      routes.push({ destination: "0.0.0.0/0", target: nat.id });
    }
    if (endpointId) {
      routes.push({ destination: "pl-63a5400a", target: endpointId });
    }
    draft.routeTables.push({
      id: newId(draft, "rtb"),
      name: named(`rtb-private${index + 1}-${item.az}`),
      vpcId: vpc.id,
      main: false,
      routes,
      subnetIds: [item.subnet.id],
    });
  });
  return done(draft);
}

export function deleteVpc(state: ThreeTierState, vpcId: string): SimResult {
  const vpc = findVpc(state, vpcId);
  if (!vpc) {
    return fail("The VPC no longer exists.");
  }
  if (vpc.isDefault) {
    return fail("The default VPC isn't part of this lab. Leave it in place.");
  }
  const blockers = [
    ...state.instances.filter((item) => item.vpcId === vpcId).map((item) => `instance ${item.name || item.id}`),
    ...state.loadBalancers.filter((item) => item.vpcId === vpcId).map((item) => `load balancer ${item.name}`),
    ...state.databases.filter((item) => item.vpcId === vpcId).map((item) => `DB instance ${item.identifier}`),
  ];
  if (blockers.length > 0) {
    return fail(`The VPC ${vpc.id} has dependencies and can't be deleted: ${blockers.join(", ")}. Delete those first.`);
  }
  const draft = clone(state);
  const subnetIds = new Set(subnetsIn(state, vpcId).map((subnet) => subnet.id));
  draft.vpcs = draft.vpcs.filter((item) => item.id !== vpcId);
  draft.subnets = draft.subnets.filter((item) => item.vpcId !== vpcId);
  draft.routeTables = draft.routeTables.filter((item) => item.vpcId !== vpcId);
  draft.internetGateways = draft.internetGateways.filter((item) => item.vpcId !== vpcId);
  draft.natGateways = draft.natGateways.filter((item) => item.vpcId !== vpcId);
  draft.endpoints = draft.endpoints.filter((item) => item.vpcId !== vpcId);
  draft.securityGroups = draft.securityGroups.filter((item) => item.vpcId !== vpcId);
  draft.subnetGroups = draft.subnetGroups.filter((item) => item.vpcId !== vpcId && !item.subnetIds.some((id) => subnetIds.has(id)));
  draft.targetGroups = draft.targetGroups.filter((item) => item.vpcId !== vpcId);
  return done(draft);
}

/* ------------------------------------------------------------------------ */
/* NAT gateways and routes                                                   */
/* ------------------------------------------------------------------------ */

export function allocateElasticIp(state: ThreeTierState): { state: ThreeTierState; allocationId: string } {
  const draft = clone(state);
  const allocationId = newId(draft, "eipalloc");
  draft.elasticIps.push(allocationId);
  return { state: draft, allocationId };
}

export function createNatGateway(
  state: ThreeTierState,
  input: { name: string; subnetId: string; connectivity: "public" | "private"; allocationId: string },
): SimResult {
  const subnet = findSubnet(state, input.subnetId);
  if (!subnet) {
    return fail("Select a subnet to create the NAT gateway in.");
  }
  if (input.connectivity === "public" && !input.allocationId) {
    return fail("A public NAT gateway needs an Elastic IP address. Choose Allocate Elastic IP.");
  }
  if (input.connectivity === "public" && !state.elasticIps.includes(input.allocationId)) {
    return fail(`The allocation ID '${input.allocationId}' does not exist or is already associated.`);
  }
  const draft = clone(state);
  const index = draft.natGateways.length;
  draft.natGateways.push({
    id: newId(draft, "nat"),
    name: input.name.trim(),
    vpcId: subnet.vpcId,
    subnetId: subnet.id,
    connectivity: input.connectivity,
    state: "Pending",
    publicIp: input.connectivity === "public" ? fakePublicIp(input.allocationId) : null,
    privateIp: intToIp(parseCidr(subnet.cidr)!.base + 30 + index),
    allocationId: input.connectivity === "public" ? input.allocationId : null,
  });
  draft.elasticIps = draft.elasticIps.filter((id) => id !== input.allocationId);
  return done(draft);
}

/** NAT gateways take a few minutes in the real console; here Refresh finishes them. */
export function refreshNatGateways(state: ThreeTierState): ThreeTierState {
  if (!state.natGateways.some((nat) => nat.state === "Pending")) {
    return state;
  }
  return { ...state, natGateways: state.natGateways.map((nat) => ({ ...nat, state: "Available" })) };
}

export function setRoutes(state: ThreeTierState, routeTableId: string, routes: Route[]): SimResult {
  const table = state.routeTables.find((item) => item.id === routeTableId);
  if (!table) {
    return fail("The route table no longer exists.");
  }
  const vpc = findVpc(state, table.vpcId)!;
  const seen = new Set<string>();
  const clean: Route[] = [{ destination: vpc.cidr, target: "local" }];
  for (const route of routes) {
    const destination = route.destination.trim();
    if (destination === vpc.cidr && route.target === "local") {
      continue;
    }
    if (destination.startsWith("pl-")) {
      clean.push({ destination, target: route.target });
      continue;
    }
    const cidr = parseCidr(destination);
    if (!cidr) {
      return fail(`The destination CIDR block ${destination || "(empty)"} is malformed.`);
    }
    if (!route.target) {
      return fail(`Choose a target for the route to ${destination}.`);
    }
    const nat = state.natGateways.find((item) => item.id === route.target);
    const igw = state.internetGateways.find((item) => item.id === route.target);
    const endpoint = state.endpoints.find((item) => item.id === route.target);
    if ((!nat || nat.vpcId !== vpc.id) && (!igw || igw.vpcId !== vpc.id) && (!endpoint || endpoint.vpcId !== vpc.id)) {
      return fail(`The target ${route.target} isn't in ${vpc.id}.`);
    }
    if (seen.has(destination)) {
      return fail(`The route ${destination} appears more than once. Each destination can have only one route.`);
    }
    seen.add(destination);
    clean.push({ destination, target: route.target });
  }
  const draft = clone(state);
  draft.routeTables = draft.routeTables.map((item) => (item.id === routeTableId ? { ...item, routes: clean } : item));
  return done(draft);
}

/* ------------------------------------------------------------------------ */
/* Security groups                                                           */
/* ------------------------------------------------------------------------ */

function parsePortRange(type: RuleType, text: string): { from: number; to: number } | string {
  if (type === "all" || type === "all-tcp") {
    return { from: 0, to: 65535 };
  }
  const fixed = RULE_TYPES[type].port;
  const value = (fixed ?? text).replace(/\s+/g, "");
  const match = /^(\d+)(?:-(\d+))?$/.exec(value);
  if (!match) {
    return `Port range '${text.trim() || "(empty)"}' isn't valid. Enter a port like 8080 or a range like 8000-8100.`;
  }
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  if (from > 65535 || to > 65535 || from > to) {
    return "Port range must be between 0 and 65535, with the lower port first.";
  }
  return { from, to };
}

function resolveSource(state: ThreeTierState, vpcId: string, text: string, selfName: string): RuleSource | string {
  const value = text.trim();
  if (!value) {
    return "Enter a source: a CIDR block such as 10.0.0.0/16, or a security group.";
  }
  const byId = state.securityGroups.find((group) => group.id === value);
  const byName = groupsIn(state, vpcId).find((group) => group.name === value);
  const group = byId ?? byName;
  if (group) {
    if (group.vpcId !== vpcId) {
      return `The security group '${group.id}' (${group.name}) is in a different VPC. A rule can only reference groups in the same VPC.`;
    }
    return { kind: "sg", groupId: group.id };
  }
  if (value.startsWith("sg-") || (/^[a-z][\w-]*$/i.test(value) && !value.includes("."))) {
    if (value === selfName) {
      return `${value} doesn't exist yet. Create the group first, then edit its inbound rules to reference itself.`;
    }
    return `The security group '${value}' does not exist in this VPC. Create it first, then reference it.`;
  }
  const cidr = parseCidr(value);
  if (!cidr) {
    return `The CIDR '${value}' is not valid. Use a block like 10.0.0.0/16, or a single address like 203.0.113.25/32.`;
  }
  if (networkOf(cidr) !== cidr.base) {
    return `The CIDR '${value}' has host bits set. Did you mean ${intToIp(networkOf(cidr))}/${cidr.prefix}?`;
  }
  return { kind: "cidr", cidr: value };
}

function buildRules(state: ThreeTierState, draft: ThreeTierState, vpcId: string, groupName: string, rules: RuleInput[]): InboundRule[] | string {
  const built: InboundRule[] = [];
  for (const [index, rule] of rules.entries()) {
    const ports = parsePortRange(rule.type, rule.portRange);
    if (typeof ports === "string") {
      return `Rule ${index + 1}: ${ports}`;
    }
    const source = resolveSource(state, vpcId, rule.source, groupName);
    if (typeof source === "string") {
      return `Rule ${index + 1}: ${source}`;
    }
    const duplicate = built.find(
      (other) =>
        other.fromPort === ports.from &&
        other.toPort === ports.to &&
        RULE_TYPES[other.type].protocol === RULE_TYPES[rule.type].protocol &&
        JSON.stringify(other.source) === JSON.stringify(source),
    );
    if (duplicate) {
      return `Rule ${index + 1}: the same rule appears twice. Remove the duplicate.`;
    }
    built.push({
      id: rule.id ?? newId(draft, "sgr"),
      type: rule.type,
      fromPort: ports.from,
      toPort: ports.to,
      source,
      description: rule.description.trim(),
    });
  }
  return built;
}

export function createSecurityGroup(
  state: ThreeTierState,
  input: { name: string; description: string; vpcId: string; inbound: RuleInput[] },
): SimResult {
  const name = input.name.trim();
  if (!name) {
    return fail("Enter a security group name.");
  }
  if (name.toLowerCase().startsWith("sg-")) {
    return fail("Security group names can't start with sg-.");
  }
  if (name.length > 255 || !/^[\w .:/()#,@[\]+=&;{}!$*-]+$/.test(name)) {
    return fail("Names can use up to 255 letters, numbers, spaces and ._-:/()#,@[]+=&;{}!$*");
  }
  if (!input.description.trim()) {
    return fail("Enter a description. Security groups need one, like 'Load balancer: HTTP from the internet'.");
  }
  if (!findVpc(state, input.vpcId)) {
    return fail("Choose a VPC.");
  }
  if (groupsIn(state, input.vpcId).some((group) => group.name === name)) {
    return fail(`A security group named '${name}' already exists in this VPC.`);
  }
  const draft = clone(state);
  const inbound = buildRules(state, draft, input.vpcId, name, input.inbound);
  if (typeof inbound === "string") {
    return fail(inbound);
  }
  draft.securityGroups.push({ id: newId(draft, "sg"), name, description: input.description.trim(), vpcId: input.vpcId, isDefault: false, inbound });
  return done(draft);
}

export function setInboundRules(state: ThreeTierState, groupId: string, rules: RuleInput[]): SimResult {
  const group = findGroup(state, groupId);
  if (!group) {
    return fail("The security group no longer exists.");
  }
  const draft = clone(state);
  const inbound = buildRules(state, draft, group.vpcId, group.name, rules);
  if (typeof inbound === "string") {
    return fail(inbound);
  }
  draft.securityGroups = draft.securityGroups.map((item) => (item.id === groupId ? { ...item, inbound } : item));
  return done(draft);
}

export function deleteSecurityGroup(state: ThreeTierState, groupId: string): SimResult {
  const group = findGroup(state, groupId);
  if (!group) {
    return fail("The security group no longer exists.");
  }
  if (group.isDefault) {
    return fail("The default security group can't be deleted.");
  }
  const users = [
    ...state.instances.filter((item) => item.securityGroupIds.includes(groupId)).map((item) => item.name || item.id),
    ...state.loadBalancers.filter((item) => item.securityGroupIds.includes(groupId)).map((item) => item.name),
    ...state.databases.filter((item) => item.securityGroupIds.includes(groupId)).map((item) => item.identifier),
  ];
  if (users.length > 0) {
    return fail(`${group.name} is in use by ${users.join(", ")} and can't be deleted.`);
  }
  const referencedBy = state.securityGroups.filter(
    (other) => other.id !== groupId && other.inbound.some((rule) => rule.source.kind === "sg" && rule.source.groupId === groupId),
  );
  if (referencedBy.length > 0) {
    return fail(`${group.name} is referenced by a rule in ${referencedBy.map((other) => other.name).join(", ")}. Remove that rule first.`);
  }
  const draft = clone(state);
  draft.securityGroups = draft.securityGroups.filter((item) => item.id !== groupId);
  return done(draft);
}

export function ruleSourceLabel(state: ThreeTierState, source: RuleSource): string {
  if (source.kind === "cidr") return source.cidr;
  const group = findGroup(state, source.groupId);
  return group ? `${group.id} / ${group.name}` : source.groupId;
}

export function rulePortLabel(rule: InboundRule): string {
  if (rule.type === "all") return "All";
  return rule.fromPort === rule.toPort ? String(rule.fromPort) : `${rule.fromPort} - ${rule.toPort}`;
}

const covers = (rule: InboundRule, port: number) => rule.fromPort <= port && port <= rule.toPort;

/** The first rule in these groups that lets traffic in on `port` from the given source. */
function allowingRule(
  state: ThreeTierState,
  groupIds: string[],
  port: number,
  from: { groupIds: string[]; ip: string | null; internet: boolean },
): { group: SecurityGroup; rule: InboundRule } | null {
  for (const id of groupIds) {
    const group = findGroup(state, id);
    for (const rule of group?.inbound ?? []) {
      if (!covers(rule, port)) continue;
      if (rule.source.kind === "sg" && from.groupIds.includes(rule.source.groupId)) return { group: group!, rule };
      if (rule.source.kind === "cidr") {
        if (from.internet && cidrIncludesInternet(rule.source.cidr)) return { group: group!, rule };
        if (from.ip && cidrContainsIp(rule.source.cidr, from.ip)) return { group: group!, rule };
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------------------ */
/* RDS                                                                       */
/* ------------------------------------------------------------------------ */

export const NEW_SUBNET_GROUP = "__new__";
export const ENGINE_VERSIONS = ["MySQL 8.4.3", "MySQL 8.0.40"];
export const INSTANCE_CLASSES = [
  { value: "db.t4g.micro", label: "db.t4g.micro", description: "2 vCPUs, 1 GiB RAM (Burstable)" },
  { value: "db.t4g.medium", label: "db.t4g.medium", description: "2 vCPUs, 4 GiB RAM (Burstable)" },
  { value: "db.m7g.large", label: "db.m7g.large", description: "2 vCPUs, 8 GiB RAM (Standard)" },
  { value: "db.r7g.large", label: "db.r7g.large", description: "2 vCPUs, 16 GiB RAM (Memory optimized)" },
];

export function createDbSubnetGroup(
  state: ThreeTierState,
  input: { name: string; description: string; vpcId: string; subnetIds: string[] },
): SimResult {
  const name = input.name.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9 ._-]{0,254}$/.test(name) || name === "default") {
    return fail("The name must be 1 to 255 letters, numbers, spaces, periods, underscores or hyphens, and can't be 'default'.");
  }
  if (state.subnetGroups.some((group) => group.name === name)) {
    return fail(`DB subnet group '${name}' already exists.`);
  }
  if (!input.description.trim()) {
    return fail("Enter a description for the DB subnet group.");
  }
  if (!findVpc(state, input.vpcId)) {
    return fail("Choose a VPC.");
  }
  if (input.subnetIds.length === 0) {
    return fail("Add at least two subnets in two different Availability Zones.");
  }
  const subnets = input.subnetIds.map((id) => findSubnet(state, id));
  if (subnets.some((subnet) => !subnet || subnet.vpcId !== input.vpcId)) {
    return fail("Every subnet must be in the selected VPC.");
  }
  const azs = [...new Set(subnets.map((subnet) => subnet!.az))];
  if (azs.length < 2) {
    return fail(
      `The DB subnet group doesn't meet Availability Zone (AZ) coverage requirement. Current AZ coverage: ${azs.join(", ")}. Add subnets to cover at least 2 AZs.`,
    );
  }
  const draft = clone(state);
  draft.subnetGroups.push({ name, description: input.description.trim(), vpcId: input.vpcId, subnetIds: [...input.subnetIds] });
  return done(draft);
}

export interface CreateDatabaseInput {
  engineVersion: string;
  template: DbTemplate;
  deployment: DbDeployment;
  identifier: string;
  masterUsername: string;
  credentials: "secrets-manager" | "self-managed";
  password: string;
  confirmPassword: string;
  instanceClass: string;
  storageGb: string;
  vpcId: string;
  subnetGroup: string;
  publicAccess: boolean;
  securityGroupIds: string[];
  port: string;
}

/** Returns a problem with the identifier, or null. Shared by the form's inline validation. */
export function identifierProblem(value: string): string | null {
  const id = value.trim();
  if (!/^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(id) || id.includes("--") || id.endsWith("-")) {
    return "The DB instance identifier must be 1 to 63 letters, numbers or hyphens. The first character must be a letter. It can't contain two hyphens in a row or end with a hyphen.";
  }
  return null;
}

export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < 8 || password.length > 41) {
    return "The master password must be 8 to 41 characters.";
  }
  if (/[/'"@\s]/.test(password)) {
    return "The master password can't contain /, ', \", @ or spaces.";
  }
  if (password !== confirm) {
    return "Passwords must match.";
  }
  return null;
}

export function createDatabase(state: ThreeTierState, input: CreateDatabaseInput): SimResult {
  const idProblem = identifierProblem(input.identifier);
  if (idProblem) {
    return fail(idProblem);
  }
  const identifier = input.identifier.trim().toLowerCase();
  if (findDatabase(state, identifier)) {
    return fail(`DB instance ${identifier} already exists. Choose another identifier.`);
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_]{0,15}$/.test(input.masterUsername.trim())) {
    return fail("The master username must be 1 to 16 letters, numbers or underscores, starting with a letter.");
  }
  if (["rdsadmin", "root", "mysql"].includes(input.masterUsername.trim().toLowerCase())) {
    return fail(`MasterUsername ${input.masterUsername.trim()} cannot be used as it is a reserved word used by the engine.`);
  }
  if (input.credentials === "self-managed") {
    const problem = passwordProblem(input.password, input.confirmPassword);
    if (problem) {
      return fail(problem);
    }
  }
  const storage = Number(input.storageGb);
  if (!Number.isInteger(storage) || storage < 20 || storage > 65536) {
    return fail("Allocated storage must be a whole number from 20 GiB to 65,536 GiB.");
  }
  if (input.template === "free-tier" && input.deployment !== "single-az") {
    return fail("The Free tier template supports Single-AZ DB instances only. Choose Production or Dev/Test for Multi-AZ.");
  }
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1150 || port > 65535) {
    return fail("The database port must be between 1150 and 65535 (MySQL uses 3306).");
  }
  const vpc = findVpc(state, input.vpcId);
  if (!vpc) {
    return fail("Choose a virtual private cloud (VPC).");
  }
  if (input.securityGroupIds.length === 0) {
    return fail("Choose at least one VPC security group.");
  }
  if (input.securityGroupIds.some((id) => findGroup(state, id)?.vpcId !== vpc.id)) {
    return fail("The selected security groups must be in the same VPC as the database.");
  }
  const draft = clone(state);
  let group = draft.subnetGroups.find((item) => item.name === input.subnetGroup);
  if (input.subnetGroup === NEW_SUBNET_GROUP) {
    // Like the console: a new group gets every subnet in the VPC, public ones included.
    const name = `default-${vpc.id}`;
    group = draft.subnetGroups.find((item) => item.name === name);
    if (!group) {
      group = { name, description: `Created from the RDS Management Console`, vpcId: vpc.id, subnetIds: subnetsIn(state, vpc.id).map((subnet) => subnet.id) };
      if (new Set(group.subnetIds.map((id) => findSubnet(state, id)!.az)).size < 2) {
        return fail("The VPC needs subnets in at least two Availability Zones to create a DB subnet group.");
      }
      draft.subnetGroups.push(group);
    }
  }
  if (!group) {
    return fail("Choose a DB subnet group.");
  }
  if (group.vpcId !== vpc.id) {
    return fail(`DB subnet group ${group.name} is in a different VPC. Choose one in ${vpc.name || vpc.id}.`);
  }
  const subnets = group.subnetIds.map((id) => findSubnet(draft, id)!).filter(Boolean);
  const azs = [...new Set(subnets.map((subnet) => subnet.az))].sort();
  const primary = subnets.find((subnet) => subnet.az === azs[0])!;
  draft.databases.push({
    identifier,
    engine: "MySQL",
    engineVersion: input.engineVersion,
    template: input.template,
    deployment: input.deployment,
    instanceClass: input.instanceClass,
    storageGb: storage,
    masterUsername: input.masterUsername.trim(),
    credentials: input.credentials,
    vpcId: vpc.id,
    subnetGroup: group.name,
    publicAccess: input.publicAccess,
    securityGroupIds: [...input.securityGroupIds],
    port,
    status: "Creating",
    endpoint: `${identifier}.c${fakeHex(`rds:${identifier}`, 11)}.${REGION}.rds.amazonaws.com`,
    primaryAz: azs[0] as Az,
    secondaryAz: input.deployment === "multi-az-instance" ? ((azs[1] as Az) ?? null) : null,
    eniId: newId(draft, "eni"),
    privateIp: intToIp(parseCidr(primary.cidr)!.base + 50 + draft.databases.length),
  });
  return done(draft);
}

/** Creating and modifying take minutes in the real console; here Refresh finishes them. */
export function refreshDatabases(state: ThreeTierState): ThreeTierState {
  if (!state.databases.some((db) => db.status !== "Available")) {
    return state;
  }
  return { ...state, databases: state.databases.map((db) => ({ ...db, status: "Available" })) };
}

export function modifyDatabase(
  state: ThreeTierState,
  identifier: string,
  input: { deployment: DbDeployment; publicAccess: boolean; securityGroupIds: string[] },
): SimResult {
  const db = findDatabase(state, identifier);
  if (!db) {
    return fail("The database no longer exists.");
  }
  if (db.status !== "Available") {
    return fail(`Database instance ${identifier} is not in available state. Choose Refresh and try again when it's Available.`);
  }
  if (input.securityGroupIds.length === 0) {
    return fail("Choose at least one VPC security group.");
  }
  if (input.deployment !== "single-az" && db.template === "free-tier") {
    return fail("Free tier DB instances are Single-AZ only.");
  }
  const group = state.subnetGroups.find((item) => item.name === db.subnetGroup);
  const azs = [...new Set((group?.subnetIds ?? []).map((id) => findSubnet(state, id)?.az))].filter(Boolean).sort() as Az[];
  const draft = clone(state);
  draft.databases = draft.databases.map((item) =>
    item.identifier === identifier
      ? {
          ...item,
          deployment: input.deployment,
          secondaryAz: input.deployment === "multi-az-instance" ? (azs.find((az) => az !== item.primaryAz) ?? null) : null,
          publicAccess: input.publicAccess,
          securityGroupIds: [...input.securityGroupIds],
          status: "Modifying",
        }
      : item,
  );
  return done(draft);
}

export function deleteDatabase(state: ThreeTierState, identifier: string): SimResult {
  if (!findDatabase(state, identifier)) {
    return fail("The database no longer exists.");
  }
  const draft = clone(state);
  draft.databases = draft.databases.filter((item) => item.identifier !== identifier);
  return done(draft);
}

/* ------------------------------------------------------------------------ */
/* EC2 instances                                                             */
/* ------------------------------------------------------------------------ */

export const AMI_LABEL = "Amazon Linux 2023 AMI";
export const DEFAULT_USER_DATA = `#!/bin/bash
# Installs and starts the booking app on port 8080 (simulated).
dnf install -y booking-app
systemctl enable --now booking-app`;

export interface LaunchInput {
  name: string;
  instanceType: string;
  vpcId: string;
  subnetId: string;
  autoAssignPublicIp: boolean;
  firewall: "existing" | "create";
  securityGroupIds: string[];
  userData: string;
}

export function launchInstance(state: ThreeTierState, input: LaunchInput): SimResult {
  const subnet = findSubnet(state, input.subnetId);
  if (!subnet || subnet.vpcId !== input.vpcId) {
    return fail("Choose a subnet in the selected VPC.");
  }
  const name = input.name.trim();
  if (name && state.instances.some((instance) => instance.name === name)) {
    return fail(`An instance named ${name} already exists. Use a different name, like app-2.`);
  }
  const draft = clone(state);
  let groupIds = [...input.securityGroupIds];
  if (input.firewall === "create") {
    const count = draft.securityGroups.filter((group) => group.name.startsWith("launch-wizard-")).length + 1;
    const id = newId(draft, "sg");
    draft.securityGroups.push({
      id,
      name: `launch-wizard-${count}`,
      description: `launch-wizard-${count} created by the launch wizard`,
      vpcId: input.vpcId,
      isDefault: false,
      inbound: [{ id: newId(draft, "sgr"), type: "ssh", fromPort: 22, toPort: 22, source: { kind: "cidr", cidr: "0.0.0.0/0" }, description: "" }],
    });
    groupIds = [id];
  } else if (groupIds.length === 0) {
    return fail("Select at least one security group, or choose Create security group.");
  } else if (groupIds.some((id) => findGroup(state, id)?.vpcId !== input.vpcId)) {
    return fail("These security groups belong to a different VPC than the subnet. Choose groups from the same VPC.");
  }
  const id = newId(draft, "i");
  const publicIp = input.autoAssignPublicIp ? fakePublicIp(id) : null;
  const installs = /booking-app/.test(input.userData) && hasInternet(state, subnet.id, publicIp !== null);
  draft.instances.push({
    id,
    name,
    instanceType: input.instanceType,
    ami: AMI_LABEL,
    vpcId: subnet.vpcId,
    subnetId: subnet.id,
    az: subnet.az,
    privateIp: intToIp(parseCidr(subnet.cidr)!.base + 10 + draft.instances.length),
    publicIp,
    securityGroupIds: groupIds,
    userData: input.userData,
    appInstalled: installs,
    state: "Running",
  });
  return done(draft);
}

export function terminateInstance(state: ThreeTierState, instanceId: string): SimResult {
  if (!findInstance(state, instanceId)) {
    return fail("The instance no longer exists.");
  }
  const draft = clone(state);
  draft.instances = draft.instances.filter((item) => item.id !== instanceId);
  draft.targetGroups = draft.targetGroups.map((group) => ({ ...group, targets: group.targets.filter((target) => target.instanceId !== instanceId) }));
  return done(draft);
}

/* ------------------------------------------------------------------------ */
/* Target groups and load balancers                                          */
/* ------------------------------------------------------------------------ */

const lbName = (value: string) => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,30}[a-zA-Z0-9])?$/.test(value);

export function createTargetGroup(
  state: ThreeTierState,
  input: { name: string; port: string; vpcId: string; healthPath: string; targets: Array<{ instanceId: string; port: number }> },
): SimResult {
  const name = input.name.trim();
  if (!lbName(name)) {
    return fail("Target group names can have up to 32 letters, numbers and hyphens, and can't start or end with a hyphen.");
  }
  if (state.targetGroups.some((group) => group.name === name)) {
    return fail(`A target group with the name '${name}' already exists.`);
  }
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return fail("Port must be between 1 and 65535.");
  }
  const path = input.healthPath.trim();
  if (!path.startsWith("/")) {
    return fail("The health check path must start with /, like /health.");
  }
  if (!findVpc(state, input.vpcId)) {
    return fail("Choose a VPC.");
  }
  const outside = input.targets.filter((target) => findInstance(state, target.instanceId)?.vpcId !== input.vpcId);
  if (outside.length > 0) {
    return fail("The following targets are not in the target group VPC: " + outside.map((target) => target.instanceId).join(", "));
  }
  const draft = clone(state);
  draft.targetGroups.push({
    name,
    arn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT_ID}:targetgroup/${name}/${fakeHex(`tg:${name}`, 16)}`,
    targetType: "instance",
    protocol: "HTTP",
    port,
    vpcId: input.vpcId,
    healthPath: path,
    targets: dedupeTargets(input.targets),
  });
  return done(draft);
}

const dedupeTargets = (targets: Array<{ instanceId: string; port: number }>) =>
  targets.filter((target, index) => targets.findIndex((other) => other.instanceId === target.instanceId && other.port === target.port) === index);

export function registerTargets(state: ThreeTierState, arn: string, instanceIds: string[], portText: string): SimResult {
  const group = findTargetGroup(state, arn);
  if (!group) {
    return fail("The target group no longer exists.");
  }
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return fail("Port must be between 1 and 65535.");
  }
  if (instanceIds.length === 0) {
    return fail("Select at least one instance to register.");
  }
  if (instanceIds.some((id) => findInstance(state, id)?.vpcId !== group.vpcId)) {
    return fail("The following targets are not in the target group VPC.");
  }
  const draft = clone(state);
  draft.targetGroups = draft.targetGroups.map((item) =>
    item.arn === arn ? { ...item, targets: dedupeTargets([...item.targets, ...instanceIds.map((instanceId) => ({ instanceId, port }))]) } : item,
  );
  return done(draft);
}

export function deregisterTargets(state: ThreeTierState, arn: string, instanceIds: string[]): SimResult {
  const draft = clone(state);
  draft.targetGroups = draft.targetGroups.map((item) =>
    item.arn === arn ? { ...item, targets: item.targets.filter((target) => !instanceIds.includes(target.instanceId)) } : item,
  );
  return done(draft);
}

export function setHealthCheckPath(state: ThreeTierState, arn: string, path: string): SimResult {
  if (!path.trim().startsWith("/")) {
    return fail("The health check path must start with /, like /health.");
  }
  if (!findTargetGroup(state, arn)) {
    return fail("The target group no longer exists.");
  }
  const draft = clone(state);
  draft.targetGroups = draft.targetGroups.map((item) => (item.arn === arn ? { ...item, healthPath: path.trim() } : item));
  return done(draft);
}

export const PRIVATE_SUBNET_LB_ERROR = "An internet-facing load balancer needs public subnets with an internet gateway route.";

export function createLoadBalancer(
  state: ThreeTierState,
  input: {
    name: string;
    scheme: "internet-facing" | "internal";
    vpcId: string;
    subnetIds: string[];
    securityGroupIds: string[];
    listeners: Array<{ protocol: "HTTP"; port: string; targetGroupArn: string }>;
  },
): SimResult {
  const name = input.name.trim();
  if (!lbName(name) || name.toLowerCase().startsWith("internal-")) {
    return fail("Load balancer names can have up to 32 letters, numbers and hyphens, can't start or end with a hyphen, and can't start with internal-.");
  }
  if (findLoadBalancer(state, name)) {
    return fail(`A load balancer with the name '${name}' already exists.`);
  }
  if (!findVpc(state, input.vpcId)) {
    return fail("Choose a VPC.");
  }
  const subnets = input.subnetIds.map((id) => findSubnet(state, id)).filter((subnet): subnet is Subnet => Boolean(subnet));
  if (new Set(subnets.map((subnet) => subnet.az)).size < 2) {
    return fail("At least two subnets in two different Availability Zones must be specified.");
  }
  if (input.scheme === "internet-facing") {
    const privates = subnets.filter((subnet) => !isPublicSubnet(state, subnet.id));
    if (privates.length > 0) {
      return fail(`${privates.map(subnetLabel).join(", ")} ${privates.length === 1 ? "is a private subnet" : "are private subnets"}. ${PRIVATE_SUBNET_LB_ERROR}`);
    }
  }
  if (input.securityGroupIds.length === 0) {
    return fail("Select at least one security group.");
  }
  if (input.securityGroupIds.some((id) => findGroup(state, id)?.vpcId !== input.vpcId)) {
    return fail("The security groups must be in the load balancer's VPC.");
  }
  if (input.listeners.length === 0) {
    return fail("Add at least one listener.");
  }
  const listeners: Listener[] = [];
  for (const listener of input.listeners) {
    const port = Number(listener.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return fail("Listener port must be between 1 and 65535.");
    }
    if (listeners.some((other) => other.port === port)) {
      return fail(`A listener already exists on port ${port}.`);
    }
    const group = findTargetGroup(state, listener.targetGroupArn);
    if (!group) {
      return fail(`Choose a target group for the ${listener.protocol}:${port} listener's default action.`);
    }
    if (group.vpcId !== input.vpcId) {
      return fail(`Target group ${group.name} is in a different VPC than the load balancer.`);
    }
    listeners.push({ protocol: "HTTP", port, targetGroupArn: group.arn });
  }
  const draft = clone(state);
  const suffix = String(fnv(`lb:${name}`) % 9_000_000_000 + 1_000_000_000);
  draft.loadBalancers.push({
    name,
    arn: `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT_ID}:loadbalancer/app/${name}/${fakeHex(`lbarn:${name}`, 16)}`,
    scheme: input.scheme,
    vpcId: input.vpcId,
    subnetIds: subnets.map((subnet) => subnet.id),
    securityGroupIds: [...input.securityGroupIds],
    listeners,
    state: "Provisioning",
    dnsName: `${input.scheme === "internal" ? "internal-" : ""}${name}-${suffix}.${REGION}.elb.amazonaws.com`,
    eniId: newId(draft, "eni"),
    privateIp: intToIp(parseCidr(subnets[0].cidr)!.base + 100 + draft.loadBalancers.length),
  });
  return done(draft);
}

export function refreshLoadBalancers(state: ThreeTierState): ThreeTierState {
  if (!state.loadBalancers.some((lb) => lb.state === "Provisioning")) {
    return state;
  }
  return { ...state, loadBalancers: state.loadBalancers.map((lb) => ({ ...lb, state: "Active" })) };
}

export function deleteLoadBalancer(state: ThreeTierState, name: string): SimResult {
  if (!findLoadBalancer(state, name)) {
    return fail("The load balancer no longer exists.");
  }
  const draft = clone(state);
  draft.loadBalancers = draft.loadBalancers.filter((item) => item.name !== name);
  return done(draft);
}

export const loadBalancersFor = (state: ThreeTierState, arn: string) =>
  state.loadBalancers.filter((lb) => lb.listeners.some((listener) => listener.targetGroupArn === arn));

export type HealthState = "healthy" | "unhealthy" | "unused" | "initial";
export interface TargetHealth {
  state: HealthState;
  reason: string | null;
  description: string | null;
}

/** Computes a target's health the way the load balancer's health checks would see it. */
export function targetHealth(state: ThreeTierState, group: TargetGroup, target: { instanceId: string; port: number }): TargetHealth {
  const instance = findInstance(state, target.instanceId);
  const lbs = loadBalancersFor(state, group.arn);
  if (!instance) {
    return { state: "unused", reason: "Target.InvalidState", description: "Target is in the terminated state." };
  }
  if (lbs.length === 0) {
    return { state: "unused", reason: "Target.NotInUse", description: "Target group is not configured to receive traffic from the load balancer." };
  }
  const lb = lbs[0];
  if (lb.state === "Provisioning") {
    return { state: "initial", reason: "Elb.RegistrationInProgress", description: "Target registration is in progress." };
  }
  const zones = lb.subnetIds.map((id) => findSubnet(state, id)?.az);
  if (!zones.includes(instance.az)) {
    return { state: "unused", reason: "Target.NotInUse", description: `Target is in an Availability Zone (${instance.az}) that is not enabled for the load balancer.` };
  }
  const allowed = allowingRule(state, instance.securityGroupIds, target.port, { groupIds: lb.securityGroupIds, ip: lb.privateIp, internet: false });
  if (!allowed) {
    return {
      state: "unhealthy",
      reason: "Target.Timeout",
      description: `Request timed out. The instance's security groups (${groupNames(state, instance.securityGroupIds)}) don't allow TCP ${target.port} from the load balancer.`,
    };
  }
  if (!instance.appInstalled) {
    return {
      state: "unhealthy",
      reason: "Target.FailedHealthChecks",
      description:
        "Health checks failed: connection refused. The user data script couldn't download the app at boot, because the subnet had no route to the internet (no NAT gateway).",
    };
  }
  if (target.port !== APP_PORT) {
    return { state: "unhealthy", reason: "Target.FailedHealthChecks", description: `Health checks failed: connection refused on port ${target.port}. The app listens on ${APP_PORT}.` };
  }
  if (group.healthPath === "/health") {
    return { state: "healthy", reason: null, description: null };
  }
  const code = group.healthPath === "/" ? 302 : 404;
  return { state: "unhealthy", reason: "Target.ResponseCodeMismatch", description: `Health checks failed with these codes: [${code}]` };
}

/** What a visitor gets from the load balancer's DNS name. */
export function browseResponse(state: ThreeTierState, lbName: string): { status: number; code: string; message: string } {
  const lb = findLoadBalancer(state, lbName);
  if (!lb || lb.state !== "Active") {
    return { status: 503, code: "ServiceUnavailable", message: "The load balancer is still provisioning. Choose Refresh, then try again." };
  }
  if (lb.scheme === "internal") {
    return { status: 504, code: "NameNotResolvable", message: "Internal load balancers only have private IP addresses. They can't be reached from the internet." };
  }
  const http = lb.listeners.find((listener) => listener.port === 80);
  if (!http) {
    return { status: 504, code: "ConnectionTimedOut", message: "The load balancer has no listener on port 80." };
  }
  if (!allowingRule(state, lb.securityGroupIds, 80, { groupIds: [], ip: null, internet: true })) {
    return { status: 504, code: "ConnectionTimedOut", message: `The load balancer's security groups (${groupNames(state, lb.securityGroupIds)}) don't allow HTTP 80 from the internet.` };
  }
  const group = findTargetGroup(state, http.targetGroupArn);
  const healthy = group ? group.targets.filter((target) => targetHealth(state, group, target).state === "healthy") : [];
  if (healthy.length === 0) {
    return { status: 503, code: "ServiceUnavailable", message: "503 Service Temporarily Unavailable: the target group has no healthy targets." };
  }
  return { status: 200, code: "OK", message: "OK" };
}

export function recordVisit(state: ThreeTierState, lbName: string): ThreeTierState {
  return { ...state, siteVisits: [...state.siteVisits, { status: browseResponse(state, lbName).status }] };
}

/* ------------------------------------------------------------------------ */
/* Reachability Analyzer                                                     */
/* ------------------------------------------------------------------------ */

export type EndpointType = "igw" | "instance" | "eni";
export const ENDPOINT_TYPES: Array<{ value: EndpointType; label: string }> = [
  { value: "instance", label: "Instances" },
  { value: "igw", label: "Internet Gateways" },
  { value: "eni", label: "Network Interfaces" },
];

interface Endpoint {
  id: string;
  type: EndpointType;
  kind: "igw" | "instance" | "alb" | "db";
  label: string;
  vpcId: string;
  subnetIds: string[];
  groupIds: string[];
  privateIp: string | null;
  publicIp: boolean;
  lb?: LoadBalancer;
  db?: Database;
  instance?: Instance;
}

/** Every resource Reachability Analyzer can start from or end at. */
export function pathEndpoints(state: ThreeTierState): Array<{ id: string; type: EndpointType; label: string; description: string }> {
  return allEndpoints(state).map((endpoint) => ({
    id: endpoint.id,
    type: endpoint.type,
    label: endpoint.label,
    description: endpoint.id,
  }));
}

function allEndpoints(state: ThreeTierState): Endpoint[] {
  const list: Endpoint[] = [];
  for (const igw of state.internetGateways) {
    list.push({ id: igw.id, type: "igw", kind: "igw", label: igw.name || igw.id, vpcId: igw.vpcId, subnetIds: [], groupIds: [], privateIp: null, publicIp: true });
  }
  for (const instance of state.instances) {
    list.push({
      id: instance.id,
      type: "instance",
      kind: "instance",
      label: instance.name || instance.id,
      vpcId: instance.vpcId,
      subnetIds: [instance.subnetId],
      groupIds: instance.securityGroupIds,
      privateIp: instance.privateIp,
      publicIp: instance.publicIp !== null,
      instance,
    });
  }
  for (const lb of state.loadBalancers) {
    list.push({
      id: lb.eniId,
      type: "eni",
      kind: "alb",
      label: `ELB app/${lb.name}`,
      vpcId: lb.vpcId,
      subnetIds: lb.subnetIds,
      groupIds: lb.securityGroupIds,
      privateIp: lb.privateIp,
      publicIp: lb.scheme === "internet-facing",
      lb,
    });
  }
  for (const db of state.databases) {
    const group = state.subnetGroups.find((item) => item.name === db.subnetGroup);
    const subnetId = group?.subnetIds.find((id) => findSubnet(state, id)?.az === db.primaryAz) ?? group?.subnetIds[0] ?? "";
    list.push({
      id: db.eniId,
      type: "eni",
      kind: "db",
      label: `RDSNetworkInterface (${db.identifier})`,
      vpcId: db.vpcId,
      subnetIds: [subnetId],
      groupIds: db.securityGroupIds,
      privateIp: db.privateIp,
      publicIp: db.publicAccess,
      db,
    });
  }
  return list;
}

const rtbLabel = (table: RouteTable | undefined) => (table ? (table.name ? `${table.id} (${table.name})` : table.id) : "the route table");
const sgList = (state: ThreeTierState, ids: string[]) => ids.map((id) => findGroup(state, id)?.name ?? id).join(", ");

function evaluatePath(state: ThreeTierState, source: Endpoint, destination: Endpoint, port: number) {
  const blocked = (explanation: string, hops: string[]) => ({ reachable: false, explanation, hops });
  if (source.vpcId !== destination.vpcId) {
    return blocked(`${source.label} and ${destination.label} are in different VPCs, and no peering connection or transit gateway joins them.`, [source.label]);
  }
  if (source.kind === "igw") {
    const hops = [`Internet gateway ${source.label}`];
    if (!destination.publicIp) {
      if (destination.kind === "instance") {
        return blocked(`${destination.label} has no public IPv4 address. An internet gateway only routes inbound traffic to resources that have one, so this private instance can't be reached from the internet.`, hops);
      }
      if (destination.kind === "alb") {
        return blocked(`${destination.lb!.name} is an internal load balancer. It has only private IP addresses, so the internet can't reach it.`, hops);
      }
      return blocked(`${destination.db!.identifier} isn't publicly accessible (Public access: No), so it has no public IP address the internet gateway could route to.`, hops);
    }
    const publicSubnet = destination.subnetIds.find((id) => isPublicSubnet(state, id));
    if (!publicSubnet) {
      const table = routeTableFor(state, destination.subnetIds[0]);
      return blocked(
        `Route table ${rtbLabel(table)} for subnet ${subnetLabel(findSubnet(state, destination.subnetIds[0])!)} has no route to internet gateway ${source.label}. The subnet is private, so traffic from the internet can't enter it.`,
        hops,
      );
    }
    hops.push(`Route table ${rtbLabel(routeTableFor(state, publicSubnet))}: 0.0.0.0/0 → ${source.label}`);
    const allowed = allowingRule(state, destination.groupIds, port, { groupIds: [], ip: null, internet: true });
    if (!allowed) {
      return blocked(`None of the security groups of ${destination.label} (${sgList(state, destination.groupIds)}) has an inbound rule that allows TCP ${port} from the internet.`, [
        ...hops,
        `Security groups ${sgList(state, destination.groupIds)}`,
      ]);
    }
    hops.push(`Security group ${allowed.group.name}: inbound TCP ${rulePortLabel(allowed.rule)} from ${ruleSourceLabel(state, allowed.rule.source)}`);
    if (destination.kind === "alb" && !destination.lb!.listeners.some((listener) => listener.port === port)) {
      return blocked(`${destination.lb!.name} has no listener on port ${port}, so it doesn't accept the connection.`, hops);
    }
    hops.push(destination.label);
    return { reachable: true, explanation: null, hops };
  }
  if (destination.kind === "igw") {
    const subnetId = source.subnetIds[0];
    const table = routeTableFor(state, subnetId);
    const route = defaultRoute(table);
    const hops = [source.label, `Route table ${rtbLabel(table)}`];
    if (!route) {
      return blocked(`Route table ${rtbLabel(table)} has no route to 0.0.0.0/0, so ${source.label} can't reach the internet. Add a route to a NAT gateway.`, hops);
    }
    if (route.target === destination.id) {
      if (!source.publicIp) {
        return blocked(`${source.label} has no public IPv4 address, so the internet gateway can't translate its traffic. Private resources reach the internet through a NAT gateway.`, hops);
      }
      return { reachable: true, explanation: null, hops: [...hops, `0.0.0.0/0 → ${destination.label}`, destination.label] };
    }
    if (route.target.startsWith("nat-")) {
      const nat = state.natGateways.find((item) => item.id === route.target);
      if (!natWorks(state, route.target)) {
        return blocked(`NAT gateway ${nat?.name || route.target} isn't working: it must be Available, public, and in a public subnet.`, hops);
      }
      return {
        reachable: true,
        explanation: null,
        hops: [...hops, `0.0.0.0/0 → NAT gateway ${nat!.name || nat!.id}`, `Route table ${rtbLabel(routeTableFor(state, nat!.subnetId))}`, destination.label],
      };
    }
    return blocked(`Route table ${rtbLabel(table)} sends 0.0.0.0/0 to ${route.target}, which doesn't lead to ${destination.label}.`, hops);
  }
  const hops = [source.label, `Security groups ${sgList(state, source.groupIds)}: outbound all traffic`, `Route table: ${findVpc(state, source.vpcId)?.cidr} → local`];
  const allowed = allowingRule(state, destination.groupIds, port, { groupIds: source.groupIds, ip: source.privateIp, internet: false });
  if (!allowed) {
    return blocked(
      `None of the security groups of ${destination.label} (${sgList(state, destination.groupIds)}) has an inbound rule that allows TCP ${port} from ${source.label} (security groups ${sgList(state, source.groupIds)}).`,
      [...hops, `Security groups ${sgList(state, destination.groupIds)}`],
    );
  }
  hops.push(`Security group ${allowed.group.name}: inbound TCP ${rulePortLabel(allowed.rule)} from ${ruleSourceLabel(state, allowed.rule.source)}`);
  if (destination.kind === "alb" && !destination.lb!.listeners.some((listener) => listener.port === port)) {
    return blocked(`${destination.lb!.name} has no listener on port ${port}.`, hops);
  }
  hops.push(destination.label);
  return { reachable: true, explanation: null, hops };
}

export function createAndAnalyzePath(
  state: ThreeTierState,
  input: { name: string; sourceId: string; destinationId: string; port: string },
): SimResult {
  const endpoints = allEndpoints(state);
  const source = endpoints.find((item) => item.id === input.sourceId);
  const destination = endpoints.find((item) => item.id === input.destinationId);
  if (!source) {
    return fail("Choose a source.");
  }
  if (!destination) {
    return fail("Choose a destination.");
  }
  if (source.id === destination.id) {
    return fail("The source and destination must be different resources.");
  }
  if (source.kind === "igw" && destination.kind === "igw") {
    return fail("An internet gateway can't be both the source and the destination.");
  }
  const port = Number(input.port);
  if (!input.port.trim() || !Number.isInteger(port) || port < 0 || port > 65535) {
    return fail("Enter a destination port from 0 to 65535, like 80 or 3306.");
  }
  const draft = clone(state);
  const result = evaluatePath(state, source, destination, port);
  draft.paths.push({
    id: newId(draft, "nip"),
    name: input.name.trim(),
    sourceId: source.id,
    destinationId: destination.id,
    port,
    sourceLabel: source.label,
    destinationLabel: destination.label,
    status: "Succeeded",
    ...result,
    analysisCount: 1,
  });
  return done(draft);
}

/** "Analyze path" on an existing path: runs a new analysis against the current network. */
export function reanalyzePath(state: ThreeTierState, pathId: string): SimResult {
  const path = state.paths.find((item) => item.id === pathId);
  if (!path) {
    return fail("The path no longer exists.");
  }
  const endpoints = allEndpoints(state);
  const source = endpoints.find((item) => item.id === path.sourceId);
  const destination = endpoints.find((item) => item.id === path.destinationId);
  if (!source || !destination) {
    return fail("The path's source or destination no longer exists. Create a new path.");
  }
  const result = evaluatePath(state, source, destination, path.port);
  const draft = clone(state);
  draft.paths = draft.paths.map((item) =>
    item.id === pathId ? { ...item, ...result, sourceLabel: source.label, destinationLabel: destination.label, analysisCount: item.analysisCount + 1 } : item,
  );
  return done(draft);
}

export function deletePath(state: ThreeTierState, pathId: string): ThreeTierState {
  return { ...state, paths: state.paths.filter((item) => item.id !== pathId) };
}

/* ------------------------------------------------------------------------ */
/* Lab checks                                                                */
/* ------------------------------------------------------------------------ */

function layoutOf(state: ThreeTierState, vpcId: string) {
  const subnets = subnetsIn(state, vpcId);
  const publics = subnets.filter((subnet) => isPublicSubnet(state, subnet.id));
  const privates = subnets.filter((subnet) => !isPublicSubnet(state, subnet.id));
  const publicAzs = new Set(publics.map((subnet) => subnet.az));
  const privateAzs = new Set(privates.map((subnet) => subnet.az));
  const shape = publics.length >= 2 && publicAzs.size >= 2 && privates.length >= 4 && privateAzs.size >= 2;
  const natOk = privates.length > 0 && privates.every((subnet) => hasNatRoute(state, subnet.id));
  return { publics, privates, publicAzs, privateAzs, shape, natOk };
}

/** The VPC the learner built for the lab: the best-shaped non-default VPC, else the newest one. */
export function labVpc(state: ThreeTierState): Vpc | undefined {
  const candidates = state.vpcs.filter((vpc) => !vpc.isDefault);
  return (
    candidates.find((vpc) => { const layout = layoutOf(state, vpc.id); return layout.shape && layout.natOk; }) ??
    candidates.find((vpc) => layoutOf(state, vpc.id).shape) ??
    candidates[candidates.length - 1]
  );
}

function namedGroup(state: ThreeTierState, name: string): SecurityGroup | undefined {
  const vpc = labVpc(state);
  return vpc ? groupsIn(state, vpc.id).find((group) => group.name === name) : undefined;
}

export const labGroups = (state: ThreeTierState) => ({
  alb: namedGroup(state, "alb-sg"),
  app: namedGroup(state, "app-sg"),
  db: namedGroup(state, "db-sg"),
});

function vpcCheck(state: ThreeTierState): { done: boolean; hint: string | null } {
  const vpc = labVpc(state);
  if (!vpc) {
    return { done: false, hint: null };
  }
  const layout = layoutOf(state, vpc.id);
  const label = vpc.name || vpc.id;
  if (subnetsIn(state, vpc.id).length === 0) {
    return { done: false, hint: `${dyn(label)} has no subnets. VPC only creates just the VPC. Delete it from Your VPCs and create it again with VPC and more.` };
  }
  if (!layout.shape) {
    return {
      done: false,
      hint: `${dyn(label)} has ${dyn(layout.publics.length)} public and ${dyn(layout.privates.length)} private subnets in ${dyn(new Set([...layout.publicAzs, ...layout.privateAzs]).size)} Availability Zone(s). The lab needs 2 public and 4 private subnets across 2 AZs. Delete it and create it again with VPC and more.`,
    };
  }
  if (!layout.natOk) {
    return {
      done: false,
      hint: `The private subnets in ${dyn(label)} have no route to a NAT gateway, so the app servers can't download updates (Reachability Analyzer shows it from app-1 to the internet gateway). Create a NAT gateway in a public subnet and add a 0.0.0.0/0 route to it in each private route table, or delete the VPC and create it again with NAT gateways In 1 AZ.`,
    };
  }
  return { done: true, hint: null };
}

const cidrRules = (group: SecurityGroup) => group.inbound.filter((rule) => rule.source.kind === "cidr");
const fromGroup = (group: SecurityGroup, sourceId: string | undefined, port: number) =>
  group.inbound.some((rule) => rule.source.kind === "sg" && rule.source.groupId === sourceId && rule.fromPort === port && rule.toPort === port);

function groupsCheck(state: ThreeTierState): { done: boolean; hint: string | null } {
  const { alb, app, db } = labGroups(state);
  const vpc = labVpc(state);
  const anyNamed = state.securityGroups.filter((group) => ["alb-sg", "app-sg", "db-sg"].includes(group.name));
  if (anyNamed.length === 0) {
    return { done: false, hint: null };
  }
  const elsewhere = anyNamed.find((group) => group.vpcId !== vpc?.id && !groupsIn(state, vpc?.id ?? "").some((other) => other.name === group.name));
  if (elsewhere) {
    return { done: false, hint: `${dyn(elsewhere.name)} is in ${dyn(findVpc(state, elsewhere.vpcId)?.isDefault ? "the default VPC" : elsewhere.vpcId)}. Create it in ${dyn(vpc?.name || "your lab VPC")} so it can protect the lab's resources.` };
  }
  if (alb && !alb.inbound.some((rule) => (covers(rule, 80) || covers(rule, 443)) && rule.source.kind === "cidr" && rule.source.cidr === "0.0.0.0/0")) {
    return { done: false, hint: "alb-sg needs an inbound HTTP (80) or HTTPS (443) rule from Anywhere-IPv4 (0.0.0.0/0), so visitors can reach the load balancer." };
  }
  for (const [group, port, front] of [
    [app, APP_PORT, alb],
    [db, DB_PORT, app],
  ] as const) {
    if (!group) continue;
    const wide = cidrRules(group)[0];
    if (wide) {
      return {
        done: false,
        hint: `${dyn(group.name)} allows ${dyn(rulePortLabel(wide))} from ${dyn((wide.source as { cidr: string }).cidr)}. An IP range lets in anything with an address in it. Delete that rule and reference ${dyn(front?.name ?? (port === APP_PORT ? "alb-sg" : "app-sg"))} as the source instead, so only the tier in front can connect.`,
      };
    }
    if (!front) {
      return { done: false, hint: `Create ${dyn(port === APP_PORT ? "alb-sg" : "app-sg")} first, then reference it as the source in ${dyn(group.name)}.` };
    }
    if (!fromGroup(group, front.id, port)) {
      return { done: false, hint: `${dyn(group.name)} needs an inbound rule for TCP ${dyn(port)} with ${dyn(front.name)} as the source (the security group, not an IP range).` };
    }
  }
  if (!alb || !app || !db) {
    const missing = [!alb && "alb-sg", !app && "app-sg", !db && "db-sg"].filter(Boolean).join(", ");
    return { done: false, hint: `Still to create in ${dyn(vpc?.name || "the lab VPC")}: ${dyn(missing)}.` };
  }
  return { done: true, hint: null };
}

/** The lab's database: booking-db, or the newest one. */
export const labDatabase = (state: ThreeTierState) => findDatabase(state, "booking-db") ?? state.databases[state.databases.length - 1];

function databaseCheck(state: ThreeTierState): { done: boolean; hint: string | null } {
  const db = labDatabase(state);
  if (!db) {
    return { done: false, hint: null };
  }
  const vpc = labVpc(state);
  const { db: dbSg } = labGroups(state);
  const group = state.subnetGroups.find((item) => item.name === db.subnetGroup);
  const subnets = (group?.subnetIds ?? []).map((id) => findSubnet(state, id)).filter((subnet): subnet is Subnet => Boolean(subnet));
  const publics = subnets.filter((subnet) => isPublicSubnet(state, subnet.id));
  if (db.vpcId !== vpc?.id) {
    return { done: false, hint: `${dyn(db.identifier)} is in ${dyn(findVpc(state, db.vpcId)?.isDefault ? "the default VPC" : db.vpcId)}. Delete it and create it in ${dyn(vpc?.name || "the lab VPC")}.` };
  }
  if (publics.length > 0) {
    return {
      done: false,
      hint: `DB subnet group ${dyn(group?.name)} includes public subnets (${dyn(publics.map(subnetLabel).join(", "))}). Create a subnet group with only the two private data subnets (private3 and private4), then delete the database and create it again with that group.`,
    };
  }
  if (new Set(subnets.map((subnet) => subnet.az)).size < 2) {
    return { done: false, hint: `DB subnet group ${dyn(group?.name)} needs subnets in two Availability Zones.` };
  }
  if (db.deployment !== "multi-az-instance") {
    return { done: false, hint: `${dyn(db.identifier)} is Single-AZ. If its Availability Zone fails, the database goes down. Modify it to a Multi-AZ DB instance (a standby in a second AZ).` };
  }
  if (db.publicAccess) {
    return { done: false, hint: `${dyn(db.identifier)} has Public access set to Yes. A database never needs a public IP here: modify it and choose No.` };
  }
  if (!dbSg || db.securityGroupIds.length !== 1 || db.securityGroupIds[0] !== dbSg.id) {
    return { done: false, hint: `${dyn(db.identifier)} uses ${dyn(groupNames(state, db.securityGroupIds))}. Modify it so db-sg is its only VPC security group (remove default).` };
  }
  if (db.status !== "Available") {
    return { done: false, hint: `${dyn(db.identifier)} is ${dyn(db.status)}. Choose Refresh on the Databases page until it's Available.` };
  }
  return { done: true, hint: null };
}

export const labLoadBalancer = (state: ThreeTierState) =>
  state.loadBalancers.find((lb) => lb.vpcId === labVpc(state)?.id && lb.scheme === "internet-facing") ?? state.loadBalancers[state.loadBalancers.length - 1];
export const appInstances = (state: ThreeTierState) =>
  APP_INSTANCES.map((name) => state.instances.find((instance) => instance.name === name)).filter((instance): instance is Instance => Boolean(instance));

function appTierCheck(state: ThreeTierState): { done: boolean; hint: string | null } {
  const apps = appInstances(state);
  const lb = labLoadBalancer(state);
  if (apps.length === 0 && !lb) {
    return { done: false, hint: null };
  }
  const vpc = labVpc(state);
  const { app: appSg, alb: albSg } = labGroups(state);
  const db = labDatabase(state);
  const dataSubnets = state.subnetGroups.find((item) => item.name === db?.subnetGroup)?.subnetIds ?? [];
  for (const instance of apps) {
    if (instance.vpcId !== vpc?.id) {
      return { done: false, hint: `${dyn(instance.name)} is in ${dyn(findVpc(state, instance.vpcId)?.isDefault ? "the default VPC" : instance.vpcId)}. Terminate it and launch it in ${dyn(vpc?.name || "the lab VPC")}.` };
    }
    if (isPublicSubnet(state, instance.subnetId)) {
      return { done: false, hint: `${dyn(instance.name)} is in a public subnet. App servers belong in the private app subnets (private1 and private2). Terminate it and launch it again.` };
    }
    if (dataSubnets.includes(instance.subnetId)) {
      return { done: false, hint: `${dyn(instance.name)} is in a database subnet. Keep the tiers apart: launch app servers in private1 and private2.` };
    }
    if (instance.publicIp) {
      return { done: false, hint: `${dyn(instance.name)} has a public IP address. It isn't reachable through it (the subnet is private), but it shouldn't have one: terminate it and launch it with Auto-assign public IP disabled.` };
    }
    if (!appSg || !instance.securityGroupIds.includes(appSg.id)) {
      return { done: false, hint: `${dyn(instance.name)} uses ${dyn(groupNames(state, instance.securityGroupIds))}. Launch app servers with app-sg so the load balancer can reach port 8080.` };
    }
    if (!instance.appInstalled) {
      return { done: false, hint: `${dyn(instance.name)} launched before its subnet had a NAT gateway route, so the user data couldn't install the app. Terminate it and launch it again now that the route exists.` };
    }
  }
  if (apps.length < 2) {
    return { done: false, hint: `Launch ${dyn(APP_INSTANCES.filter((name) => !apps.some((item) => item.name === name)).join(" and "))} too, in the other private app subnet.` };
  }
  if (apps[0].az === apps[1].az) {
    return { done: false, hint: `app-1 and app-2 are both in ${dyn(apps[0].az)}. Put them in different Availability Zones so one AZ failing doesn't take the app down.` };
  }
  if (!lb) {
    return { done: false, hint: "Now create an internet-facing Application Load Balancer in the public subnets." };
  }
  if (lb.scheme !== "internet-facing") {
    return { done: false, hint: `${dyn(lb.name)} is internal, so visitors on the internet can't reach it. Create an internet-facing load balancer.` };
  }
  if (!albSg || !lb.securityGroupIds.includes(albSg.id)) {
    return { done: false, hint: `${dyn(lb.name)} uses ${dyn(groupNames(state, lb.securityGroupIds))}. It needs alb-sg, the group app-sg trusts.` };
  }
  const listener = lb.listeners.find((item) => item.port === 80);
  const group = listener ? findTargetGroup(state, listener.targetGroupArn) : undefined;
  if (!group) {
    return { done: false, hint: `${dyn(lb.name)} needs an HTTP:80 listener that forwards to the target group.` };
  }
  if (group.port !== APP_PORT) {
    return { done: false, hint: `${dyn(group.name)} sends traffic to port ${dyn(group.port)}. The app listens on 8080. Create a target group on HTTP 8080.` };
  }
  if (lb.state !== "Active") {
    return { done: false, hint: `${dyn(lb.name)} is Provisioning. Choose Refresh on the Load Balancers page.` };
  }
  for (const instance of apps) {
    const target = group.targets.find((item) => item.instanceId === instance.id);
    if (!target) {
      return { done: false, hint: `${dyn(instance.name)} isn't registered in ${dyn(group.name)}. Register it from the target group's Targets tab.` };
    }
    const health = targetHealth(state, group, target);
    if (health.state !== "healthy") {
      return { done: false, hint: `${dyn(instance.name)} is ${dyn(health.state)} in ${dyn(group.name)}: ${dyn(health.description)}` };
    }
  }
  return { done: true, hint: null };
}

export interface RequiredPath {
  key: string;
  label: string;
  port: number;
  reachable: boolean;
  matches: (state: ThreeTierState, path: PathAnalysis) => boolean;
}

const endpointKind = (state: ThreeTierState, id: string) => allEndpoints(state).find((item) => item.id === id)?.kind;
const isApp = (state: ThreeTierState, id: string) => appInstances(state).some((instance) => instance.id === id);
const isLabLb = (state: ThreeTierState, id: string) => labLoadBalancer(state)?.eniId === id;
const isLabDb = (state: ThreeTierState, id: string) => labDatabase(state)?.eniId === id;
const isLabIgw = (state: ThreeTierState, id: string) => endpointKind(state, id) === "igw" && state.internetGateways.some((igw) => igw.id === id && igw.vpcId === labVpc(state)?.id);

export const REQUIRED_PATHS: RequiredPath[] = [
  { key: "igw-alb", label: "Internet gateway → load balancer, port 80", port: 80, reachable: true, matches: (s, p) => isLabIgw(s, p.sourceId) && isLabLb(s, p.destinationId) },
  { key: "igw-app", label: "Internet gateway → app-1, port 8080", port: 8080, reachable: false, matches: (s, p) => isLabIgw(s, p.sourceId) && isApp(s, p.destinationId) },
  { key: "alb-app", label: "Load balancer → app-1, port 8080", port: 8080, reachable: true, matches: (s, p) => isLabLb(s, p.sourceId) && isApp(s, p.destinationId) },
  { key: "app-db", label: "app-1 → booking-db, port 3306", port: 3306, reachable: true, matches: (s, p) => isApp(s, p.sourceId) && isLabDb(s, p.destinationId) },
  { key: "igw-db", label: "Internet gateway → booking-db, port 3306", port: 3306, reachable: false, matches: (s, p) => isLabIgw(s, p.sourceId) && isLabDb(s, p.destinationId) },
];

/** For each required check: the matching path analyses, and whether one gave the expected result. */
export function pathChecks(state: ThreeTierState) {
  return REQUIRED_PATHS.map((check) => {
    const paths = state.paths.filter((path) => path.port === check.port && check.matches(state, path));
    return { check, ran: paths.length > 0, passed: paths.some((path) => path.reachable === check.reachable), paths };
  });
}

function pathsCheck(state: ThreeTierState): { done: boolean; hint: string | null } {
  const checks = pathChecks(state);
  if (state.paths.length === 0) {
    return { done: false, hint: null };
  }
  const unexpected = checks.find((item) => item.ran && !item.passed);
  if (unexpected) {
    const expected = unexpected.check.reachable ? "reachable" : "not reachable";
    return {
      done: false,
      hint: `${dyn(unexpected.check.label)} should be ${dyn(expected)}, but the analysis said otherwise. Read its explanation, fix the setting it names, then select the path and choose Analyze path.`,
    };
  }
  const remaining = checks.filter((item) => !item.ran);
  if (remaining.length > 0) {
    return { done: false, hint: `Paths still to analyze: ${dyn(remaining.map((item) => item.check.label).join("; "))}.` };
  }
  return { done: true, hint: null };
}

export function threeTierAppAwsTasks(state: ThreeTierState): LabTask[] {
  const vpc = vpcCheck(state);
  const groups = groupsCheck(state);
  const database = databaseCheck(state);
  const appTier = appTierCheck(state);
  const paths = pathsCheck(state);
  return [
    {
      id: "create-vpc",
      title: "Create the VPC and subnets",
      detail:
        "In VPC, choose Create VPC and VPC and more. Name tag booking, IPv4 CIDR 10.0.0.0/16, 2 Availability Zones, 2 public and 4 private subnets, and a NAT gateway (In 1 AZ or 1 per AZ). The private subnets private1 and private2 are for the app tier, private3 and private4 for the database.",
      done: vpc.done,
      hint: vpc.hint,
    },
    {
      id: "security-groups",
      title: "Chain the security groups",
      detail:
        "In booking-vpc, create alb-sg (HTTP 80 from Anywhere-IPv4), then app-sg (Custom TCP 8080 from the security group alb-sg), then db-sg (MYSQL/Aurora 3306 from the security group app-sg).",
      done: groups.done,
      hint: groups.hint,
    },
    {
      id: "create-database",
      title: "Create the private database",
      detail:
        "In Aurora and RDS, create a DB subnet group from private3 and private4. Then create a MySQL database booking-db with Standard create: Multi-AZ DB instance, VPC booking-vpc, that subnet group, Public access No and db-sg as the only security group. Choose Refresh until it's Available.",
      done: database.done,
      hint: database.hint,
    },
    {
      id: "launch-app-tier",
      title: "Put the app tier behind a load balancer",
      detail:
        "In EC2, launch app-1 and app-2 in private1 and private2 with no public IP and app-sg. Create target group booking-tg (Instances, HTTP 8080, health check /health) with both instances, and an internet-facing Application Load Balancer in both public subnets with alb-sg and an HTTP:80 listener to booking-tg.",
      done: appTier.done,
      hint: appTier.hint,
    },
    {
      id: "test-access",
      title: "Test the network paths",
      detail:
        "In VPC Reachability Analyzer, analyze five paths: internet gateway to the load balancer on 80 (reachable), to app-1 on 8080 (not reachable), and to booking-db on 3306 (not reachable); the load balancer to app-1 on 8080 and app-1 to booking-db on 3306 (both reachable).",
      done: paths.done,
      hint: paths.hint,
    },
  ];
}

export function threeTierAppAwsResources(state: ThreeTierState): ProjectResource[] {
  const vpc = labVpc(state);
  const layout = vpc ? layoutOf(state, vpc.id) : null;
  const nats = vpc ? state.natGateways.filter((nat) => nat.vpcId === vpc.id) : [];
  const { alb, app, db: dbSg } = labGroups(state);
  const db = labDatabase(state);
  const lb = labLoadBalancer(state);
  const group = lb ? findTargetGroup(state, lb.listeners.find((item) => item.port === 80)?.targetGroupArn ?? "") : undefined;
  const healthy = group ? group.targets.filter((target) => targetHealth(state, group, target).state === "healthy").length : 0;
  const checks = pathChecks(state);
  const azs = layout ? [...new Set([...layout.publicAzs, ...layout.privateAzs])].sort().join(" and ") : "";
  return [
    { label: "VPC", value: vpc ? `${vpc.name || vpc.id} (${vpc.cidr})` : "Not created" },
    { label: "Subnets", value: layout ? `${layout.publics.length} public, ${layout.privates.length} private across ${azs}` : "None" },
    {
      label: "NAT gateway",
      value: nats.length === 0 ? "None" : nats.length === 1 ? `${nats[0].name || nats[0].id} (one AZ)` : `${nats.length} NAT gateways (one per AZ)`,
    },
    {
      label: "Security group chain",
      value: alb && app && dbSg ? "alb-sg (HTTP 80 from the internet) → app-sg (TCP 8080 from alb-sg) → db-sg (MySQL 3306 from app-sg)" : "Incomplete",
    },
    {
      label: "Database",
      value: db
        ? `${db.identifier}: ${db.engineVersion}, ${db.deployment === "multi-az-instance" ? `Multi-AZ (${db.primaryAz} + standby in ${db.secondaryAz})` : "Single-AZ"}, ${db.publicAccess ? "publicly accessible" : "private, public access off"}`
        : "Not created",
    },
    { label: "Load balancer", value: lb ? `${lb.dnsName} → ${group?.name ?? "no target group"} (${healthy} healthy target${healthy === 1 ? "" : "s"})` : "Not created" },
    {
      label: "Path results",
      value: `${checks.filter((item) => item.passed).length} of ${checks.length} paths as expected: internet → load balancer open; internet → app and database blocked; load balancer → app and app → database open`,
    },
  ];
}
