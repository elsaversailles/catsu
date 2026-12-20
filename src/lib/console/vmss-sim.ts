import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Azure Virtual Machine Scale Sets,
 * Azure Load Balancer, autoscale, Azure Monitor alert rules and a simulated
 * zone outage that Lab 6 (Azure) uses. Every action returns a new state or an
 * error message worded like the portal's. Nothing here reads the clock:
 * callers pass `now`.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "8f3c2a71-5d4e-4b9a-a6c1-2e7f90d4b315";
export const RESOURCE_GROUP = "rg-ha-lab";
export const REGION = "eastus";
export const REGION_LABEL = "East US";
export const VNET = { name: "vnet-ha-lab", cidr: "10.0.0.0/16", subnet: "default", subnetCidr: "10.0.0.0/24" };
export const IMAGE = "Ubuntu Server 24.04 LTS - x64 Gen2";
export const MAX_INSTANCES = 10;

export type Zone = "1" | "2" | "3";
export const ZONES: Zone[] = ["1", "2", "3"];

export interface VmSize {
  name: string;
  vcpus: number;
  memoryGiB: number;
  /** Simulated pay-as-you-go price per instance hour. */
  price: number;
}

export const VM_SIZES: VmSize[] = [
  { name: "Standard_B1s", vcpus: 1, memoryGiB: 1, price: 0.0104 },
  { name: "Standard_B1ms", vcpus: 1, memoryGiB: 2, price: 0.0207 },
  { name: "Standard_B2s", vcpus: 2, memoryGiB: 4, price: 0.0416 },
  { name: "Standard_D2s_v5", vcpus: 2, memoryGiB: 8, price: 0.096 },
  { name: "Standard_D4s_v5", vcpus: 4, memoryGiB: 16, price: 0.192 },
];

export const findSize = (name: string) => VM_SIZES.find((size) => size.name === name) ?? VM_SIZES[1];
export const sizeLabel = (size: VmSize) =>
  `${size.name} - ${size.vcpus} vcpu${size.vcpus === 1 ? "" : "s"}, ${size.memoryGiB} GiB memory`;

/** Load on the web app, in "percent of one instance". Spread over healthy instances. */
export const BASE_LOAD = 90;

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export interface VmInstance {
  name: string;
  computerName: string;
  /** The zone shown in the portal. Null for a regional (no zone) scale set. */
  zone: Zone | null;
  /** The datacenter zone the instance really runs in. Regional sets land in one zone. */
  hostZone: Zone;
  privateIp: string;
  provisioning: "Succeeded" | "Deleting";
  /** Down because of the simulated zone outage. */
  impaired: boolean;
}

export type HealthProtocol = "HTTP" | "HTTPS" | "TCP";

export interface HealthMonitoring {
  enabled: boolean;
  protocol: HealthProtocol;
  port: number;
  path: string;
}

export type Operator = "GreaterThan" | "GreaterThanOrEqual" | "LessThan" | "LessThanOrEqual" | "Equals" | "NotEquals";

export const OPERATORS: Array<{ value: Operator; label: string; symbol: string }> = [
  { value: "GreaterThan", label: "Greater than", symbol: ">" },
  { value: "GreaterThanOrEqual", label: "Greater than or equal to", symbol: ">=" },
  { value: "LessThan", label: "Less than", symbol: "<" },
  { value: "LessThanOrEqual", label: "Less than or equal to", symbol: "<=" },
  { value: "Equals", label: "Equal to", symbol: "=" },
  { value: "NotEquals", label: "Not equal to", symbol: "!=" },
];

export const operatorLabel = (operator: Operator) => OPERATORS.find((item) => item.value === operator)!.label;
export const operatorSymbol = (operator: Operator) => OPERATORS.find((item) => item.value === operator)!.symbol;

export type AutoscaleMetric = "Percentage CPU" | "Available Memory Bytes" | "Network In Total" | "Network Out Total";
export const AUTOSCALE_METRICS: AutoscaleMetric[] = ["Percentage CPU", "Available Memory Bytes", "Network In Total", "Network Out Total"];

export type Statistic = "Average" | "Minimum" | "Maximum" | "Sum";
export const STATISTICS: Statistic[] = ["Average", "Minimum", "Maximum", "Sum"];

export type ScaleOperation = "IncreaseCount" | "DecreaseCount" | "IncreasePercent" | "DecreasePercent" | "IncreaseCountTo" | "DecreaseCountTo";

export const SCALE_OPERATIONS: Array<{ value: ScaleOperation; label: string }> = [
  { value: "IncreaseCount", label: "Increase count by" },
  { value: "DecreaseCount", label: "Decrease count by" },
  { value: "IncreasePercent", label: "Increase percent by" },
  { value: "DecreasePercent", label: "Decrease percent by" },
  { value: "IncreaseCountTo", label: "Increase count to" },
  { value: "DecreaseCountTo", label: "Decrease count to" },
];

export const operationLabel = (operation: ScaleOperation) => SCALE_OPERATIONS.find((item) => item.value === operation)!.label;
const increases = (operation: ScaleOperation) => operation.startsWith("Increase");

export interface AutoscaleRule {
  id: string;
  metric: AutoscaleMetric;
  statistic: Statistic;
  operator: Operator;
  threshold: number;
  /** Minutes. */
  duration: number;
  aggregation: Statistic;
  operation: ScaleOperation;
  count: number;
  /** Minutes. */
  cooldown: number;
}

export interface AutoscaleSetting {
  name: string;
  scaleMode: "metric" | "count";
  rules: AutoscaleRule[];
  minimum: number;
  maximum: number;
  default: number;
  /** Used by "Scale to a specific instance count". */
  fixedCount: number;
}

export type Orchestration = "Flexible" | "Uniform";
export type SecurityType = "Standard" | "TrustedLaunch";

export interface ScaleSet {
  name: string;
  resourceGroup: string;
  region: string;
  zones: Zone[];
  orchestration: Orchestration;
  securityType: SecurityType;
  size: string;
  image: string;
  adminUsername: string;
  authType: "ssh" | "password";
  capacity: number;
  health: HealthMonitoring;
  automaticRepairs: boolean;
  repairGracePeriod: number;
  /** Custom autoscale, or null for manual scale. */
  autoscale: AutoscaleSetting | null;
  instances: VmInstance[];
  nextIndex: number;
  createdAt: string;
}

export interface HealthProbe {
  name: string;
  protocol: HealthProtocol;
  port: number;
  path: string;
  interval: number;
}

export interface LbRule {
  name: string;
  frontend: string;
  backendPool: string;
  protocol: "TCP" | "UDP";
  frontendPort: number;
  backendPort: number;
  probe: string | null;
  idleTimeout: number;
}

export interface NatRule {
  name: string;
  frontendPortStart: number;
  backendPort: number;
  protocol: "TCP" | "UDP";
  backendPool: string;
}

export interface BackendPool {
  name: string;
  scaleSet: string | null;
}

export interface LoadBalancer {
  name: string;
  resourceGroup: string;
  region: string;
  sku: "Standard";
  type: "Public" | "Internal";
  tier: "Regional";
  frontend: { name: string; ip: string; publicIpName: string | null };
  pools: BackendPool[];
  probes: HealthProbe[];
  rules: LbRule[];
  natRules: NatRule[];
  createdAt: string;
}

export type AlertSignal =
  | "Health Probe Status"
  | "Data Path Availability"
  | "Byte Count"
  | "Packet Count"
  | "SYN Count"
  | "SNAT Connection Count";

export const ALERT_SIGNALS: Array<{ value: AlertSignal; unit: string; description: string }> = [
  { value: "Health Probe Status", unit: "%", description: "Average health probe status of the backend instances" },
  { value: "Data Path Availability", unit: "%", description: "Average load balancer data path availability per time duration" },
  { value: "Byte Count", unit: "bytes", description: "Total bytes transmitted within the time period" },
  { value: "Packet Count", unit: "count", description: "Total packets transmitted within the time period" },
  { value: "SYN Count", unit: "count", description: "Total SYN packets transmitted within the time period" },
  { value: "SNAT Connection Count", unit: "count", description: "Total number of new SNAT connections created" },
];

export type AlertAggregation = "Average" | "Minimum" | "Maximum" | "Total" | "Count";
export const ALERT_AGGREGATIONS: AlertAggregation[] = ["Average", "Minimum", "Maximum", "Total", "Count"];

export type Severity = 0 | 1 | 2 | 3 | 4;
export const SEVERITIES: Array<{ value: Severity; label: string }> = [
  { value: 0, label: "0 - Critical" },
  { value: 1, label: "1 - Error" },
  { value: 2, label: "2 - Warning" },
  { value: 3, label: "3 - Informational" },
  { value: 4, label: "4 - Verbose" },
];

export interface ActionGroup {
  name: string;
  displayName: string;
  emails: string[];
}

export interface AlertRule {
  name: string;
  description: string;
  scope: string;
  signal: AlertSignal;
  aggregation: AlertAggregation;
  operator: Operator;
  threshold: number;
  /** Minutes. */
  frequency: number;
  lookback: number;
  severity: Severity;
  actionGroup: ActionGroup | null;
  enabled: boolean;
  createdAt: string;
}

export interface Experiment {
  id: string;
  zone: Zone;
  state: "Running" | "Cancelled";
  /** Instances the outage took down. */
  affected: number;
  startedAt: string;
  endedAt: string | null;
}

export type SiteResponse =
  | { ok: true; instance: string; computerName: string; zone: Zone | null }
  | { ok: false; code: string; reason: string };

export interface SiteCheck {
  loadBalancer: string;
  experimentId: string | null;
  ok: boolean;
}

export interface VmssState {
  scaleSets: ScaleSet[];
  loadBalancers: LoadBalancer[];
  alertRules: AlertRule[];
  experiments: Experiment[];
  siteChecks: SiteCheck[];
  /** Counter for deterministic names and addresses. */
  seq: number;
}

export type VmssResult = { ok: true; state: VmssState } | { ok: false; error: string };

export function createInitialVmssState(): VmssState {
  return { scaleSets: [], loadBalancers: [], alertRules: [], experiments: [], siteChecks: [], seq: 0 };
}

const ok = (state: VmssState): VmssResult => ({ ok: true, state });
const fail = (error: string): VmssResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* IDs and lookups                                                        */
/* ---------------------------------------------------------------------- */

const hex = (value: number, length: number) => (value >>> 0).toString(16).padStart(length, "0").slice(-length);

function nameHash(name: string): number {
  let hash = 7;
  for (const char of name) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return hash >>> 0;
}

export function frontendIp(name: string, type: LoadBalancer["type"]): string {
  const hash = nameHash(name);
  return type === "Public"
    ? `20.${(hash % 200) + 20}.${(hash >>> 8) % 250}.${((hash >>> 16) % 250) + 1}`
    : `10.0.0.${200 + (hash % 50)}`;
}

export const resourceId = (type: string, name: string) =>
  `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/${type}/${name}`;

export const findScaleSet = (state: VmssState, name: string) => state.scaleSets.find((set) => set.name === name);
export const findLoadBalancer = (state: VmssState, name: string) => state.loadBalancers.find((lb) => lb.name === name);
export const findAlertRule = (state: VmssState, name: string) => state.alertRules.find((rule) => rule.name === name);

export const runningExperiment = (state: VmssState) => state.experiments.find((experiment) => experiment.state === "Running");
export const downZone = (state: VmssState): Zone | null => runningExperiment(state)?.zone ?? null;

/** Instances that count toward capacity (not being deleted). */
export const activeInstances = (set: ScaleSet) => set.instances.filter((instance) => instance.provisioning === "Succeeded");

/** The load balancer and pool a scale set is in, if any. */
export function poolOf(state: VmssState, setName: string): { lb: LoadBalancer; pool: BackendPool } | null {
  for (const lb of state.loadBalancers) {
    const pool = lb.pools.find((item) => item.scaleSet === setName);
    if (pool) {
      return { lb, pool };
    }
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Validation                                                             */
/* ---------------------------------------------------------------------- */

const RESOURCE_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,62}[A-Za-z0-9_])?$/;

export function validateScaleSetName(state: VmssState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (value.length > 64) {
    return "The value must be between 1 and 64 characters long.";
  }
  if (!RESOURCE_NAME.test(value)) {
    return "The name can contain only letters, numbers, periods, underscores and hyphens. It must start with a letter or number and can't end with a period or hyphen.";
  }
  if (findScaleSet(state, value)) {
    return `A virtual machine scale set named '${value}' already exists in resource group '${RESOURCE_GROUP}'.`;
  }
  return null;
}

const RESERVED_USERNAMES = ["admin", "administrator", "root", "user", "guest", "test", "azure", "sys", "support"];

export function validateAdminUsername(username: string): string | null {
  const value = username.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (!/^[a-z_][a-z0-9_.-]{0,63}$/.test(value)) {
    return "Username must only contain lowercase letters, numbers, hyphens, and underscores, and must start with a letter or underscore. It can be up to 64 characters.";
  }
  if (RESERVED_USERNAMES.includes(value)) {
    return "The specified username is reserved. Please choose a different value.";
  }
  return null;
}

export function validatePassword(password: string, confirm: string): string | null {
  if (password.length < 12 || password.length > 72) {
    return "The value must be between 12 and 72 characters long.";
  }
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  if (classes < 3) {
    return "Password must have 3 of the following: 1 lower case character, 1 upper case character, 1 number, and 1 special character.";
  }
  if (password !== confirm) {
    return "Password and confirm password must match.";
  }
  return null;
}

export function validateInstanceCount(value: number, min = 0): string | null {
  if (!Number.isInteger(value) || value < min) {
    return `The value must be a whole number of ${min} or more.`;
  }
  if (value > MAX_INSTANCES) {
    return `This sandbox subscription allows up to ${MAX_INSTANCES} instances in a scale set.`;
  }
  return null;
}

export function validatePort(value: number): string | null {
  return Number.isInteger(value) && value >= 1 && value <= 65535 ? null : "The value must be between 1 and 65535.";
}

export function validateHealth(health: HealthMonitoring, automaticRepairs: boolean, gracePeriod: number): string | null {
  if (health.enabled) {
    const port = validatePort(health.port);
    if (port) {
      return `Port number: ${port}`;
    }
    if (health.protocol !== "TCP" && !health.path.trim().startsWith("/")) {
      return "The path must begin with a '/'.";
    }
  }
  if (automaticRepairs && !health.enabled) {
    return "Automatic repairs requires application health monitoring. Enable application health monitoring, or turn off automatic repairs.";
  }
  if (automaticRepairs && (!Number.isInteger(gracePeriod) || gracePeriod < 10 || gracePeriod > 90)) {
    return "The grace period must be between 10 and 90 minutes.";
  }
  return null;
}

const LB_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,78}[A-Za-z0-9_])?$/;

export function validateLoadBalancerName(state: VmssState, name: string, pending: string[] = []): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (!LB_NAME.test(value)) {
    return "The name must begin with a letter or number, end with a letter, number or underscore, and may contain only letters, numbers, underscores, periods, or hyphens. It can be up to 80 characters.";
  }
  if (findLoadBalancer(state, value) || pending.includes(value)) {
    return `A load balancer named '${value}' already exists in resource group '${RESOURCE_GROUP}'.`;
  }
  return null;
}

const CHILD_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,78}[A-Za-z0-9_])?$/;

function validateChildName(name: string, existing: string[], kind: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (!CHILD_NAME.test(value)) {
    return "The name must begin with a letter or number, end with a letter, number or underscore, and may contain only letters, numbers, underscores, periods, or hyphens.";
  }
  if (existing.includes(value)) {
    return `A ${kind} with this name already exists.`;
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Instances                                                              */
/* ---------------------------------------------------------------------- */

interface Work {
  state: VmssState;
  set: ScaleSet;
}

function nextSeq(work: Work): number {
  work.state = { ...work.state, seq: work.state.seq + 1 };
  return work.state.seq;
}

const computerPrefix = (name: string) => (name.replace(/[^A-Za-z0-9]/g, "").slice(0, 9) || "vm").toLowerCase();

function usableZones(set: ScaleSet, down: Zone | null): Zone[] {
  if (set.zones.length === 0) {
    // A regional set can be placed anywhere Azure chooses.
    return ZONES.filter((zone) => zone !== down);
  }
  return set.zones.filter((zone) => zone !== down);
}

function launchOne(work: Work, down: Zone | null): boolean {
  const zones = usableZones(work.set, down);
  if (zones.length === 0) {
    return false;
  }
  let hostZone: Zone;
  if (work.set.zones.length === 0) {
    // Without zones, the sim keeps every instance in one datacenter (zone 1) while it can.
    hostZone = zones[0];
  } else {
    const counts = new Map<Zone, number>(zones.map((zone) => [zone, 0]));
    for (const instance of activeInstances(work.set)) {
      if (counts.has(instance.hostZone)) {
        counts.set(instance.hostZone, (counts.get(instance.hostZone) ?? 0) + 1);
      }
    }
    hostZone = zones.reduce((best, zone) => ((counts.get(zone) ?? 0) < (counts.get(best) ?? 0) ? zone : best));
  }
  const seq = nextSeq(work);
  const index = work.set.nextIndex;
  const prefix = computerPrefix(work.set.name);
  const flexible = work.set.orchestration === "Flexible";
  const instance: VmInstance = {
    name: flexible ? `${work.set.name}_${hex(Math.imul(seq + 3, 2654435761), 8)}` : `${work.set.name}_${index}`,
    computerName: flexible ? `${prefix}${hex(Math.imul(seq + 5, 40503), 6).toUpperCase()}` : `${prefix}${index.toString(36).padStart(6, "0")}`,
    zone: work.set.zones.length === 0 ? null : hostZone,
    hostZone,
    privateIp: `10.0.0.${4 + (seq % 190)}`,
    provisioning: "Succeeded",
    impaired: false,
  };
  work.set = { ...work.set, instances: [...work.set.instances, instance], nextIndex: index + 1 };
  return true;
}

function removeOne(work: Work) {
  const active = activeInstances(work.set);
  if (active.length === 0) {
    return;
  }
  const counts = new Map<Zone, number>();
  for (const instance of active) {
    counts.set(instance.hostZone, (counts.get(instance.hostZone) ?? 0) + 1);
  }
  const impaired = [...active].reverse().find((instance) => instance.impaired);
  const busiest = Math.max(...counts.values());
  const victim = impaired ?? [...active].reverse().find((instance) => counts.get(instance.hostZone) === busiest)!;
  work.set = { ...work.set, instances: work.set.instances.filter((instance) => instance.name !== victim.name) };
}

/** Adds or removes instances until the set matches its capacity. */
function reconcile(work: Work) {
  const down = downZone(work.state);
  let running = activeInstances(work.set).length;
  while (running < work.set.capacity) {
    if (!launchOne(work, down)) {
      break;
    }
    running += 1;
  }
  while (running > work.set.capacity) {
    removeOne(work);
    running -= 1;
  }
}

function saveSet(state: VmssState, set: ScaleSet): VmssState {
  return { ...state, scaleSets: state.scaleSets.map((item) => (item.name === set.name ? set : item)) };
}

function withSet(state: VmssState, name: string, change: (work: Work) => string | null): VmssResult {
  const set = findScaleSet(state, name);
  if (!set) {
    return fail(`The resource '${name}' could not be found.`);
  }
  const work: Work = { state, set };
  const error = change(work);
  if (error) {
    return fail(error);
  }
  return ok(saveSet(work.state, work.set));
}

/** Whether the web app on an instance answers a probe or health check. */
export function answersProbe(instance: VmInstance, check: { protocol: HealthProtocol; port: number; path: string }): boolean {
  if (instance.impaired || instance.provisioning !== "Succeeded") {
    return false;
  }
  if (check.port !== 80) {
    return false;
  }
  if (check.protocol === "TCP") {
    return true;
  }
  // The web server serves plain HTTP at /.
  return check.protocol === "HTTP" && check.path.trim() === "/";
}

export type InstanceStatus = "Running" | "Unknown" | "Deleting";

export function instanceStatus(instance: VmInstance): InstanceStatus {
  if (instance.provisioning === "Deleting") {
    return "Deleting";
  }
  return instance.impaired ? "Unknown" : "Running";
}

/** The application health extension's view of an instance, or null when monitoring is off. */
export function instanceHealth(set: ScaleSet, instance: VmInstance): "Healthy" | "Unhealthy" | null {
  if (!set.health.enabled) {
    return null;
  }
  return answersProbe(instance, set.health) ? "Healthy" : "Unhealthy";
}

/* ---------------------------------------------------------------------- */
/* Creating scale sets                                                    */
/* ---------------------------------------------------------------------- */

export interface NewLbInput {
  name: string;
  type: "Public" | "Internal";
  protocol: "TCP" | "UDP";
  frontendPort: number;
  backendPort: number;
  natFrontendPortStart: number;
  natBackendPort: number;
}

export function defaultNewLbInput(setName: string): NewLbInput {
  return {
    name: setName.trim() ? `${setName.trim()}-lb` : "",
    type: "Public",
    protocol: "TCP",
    frontendPort: 80,
    backendPort: 80,
    natFrontendPortStart: 50000,
    natBackendPort: 22,
  };
}

export function validateNewLb(state: VmssState, input: NewLbInput): string | null {
  const name = validateLoadBalancerName(state, input.name);
  if (name) {
    return `Load balancer name: ${name}`;
  }
  for (const [label, value] of [
    ["Frontend port", input.frontendPort],
    ["Backend port", input.backendPort],
    ["Frontend port range start", input.natFrontendPortStart],
    ["Backend port", input.natBackendPort],
  ] as const) {
    const error = validatePort(value);
    if (error) {
      return `${label}: ${error}`;
    }
  }
  if (input.natFrontendPortStart === input.frontendPort) {
    return "The inbound NAT rule frontend port range can't include the load balancing rule's frontend port.";
  }
  return null;
}

export type ScalingMode = "manual" | "autoscale" | "none";

export interface CreateScaleSetInput {
  name: string;
  zones: Zone[];
  orchestration: Orchestration;
  securityType: SecurityType;
  scalingMode: ScalingMode;
  instanceCount: number;
  autoscaleMin: number;
  autoscaleMax: number;
  size: string;
  authType: "ssh" | "password";
  adminUsername: string;
  keyPairName: string;
  password: string;
  confirmPassword: string;
  lbMode: "none" | "azure";
  /** An existing load balancer's name, or the new one's. */
  lbName: string;
  backendPool: string;
  newLb: NewLbInput | null;
  health: HealthMonitoring;
  automaticRepairs: boolean;
  repairGracePeriod: number;
}

export function defaultCreateScaleSetInput(): CreateScaleSetInput {
  return {
    name: "",
    zones: [],
    orchestration: "Flexible",
    securityType: "TrustedLaunch",
    scalingMode: "manual",
    instanceCount: 2,
    autoscaleMin: 1,
    autoscaleMax: 10,
    size: "Standard_B1ms",
    authType: "ssh",
    adminUsername: "azureuser",
    keyPairName: "",
    password: "",
    confirmPassword: "",
    lbMode: "none",
    lbName: "",
    backendPool: "",
    newLb: null,
    health: { enabled: false, protocol: "HTTP", port: 80, path: "/" },
    automaticRepairs: false,
    repairGracePeriod: 30,
  };
}

export type CreateTab = "basics" | "networking" | "health";

export interface CreateScaleSetErrors {
  name: string | null;
  adminUsername: string | null;
  password: string | null;
  keyPairName: string | null;
  instanceCount: string | null;
  loadBalancer: string | null;
  health: string | null;
}

export function validateCreateScaleSet(state: VmssState, input: CreateScaleSetInput): CreateScaleSetErrors {
  let instanceCount: string | null = null;
  if (input.scalingMode === "manual") {
    instanceCount = validateInstanceCount(input.instanceCount);
  } else if (input.scalingMode === "autoscale") {
    instanceCount =
      validateInstanceCount(input.autoscaleMin) ??
      validateInstanceCount(input.autoscaleMax, 1) ??
      validateInstanceCount(input.instanceCount) ??
      (input.autoscaleMin > input.autoscaleMax
        ? "The minimum instance count must be less than or equal to the maximum instance count."
        : input.instanceCount < input.autoscaleMin || input.instanceCount > input.autoscaleMax
          ? "The default instance count must be between the minimum and maximum instance counts."
          : null);
  }
  let loadBalancer: string | null = null;
  if (input.lbMode === "azure") {
    if (input.newLb && input.newLb.name === input.lbName) {
      loadBalancer = validateNewLb(state, input.newLb);
    } else {
      const lb = findLoadBalancer(state, input.lbName);
      if (!lb) {
        loadBalancer = "Select a load balancer, or create a new one.";
      } else {
        const pool = lb.pools.find((item) => item.name === input.backendPool);
        if (!pool) {
          loadBalancer = "Select a backend pool.";
        } else if (pool.scaleSet) {
          loadBalancer = `The backend pool '${pool.name}' is already used by the scale set '${pool.scaleSet}'. Select another backend pool.`;
        }
      }
    }
  }
  return {
    name: validateScaleSetName(state, input.name),
    adminUsername: validateAdminUsername(input.adminUsername),
    password: input.authType === "password" ? validatePassword(input.password, input.confirmPassword) : null,
    keyPairName:
      input.authType === "ssh"
        ? input.keyPairName.trim()
          ? /^[A-Za-z0-9._-]{1,256}$/.test(input.keyPairName.trim())
            ? null
            : "The key pair name can contain only letters, numbers, periods, underscores and hyphens."
          : "The value must not be empty."
        : null,
    instanceCount,
    loadBalancer,
    health: validateHealth(input.health, input.automaticRepairs, input.repairGracePeriod),
  };
}

export const ERROR_TAB: Record<keyof CreateScaleSetErrors, CreateTab> = {
  name: "basics",
  adminUsername: "basics",
  password: "basics",
  keyPairName: "basics",
  instanceCount: "basics",
  loadBalancer: "networking",
  health: "health",
};

export function firstError(errors: CreateScaleSetErrors): string | null {
  return Object.values(errors).find((error) => error) ?? null;
}

export const defaultAutoscaleRules = (): AutoscaleRule[] => [
  {
    id: "rule-out",
    metric: "Percentage CPU",
    statistic: "Average",
    operator: "GreaterThan",
    threshold: 70,
    duration: 10,
    aggregation: "Average",
    operation: "IncreaseCount",
    count: 1,
    cooldown: 5,
  },
  {
    id: "rule-in",
    metric: "Percentage CPU",
    statistic: "Average",
    operator: "LessThan",
    threshold: 30,
    duration: 10,
    aggregation: "Average",
    operation: "DecreaseCount",
    count: 1,
    cooldown: 5,
  },
];

function buildNewLb(input: NewLbInput, setName: string, now: string): LoadBalancer {
  const name = input.name.trim();
  return {
    name,
    resourceGroup: RESOURCE_GROUP,
    region: REGION,
    sku: "Standard",
    type: input.type,
    tier: "Regional",
    frontend: {
      name: "LoadBalancerFrontEnd",
      ip: frontendIp(name, input.type),
      publicIpName: input.type === "Public" ? `${name}-publicip` : null,
    },
    pools: [{ name: "bepool", scaleSet: setName }],
    // The portal's quick-create adds a TCP probe on the backend port.
    probes: [{ name: `${name}-probe`, protocol: "TCP", port: input.backendPort, path: "", interval: 5 }],
    rules: [
      {
        name: `${name}-rule`,
        frontend: "LoadBalancerFrontEnd",
        backendPool: "bepool",
        protocol: input.protocol,
        frontendPort: input.frontendPort,
        backendPort: input.backendPort,
        probe: `${name}-probe`,
        idleTimeout: 4,
      },
    ],
    natRules: [
      {
        name: "natrule",
        frontendPortStart: input.natFrontendPortStart,
        backendPort: input.natBackendPort,
        protocol: "TCP",
        backendPool: "bepool",
      },
    ],
    createdAt: now,
  };
}

export function createScaleSet(state: VmssState, input: CreateScaleSetInput, now: string): VmssResult {
  const error = firstError(validateCreateScaleSet(state, input));
  if (error) {
    return fail(error);
  }
  const name = input.name.trim();
  let next = state;
  if (input.lbMode === "azure") {
    if (input.newLb && input.newLb.name === input.lbName) {
      next = { ...next, loadBalancers: [...next.loadBalancers, buildNewLb(input.newLb, name, now)] };
    } else {
      next = {
        ...next,
        loadBalancers: next.loadBalancers.map((lb) =>
          lb.name === input.lbName
            ? { ...lb, pools: lb.pools.map((pool) => (pool.name === input.backendPool ? { ...pool, scaleSet: name } : pool)) }
            : lb,
        ),
      };
    }
  }
  const autoscale: AutoscaleSetting | null =
    input.scalingMode === "autoscale"
      ? {
          name: `${name}-autoscale`,
          scaleMode: "metric",
          rules: defaultAutoscaleRules(),
          minimum: input.autoscaleMin,
          maximum: input.autoscaleMax,
          default: input.instanceCount,
          fixedCount: input.instanceCount,
        }
      : null;
  const set: ScaleSet = {
    name,
    resourceGroup: RESOURCE_GROUP,
    region: REGION,
    zones: ZONES.filter((zone) => input.zones.includes(zone)),
    orchestration: input.orchestration,
    securityType: input.securityType,
    size: input.size,
    image: IMAGE,
    adminUsername: input.adminUsername.trim(),
    authType: input.authType,
    capacity: input.scalingMode === "none" ? 0 : input.instanceCount,
    health: { ...input.health, path: input.health.path.trim() },
    automaticRepairs: input.automaticRepairs,
    repairGracePeriod: input.repairGracePeriod,
    autoscale,
    instances: [],
    nextIndex: 0,
    createdAt: now,
  };
  const work: Work = { state: { ...next, scaleSets: [...next.scaleSets, set] }, set };
  reconcile(work);
  return ok(saveSet(work.state, work.set));
}

export function deleteScaleSet(state: VmssState, name: string): VmssResult {
  if (!findScaleSet(state, name)) {
    return fail(`The resource '${name}' could not be found.`);
  }
  return ok({
    ...state,
    scaleSets: state.scaleSets.filter((set) => set.name !== name),
    loadBalancers: state.loadBalancers.map((lb) => ({
      ...lb,
      pools: lb.pools.map((pool) => (pool.scaleSet === name ? { ...pool, scaleSet: null } : pool)),
    })),
  });
}

/* ---------------------------------------------------------------------- */
/* Scaling                                                                */
/* ---------------------------------------------------------------------- */

/** Manual scale: sets the instance count and turns custom autoscale off. */
export function setManualScale(state: VmssState, name: string, count: number): VmssResult {
  return withSet(state, name, (work) => {
    const error = validateInstanceCount(count);
    if (error) {
      return error;
    }
    work.set = { ...work.set, capacity: count, autoscale: null };
    reconcile(work);
    return null;
  });
}

export interface AutoscaleRuleInput {
  metric: AutoscaleMetric;
  statistic: Statistic;
  operator: Operator;
  threshold: string;
  duration: number;
  aggregation: Statistic;
  operation: ScaleOperation;
  count: number;
  cooldown: number;
}

export function defaultRuleInput(): AutoscaleRuleInput {
  return {
    metric: "Percentage CPU",
    statistic: "Average",
    operator: "GreaterThan",
    threshold: "70",
    duration: 10,
    aggregation: "Average",
    operation: "IncreaseCount",
    count: 1,
    cooldown: 5,
  };
}

export function validateRule(input: AutoscaleRuleInput): string | null {
  const threshold = Number(input.threshold);
  if (input.threshold.trim() === "" || !Number.isFinite(threshold)) {
    return "Metric threshold to trigger scale action: the value must be a number.";
  }
  if (input.metric === "Percentage CPU" && (threshold < 0 || threshold > 100)) {
    return "Metric threshold to trigger scale action: Percentage CPU must be between 0 and 100.";
  }
  if (!Number.isInteger(input.duration) || input.duration < 1 || input.duration > 720) {
    return "Duration (minutes): the value must be between 1 and 720.";
  }
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > MAX_INSTANCES) {
    return `Instance count: the value must be between 1 and ${MAX_INSTANCES}.`;
  }
  if (!Number.isInteger(input.cooldown) || input.cooldown < 1 || input.cooldown > 10080) {
    return "Cool down (minutes): the value must be between 1 and 10080.";
  }
  return null;
}

export function buildRule(input: AutoscaleRuleInput, id: string): AutoscaleRule {
  return { ...input, id, threshold: Number(input.threshold) };
}

export function validateAutoscale(setting: AutoscaleSetting): string | null {
  if (!setting.name.trim()) {
    return "The autoscale setting name is required.";
  }
  if (!/^[^<>*%&:\\?/+]{1,260}$/.test(setting.name.trim())) {
    return "The autoscale setting name can't contain <, >, *, %, &, :, \\, ?, /, or +.";
  }
  if (setting.scaleMode === "count") {
    return validateInstanceCount(setting.fixedCount);
  }
  for (const [label, value] of [
    ["Minimum", setting.minimum],
    ["Maximum", setting.maximum],
    ["Default", setting.default],
  ] as const) {
    const error = validateInstanceCount(value);
    if (error) {
      return `${label}: ${error}`;
    }
  }
  if (setting.minimum > setting.maximum) {
    return "The minimum instance count must be less than or equal to the maximum instance count.";
  }
  if (setting.default < setting.minimum || setting.default > setting.maximum) {
    return "The default instance count must be between the minimum and maximum instance counts.";
  }
  if (!setting.rules.some((rule) => increases(rule.operation))) {
    return "The scale condition needs at least one scale out rule. Add a rule that increases the instance count.";
  }
  return null;
}

/** Saves custom autoscale. The instance count moves inside the new limits. */
export function saveAutoscale(state: VmssState, name: string, setting: AutoscaleSetting): VmssResult {
  return withSet(state, name, (work) => {
    const error = validateAutoscale(setting);
    if (error) {
      return error;
    }
    const clean = { ...setting, name: setting.name.trim() };
    const capacity =
      clean.scaleMode === "count" ? clean.fixedCount : Math.min(clean.maximum, Math.max(clean.minimum, work.set.capacity));
    work.set = { ...work.set, autoscale: clean, capacity };
    reconcile(work);
    return null;
  });
}

export function setHealthAndRepair(
  state: VmssState,
  name: string,
  input: { health: HealthMonitoring; automaticRepairs: boolean; repairGracePeriod: number },
): VmssResult {
  return withSet(state, name, (work) => {
    const error = validateHealth(input.health, input.automaticRepairs, input.repairGracePeriod);
    if (error) {
      return error;
    }
    work.set = { ...work.set, health: { ...input.health, path: input.health.path.trim() }, automaticRepairs: input.automaticRepairs, repairGracePeriod: input.repairGracePeriod };
    return null;
  });
}

/** Simulated average CPU across the instances that still work. Null when none do. */
export function averageCpu(set: ScaleSet): number | null {
  const working = activeInstances(set).filter((instance) => !instance.impaired).length;
  if (working === 0) {
    return null;
  }
  return Math.min(100, Math.round(BASE_LOAD / working));
}

/** Twelve deterministic CPU datapoints ending at the current value. */
export function cpuSeries(set: ScaleSet): number[] {
  const current = averageCpu(set) ?? 0;
  const seed = nameHash(set.name);
  return Array.from({ length: 12 }, (_, index) => {
    if (index === 11) {
      return current;
    }
    const wobble = ((seed >>> (index % 16)) & 7) - 3;
    return Math.max(0, Math.min(100, current + wobble));
  });
}

function compare(value: number, operator: Operator, threshold: number): boolean {
  switch (operator) {
    case "GreaterThan":
      return value > threshold;
    case "GreaterThanOrEqual":
      return value >= threshold;
    case "LessThan":
      return value < threshold;
    case "LessThanOrEqual":
      return value <= threshold;
    case "Equals":
      return value === threshold;
    case "NotEquals":
      return value !== threshold;
  }
}

/** One autoscale evaluation: a CPU scale out rule that matches adds instances. */
function evaluateAutoscale(work: Work) {
  const setting = work.set.autoscale;
  if (!setting || setting.scaleMode !== "metric") {
    return;
  }
  const cpu = averageCpu(work.set);
  if (cpu === null) {
    return;
  }
  const rule = setting.rules.find(
    (item) => item.metric === "Percentage CPU" && increases(item.operation) && compare(cpu, item.operator, item.threshold),
  );
  if (!rule) {
    return;
  }
  const current = work.set.capacity;
  let target = current;
  if (rule.operation === "IncreaseCount") {
    target = current + rule.count;
  } else if (rule.operation === "IncreasePercent") {
    target = current + Math.max(1, Math.ceil((current * rule.count) / 100));
  } else {
    target = Math.max(current, rule.count);
  }
  work.set = { ...work.set, capacity: Math.min(setting.maximum, target) };
  reconcile(work);
}

/* ---------------------------------------------------------------------- */
/* Load balancers                                                         */
/* ---------------------------------------------------------------------- */

export interface CreateLbInput {
  name: string;
  type: "Public" | "Internal";
  frontendName: string;
  publicIpName: string;
  poolName: string;
  scaleSet: string;
  addRule: boolean;
  ruleName: string;
  frontendPort: number;
  backendPort: number;
  probeName: string;
  probeProtocol: HealthProtocol;
  probePort: number;
  probePath: string;
  probeInterval: number;
}

export function defaultCreateLbInput(): CreateLbInput {
  return {
    name: "",
    type: "Public",
    frontendName: "LoadBalancerFrontEnd",
    publicIpName: "",
    poolName: "bepool",
    scaleSet: "",
    addRule: true,
    ruleName: "http-rule",
    frontendPort: 80,
    backendPort: 80,
    probeName: "http-probe",
    probeProtocol: "HTTP",
    probePort: 80,
    probePath: "/",
    probeInterval: 5,
  };
}

export type LbTab = "basics" | "frontend" | "backend" | "inbound";

export function validateCreateLb(state: VmssState, input: CreateLbInput): Record<LbTab, string | null> {
  let frontend = validateChildName(input.frontendName, [], "frontend IP configuration");
  if (!frontend && input.type === "Public" && !input.publicIpName.trim()) {
    frontend = "Public IP address: the value must not be empty.";
  }
  let backend = validateChildName(input.poolName, [], "backend pool");
  if (!backend && input.scaleSet) {
    const set = findScaleSet(state, input.scaleSet);
    const used = poolOf(state, input.scaleSet);
    if (!set) {
      backend = `The resource '${input.scaleSet}' could not be found.`;
    } else if (used) {
      backend = `The scale set '${input.scaleSet}' is already in the backend pool '${used.pool.name}' of '${used.lb.name}'.`;
    }
  }
  let inbound: string | null = null;
  if (input.addRule) {
    inbound =
      validateChildName(input.ruleName, [], "load balancing rule") ??
      validatePort(input.frontendPort) ??
      validatePort(input.backendPort) ??
      validateProbeInput({ name: input.probeName, protocol: input.probeProtocol, port: input.probePort, path: input.probePath, interval: input.probeInterval }, []);
  }
  return { basics: validateLoadBalancerName(state, input.name), frontend, backend, inbound };
}

export function createLoadBalancer(state: VmssState, input: CreateLbInput, now: string): VmssResult {
  const errors = validateCreateLb(state, input);
  const error = errors.basics ?? errors.frontend ?? errors.backend ?? errors.inbound;
  if (error) {
    return fail(error);
  }
  const name = input.name.trim();
  const pool = input.poolName.trim();
  const probe: HealthProbe = {
    name: input.probeName.trim(),
    protocol: input.probeProtocol,
    port: input.probePort,
    path: input.probeProtocol === "TCP" ? "" : input.probePath.trim(),
    interval: input.probeInterval,
  };
  const lb: LoadBalancer = {
    name,
    resourceGroup: RESOURCE_GROUP,
    region: REGION,
    sku: "Standard",
    type: input.type,
    tier: "Regional",
    frontend: {
      name: input.frontendName.trim(),
      ip: frontendIp(name, input.type),
      publicIpName: input.type === "Public" ? input.publicIpName.trim() : null,
    },
    pools: [{ name: pool, scaleSet: input.scaleSet || null }],
    probes: input.addRule ? [probe] : [],
    rules: input.addRule
      ? [
          {
            name: input.ruleName.trim(),
            frontend: input.frontendName.trim(),
            backendPool: pool,
            protocol: "TCP",
            frontendPort: input.frontendPort,
            backendPort: input.backendPort,
            probe: probe.name,
            idleTimeout: 4,
          },
        ]
      : [],
    natRules: [],
    createdAt: now,
  };
  return ok({ ...state, loadBalancers: [...state.loadBalancers, lb] });
}

export function deleteLoadBalancer(state: VmssState, name: string): VmssResult {
  if (!findLoadBalancer(state, name)) {
    return fail(`The resource '${name}' could not be found.`);
  }
  return ok({
    ...state,
    loadBalancers: state.loadBalancers.filter((lb) => lb.name !== name),
    alertRules: state.alertRules.filter((rule) => rule.scope !== name),
  });
}

function withLb(state: VmssState, name: string, change: (lb: LoadBalancer) => LoadBalancer | string): VmssResult {
  const lb = findLoadBalancer(state, name);
  if (!lb) {
    return fail(`The resource '${name}' could not be found.`);
  }
  const result = change(lb);
  if (typeof result === "string") {
    return fail(result);
  }
  return ok({ ...state, loadBalancers: state.loadBalancers.map((item) => (item.name === name ? result : item)) });
}

/** Adds a backend pool, or updates which scale set an existing pool holds. */
export function saveBackendPool(state: VmssState, lbName: string, input: { name: string; scaleSet: string }, existing: boolean): VmssResult {
  return withLb(state, lbName, (lb) => {
    const name = input.name.trim();
    if (!existing) {
      const error = validateChildName(name, lb.pools.map((pool) => pool.name), "backend pool");
      if (error) {
        return error;
      }
    } else if (!lb.pools.some((pool) => pool.name === name)) {
      return `The backend pool '${name}' could not be found.`;
    }
    if (input.scaleSet) {
      if (!findScaleSet(state, input.scaleSet)) {
        return `The resource '${input.scaleSet}' could not be found.`;
      }
      const used = poolOf(state, input.scaleSet);
      if (used && !(used.lb.name === lbName && used.pool.name === name)) {
        return `The scale set '${input.scaleSet}' is already in the backend pool '${used.pool.name}' of '${used.lb.name}'. Remove it from that pool first.`;
      }
    }
    const pool: BackendPool = { name, scaleSet: input.scaleSet || null };
    return {
      ...lb,
      pools: existing ? lb.pools.map((item) => (item.name === name ? pool : item)) : [...lb.pools, pool],
    };
  });
}

export interface ProbeInput {
  name: string;
  protocol: HealthProtocol;
  port: number;
  path: string;
  interval: number;
}

export function validateProbeInput(input: ProbeInput, existing: string[]): string | null {
  const name = validateChildName(input.name, existing, "health probe");
  if (name) {
    return `Name: ${name}`;
  }
  const port = validatePort(input.port);
  if (port) {
    return `Port: ${port}`;
  }
  if (input.protocol !== "TCP" && !input.path.trim().startsWith("/")) {
    return "Path: the path must begin with a '/'.";
  }
  if (!Number.isInteger(input.interval) || input.interval < 5 || input.interval > 2147483646) {
    return "Interval (seconds): the value must be 5 or more.";
  }
  return null;
}

export function addHealthProbe(state: VmssState, lbName: string, input: ProbeInput): VmssResult {
  return withLb(state, lbName, (lb) => {
    const error = validateProbeInput(input, lb.probes.map((probe) => probe.name));
    if (error) {
      return error;
    }
    const probe: HealthProbe = {
      name: input.name.trim(),
      protocol: input.protocol,
      port: input.port,
      path: input.protocol === "TCP" ? "" : input.path.trim(),
      interval: input.interval,
    };
    return { ...lb, probes: [...lb.probes, probe] };
  });
}

export function deleteHealthProbe(state: VmssState, lbName: string, probeName: string): VmssResult {
  return withLb(state, lbName, (lb) => {
    const user = lb.rules.find((rule) => rule.probe === probeName);
    if (user) {
      return `The health probe '${probeName}' is in use by load balancing rule '${user.name}' and can't be deleted.`;
    }
    return { ...lb, probes: lb.probes.filter((probe) => probe.name !== probeName) };
  });
}

export interface RuleInput {
  name: string;
  backendPool: string;
  protocol: "TCP" | "UDP";
  frontendPort: number;
  backendPort: number;
  probe: string;
  idleTimeout: number;
}

/** Adds a load balancing rule, or saves changes to the rule named `existing`. */
export function saveLbRule(state: VmssState, lbName: string, input: RuleInput, existing: string | null): VmssResult {
  return withLb(state, lbName, (lb) => {
    const others = lb.rules.filter((rule) => rule.name !== existing);
    const name = existing ?? input.name.trim();
    if (!existing) {
      const error = validateChildName(name, lb.rules.map((rule) => rule.name), "load balancing rule");
      if (error) {
        return `Name: ${error}`;
      }
    }
    if (!lb.pools.some((pool) => pool.name === input.backendPool)) {
      return "Backend pool: select a backend pool.";
    }
    const port = validatePort(input.frontendPort) ?? validatePort(input.backendPort);
    if (port) {
      return `Port: ${port}`;
    }
    if (!lb.probes.some((probe) => probe.name === input.probe)) {
      return "Health probe: select a health probe, or create a new one.";
    }
    if (!Number.isInteger(input.idleTimeout) || input.idleTimeout < 4 || input.idleTimeout > 100) {
      return "Idle timeout (minutes): the value must be between 4 and 100.";
    }
    const clash = others.find((rule) => rule.frontendPort === input.frontendPort && rule.protocol === input.protocol);
    if (clash) {
      return `Load balancing rule '${clash.name}' already uses frontend port ${input.frontendPort} with protocol ${input.protocol} on this frontend IP address.`;
    }
    const rule: LbRule = {
      name,
      frontend: lb.frontend.name,
      backendPool: input.backendPool,
      protocol: input.protocol,
      frontendPort: input.frontendPort,
      backendPort: input.backendPort,
      probe: input.probe,
      idleTimeout: input.idleTimeout,
    };
    return { ...lb, rules: existing ? lb.rules.map((item) => (item.name === existing ? rule : item)) : [...lb.rules, rule] };
  });
}

export function findProbe(lb: LoadBalancer, name: string | null): HealthProbe | undefined {
  return name ? lb.probes.find((probe) => probe.name === name) : undefined;
}

export interface PoolMember {
  scaleSet: string;
  instance: VmInstance;
  /** True when the instance answers the rule's health probe. Null with no rule/probe. */
  probeUp: boolean | null;
}

/** The instances in a backend pool, with the health probe result of the first rule that uses it. */
export function poolMembers(state: VmssState, lb: LoadBalancer, poolName: string): PoolMember[] {
  const pool = lb.pools.find((item) => item.name === poolName);
  const set = pool?.scaleSet ? findScaleSet(state, pool.scaleSet) : undefined;
  if (!set) {
    return [];
  }
  const rule = lb.rules.find((item) => item.backendPool === poolName);
  const probe = findProbe(lb, rule?.probe ?? null);
  return set.instances.map((instance) => ({
    scaleSet: set.name,
    instance,
    probeUp: probe ? answersProbe(instance, probe) : null,
  }));
}

const webRule = (lb: LoadBalancer) => lb.rules.find((rule) => rule.frontendPort === 80 && rule.protocol === "TCP");

export function siteUrl(lb: LoadBalancer): string {
  return `http://${lb.frontend.ip}/`;
}

/** What a browser gets from the load balancer's frontend IP on port 80. */
export function siteResponse(state: VmssState, lbName: string): SiteResponse {
  const lb = findLoadBalancer(state, lbName);
  if (!lb) {
    return { ok: false, code: "ERR_CONNECTION_REFUSED", reason: "The load balancer no longer exists." };
  }
  if (lb.type === "Internal") {
    return {
      ok: false,
      code: "ERR_CONNECTION_TIMED_OUT",
      reason: `${lb.frontend.ip} is a private address in ${VNET.name}. An internal load balancer can't be reached from the internet.`,
    };
  }
  const rule = webRule(lb);
  if (!rule) {
    return {
      ok: false,
      code: "ERR_CONNECTION_TIMED_OUT",
      reason: "Nothing answered on port 80. The load balancer has no load balancing rule for TCP port 80.",
    };
  }
  const members = poolMembers(state, lb, rule.backendPool).filter((member) => member.instance.provisioning === "Succeeded");
  if (members.length === 0) {
    return {
      ok: false,
      code: "ERR_CONNECTION_TIMED_OUT",
      reason: `The backend pool '${rule.backendPool}' has no instances. Add the scale set to the pool.`,
    };
  }
  if (rule.backendPort !== 80) {
    return {
      ok: false,
      code: "ERR_CONNECTION_TIMED_OUT",
      reason: `The rule sends traffic to backend port ${rule.backendPort}, but the web server listens on port 80.`,
    };
  }
  const visit = state.siteChecks.length;
  const probe = findProbe(lb, rule.probe);
  if (!probe) {
    const pick = members[visit % members.length];
    if (pick.instance.impaired) {
      return {
        ok: false,
        code: "ERR_CONNECTION_TIMED_OUT",
        reason: `The load balancer sent the request to ${pick.instance.name}, which is down. Without a health probe it can't tell which instances are healthy.`,
      };
    }
    return { ok: true, instance: pick.instance.name, computerName: pick.instance.computerName, zone: pick.instance.zone };
  }
  const healthy = members.filter((member) => member.probeUp);
  if (healthy.length === 0) {
    return {
      ok: false,
      code: "ERR_CONNECTION_TIMED_OUT",
      reason: `Every instance in '${rule.backendPool}' fails the health probe '${probe.name}', so the load balancer has nowhere to send the request.`,
    };
  }
  const pick = healthy[visit % healthy.length];
  return { ok: true, instance: pick.instance.name, computerName: pick.instance.computerName, zone: pick.instance.zone };
}

/** Opens the frontend IP in the simulated browser and records the visit. */
export function browseSite(state: VmssState, lbName: string): { state: VmssState; response: SiteResponse } {
  const response = siteResponse(state, lbName);
  const check: SiteCheck = { loadBalancer: lbName, experimentId: runningExperiment(state)?.id ?? null, ok: response.ok };
  return { state: { ...state, siteChecks: [...state.siteChecks, check] }, response };
}

/* ---------------------------------------------------------------------- */
/* Simulated zone outage (Chaos Studio)                                   */
/* ---------------------------------------------------------------------- */

export function startZoneOutage(state: VmssState, zone: Zone, now: string): VmssResult {
  if (!ZONES.includes(zone)) {
    return fail("Select an availability zone.");
  }
  if (runningExperiment(state)) {
    return fail("The experiment is already running. Cancel it before you start it again.");
  }
  const seq = state.seq + 1;
  const id = `${hex(Math.imul(seq + 13, 2654435761), 8)}-${hex(Math.imul(seq + 17, 40503), 4)}`;
  let next: VmssState = {
    ...state,
    seq,
    experiments: [{ id, zone, state: "Running", affected: 0, startedAt: now, endedAt: null }, ...state.experiments],
  };
  let affected = 0;
  for (const original of next.scaleSets) {
    const work: Work = { state: next, set: original };
    const hit = activeInstances(work.set).filter((instance) => instance.hostZone === zone);
    affected += hit.length;
    work.set = {
      ...work.set,
      instances: work.set.instances.map((instance) => (instance.hostZone === zone ? { ...instance, impaired: true } : instance)),
    };
    if (hit.length > 0 && work.set.automaticRepairs && work.set.health.enabled) {
      // After the grace period, automatic repairs replaces the unhealthy instances.
      work.set = {
        ...work.set,
        instances: work.set.instances.map((instance) =>
          instance.impaired && instance.provisioning === "Succeeded" ? { ...instance, provisioning: "Deleting" } : instance,
        ),
      };
      reconcile(work);
    }
    evaluateAutoscale(work);
    next = saveSet(work.state, work.set);
  }
  return ok({
    ...next,
    experiments: next.experiments.map((item) => (item.id === id ? { ...item, affected } : item)),
  });
}

export function cancelZoneOutage(state: VmssState, now: string): VmssResult {
  const experiment = runningExperiment(state);
  if (!experiment) {
    return fail("No experiment is running.");
  }
  let next: VmssState = {
    ...state,
    experiments: state.experiments.map((item) => (item.id === experiment.id ? { ...item, state: "Cancelled", endedAt: now } : item)),
  };
  for (const original of next.scaleSets) {
    const work: Work = {
      state: next,
      set: {
        ...original,
        instances: original.instances
          .filter((instance) => instance.provisioning !== "Deleting")
          .map((instance) => ({ ...instance, impaired: false })),
      },
    };
    reconcile(work);
    next = saveSet(work.state, work.set);
  }
  return ok(next);
}

/* ---------------------------------------------------------------------- */
/* Load balancer metrics and alert rules                                  */
/* ---------------------------------------------------------------------- */

/** Health Probe Status: the percent of backend instances that answer their rule's probe. */
export function healthProbeStatus(state: VmssState, lbName: string): number | null {
  const lb = findLoadBalancer(state, lbName);
  if (!lb) {
    return null;
  }
  const members = lb.pools
    .filter((pool) => lb.rules.some((rule) => rule.backendPool === pool.name && rule.probe))
    .flatMap((pool) => poolMembers(state, lb, pool.name))
    .filter((member) => member.instance.provisioning === "Succeeded");
  if (members.length === 0) {
    return null;
  }
  return Math.round((members.filter((member) => member.probeUp).length / members.length) * 100);
}

/** Data Path Availability: 100 while the frontend can reach a backend, else 0. */
export function dataPathAvailability(state: VmssState, lbName: string): number | null {
  const lb = findLoadBalancer(state, lbName);
  if (!lb || lb.rules.length === 0) {
    return null;
  }
  return siteResponse(state, lbName).ok ? 100 : 0;
}

export function signalValue(state: VmssState, lbName: string, signal: AlertSignal): number | null {
  if (signal === "Health Probe Status") {
    return healthProbeStatus(state, lbName);
  }
  if (signal === "Data Path Availability") {
    return dataPathAvailability(state, lbName);
  }
  if (signal === "SNAT Connection Count") {
    return 0;
  }
  return state.siteChecks.filter((check) => check.loadBalancer === lbName).length * (signal === "Byte Count" ? 1840 : signal === "Packet Count" ? 12 : 1);
}

export function alertFired(state: VmssState, rule: AlertRule): boolean {
  const value = signalValue(state, rule.scope, rule.signal);
  return rule.enabled && value !== null && compare(value, rule.operator, rule.threshold);
}

export interface AlertRuleInput {
  scope: string;
  signal: AlertSignal | null;
  aggregation: AlertAggregation;
  operator: Operator;
  threshold: string;
  frequency: number;
  lookback: number;
  useQuickActions: boolean;
  actionGroupName: string;
  displayName: string;
  email: boolean;
  emailAddress: string;
  severity: Severity;
  name: string;
  description: string;
  enabled: boolean;
}

export function defaultAlertRuleInput(scope: string): AlertRuleInput {
  return {
    scope,
    signal: null,
    aggregation: "Average",
    operator: "GreaterThan",
    threshold: "",
    frequency: 1,
    lookback: 5,
    useQuickActions: false,
    actionGroupName: "",
    displayName: "",
    email: false,
    emailAddress: "",
    severity: 3,
    name: "",
    description: "",
    enabled: true,
  };
}

export type AlertTab = "scope" | "condition" | "actions" | "details";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAlertRule(state: VmssState, input: AlertRuleInput): Record<AlertTab, string | null> {
  let condition: string | null = null;
  if (!input.signal) {
    condition = "Select a signal.";
  } else if (input.threshold.trim() === "" || !Number.isFinite(Number(input.threshold))) {
    condition = "Threshold value: the value must be a number.";
  } else if (input.lookback < input.frequency) {
    condition = "The lookback period must be greater than or equal to the frequency of evaluation.";
  }
  let actions: string | null = null;
  if (input.useQuickActions) {
    if (!input.actionGroupName.trim()) {
      actions = "Action group name: the value must not be empty.";
    } else if (!input.displayName.trim()) {
      actions = "Display name: the value must not be empty.";
    } else if (input.displayName.trim().length > 12) {
      actions = "Display name: the value can have up to 12 characters.";
    } else if (!input.email) {
      actions = "Select at least one notification type, such as Email.";
    } else if (!EMAIL.test(input.emailAddress.trim())) {
      actions = "Email: enter a valid email address.";
    }
  }
  let details: string | null = null;
  const name = input.name.trim();
  if (!name) {
    details = "Alert rule name: the value must not be empty.";
  } else if (name.length > 260 || /[<>*%{}&:\\?+/#|]/.test(name)) {
    details = "Alert rule name can't contain <, >, *, %, {, }, &, :, \\, ?, +, /, #, or |, and can have up to 260 characters.";
  } else if (findAlertRule(state, name)) {
    details = `An alert rule named '${name}' already exists in resource group '${RESOURCE_GROUP}'.`;
  }
  return { scope: findLoadBalancer(state, input.scope) ? null : "Select a resource.", condition, actions, details };
}

export function createAlertRule(state: VmssState, input: AlertRuleInput, now: string): VmssResult {
  const errors = validateAlertRule(state, input);
  const error = errors.scope ?? errors.condition ?? errors.actions ?? errors.details;
  if (error) {
    return fail(error);
  }
  const rule: AlertRule = {
    name: input.name.trim(),
    description: input.description.trim(),
    scope: input.scope,
    signal: input.signal!,
    aggregation: input.aggregation,
    operator: input.operator,
    threshold: Number(input.threshold),
    frequency: input.frequency,
    lookback: input.lookback,
    severity: input.severity,
    actionGroup: input.useQuickActions
      ? { name: input.actionGroupName.trim(), displayName: input.displayName.trim(), emails: [input.emailAddress.trim()] }
      : null,
    enabled: input.enabled,
    createdAt: now,
  };
  return ok({ ...state, alertRules: [...state.alertRules, rule] });
}

export function deleteAlertRule(state: VmssState, name: string): VmssResult {
  return ok({ ...state, alertRules: state.alertRules.filter((rule) => rule.name !== name) });
}

export function alertCondition(rule: AlertRule): string {
  const unit = ALERT_SIGNALS.find((item) => item.value === rule.signal)?.unit ?? "";
  return `Whenever the ${rule.aggregation.toLowerCase()} ${rule.signal.toLowerCase()} is ${operatorLabel(rule.operator).toLowerCase()} ${rule.threshold}${unit === "%" ? "%" : ""}`;
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export const isZoneRedundant = (set: ScaleSet) => set.zones.length >= 2 && set.capacity >= 2;

/** The scale set the lab checks: the first zone-redundant one, or else the newest one. */
export function labScaleSet(state: VmssState): ScaleSet | undefined {
  return state.scaleSets.find(isZoneRedundant) ?? state.scaleSets[state.scaleSets.length - 1];
}

const goodProbe = (probe: HealthProbe | undefined) => probe?.protocol === "HTTP" && probe.port === 80 && probe.path === "/";

/** The load balancer, pool and port 80 rule in front of a scale set, when the rule uses a good HTTP probe. */
function goodFrontDoor(state: VmssState, set: ScaleSet) {
  const found = poolOf(state, set.name);
  if (!found) {
    return null;
  }
  const rule = found.lb.rules.find(
    (item) => item.backendPool === found.pool.name && item.frontendPort === 80 && item.backendPort === 80 && item.protocol === "TCP",
  );
  const probe = findProbe(found.lb, rule?.probe ?? null);
  return rule && goodProbe(probe) ? { lb: found.lb, pool: found.pool, rule, probe: probe! } : null;
}

const isScaleOut = (rule: AutoscaleRule) =>
  rule.metric === "Percentage CPU" && increases(rule.operation) && (rule.operator === "GreaterThan" || rule.operator === "GreaterThanOrEqual");
const isScaleIn = (rule: AutoscaleRule) =>
  rule.metric === "Percentage CPU" && !increases(rule.operation) && (rule.operator === "LessThan" || rule.operator === "LessThanOrEqual");

export function goodAutoscale(set: ScaleSet): boolean {
  const setting = set.autoscale;
  return Boolean(
    setting && setting.scaleMode === "metric" && setting.minimum >= 2 && setting.rules.some(isScaleOut) && setting.rules.some(isScaleIn),
  );
}

export function outageSurvived(state: VmssState): boolean {
  return state.siteChecks.some((check) => {
    const experiment = state.experiments.find((item) => item.id === check.experimentId);
    return check.ok && experiment !== undefined && experiment.affected > 0;
  });
}

const goodAlertCondition = (rule: AlertRule) =>
  rule.signal === "Health Probe Status" && rule.operator === "LessThan" && rule.threshold >= 50 && rule.threshold <= 100;

export const goodAlert = (rule: AlertRule) => goodAlertCondition(rule) && (rule.actionGroup?.emails.length ?? 0) > 0;

const zoneList = (zones: Zone[]) => (zones.length === 0 ? "no zone" : `zone${zones.length === 1 ? "" : "s"} ${zones.join(", ")}`);

export function vmssLabTasks(state: VmssState): LabTask[] {
  const set = labScaleSet(state);

  const createDone = state.scaleSets.some(isZoneRedundant);
  let createHint: string | null = null;
  if (set && !createDone) {
    if (set.zones.length === 0) {
      createHint = `${dyn(set.name)} has no availability zone, so Azure can put every instance in the same datacenter. Zones can't be added to this scale set here: delete it and create one in zones 1, 2 and 3.`;
    } else if (set.zones.length === 1) {
      createHint = `${dyn(set.name)} uses only zone ${dyn(set.zones[0])}. If that zone fails, every instance fails with it. Zones can't be added to this scale set here: delete it and create one with at least two zones.`;
    } else {
      createHint = `${dyn(set.name)} has ${dyn(set.capacity)} instance${dyn(set.capacity === 1 ? "" : "s")}. One instance can only live in one zone. Set the instance count to at least 2 in Settings > Scaling.`;
    }
  }

  const lbDone = state.scaleSets.some((item) => goodFrontDoor(state, item));
  let lbHint: string | null = null;
  if (set && !lbDone) {
    const found = poolOf(state, set.name);
    if (!found) {
      lbHint = `${dyn(set.name)} isn't in a load balancer backend pool. Create a load balancer, or add the scale set to a backend pool.`;
    } else {
      const rule = found.lb.rules.find((item) => item.backendPool === found.pool.name && item.frontendPort === 80);
      const probe = findProbe(found.lb, rule?.probe ?? null);
      if (!rule) {
        lbHint = `${dyn(found.lb.name)} has no load balancing rule for port 80 to '${dyn(found.pool.name)}'. Add one in Load balancing rules.`;
      } else if (rule.backendPort !== 80) {
        lbHint = `${dyn(rule.name)} sends traffic to backend port ${dyn(rule.backendPort)}. The web server listens on port 80.`;
      } else if (!probe) {
        lbHint = `${dyn(rule.name)} has no health probe. Add an HTTP health probe on port 80 with path / and select it in the rule.`;
      } else if (probe.protocol === "TCP") {
        lbHint = `${dyn(rule.name)} uses ${dyn(probe.name)}, a TCP probe. It only checks that port 80 accepts a connection, not that the web page answers. Add an HTTP probe on port 80 with path /, then select it in the rule.`;
      } else {
        lbHint = `${dyn(probe.name)} checks ${dyn(probe.protocol)} port ${dyn(probe.port)}${dyn(probe.path ? ` at ${probe.path}` : "")}. The web app answers HTTP on port 80 at /, so use a probe with those settings in the rule.`;
      }
    }
  }

  const autoscaleDone = state.scaleSets.some(goodAutoscale);
  let autoscaleHint: string | null = null;
  const setting = set?.autoscale;
  if (set && setting && !autoscaleDone) {
    if (setting.scaleMode === "count") {
      autoscaleHint = "Scale to a specific instance count never reacts to load. Choose Scale based on a metric and add CPU rules.";
    } else if (!setting.rules.some(isScaleOut)) {
      autoscaleHint = "Add a scale out rule: Percentage CPU Greater than a threshold, Increase count by 1.";
    } else if (!setting.rules.some(isScaleIn)) {
      autoscaleHint = "There's no scale in rule, so instances added for a busy hour stay (and cost money) forever. Add Percentage CPU Less than a threshold, Decrease count by 1.";
    } else if (setting.minimum < 2) {
      autoscaleHint = `The minimum is ${dyn(setting.minimum)}. Autoscale could scale in to one instance in one zone. Set the minimum to at least 2.`;
    }
  }

  const outageDone = outageSurvived(state);
  let outageHint: string | null = null;
  const running = runningExperiment(state);
  const lastCheck = state.siteChecks[state.siteChecks.length - 1];
  if (!outageDone) {
    const lastExperiment = lastCheck ? state.experiments.find((item) => item.id === lastCheck.experimentId) : undefined;
    if (lastCheck && lastExperiment && !lastCheck.ok) {
      outageHint = `The site didn't load during the zone ${dyn(lastExperiment.zone)} outage: no healthy instance was left behind the load balancer. Spread the scale set across at least two zones, then try again.`;
    } else if (running && running.affected === 0) {
      outageHint = `No instances were running in zone ${dyn(running.zone)}. Cancel the experiment and pick a zone that has instances.`;
    } else if (running) {
      outageHint = "The outage is running. Open the load balancer and choose Browse to check that the site still loads.";
    }
  }

  const alertDone = state.alertRules.some(goodAlert);
  let alertHint: string | null = null;
  const lastAlert = state.alertRules[state.alertRules.length - 1];
  if (!alertDone && lastAlert) {
    if (lastAlert.signal === "Data Path Availability") {
      alertHint = `${dyn(lastAlert.name)} watches Data Path Availability, which only drops when the whole frontend stops answering. Health Probe Status drops as soon as one instance fails its probe.`;
    } else if (lastAlert.signal !== "Health Probe Status") {
      alertHint = `${dyn(lastAlert.name)} watches ${dyn(lastAlert.signal)}. Use Health Probe Status so you hear about failing instances.`;
    } else if (lastAlert.operator !== "LessThan") {
      alertHint = `Health Probe Status is the percent of healthy instances, so alert when it's Less than a threshold, not ${dyn(operatorLabel(lastAlert.operator))}.`;
    } else if (lastAlert.threshold < 50 || lastAlert.threshold > 100) {
      alertHint = `A threshold of ${dyn(lastAlert.threshold)}% only fires when most instances are already down. Use a value from 50 to 100.`;
    } else {
      alertHint = "The alert rule has no email notification. Use quick actions with Email selected and your address.";
    }
  }

  return [
    {
      id: "create-vmss",
      title: "Create a scale set across availability zones",
      detail:
        "In Virtual machine scale sets, create a scale set in rg-ha-lab (East US) with at least two availability zones and an instance count of at least 2.",
      done: createDone,
      hint: createHint,
    },
    {
      id: "load-balancer",
      title: "Put a load balancer with a health probe in front",
      detail:
        "Put the scale set in an Azure Load Balancer backend pool with a load balancing rule on port 80 that uses an HTTP health probe on port 80, path /.",
      done: lbDone,
      hint: lbHint,
    },
    {
      id: "autoscale",
      title: "Turn on autoscale",
      detail:
        "In the scale set's Scaling page, choose Custom autoscale with a Percentage CPU scale out rule (Greater than, Increase count) and scale in rule (Less than, Decrease count), and a minimum of at least 2.",
      done: autoscaleDone,
      hint: autoscaleHint,
    },
    {
      id: "zone-outage",
      title: "Survive a zone outage",
      detail:
        "In Chaos Studio (simulated), start the Zone down experiment in a zone that has instances. While it runs, open the load balancer and choose Browse to check the site still loads.",
      done: outageDone,
      hint: outageHint,
    },
    {
      id: "health-alert",
      title: "Alert on unhealthy instances",
      detail:
        "On the load balancer, create an alert rule on Health Probe Status (Less than a threshold from 50 to 100) that emails you through quick actions.",
      done: alertDone,
      hint: alertHint,
    },
  ];
}

export function vmssProjectResources(state: VmssState): ProjectResource[] {
  const set = labScaleSet(state);
  const front = state.scaleSets.map((item) => goodFrontDoor(state, item)).find(Boolean);
  const scaled = state.scaleSets.find(goodAutoscale);
  const setting = scaled?.autoscale;
  const scaleOut = setting?.rules.find(isScaleOut);
  const scaleIn = setting?.rules.find(isScaleIn);
  const experiment = state.experiments.find((item) =>
    state.siteChecks.some((check) => check.experimentId === item.id && check.ok),
  );
  const alert = state.alertRules.find(goodAlert);
  return [
    {
      label: "Virtual machine scale set",
      value: set
        ? `${set.name}: ${set.orchestration} orchestration in ${REGION_LABEL} ${zoneList(set.zones)}; ${set.capacity} instance${set.capacity === 1 ? "" : "s"} of ${set.size}`
        : "None",
    },
    {
      label: "Load balancer",
      value: front
        ? `Standard ${front.lb.type.toLowerCase()} load balancer ${front.lb.name}: TCP ${front.rule.frontendPort} to ${front.rule.backendPort}, HTTP probe on port ${front.probe.port} at ${front.probe.path}`
        : "None",
    },
    {
      label: "Autoscale",
      value:
        setting && scaleOut && scaleIn
          ? `${setting.name}: CPU ${operatorSymbol(scaleOut.operator)} ${scaleOut.threshold}% adds ${scaleOut.count}, CPU ${operatorSymbol(scaleIn.operator)} ${scaleIn.threshold}% removes ${scaleIn.count}; min ${setting.minimum}, max ${setting.maximum}, default ${setting.default}`
          : "None",
    },
    {
      label: "Outage test",
      value: experiment
        ? `Simulated zone ${experiment.zone} outage took down ${experiment.affected} instance${experiment.affected === 1 ? "" : "s"}; the site kept loading`
        : "Not run",
    },
    {
      label: "Alert rule",
      value: alert ? `${alert.name}: ${alertCondition(alert)}, severity ${alert.severity}, emails ${alert.actionGroup?.emails.join(", ")}` : "None",
    },
  ];
}
