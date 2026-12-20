import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon EC2 and CloudWatch that Lab 5
 * uses: launching an instance, security group rules, instance state changes,
 * changing the instance type, a deterministic week of CPU metrics and a CPU
 * alarm. Every action returns a new state or an error worded like the console's.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const VPC_ID = "vpc-0a12b34c56d78e9f0";
export const SUBNET_ID = "subnet-0c1d2e3f4a5b6c7d8";
export const AVAILABILITY_ZONE = "us-east-1a";
/** The learner's simulated public IP address, used for "My IP". */
export const LEARNER_IP = "203.0.113.25";
/** A stranger on the internet, used to check whether a port is open to everyone. */
const INTERNET_PROBE = "198.51.100.7";
export const HOURS_PER_MONTH = 730;
export const REQUESTED_TYPE = "t3.large";
export const RIGHT_SIZED_TYPES = ["t3.micro", "t3.small"];

export interface InstanceTypeInfo {
  name: string;
  family: string;
  vcpus: number;
  memoryGiB: number;
  /** Simulated On-Demand Linux price, USD per hour. */
  price: number;
  freeTier: boolean;
  network: string;
}

export const INSTANCE_TYPES: InstanceTypeInfo[] = [
  { name: "t3.micro", family: "t3", vcpus: 2, memoryGiB: 1, price: 0.0104, freeTier: true, network: "Up to 5 Gigabit" },
  { name: "t3.small", family: "t3", vcpus: 2, memoryGiB: 2, price: 0.0208, freeTier: false, network: "Up to 5 Gigabit" },
  { name: "t3.medium", family: "t3", vcpus: 2, memoryGiB: 4, price: 0.0416, freeTier: false, network: "Up to 5 Gigabit" },
  { name: "t3.large", family: "t3", vcpus: 2, memoryGiB: 8, price: 0.0832, freeTier: false, network: "Up to 5 Gigabit" },
];

export const findType = (name: string) => INSTANCE_TYPES.find((type) => type.name === name);
export const monthlyCost = (type: string) => (findType(type)?.price ?? 0) * HOURS_PER_MONTH;

export interface Ami {
  id: string;
  name: string;
  description: string;
  platform: string;
  username: string;
}

export const AMIS: Ami[] = [
  {
    id: "ami-0e3a1b2c4d5f60789",
    name: "Amazon Linux 2023 AMI",
    description: "Amazon Linux 2023 is a modern, general purpose Linux-based OS that comes with 5 years of long term support.",
    platform: "Amazon Linux",
    username: "ec2-user",
  },
  {
    id: "ami-04b70fa74e45c3917",
    name: "Ubuntu Server 24.04 LTS (HVM), SSD Volume Type",
    description: "Ubuntu Server 24.04 LTS (HVM), EBS General Purpose (SSD) Volume Type.",
    platform: "Ubuntu",
    username: "ubuntu",
  },
];

export const findAmi = (id: string) => AMIS.find((ami) => ami.id === id);

/* ---------------------------------------------------------------------- */
/* State                                                                  */
/* ---------------------------------------------------------------------- */

export type RuleType = "ssh" | "http" | "https" | "custom-tcp" | "all-traffic";

export const RULE_TYPES: Record<RuleType, { label: string; protocol: string; port: string | null }> = {
  ssh: { label: "SSH", protocol: "TCP", port: "22" },
  http: { label: "HTTP", protocol: "TCP", port: "80" },
  https: { label: "HTTPS", protocol: "TCP", port: "443" },
  "custom-tcp": { label: "Custom TCP", protocol: "TCP", port: null },
  "all-traffic": { label: "All traffic", protocol: "All", port: "All" },
};

export interface SgRule {
  id: string;
  type: RuleType;
  /** "22", "8000-8080" or "All". */
  portRange: string;
  /** A CIDR block like 0.0.0.0/0 or a security group ID. */
  source: string;
  description: string;
}

export interface SecurityGroup {
  id: string;
  name: string;
  description: string;
  vpcId: string;
  inbound: SgRule[];
  outbound: SgRule[];
}

export interface KeyPair {
  id: string;
  name: string;
  type: "rsa" | "ed25519";
  format: "pem" | "ppk";
  fingerprint: string;
  createdAt: string;
}

export type InstanceStateName = "pending" | "running" | "stopping" | "stopped" | "shutting-down" | "terminated";

export interface Instance {
  id: string;
  name: string;
  amiId: string;
  type: string;
  state: InstanceStateName;
  /** Refreshes left before a transitional state settles. */
  settleIn: number;
  securityGroupIds: string[];
  keyName: string | null;
  publicIp: string;
  privateIp: string;
  launchedAt: string;
  /** Every instance type this instance has run as. */
  ranAs: string[];
  /** Simulated minutes of CloudWatch data. */
  dataMinutes: number;
  weekReviewed: boolean;
  /** The learner tried to change the type while it was running. */
  blockedResize: boolean;
}

export type AlarmMetric = "CPUUtilization" | "NetworkIn" | "NetworkOut" | "StatusCheckFailed";
export type AlarmStatistic = "Average" | "Minimum" | "Maximum" | "Sum";
export type AlarmOperator = ">=" | ">" | "<=" | "<";

export const ALARM_METRICS: Record<AlarmMetric, { label: string; unit: string }> = {
  CPUUtilization: { label: "CPU utilization", unit: "Percent" },
  NetworkIn: { label: "Network in", unit: "Bytes" },
  NetworkOut: { label: "Network out", unit: "Bytes" },
  StatusCheckFailed: { label: "Status check failed (any)", unit: "Count" },
};

export interface Alarm {
  name: string;
  instanceId: string;
  metric: AlarmMetric;
  statistic: AlarmStatistic;
  operator: AlarmOperator;
  threshold: number;
  periods: number;
  periodMinutes: number;
  topic: string | null;
  createdAt: string;
}

export interface SnsTopic {
  name: string;
  email: string;
}

export interface Ec2State {
  instances: Instance[];
  securityGroups: SecurityGroup[];
  keyPairs: KeyPair[];
  alarms: Alarm[];
  topics: SnsTopic[];
  counter: number;
}

export type Ec2Result = { ok: true; state: Ec2State } | { ok: false; error: string };

const ok = (state: Ec2State): Ec2Result => ({ ok: true, state });
const fail = (error: string): Ec2Result => ({ ok: false, error });

const INSTANCE_IDS = ["i-0a4f3c9e2b71d5086", "i-07d2e81b6c3f94a51", "i-0c95b7e3d1a26f480", "i-03e6a1f9d8c7b2045", "i-0f18c2d7e5b93a614"];
const hex = (seed: number, length: number) => {
  let out = "";
  let value = seed * 2654435761;
  for (let index = 0; index < length; index += 1) {
    value = (value * 1103515245 + 12345) % 2147483648;
    out += (value % 16).toString(16);
  }
  return out;
};

const DEFAULT_SG_ID = "sg-0b7c1d2e3f4a5b6c7";

export function createInitialEc2State(): Ec2State {
  return {
    instances: [],
    securityGroups: [
      {
        id: DEFAULT_SG_ID,
        name: "default",
        description: "default VPC security group",
        vpcId: VPC_ID,
        inbound: [{ id: "sgr-0d1e2f3a4b5c6d7e8", type: "all-traffic", portRange: "All", source: DEFAULT_SG_ID, description: "" }],
        outbound: [{ id: "sgr-0e2f3a4b5c6d7e8f9", type: "all-traffic", portRange: "All", source: "0.0.0.0/0", description: "" }],
      },
    ],
    keyPairs: [],
    alarms: [],
    topics: [],
    counter: 0,
  };
}

export const findInstance = (state: Ec2State, id: string) => state.instances.find((instance) => instance.id === id);
export const findGroup = (state: Ec2State, id: string) => state.securityGroups.find((group) => group.id === id);
export const instanceGroups = (state: Ec2State, instance: Instance) =>
  instance.securityGroupIds.map((id) => findGroup(state, id)).filter((group): group is SecurityGroup => Boolean(group));
export const instanceAlarms = (state: Ec2State, id: string) => state.alarms.filter((alarm) => alarm.instanceId === id);
export const publicDns = (ip: string) => `ec2-${ip.replaceAll(".", "-")}.compute-1.amazonaws.com`;

/* ---------------------------------------------------------------------- */
/* CIDR helpers                                                           */
/* ---------------------------------------------------------------------- */

function parseIpv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
    return null;
  }
  return parts.reduce((total, part) => total * 256 + Number(part), 0);
}

export function isValidCidr(value: string): boolean {
  const text = value.trim();
  if (/^[0-9a-f:]+\/\d{1,3}$/i.test(text) && text.includes("::")) {
    return Number(text.split("/")[1]) <= 128;
  }
  const [ip, bits, extra] = text.split("/");
  return extra === undefined && bits !== undefined && /^\d{1,2}$/.test(bits) && Number(bits) <= 32 && parseIpv4(ip) !== null;
}

/** Whether a source CIDR includes an IPv4 address. "::/0" counts as the whole internet. */
export function cidrIncludes(cidr: string, ip: string): boolean {
  if (cidr.trim() === "::/0") {
    return true;
  }
  const [base, bits] = cidr.trim().split("/");
  const start = parseIpv4(base);
  const address = parseIpv4(ip);
  if (start === null || address === null || bits === undefined) {
    return false;
  }
  const size = 2 ** (32 - Number(bits));
  return Math.floor(start / size) === Math.floor(address / size);
}

function portIncludes(range: string, port: number): boolean {
  if (range === "All") {
    return true;
  }
  const [from, to] = range.split("-").map(Number);
  return port >= from && port <= (to ?? from);
}

/** Whether any group lets a stranger on the internet reach a TCP port. */
export function portOpenToInternet(groups: SecurityGroup[], port: number): boolean {
  return groups.some((group) =>
    group.inbound.some((rule) => portIncludes(rule.portRange, port) && cidrIncludes(rule.source, INTERNET_PROBE)),
  );
}

/* ---------------------------------------------------------------------- */
/* Key pairs                                                              */
/* ---------------------------------------------------------------------- */

export function validateKeyPairName(state: Ec2State, name: string): string | null {
  if (!name.trim()) {
    return "Key pair name is required.";
  }
  if (name !== name.trim() || name.length > 255 || !/^[\x20-\x7e]+$/.test(name)) {
    return "The name can include up to 255 ASCII characters. It can't include leading or trailing spaces.";
  }
  if (state.keyPairs.some((pair) => pair.name === name)) {
    return `The key pair '${name}' already exists.`;
  }
  return null;
}

export function createKeyPair(
  state: Ec2State,
  input: { name: string; type: KeyPair["type"]; format: KeyPair["format"] },
  now: string,
): Ec2Result {
  const error = validateKeyPairName(state, input.name);
  if (error) {
    return fail(error);
  }
  const counter = state.counter + 1;
  const fingerprint = (hex(counter + 40, 32).match(/.{2}/g) ?? []).join(":");
  return ok({
    ...state,
    counter,
    keyPairs: [...state.keyPairs, { id: `key-0${hex(counter, 16)}`, name: input.name, type: input.type, format: input.format, fingerprint, createdAt: now }],
  });
}

/* ---------------------------------------------------------------------- */
/* Launching instances                                                    */
/* ---------------------------------------------------------------------- */

export type SshSource = "anywhere" | "my-ip" | "custom";

export interface LaunchInput {
  name: string;
  amiId: string;
  type: string;
  keyName: string | null;
  firewall:
    | { mode: "create"; ssh: boolean; sshSource: SshSource; sshCidr: string; https: boolean; http: boolean }
    | { mode: "existing"; groupIds: string[] };
}

export function sshSourceCidr(source: SshSource, custom: string): string {
  return source === "anywhere" ? "0.0.0.0/0" : source === "my-ip" ? `${LEARNER_IP}/32` : custom.trim();
}

export function validateLaunch(state: Ec2State, input: LaunchInput): string | null {
  if (input.name.length > 256) {
    return "Tag values can have up to 256 characters.";
  }
  if (!findAmi(input.amiId)) {
    return "Select an AMI.";
  }
  if (!findType(input.type)) {
    return "Select an instance type.";
  }
  if (input.keyName !== null && !state.keyPairs.some((pair) => pair.name === input.keyName)) {
    return "Select a key pair, or choose Proceed without a key pair.";
  }
  if (input.firewall.mode === "existing") {
    if (input.firewall.groupIds.length === 0) {
      return "You must select at least one security group.";
    }
  } else if (input.firewall.ssh && input.firewall.sshSource === "custom" && !isValidCidr(input.firewall.sshCidr)) {
    return `The CIDR '${input.firewall.sshCidr.trim()}' is not valid. Enter a CIDR block like ${LEARNER_IP}/32.`;
  }
  return null;
}

export function launchInstance(state: Ec2State, input: LaunchInput, now: string): Ec2Result {
  const error = validateLaunch(state, input);
  if (error) {
    return fail(error);
  }
  let counter = state.counter + 1;
  let groups = state.securityGroups;
  let groupIds: string[];
  if (input.firewall.mode === "create") {
    const wizardCount = state.securityGroups.filter((group) => group.name.startsWith("launch-wizard-")).length + 1;
    const groupId = `sg-0${hex(counter + 7, 16)}`;
    const rules: SgRule[] = [];
    const rule = (type: RuleType, source: string) => {
      counter += 1;
      rules.push({ id: `sgr-0${hex(counter, 16)}`, type, portRange: RULE_TYPES[type].port ?? "", source, description: "" });
    };
    if (input.firewall.ssh) rule("ssh", sshSourceCidr(input.firewall.sshSource, input.firewall.sshCidr));
    if (input.firewall.https) rule("https", "0.0.0.0/0");
    if (input.firewall.http) rule("http", "0.0.0.0/0");
    counter += 1;
    groups = [
      ...groups,
      {
        id: groupId,
        name: `launch-wizard-${wizardCount}`,
        description: `launch-wizard-${wizardCount} created ${now}`,
        vpcId: VPC_ID,
        inbound: rules,
        outbound: [{ id: `sgr-0${hex(counter, 16)}`, type: "all-traffic", portRange: "All", source: "0.0.0.0/0", description: "" }],
      },
    ];
    groupIds = [groupId];
  } else {
    groupIds = [...input.firewall.groupIds];
  }
  const index = state.instances.length;
  const instance: Instance = {
    id: INSTANCE_IDS[index % INSTANCE_IDS.length] + (index >= INSTANCE_IDS.length ? String(index) : ""),
    name: input.name.trim(),
    amiId: input.amiId,
    type: input.type,
    state: "pending",
    settleIn: 2,
    securityGroupIds: groupIds,
    keyName: input.keyName,
    publicIp: `54.${210 + index}.${37 + index * 3}.${118 + index}`,
    privateIp: `172.31.${20 + index}.${145 + index}`,
    launchedAt: now,
    ranAs: [],
    dataMinutes: 0,
    weekReviewed: false,
    blockedResize: false,
  };
  return ok({ ...state, counter, securityGroups: groups, instances: [...state.instances, instance] });
}

/* ---------------------------------------------------------------------- */
/* Instance state                                                         */
/* ---------------------------------------------------------------------- */

const SETTLED: Partial<Record<InstanceStateName, InstanceStateName>> = {
  pending: "running",
  stopping: "stopped",
  "shutting-down": "terminated",
};

/** One refresh of the console: transitional states move on deterministically. */
export function refresh(state: Ec2State): Ec2State {
  if (!state.instances.some((instance) => SETTLED[instance.state])) {
    return state;
  }
  return {
    ...state,
    instances: state.instances.map((instance) => {
      const next = SETTLED[instance.state];
      if (!next) {
        return instance;
      }
      if (instance.settleIn > 1) {
        return { ...instance, settleIn: instance.settleIn - 1 };
      }
      const running = next === "running";
      return {
        ...instance,
        state: next,
        settleIn: 0,
        ranAs: running && !instance.ranAs.includes(instance.type) ? [...instance.ranAs, instance.type] : instance.ranAs,
        // About an hour of data points by the time the console shows Running.
        dataMinutes: running ? Math.max(instance.dataMinutes, 60) : instance.dataMinutes,
      };
    }),
  };
}

function updateInstance(state: Ec2State, id: string, patch: (instance: Instance) => Instance | string): Ec2Result {
  const instance = findInstance(state, id);
  if (!instance) {
    return fail(`The instance ID '${id}' does not exist.`);
  }
  const next = patch(instance);
  if (typeof next === "string") {
    return fail(next);
  }
  return ok({ ...state, instances: state.instances.map((item) => (item.id === id ? next : item)) });
}

export function stopInstance(state: Ec2State, id: string): Ec2Result {
  return updateInstance(state, id, (instance) =>
    instance.state !== "running"
      ? `IncorrectInstanceState: The instance '${id}' is not in a state from which it can be stopped.`
      : { ...instance, state: "stopping", settleIn: 1 },
  );
}

export function startInstance(state: Ec2State, id: string): Ec2Result {
  return updateInstance(state, id, (instance) =>
    instance.state !== "stopped"
      ? `IncorrectInstanceState: The instance '${id}' is not in a state from which it can be started.`
      : { ...instance, state: "pending", settleIn: 1 },
  );
}

export function rebootInstance(state: Ec2State, id: string): Ec2Result {
  return updateInstance(state, id, (instance) =>
    instance.state !== "running" ? `IncorrectInstanceState: The instance '${id}' is not in a state from which it can be rebooted.` : instance,
  );
}

export function terminateInstance(state: Ec2State, id: string): Ec2Result {
  return updateInstance(state, id, (instance) =>
    instance.state === "terminated" || instance.state === "shutting-down"
      ? `IncorrectInstanceState: The instance '${id}' is already terminated.`
      : { ...instance, state: "shutting-down", settleIn: 1 },
  );
}

export const RESIZE_STOPPED_ERROR = "To change the instance type, the instance must be in the stopped state.";

/** Records that the learner opened Change instance type on a running instance. */
export function noteBlockedResize(state: Ec2State, id: string): Ec2State {
  const result = updateInstance(state, id, (instance) => (instance.state === "stopped" ? instance : { ...instance, blockedResize: true }));
  return result.ok ? result.state : state;
}

export function changeInstanceType(state: Ec2State, id: string, type: string): Ec2Result {
  if (!findType(type)) {
    return fail("Select an instance type.");
  }
  return updateInstance(state, id, (instance) =>
    instance.state !== "stopped"
      ? `IncorrectInstanceState: ${RESIZE_STOPPED_ERROR}`
      : instance.type === type
        ? `The instance is already of type ${type}. Choose a different instance type.`
        : { ...instance, type },
  );
}

/* ---------------------------------------------------------------------- */
/* Security group rules                                                   */
/* ---------------------------------------------------------------------- */

export interface RuleInput {
  id?: string;
  type: RuleType;
  portRange: string;
  source: string;
  description: string;
}

export function validateRules(rules: RuleInput[]): string | null {
  const seen = new Map<string, number>();
  for (const [index, rule] of rules.entries()) {
    const port = rule.type === "custom-tcp" ? rule.portRange.trim() : (RULE_TYPES[rule.type].port ?? "");
    if (rule.type === "custom-tcp") {
      const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(port);
      if (!match || Number(match[1]) > 65535 || Number(match[2] ?? match[1]) > 65535 || Number(match[2] ?? match[1]) < Number(match[1])) {
        return `Rule ${index + 1}: Port range must be a port number from 0 to 65535, or a range like 8000-8080.`;
      }
    }
    const source = rule.source.trim();
    if (!source) {
      return `Rule ${index + 1}: You must specify a source. Enter a CIDR block or a security group ID.`;
    }
    if (!source.startsWith("sg-") && !isValidCidr(source)) {
      return `The CIDR '${source}' is not valid. Enter a CIDR block like 0.0.0.0/0 or ${LEARNER_IP}/32.`;
    }
    if (rule.description.length > 255) {
      return `Rule ${index + 1}: Descriptions can be up to 255 characters long.`;
    }
    const key = `${RULE_TYPES[rule.type].protocol}|${port}|${source}`;
    if (seen.has(key)) {
      return `You may not specify the same rule more than once. Rules ${seen.get(key)! + 1} and ${index + 1} both allow ${RULE_TYPES[rule.type].protocol} ${port} from ${source}.`;
    }
    seen.set(key, index);
  }
  return null;
}

export function setInboundRules(state: Ec2State, groupId: string, rules: RuleInput[]): Ec2Result {
  const group = findGroup(state, groupId);
  if (!group) {
    return fail(`The security group '${groupId}' does not exist.`);
  }
  const error = validateRules(rules);
  if (error) {
    return fail(error);
  }
  let counter = state.counter;
  const inbound = rules.map((rule): SgRule => {
    const portRange = rule.type === "custom-tcp" ? rule.portRange.trim() : (RULE_TYPES[rule.type].port ?? "");
    if (rule.id) {
      return { id: rule.id, type: rule.type, portRange, source: rule.source.trim(), description: rule.description };
    }
    counter += 1;
    return { id: `sgr-0${hex(counter, 16)}`, type: rule.type, portRange, source: rule.source.trim(), description: rule.description };
  });
  return ok({
    ...state,
    counter,
    securityGroups: state.securityGroups.map((item) => (item.id === groupId ? { ...item, inbound } : item)),
  });
}

/* ---------------------------------------------------------------------- */
/* Metrics                                                                */
/* ---------------------------------------------------------------------- */

export const WEEK_MINUTES = 7 * 24 * 60;

export type MetricRange = "1h" | "3h" | "12h" | "1d" | "3d" | "1w";

export const METRIC_RANGES: Record<MetricRange, { minutes: number; period: number }> = {
  "1h": { minutes: 60, period: 5 },
  "3h": { minutes: 180, period: 5 },
  "12h": { minutes: 720, period: 15 },
  "1d": { minutes: 1440, period: 30 },
  "3d": { minutes: 4320, period: 60 },
  "1w": { minutes: WEEK_MINUTES, period: 60 },
};

/**
 * CPU utilization for the 5-minute datapoint at `index` minutes since launch.
 * A small website: about 3-6% most of the time, with an evening peak on some
 * days that stays under 12%.
 */
export function cpuAt(minute: number): number {
  const hour = Math.floor(minute / 60);
  const daily = 4.4 + 1.4 * Math.sin(((hour % 24) - 8) * (Math.PI / 12));
  const jitter = (((minute / 5) * 7919) % 97) / 97 - 0.5;
  const day = Math.floor(hour / 24);
  const peak = hour % 24 === 20 && day % 2 === 1 ? 4.6 : 0;
  return Math.round((daily + jitter + peak) * 10) / 10;
}

export interface MetricSeries {
  points: number[];
  average: number | null;
  maximum: number | null;
  period: number;
  /** Minutes of data actually covered. */
  covered: number;
}

export function cpuSeries(dataMinutes: number, range: MetricRange): MetricSeries {
  const { minutes, period } = METRIC_RANGES[range];
  const covered = Math.min(minutes, dataMinutes);
  const raw: number[] = [];
  for (let minute = dataMinutes - covered; minute < dataMinutes; minute += 5) {
    raw.push(cpuAt(minute));
  }
  if (raw.length === 0) {
    return { points: [], average: null, maximum: null, period, covered };
  }
  const size = period / 5;
  const points: number[] = [];
  for (let start = 0; start < raw.length; start += size) {
    const bucket = raw.slice(start, start + size);
    points.push(Math.round((bucket.reduce((sum, value) => sum + value, 0) / bucket.length) * 10) / 10);
  }
  const average = Math.round((raw.reduce((sum, value) => sum + value, 0) / raw.length) * 10) / 10;
  return { points, average, maximum: Math.max(...raw), period, covered };
}

export function fastForwardWeek(state: Ec2State, id: string): Ec2Result {
  return updateInstance(state, id, (instance) =>
    instance.state !== "running" && instance.dataMinutes === 0
      ? "The instance hasn't reported any metrics yet. Wait until it's running."
      : { ...instance, dataMinutes: instance.dataMinutes + WEEK_MINUTES },
  );
}

/** Records which range the learner looked at on the Monitoring tab. */
export function viewMetrics(state: Ec2State, id: string, range: MetricRange): Ec2State {
  const instance = findInstance(state, id);
  if (!instance || instance.weekReviewed || range !== "1w" || instance.dataMinutes < WEEK_MINUTES) {
    return state;
  }
  return { ...state, instances: state.instances.map((item) => (item.id === id ? { ...item, weekReviewed: true } : item)) };
}

/* ---------------------------------------------------------------------- */
/* CloudWatch alarms                                                      */
/* ---------------------------------------------------------------------- */

export interface AlarmInput {
  instanceId: string;
  notification: boolean;
  /** An existing topic name, or null to create one. */
  topic: string | null;
  newTopicName: string;
  email: string;
  metric: AlarmMetric;
  statistic: AlarmStatistic;
  operator: AlarmOperator;
  threshold: string;
  periods: string;
  periodMinutes: number;
  name: string;
}

const OPERATOR_NAMES: Record<AlarmOperator, string> = {
  ">=": "GreaterThanOrEqualToThreshold",
  ">": "GreaterThanThreshold",
  "<=": "LessThanOrEqualToThreshold",
  "<": "LessThanThreshold",
};

export const defaultAlarmName = (instanceId: string, operator: AlarmOperator, metric: AlarmMetric) =>
  `awsec2-${instanceId}-${OPERATOR_NAMES[operator]}-${metric}`;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAlarm(state: Ec2State, input: AlarmInput, now: string): Ec2Result {
  if (!findInstance(state, input.instanceId)) {
    return fail(`The instance ID '${input.instanceId}' does not exist.`);
  }
  const name = input.name.trim();
  if (!name) {
    return fail("Alarm name is required.");
  }
  if (name.length > 255) {
    return fail("Alarm name must be 255 characters or fewer.");
  }
  if (state.alarms.some((alarm) => alarm.name === name)) {
    return fail(`An alarm named ${name} already exists. Choose Edit an alarm to change it, or use a different name.`);
  }
  const threshold = Number(input.threshold);
  if (input.threshold.trim() === "" || !Number.isFinite(threshold)) {
    return fail("The threshold must be a number.");
  }
  if (input.metric === "CPUUtilization" && (threshold < 0 || threshold > 100)) {
    return fail("CPU utilization is a percentage. Enter a threshold from 0 to 100.");
  }
  const periods = Number(input.periods);
  if (!Number.isInteger(periods) || periods < 1 || periods > 24) {
    return fail("Consecutive periods must be a whole number from 1 to 24.");
  }
  let topics = state.topics;
  let topic: string | null = null;
  if (input.notification) {
    if (input.topic) {
      if (!topics.some((item) => item.name === input.topic)) {
        return fail("Select an SNS topic.");
      }
      topic = input.topic;
    } else {
      const topicName = input.newTopicName.trim();
      if (!/^[\w-]{1,256}$/.test(topicName)) {
        return fail("Topic names can include only alphanumeric characters, hyphens (-) and underscores (_), up to 256 characters.");
      }
      if (topics.some((item) => item.name === topicName)) {
        return fail(`A topic named ${topicName} already exists. Select it from the list instead.`);
      }
      if (!EMAIL_PATTERN.test(input.email.trim())) {
        return fail("Enter a valid email address for the notification recipient.");
      }
      topics = [...topics, { name: topicName, email: input.email.trim() }];
      topic = topicName;
    }
  }
  const alarm: Alarm = {
    name,
    instanceId: input.instanceId,
    metric: input.metric,
    statistic: input.statistic,
    operator: input.operator,
    threshold,
    periods,
    periodMinutes: input.periodMinutes,
    topic,
    createdAt: now,
  };
  return ok({ ...state, topics, alarms: [...state.alarms, alarm] });
}

export function deleteAlarm(state: Ec2State, name: string): Ec2Result {
  if (!state.alarms.some((alarm) => alarm.name === name)) {
    return fail(`The alarm ${name} doesn't exist.`);
  }
  return ok({ ...state, alarms: state.alarms.filter((alarm) => alarm.name !== name) });
}

/** OK, ALARM or INSUFFICIENT_DATA, from the latest datapoint. */
export function alarmState(state: Ec2State, alarm: Alarm): "OK" | "In alarm" | "Insufficient data" {
  const instance = findInstance(state, alarm.instanceId);
  if (!instance || instance.state !== "running" || alarm.metric !== "CPUUtilization") {
    return "Insufficient data";
  }
  const latest = cpuAt(Math.max(0, instance.dataMinutes - 5));
  const breach = { ">=": latest >= alarm.threshold, ">": latest > alarm.threshold, "<=": latest <= alarm.threshold, "<": latest < alarm.threshold }[
    alarm.operator
  ];
  return breach ? "In alarm" : "OK";
}

export const describeAlarm = (alarm: Alarm) =>
  `${ALARM_METRICS[alarm.metric].label} (${alarm.statistic}) ${alarm.operator} ${alarm.threshold}${alarm.metric === "CPUUtilization" ? "%" : ""} for ${alarm.periods} datapoint(s) within ${alarm.periods * alarm.periodMinutes} minutes`;

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

/** The instance the lab follows: the most recent one that isn't terminated. */
export function labInstance(state: Ec2State): Instance | undefined {
  return [...state.instances].reverse().find((instance) => instance.state !== "terminated" && instance.state !== "shutting-down");
}

export function goodAlarm(state: Ec2State, alarm: Alarm): boolean {
  const topic = state.topics.find((item) => item.name === alarm.topic);
  return (
    alarm.metric === "CPUUtilization" &&
    (alarm.operator === ">" || alarm.operator === ">=") &&
    alarm.threshold >= 70 &&
    alarm.threshold <= 90 &&
    Boolean(topic && EMAIL_PATTERN.test(topic.email))
  );
}

export function ec2LabTasks(state: Ec2State): LabTask[] {
  const instance = labInstance(state);
  const groups = instance ? instanceGroups(state, instance) : [];
  const httpOpen = portOpenToInternet(groups, 80);
  const sshOpen = portOpenToInternet(groups, 22);
  const launched = Boolean(instance && instance.ranAs.includes(REQUESTED_TYPE) && httpOpen);

  let launchHint: string | null = null;
  if (instance && !launched) {
    if (instance.state === "pending" && instance.ranAs.length === 0) {
      launchHint = "The instance is Pending. Choose Refresh on the Instances page to see it reach Running.";
    } else if (!instance.ranAs.includes(REQUESTED_TYPE)) {
      launchHint = `Your teammate asked for ${dyn(REQUESTED_TYPE)}. Launch the instance as requested; you'll right-size it later using real metrics.`;
    } else if (!httpOpen) {
      launchHint = "Visitors can't reach the website. Allow HTTP traffic from the internet (port 80 from 0.0.0.0/0) in the security group.";
    }
  }

  const sshDone = Boolean(instance && launched && !sshOpen && httpOpen);
  let sshHint: string | null = null;
  if (instance && launched === false && instance.ranAs.includes(REQUESTED_TYPE) && !httpOpen && !sshOpen) {
    sshHint = "SSH is closed, but HTTP 80 was removed too. Add an HTTP rule from Anywhere-IPv4 so visitors can reach the site.";
  } else if (instance && launched && sshOpen) {
    const allTraffic = groups.some((group) => group.inbound.some((rule) => rule.type === "all-traffic" && cidrIncludes(rule.source, INTERNET_PROBE)));
    sshHint = allTraffic
      ? "An All traffic rule from the internet also opens port 22. Remove it."
      : `SSH (22) is still open to the internet. Change its source to My IP (${dyn(LEARNER_IP)}/32) or delete the rule.`;
  }

  const reviewDone = Boolean(instance?.weekReviewed);
  const reviewHint =
    instance && !reviewDone && instance.dataMinutes >= WEEK_MINUTES ? "You have a week of data now. Choose 1w to see all of it." : null;

  const rightSized = Boolean(instance && RIGHT_SIZED_TYPES.includes(instance.type) && instance.state === "running");
  let sizeHint: string | null = null;
  if (instance && !rightSized) {
    if (instance.type === "t3.medium") {
      sizeHint = "t3.medium is still oversized for a server that never goes above 12% CPU. Choose t3.micro or t3.small.";
    } else if (RIGHT_SIZED_TYPES.includes(instance.type) && instance.state === "stopped") {
      sizeHint = "The new type is set, but the instance is stopped. Start it again so the website is back online.";
    } else if (RIGHT_SIZED_TYPES.includes(instance.type) && instance.state === "pending") {
      sizeHint = "The instance is starting. Choose Refresh to see it reach Running.";
    } else if (instance.blockedResize && instance.state === "running") {
      sizeHint = "You can only change the type of a stopped instance. Choose Instance state > Stop instance first.";
    }
  }

  const alarms = instance ? instanceAlarms(state, instance.id) : [];
  const alarmDone = alarms.some((alarm) => goodAlarm(state, alarm));
  let alarmHint: string | null = null;
  const draft = alarms[alarms.length - 1];
  if (draft && !alarmDone) {
    if (draft.metric !== "CPUUtilization") {
      alarmHint = "The alarm should watch CPU utilization.";
    } else if (draft.operator === "<" || draft.operator === "<=") {
      alarmHint = "The alarm should go off when CPU is high, so use > or >=.";
    } else if (draft.threshold < 70 || draft.threshold > 90) {
      alarmHint = `A threshold of ${dyn(draft.threshold)}% doesn't match the lab. Use 80%.`;
    } else {
      alarmHint = "The alarm has no email notification. Turn on Alarm notification and create a topic with your email.";
    }
  }

  return [
    {
      id: "launch-instance",
      title: "Launch the requested server",
      detail: `Your teammate asked for a ${REQUESTED_TYPE} "to be safe" for a small website. Launch it as requested with Amazon Linux, allow HTTP traffic from the internet, and refresh until it's Running.`,
      done: launched,
      hint: launchHint,
    },
    {
      id: "restrict-ssh",
      title: "Close SSH to the internet",
      detail: `In the instance's security group, edit the inbound rules so SSH (22) is limited to My IP (${LEARNER_IP}/32) or removed. Keep HTTP 80 open.`,
      done: sshDone,
      hint: sshHint,
    },
    {
      id: "review-cpu",
      title: "Review a week of CPU metrics",
      detail: "On the instance's Monitoring tab, fast-forward one week and view the 1w range. Note the average and maximum CPU utilization.",
      done: reviewDone,
      hint: reviewHint,
    },
    {
      id: "right-size",
      title: "Right-size the instance",
      detail: "Stop the instance, change its type to t3.micro or t3.small, then start it again. Compare the monthly prices.",
      done: rightSized,
      hint: sizeHint,
    },
    {
      id: "cpu-alarm",
      title: "Add a CPU alarm",
      detail: "From Actions > Monitor and troubleshoot > Manage CloudWatch alarms, alarm when average CPU utilization is >= 80% and email yourself.",
      done: alarmDone,
      hint: alarmHint,
    },
  ];
}

const money = (value: number) => `$${value.toFixed(2)}`;

export function ec2ProjectResources(state: Ec2State): ProjectResource[] {
  const instance = labInstance(state);
  if (!instance) {
    return [{ label: "EC2 instance", value: "None" }];
  }
  const groups = instanceGroups(state, instance);
  const rules = groups.flatMap((group) =>
    group.inbound.map((rule) => `${RULE_TYPES[rule.type].label} ${rule.portRange} from ${rule.source}`),
  );
  const week = cpuSeries(instance.dataMinutes, "1w");
  const before = monthlyCost(REQUESTED_TYPE);
  const after = monthlyCost(instance.type);
  const alarm = instanceAlarms(state, instance.id).find((item) => goodAlarm(state, item));
  return [
    { label: "EC2 instance", value: `${instance.name || instance.id} (${instance.id}), ${findAmi(instance.amiId)?.name ?? instance.amiId}` },
    { label: "Security group rules", value: rules.join("; ") || "None" },
    {
      label: "CPU utilization (1 week)",
      value: week.average === null ? "No data" : `Average ${week.average}%, maximum ${week.maximum}%`,
    },
    {
      label: "Right-sizing",
      value: `${REQUESTED_TYPE} (${money(before)}/month) to ${instance.type} (${money(after)}/month), saving ${money(before - after)}/month (simulated prices)`,
    },
    { label: "CloudWatch alarm", value: alarm ? `${describeAlarm(alarm)}, emails ${alarm.topic}` : "None" },
  ];
}
