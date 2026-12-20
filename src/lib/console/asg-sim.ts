import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon EC2 Auto Scaling, Elastic
 * Load Balancing, CloudWatch alarms and a simulated Availability Zone outage
 * that Lab 6 uses. Every action returns a new state or an error message worded
 * like the console's. Nothing here reads the clock: callers pass `now`.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const AZS = ["us-east-1a", "us-east-1b", "us-east-1c"];

export const DEFAULT_VPC = { id: "vpc-0b3c5d7e9f1a2b4c6", cidr: "172.31.0.0/16" };

export interface Subnet {
  id: string;
  az: string;
  cidr: string;
}

export const SUBNETS: Subnet[] = [
  { id: "subnet-0a1e2f3a4b5c6d7e8", az: "us-east-1a", cidr: "172.31.0.0/20" },
  { id: "subnet-0b2f3a4b5c6d7e8f9", az: "us-east-1b", cidr: "172.31.16.0/20" },
  { id: "subnet-0c3a4b5c6d7e8f9a0", az: "us-east-1c", cidr: "172.31.32.0/20" },
];

export const subnetFor = (az: string) => SUBNETS.find((subnet) => subnet.az === az)!;

export const LAUNCH_TEMPLATE = {
  id: "lt-0d4e6f8a0b2c4e6f8",
  name: "web-server-template",
  defaultVersion: 1,
  latestVersion: 1,
  ami: "ami-0a7d80731ae1b2435",
  amiName: "Amazon Linux 2023 AMI",
  instanceType: "t3.micro",
  securityGroup: "sg-0e1f2a3b4c5d6e7f8 (web-server-sg)",
  description: "Web server: installs Apache and serves the app on port 80",
  createdAt: "2026-01-05T09:00:00.000Z",
};

/** Simulated On-Demand price for the template's instance type. */
export const INSTANCE_PRICE = 0.0104;

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type Lifecycle = "InService" | "Terminating";

export interface AsgInstance {
  id: string;
  az: string;
  lifecycle: Lifecycle;
  health: "Healthy" | "Unhealthy";
  /** Stopped by the simulated power interruption. */
  impaired: boolean;
}

export interface Activity {
  id: string;
  status: "Successful" | "Failed";
  description: string;
  cause: string;
  start: string;
  end: string;
}

export type MetricType = "ASGAverageCPUUtilization" | "ASGAverageNetworkIn" | "ASGAverageNetworkOut" | "ALBRequestCountPerTarget";

export const METRIC_TYPES: Array<{ value: MetricType; label: string }> = [
  { value: "ASGAverageCPUUtilization", label: "Average CPU utilization" },
  { value: "ASGAverageNetworkIn", label: "Average network in (bytes)" },
  { value: "ASGAverageNetworkOut", label: "Average network out (bytes)" },
  { value: "ALBRequestCountPerTarget", label: "Application Load Balancer request count per target" },
];

export const metricLabel = (metric: MetricType) => METRIC_TYPES.find((item) => item.value === metric)!.label;

export type PolicyType = "TargetTrackingScaling" | "StepScaling" | "SimpleScaling";

export const POLICY_TYPE_LABELS: Record<PolicyType, string> = {
  TargetTrackingScaling: "Target tracking scaling",
  StepScaling: "Step scaling",
  SimpleScaling: "Simple scaling",
};

export interface ScalingPolicy {
  name: string;
  type: PolicyType;
  metric: MetricType;
  target: number;
  warmup: number;
  disableScaleIn: boolean;
}

export type MaintenancePolicy = "none" | "launch-before-terminating" | "terminate-and-launch";

export interface AutoScalingGroup {
  name: string;
  arn: string;
  launchTemplateVersion: "Default" | "Latest";
  azs: string[];
  distribution: "balanced-best-effort" | "balanced-only";
  desired: number;
  min: number;
  max: number;
  healthCheckType: "EC2" | "ELB";
  gracePeriod: number;
  targetGroups: string[];
  policies: ScalingPolicy[];
  maintenancePolicy: MaintenancePolicy;
  instances: AsgInstance[];
  activities: Activity[];
  createdAt: string;
}

export interface TargetGroup {
  name: string;
  arn: string;
  protocol: "HTTP" | "TCP";
  port: number;
  healthCheckPath: string;
  loadBalancer: string | null;
  createdAt: string;
}

export interface LoadBalancer {
  name: string;
  arn: string;
  dnsName: string;
  type: "application" | "network";
  scheme: "internet-facing" | "internal";
  azs: string[];
  listenerProtocol: "HTTP" | "TCP";
  listenerPort: number;
  targetGroup: string;
  createdAt: string;
}

export interface SnsTopic {
  name: string;
  arn: string;
  emails: string[];
}

export type Comparison =
  | "GreaterThanThreshold"
  | "GreaterThanOrEqualToThreshold"
  | "LessThanThreshold"
  | "LessThanOrEqualToThreshold";

export const COMPARISONS: Array<{ value: Comparison; label: string; symbol: string }> = [
  { value: "GreaterThanThreshold", label: "Greater", symbol: ">" },
  { value: "GreaterThanOrEqualToThreshold", label: "Greater/Equal", symbol: ">=" },
  { value: "LessThanOrEqualToThreshold", label: "Lower/Equal", symbol: "<=" },
  { value: "LessThanThreshold", label: "Lower", symbol: "<" },
];

export type ElbMetric = "UnHealthyHostCount" | "HealthyHostCount" | "RequestCount" | "TargetResponseTime";
export const ELB_METRICS: ElbMetric[] = ["UnHealthyHostCount", "HealthyHostCount", "RequestCount", "TargetResponseTime"];

export type Statistic = "Average" | "Minimum" | "Maximum" | "Sum" | "SampleCount";
export const STATISTICS: Statistic[] = ["Average", "Minimum", "Maximum", "Sum", "SampleCount"];

export type AlarmState = "OK" | "ALARM" | "INSUFFICIENT_DATA";
export const ALARM_STATE_LABELS: Record<AlarmState, string> = {
  OK: "OK",
  ALARM: "In alarm",
  INSUFFICIENT_DATA: "Insufficient data",
};

export interface Alarm {
  name: string;
  description: string;
  metric: ElbMetric;
  loadBalancer: string;
  targetGroup: string;
  statistic: Statistic;
  period: number;
  comparison: Comparison;
  threshold: number;
  notifications: Array<{ state: AlarmState; topic: string }>;
  createdAt: string;
}

export interface Experiment {
  id: string;
  az: string;
  state: "running" | "stopped";
  /** Instances the power interruption stopped. */
  affected: number;
  startedAt: string;
  endedAt: string | null;
}

export interface SiteCheck {
  loadBalancer: string;
  experimentId: string | null;
  status: 200 | 503;
}

export interface AsgState {
  groups: AutoScalingGroup[];
  loadBalancers: LoadBalancer[];
  targetGroups: TargetGroup[];
  topics: SnsTopic[];
  alarms: Alarm[];
  experiments: Experiment[];
  siteChecks: SiteCheck[];
  /** Counter for deterministic instance, activity and experiment IDs. */
  seq: number;
}

export type AsgResult = { ok: true; state: AsgState } | { ok: false; error: string };

export function createInitialAsgState(): AsgState {
  return { groups: [], loadBalancers: [], targetGroups: [], topics: [], alarms: [], experiments: [], siteChecks: [], seq: 0 };
}

const ok = (state: AsgState): AsgResult => ({ ok: true, state });
const fail = (error: string): AsgResult => ({ ok: false, error });

/* ---------------------------------------------------------------------- */
/* IDs and lookups                                                        */
/* ---------------------------------------------------------------------- */

const hex = (value: number, length: number) => (value >>> 0).toString(16).padStart(length, "0").slice(-length);

export function instanceId(n: number): string {
  return `i-0${hex(Math.imul(n + 1, 2654435761), 8)}${hex(Math.imul(n + 7, 2246822519), 8)}`;
}

function activityId(n: number): string {
  return `${hex(Math.imul(n + 3, 2654435761), 8)}-${hex(Math.imul(n + 5, 40503), 4)}-${hex(Math.imul(n + 11, 2246822519), 4)}`;
}

function nameHash(name: string): number {
  let hash = 7;
  for (const char of name) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return hash >>> 0;
}

export const lbArn = (name: string, type: LoadBalancer["type"]) =>
  `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT_ID}:loadbalancer/${type === "application" ? "app" : "net"}/${name}/${hex(nameHash(name), 8)}${hex(nameHash(`${name}x`), 8)}`;
export const tgArn = (name: string) =>
  `arn:aws:elasticloadbalancing:${REGION}:${ACCOUNT_ID}:targetgroup/${name}/${hex(nameHash(`tg-${name}`), 8)}${hex(nameHash(`tg-${name}y`), 8)}`;
export const asgArn = (name: string) =>
  `arn:aws:autoscaling:${REGION}:${ACCOUNT_ID}:autoScalingGroup:${hex(nameHash(name), 8)}-${hex(nameHash(`${name}a`), 4)}:autoScalingGroupName/${name}`;
export const topicArn = (name: string) => `arn:aws:sns:${REGION}:${ACCOUNT_ID}:${name}`;
export const lbDnsName = (name: string, type: LoadBalancer["type"]) =>
  type === "application"
    ? `${name}-${(nameHash(name) % 900000000) + 100000000}.${REGION}.elb.amazonaws.com`
    : `${name}-${hex(nameHash(name), 8)}${hex(nameHash(`${name}n`), 8)}.elb.${REGION}.amazonaws.com`;

export const findGroup = (state: AsgState, name: string) => state.groups.find((group) => group.name === name);
export const findLoadBalancer = (state: AsgState, name: string) => state.loadBalancers.find((lb) => lb.name === name);
export const findTargetGroup = (state: AsgState, name: string) => state.targetGroups.find((tg) => tg.name === name);
export const findAlarm = (state: AsgState, name: string) => state.alarms.find((alarm) => alarm.name === name);

export const runningExperiment = (state: AsgState) => state.experiments.find((experiment) => experiment.state === "running");
export const impairedAz = (state: AsgState) => runningExperiment(state)?.az ?? null;

export const activeInstances = (group: AutoScalingGroup) => group.instances.filter((instance) => instance.lifecycle === "InService");

/* ---------------------------------------------------------------------- */
/* Validation                                                             */
/* ---------------------------------------------------------------------- */

export function validateGroupName(state: AsgState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Auto Scaling group name is required.";
  }
  if (value.length > 255 || value.includes(":") || !/^[\x20-\x7e]+$/.test(value)) {
    return "The name can have up to 255 characters, and can't include a colon (:).";
  }
  if (findGroup(state, value)) {
    return `An Auto Scaling group named ${value} already exists. Enter a different name.`;
  }
  return null;
}

const ELB_NAME = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,30}[a-zA-Z0-9])?$/;

export function validateLoadBalancerName(state: AsgState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Load balancer name is required.";
  }
  if (!ELB_NAME.test(value) || value.toLowerCase().startsWith("internal-")) {
    return "A load balancer name can have up to 32 alphanumeric characters and hyphens, can't begin or end with a hyphen, and can't begin with \"internal-\".";
  }
  if (findLoadBalancer(state, value)) {
    return `A load balancer with the name '${value}' already exists.`;
  }
  return null;
}

export function validateTargetGroupName(state: AsgState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Target group name is required.";
  }
  if (!ELB_NAME.test(value)) {
    return "A target group name can have up to 32 alphanumeric characters and hyphens, and can't begin or end with a hyphen.";
  }
  if (findTargetGroup(state, value)) {
    return `A target group with the name '${value}' already exists.`;
  }
  return null;
}

export function validateCapacity(desired: number, min: number, max: number): string | null {
  if (![desired, min, max].every((value) => Number.isInteger(value) && value >= 0)) {
    return "Capacity values must be whole numbers of 0 or more.";
  }
  if (min > max) {
    return "Min desired capacity must be less than or equal to max desired capacity.";
  }
  if (desired < min || desired > max) {
    return "Desired capacity must be greater than or equal to the min desired capacity and less than or equal to the max desired capacity.";
  }
  if (max > 10) {
    return "This sandbox account allows a max desired capacity of up to 10 instances.";
  }
  return null;
}

export function validateGracePeriod(value: number): string | null {
  return Number.isInteger(value) && value >= 0 && value <= 7200
    ? null
    : "Health check grace period must be a whole number of seconds from 0 to 7200.";
}

export interface PolicyInput {
  name: string;
  type: PolicyType;
  metric: MetricType;
  target: number;
  warmup: number;
  disableScaleIn: boolean;
}

export function validatePolicy(
  group: Pick<AutoScalingGroup, "policies" | "targetGroups">,
  policy: PolicyInput,
): string | null {
  const name = policy.name.trim();
  if (!name) {
    return "Scaling policy name is required.";
  }
  if (name.length > 255) {
    return "The scaling policy name can have up to 255 characters.";
  }
  if (group.policies.some((item) => item.name === name)) {
    return `A scaling policy named ${name} already exists for this group.`;
  }
  if (policy.type !== "TargetTrackingScaling") {
    return `${POLICY_TYPE_LABELS[policy.type]} policies need an existing CloudWatch alarm, and this account has none for the group. Choose Target tracking scaling, which creates and manages its alarms for you.`;
  }
  if (policy.metric === "ALBRequestCountPerTarget" && group.targetGroups.length === 0) {
    return "Application Load Balancer request count per target needs the group to be attached to a load balancer target group.";
  }
  if (!Number.isFinite(policy.target) || policy.target <= 0) {
    return "Target value must be a number greater than 0.";
  }
  if (policy.metric === "ASGAverageCPUUtilization" && policy.target > 100) {
    return "CPU utilization target value must be 100 or less.";
  }
  if (!Number.isInteger(policy.warmup) || policy.warmup < 0) {
    return "Instance warmup must be a whole number of seconds, 0 or more.";
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Capacity: launching, terminating and rebalancing                       */
/* ---------------------------------------------------------------------- */

interface Work {
  state: AsgState;
  group: AutoScalingGroup;
}

function nextSeq(work: Work): number {
  work.state = { ...work.state, seq: work.state.seq + 1 };
  return work.state.seq;
}

function log(work: Work, entry: Omit<Activity, "id" | "end"> & { end?: string }) {
  const id = activityId(nextSeq(work));
  work.group = { ...work.group, activities: [{ id, end: entry.end ?? entry.start, ...entry }, ...work.group.activities] };
}

function countByAz(group: AutoScalingGroup): Map<string, number> {
  const counts = new Map(group.azs.map((az) => [az, 0]));
  for (const instance of activeInstances(group)) {
    counts.set(instance.az, (counts.get(instance.az) ?? 0) + 1);
  }
  return counts;
}

function launchOne(work: Work, impaired: string | null, now: string, cause: string): boolean {
  const counts = countByAz(work.group);
  const candidates = work.group.azs.filter((az) => az !== impaired);
  if (candidates.length === 0) {
    log(work, {
      status: "Failed",
      description: "Launching a new EC2 instance. Status Reason: The Availability Zone is impaired.",
      cause: `At ${now} an instance launch failed. ${impaired} isn't accepting launches (simulated power interruption), and the group has no other Availability Zones.`,
      start: now,
    });
    return false;
  }
  const az = candidates.reduce((best, item) => ((counts.get(item) ?? 0) < (counts.get(best) ?? 0) ? item : best));
  const id = instanceId(nextSeq(work));
  work.group = {
    ...work.group,
    instances: [...work.group.instances, { id, az, lifecycle: "InService", health: "Healthy", impaired: false }],
  };
  log(work, { status: "Successful", description: `Launching a new EC2 instance: ${id}`, cause, start: now });
  return true;
}

function terminateOne(work: Work, now: string, cause: (id: string) => string, onlyAz?: string) {
  const counts = countByAz(work.group);
  const active = activeInstances(work.group).filter((instance) => !onlyAz || instance.az === onlyAz);
  if (active.length === 0) {
    return;
  }
  // Default termination policy: pick the Availability Zone with the most instances.
  const busiest = Math.max(...active.map((instance) => counts.get(instance.az) ?? 0));
  const victim = [...active].reverse().find((instance) => (counts.get(instance.az) ?? 0) === busiest)!;
  work.group = { ...work.group, instances: work.group.instances.filter((instance) => instance.id !== victim.id) };
  log(work, { status: "Successful", description: `Terminating EC2 instance: ${victim.id}`, cause: cause(victim.id), start: now });
}

/** Launches or terminates instances until the group matches its desired capacity. */
function reconcile(work: Work, impaired: string | null, now: string, reason: string) {
  let running = activeInstances(work.group).length;
  const from = running;
  while (running < work.group.desired) {
    const launched = launchOne(
      work,
      impaired,
      now,
      `At ${now} ${reason} At ${now} an instance was started in response to a difference between desired and running capacity, increasing the capacity from ${from} to ${work.group.desired}.`,
    );
    if (!launched) {
      break;
    }
    running += 1;
  }
  while (running > work.group.desired) {
    terminateOne(
      work,
      now,
      () =>
        `At ${now} ${reason} At ${now} an instance was taken out of service in response to a difference between desired and actual capacity, shrinking the capacity from ${from} to ${work.group.desired}.`,
    );
    running -= 1;
  }
}

/** Moves instances out of Availability Zones the group no longer uses and evens out the rest. */
function rebalance(work: Work, impaired: string | null, now: string) {
  const usable = work.group.azs.filter((az) => az !== impaired);
  if (usable.length === 0) {
    return;
  }
  const cause = `At ${now} instances were launched to balance instances in zones ${usable.join(" ")} with other zones resulting in more than desired number of instances in the group.`;
  for (const instance of activeInstances(work.group).filter((item) => !work.group.azs.includes(item.az))) {
    launchOne(work, impaired, now, cause);
    work.group = { ...work.group, instances: work.group.instances.filter((item) => item.id !== instance.id) };
    log(work, {
      status: "Successful",
      description: `Terminating EC2 instance: ${instance.id}`,
      cause: `At ${now} an instance was taken out of service because ${instance.az} was removed from the group's Availability Zones.`,
      start: now,
    });
  }
  for (let guard = 0; guard < 20; guard += 1) {
    const counts = countByAz(work.group);
    const values = usable.map((az) => counts.get(az) ?? 0);
    const most = Math.max(...values);
    const least = Math.min(...values);
    if (most - least <= 1) {
      break;
    }
    const heavyAz = usable.find((az) => (counts.get(az) ?? 0) === most)!;
    launchOne(work, impaired, now, cause);
    terminateOne(
      work,
      now,
      () => `At ${now} an instance was taken out of service in response to an Availability Zone rebalancing operation.`,
      heavyAz,
    );
  }
}

function saveGroup(state: AsgState, group: AutoScalingGroup): AsgState {
  return { ...state, groups: state.groups.map((item) => (item.name === group.name ? group : item)) };
}

/* ---------------------------------------------------------------------- */
/* Auto Scaling groups                                                    */
/* ---------------------------------------------------------------------- */

export interface CreateGroupInput {
  name: string;
  launchTemplateVersion: "Default" | "Latest";
  azs: string[];
  distribution: "balanced-best-effort" | "balanced-only";
  lbMode: "none" | "existing" | "new";
  existingTargetGroup: string;
  newLb: {
    type: "application" | "network";
    name: string;
    scheme: "internet-facing" | "internal";
    targetGroupName: string;
  };
  elbHealthChecks: boolean;
  gracePeriod: number;
  desired: number;
  min: number;
  max: number;
  policyMode: "none" | "target-tracking";
  policy: PolicyInput;
  maintenancePolicy: MaintenancePolicy;
}

export const CREATE_GROUP_STEPS = [
  "Choose launch template",
  "Choose instance launch options",
  "Integrate with other services - optional",
  "Configure group size and scaling - optional",
  "Add notifications - optional",
  "Add tags - optional",
  "Review",
];

export function defaultCreateGroupInput(): CreateGroupInput {
  return {
    name: "",
    launchTemplateVersion: "Default",
    azs: [],
    distribution: "balanced-best-effort",
    lbMode: "none",
    existingTargetGroup: "",
    newLb: { type: "application", name: "", scheme: "internet-facing", targetGroupName: "" },
    elbHealthChecks: false,
    gracePeriod: 300,
    desired: 1,
    min: 1,
    max: 1,
    policyMode: "none",
    policy: { name: "Target Tracking Policy", type: "TargetTrackingScaling", metric: "ASGAverageCPUUtilization", target: 50, warmup: 300, disableScaleIn: false },
    maintenancePolicy: "none",
  };
}

export function validateCreateGroupStep(state: AsgState, input: CreateGroupInput, step: number): string | null {
  if (step === 0) {
    return validateGroupName(state, input.name);
  }
  if (step === 1) {
    return input.azs.length === 0 ? "Select at least one Availability Zone and subnet." : null;
  }
  if (step === 2) {
    if (input.lbMode === "existing" && !findTargetGroup(state, input.existingTargetGroup)) {
      return "Choose a target group from your load balancer target groups.";
    }
    if (input.lbMode === "new") {
      const lbError = validateLoadBalancerName(state, input.newLb.name);
      if (lbError) {
        return lbError;
      }
      if (input.newLb.type === "application" && input.azs.length < 2) {
        return "At least two subnets in two different Availability Zones must be specified for an Application Load Balancer. Go back to step 2 and select another Availability Zone.";
      }
      const tgError = validateTargetGroupName(state, input.newLb.targetGroupName);
      if (tgError) {
        return tgError;
      }
    }
    return validateGracePeriod(input.gracePeriod);
  }
  if (step === 3) {
    const capacity = validateCapacity(input.desired, input.min, input.max);
    if (capacity) {
      return capacity;
    }
    if (input.policyMode === "target-tracking") {
      const attached = input.lbMode === "none" ? [] : ["pending"];
      return validatePolicy({ policies: [], targetGroups: attached }, {
        ...input.policy,
        type: "TargetTrackingScaling",
      });
    }
  }
  return null;
}

export function createGroup(state: AsgState, input: CreateGroupInput, now: string): AsgResult {
  for (let step = 0; step < CREATE_GROUP_STEPS.length; step += 1) {
    const error = validateCreateGroupStep(state, input, step);
    if (error) {
      return fail(error);
    }
  }
  const name = input.name.trim();
  let next = state;
  let targetGroups: string[] = [];
  if (input.lbMode === "existing") {
    targetGroups = [input.existingTargetGroup];
  }
  if (input.lbMode === "new") {
    const lbName = input.newLb.name.trim();
    const tgName = input.newLb.targetGroupName.trim();
    const protocol = input.newLb.type === "application" ? "HTTP" : "TCP";
    next = {
      ...next,
      targetGroups: [...next.targetGroups, { name: tgName, arn: tgArn(tgName), protocol, port: 80, healthCheckPath: "/", loadBalancer: lbName, createdAt: now }],
      loadBalancers: [
        ...next.loadBalancers,
        {
          name: lbName,
          arn: lbArn(lbName, input.newLb.type),
          dnsName: lbDnsName(lbName, input.newLb.type),
          type: input.newLb.type,
          scheme: input.newLb.scheme,
          azs: [...input.azs],
          listenerProtocol: protocol,
          listenerPort: 80,
          targetGroup: tgName,
          createdAt: now,
        },
      ],
    };
    targetGroups = [tgName];
  }
  const group: AutoScalingGroup = {
    name,
    arn: asgArn(name),
    launchTemplateVersion: input.launchTemplateVersion,
    azs: AZS.filter((az) => input.azs.includes(az)),
    distribution: input.distribution,
    desired: input.desired,
    min: input.min,
    max: input.max,
    healthCheckType: input.lbMode !== "none" && input.elbHealthChecks ? "ELB" : "EC2",
    gracePeriod: input.gracePeriod,
    targetGroups,
    policies:
      input.policyMode === "target-tracking"
        ? [{ ...input.policy, name: input.policy.name.trim(), type: "TargetTrackingScaling" }]
        : [],
    maintenancePolicy: input.maintenancePolicy,
    instances: [],
    activities: [],
    createdAt: now,
  };
  const work: Work = { state: { ...next, groups: [...next.groups, group] }, group };
  reconcile(work, impairedAz(state), now, `a user request created an AutoScalingGroup changing the desired capacity from 0 to ${input.desired}.`);
  return ok(saveGroup(work.state, work.group));
}

export function deleteGroup(state: AsgState, name: string): AsgResult {
  if (!findGroup(state, name)) {
    return fail(`The Auto Scaling group ${name} doesn't exist.`);
  }
  return ok({ ...state, groups: state.groups.filter((group) => group.name !== name) });
}

function withGroup(state: AsgState, name: string, change: (work: Work) => string | null): AsgResult {
  const group = findGroup(state, name);
  if (!group) {
    return fail(`The Auto Scaling group ${name} doesn't exist.`);
  }
  const work: Work = { state, group };
  const error = change(work);
  if (error) {
    return fail(error);
  }
  return ok(saveGroup(work.state, work.group));
}

export function updateGroupSize(state: AsgState, name: string, size: { desired: number; min: number; max: number }, now: string): AsgResult {
  return withGroup(state, name, (work) => {
    const error = validateCapacity(size.desired, size.min, size.max);
    if (error) {
      return error;
    }
    const from = work.group.desired;
    work.group = { ...work.group, ...size };
    reconcile(
      work,
      impairedAz(work.state),
      now,
      `a user request update of AutoScalingGroup constraints to min: ${size.min}, max: ${size.max}, desired: ${size.desired} changing the desired capacity from ${from} to ${size.desired}.`,
    );
    return null;
  });
}

export function updateGroupNetwork(state: AsgState, name: string, azs: string[], now: string): AsgResult {
  return withGroup(state, name, (work) => {
    if (azs.length === 0) {
      return "Select at least one Availability Zone and subnet.";
    }
    const lbs = work.group.targetGroups
      .map((tg) => findTargetGroup(work.state, tg)?.loadBalancer)
      .map((lb) => (lb ? findLoadBalancer(work.state, lb) : undefined));
    const missing = lbs.find((lb) => lb && !azs.every((az) => lb.azs.includes(az)));
    work.group = { ...work.group, azs: AZS.filter((az) => azs.includes(az)) };
    if (missing) {
      // The load balancer follows the group's subnets in this lab.
      work.state = {
        ...work.state,
        loadBalancers: work.state.loadBalancers.map((lb) =>
          lb.name === missing.name ? { ...lb, azs: AZS.filter((az) => lb.azs.includes(az) || azs.includes(az)) } : lb,
        ),
      };
    }
    rebalance(work, impairedAz(work.state), now);
    reconcile(work, impairedAz(work.state), now, "a user request updated the group's Availability Zones.");
    return null;
  });
}

export function setGroupTargetGroups(state: AsgState, name: string, targetGroups: string[]): AsgResult {
  return withGroup(state, name, (work) => {
    const unknown = targetGroups.find((tg) => !findTargetGroup(work.state, tg));
    if (unknown) {
      return `The target group ${unknown} doesn't exist.`;
    }
    work.group = {
      ...work.group,
      targetGroups: [...targetGroups],
      healthCheckType: targetGroups.length === 0 ? "EC2" : work.group.healthCheckType,
    };
    return null;
  });
}

export function setGroupHealthChecks(state: AsgState, name: string, input: { elb: boolean; gracePeriod: number }): AsgResult {
  return withGroup(state, name, (work) => {
    const error = validateGracePeriod(input.gracePeriod);
    if (error) {
      return error;
    }
    if (input.elb && work.group.targetGroups.length === 0) {
      return "Elastic Load Balancing health checks need the group to be attached to a load balancer target group. Edit Load balancing first.";
    }
    work.group = { ...work.group, healthCheckType: input.elb ? "ELB" : "EC2", gracePeriod: input.gracePeriod };
    return null;
  });
}

export function createScalingPolicy(state: AsgState, name: string, policy: PolicyInput): AsgResult {
  return withGroup(state, name, (work) => {
    const error = validatePolicy(work.group, policy);
    if (error) {
      return error;
    }
    work.group = { ...work.group, policies: [...work.group.policies, { ...policy, name: policy.name.trim() }] };
    return null;
  });
}

export function deleteScalingPolicy(state: AsgState, name: string, policyName: string): AsgResult {
  return withGroup(state, name, (work) => {
    work.group = { ...work.group, policies: work.group.policies.filter((policy) => policy.name !== policyName) };
    return null;
  });
}

/* ---------------------------------------------------------------------- */
/* Load balancers and target groups                                       */
/* ---------------------------------------------------------------------- */

export function createTargetGroup(state: AsgState, input: { name: string; healthCheckPath: string }, now: string): AsgResult {
  const error = validateTargetGroupName(state, input.name);
  if (error) {
    return fail(error);
  }
  const path = input.healthCheckPath.trim() || "/";
  if (!path.startsWith("/")) {
    return fail("The health check path must begin with a '/' character.");
  }
  const name = input.name.trim();
  return ok({
    ...state,
    targetGroups: [...state.targetGroups, { name, arn: tgArn(name), protocol: "HTTP", port: 80, healthCheckPath: path, loadBalancer: null, createdAt: now }],
  });
}

export function createLoadBalancer(
  state: AsgState,
  input: { name: string; scheme: "internet-facing" | "internal"; azs: string[]; targetGroup: string },
  now: string,
): AsgResult {
  const error = validateLoadBalancerName(state, input.name);
  if (error) {
    return fail(error);
  }
  if (input.azs.length < 2) {
    return fail("At least two subnets in two different Availability Zones must be specified.");
  }
  const tg = findTargetGroup(state, input.targetGroup);
  if (!tg) {
    return fail("Select a target group for the listener's default action.");
  }
  if (tg.loadBalancer) {
    return fail(`The target group ${tg.name} is already used by load balancer ${tg.loadBalancer}. Choose another target group.`);
  }
  const name = input.name.trim();
  return ok({
    ...state,
    targetGroups: state.targetGroups.map((item) => (item.name === tg.name ? { ...item, loadBalancer: name } : item)),
    loadBalancers: [
      ...state.loadBalancers,
      {
        name,
        arn: lbArn(name, "application"),
        dnsName: lbDnsName(name, "application"),
        type: "application",
        scheme: input.scheme,
        azs: AZS.filter((az) => input.azs.includes(az)),
        listenerProtocol: "HTTP",
        listenerPort: 80,
        targetGroup: tg.name,
        createdAt: now,
      },
    ],
  });
}

export type TargetHealth = "healthy" | "unhealthy" | "draining" | "unused";

export interface Target {
  id: string;
  port: number;
  az: string;
  health: TargetHealth;
  details: string;
  group: string;
}

/** The targets the Auto Scaling groups registered in a target group, with their health. */
export function targetsFor(state: AsgState, tgName: string): Target[] {
  const tg = findTargetGroup(state, tgName);
  if (!tg) {
    return [];
  }
  return state.groups
    .filter((group) => group.targetGroups.includes(tg.name))
    .flatMap((group) =>
      group.instances.map((instance): Target => {
        if (!tg.loadBalancer) {
          return { id: instance.id, port: tg.port, az: instance.az, health: "unused", details: "Target group is not configured to receive traffic from the load balancer", group: group.name };
        }
        if (instance.impaired) {
          return { id: instance.id, port: tg.port, az: instance.az, health: "unhealthy", details: "Request timed out", group: group.name };
        }
        return { id: instance.id, port: tg.port, az: instance.az, health: "healthy", details: "", group: group.name };
      }),
    );
}

export function loadBalancerTargets(state: AsgState, lbName: string): Target[] {
  const lb = findLoadBalancer(state, lbName);
  return lb ? targetsFor(state, lb.targetGroup) : [];
}

export type SiteResponse =
  | { status: 200; instance: string; az: string }
  | { status: 503; reason: string };

export function siteResponse(state: AsgState, lbName: string): SiteResponse {
  const targets = loadBalancerTargets(state, lbName);
  const healthy = targets.filter((target) => target.health === "healthy");
  if (healthy.length === 0) {
    return {
      status: 503,
      reason:
        targets.length === 0
          ? "The target group has no registered targets. Attach the Auto Scaling group to the load balancer's target group."
          : "Every registered target is unhealthy, so the load balancer has nowhere to send the request.",
    };
  }
  const pick = healthy[state.siteChecks.length % healthy.length];
  return { status: 200, instance: pick.id, az: pick.az };
}

/** Opens the load balancer's DNS name in the simulated browser and records the visit. */
export function openSite(state: AsgState, lbName: string): { state: AsgState; response: SiteResponse } {
  const response = siteResponse(state, lbName);
  const check: SiteCheck = { loadBalancer: lbName, experimentId: runningExperiment(state)?.id ?? null, status: response.status };
  return { state: { ...state, siteChecks: [...state.siteChecks, check] }, response };
}

/* ---------------------------------------------------------------------- */
/* Simulated Availability Zone power interruption                         */
/* ---------------------------------------------------------------------- */

export function startExperiment(state: AsgState, az: string, now: string): AsgResult {
  if (!AZS.includes(az)) {
    return fail("Choose an Availability Zone.");
  }
  if (runningExperiment(state)) {
    return fail("An experiment is already running. Stop it before you start another one.");
  }
  let next: AsgState = { ...state, seq: state.seq + 1 };
  const id = `EXP${hex(Math.imul(next.seq + 13, 2654435761), 8).toUpperCase()}${hex(Math.imul(next.seq + 17, 40503), 4).toUpperCase()}`;
  let affected = 0;
  for (const original of next.groups) {
    const work: Work = { state: next, group: original };
    const hit = activeInstances(work.group).filter((instance) => instance.az === az);
    affected += hit.length;
    for (const instance of hit) {
      work.group = {
        ...work.group,
        instances: work.group.instances.map((item) =>
          item.id === instance.id ? { ...item, lifecycle: "Terminating", health: "Unhealthy", impaired: true } : item,
        ),
      };
      log(work, {
        status: "Successful",
        description: `Terminating EC2 instance: ${instance.id}`,
        cause:
          work.group.healthCheckType === "ELB"
            ? `At ${now} an instance was taken out of service in response to an ELB system health check failure.`
            : `At ${now} an instance was taken out of service in response to an EC2 instance status checks failure.`,
        start: now,
      });
    }
    if (hit.length > 0) {
      reconcile(work, az, now, "an instance was found unhealthy.");
    }
    next = saveGroup(work.state, work.group);
  }
  return ok({ ...next, experiments: [{ id, az, state: "running", affected, startedAt: now, endedAt: null }, ...next.experiments] });
}

export function stopExperiment(state: AsgState, now: string): AsgResult {
  const experiment = runningExperiment(state);
  if (!experiment) {
    return fail("No experiment is running.");
  }
  let next: AsgState = {
    ...state,
    experiments: state.experiments.map((item) => (item.id === experiment.id ? { ...item, state: "stopped", endedAt: now } : item)),
  };
  for (const original of next.groups) {
    const work: Work = { state: next, group: { ...original, instances: original.instances.filter((instance) => !instance.impaired) } };
    rebalance(work, null, now);
    reconcile(work, null, now, "the Availability Zone recovered.");
    next = saveGroup(work.state, work.group);
  }
  return ok(next);
}

/* ---------------------------------------------------------------------- */
/* SNS topics and CloudWatch alarms                                       */
/* ---------------------------------------------------------------------- */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createTopic(state: AsgState, input: { name: string; emails: string }): AsgResult {
  const name = input.name.trim();
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(name)) {
    return fail("Topic names can include only uppercase and lowercase ASCII letters, numbers, underscores, and hyphens, and must be between 1 and 256 characters long.");
  }
  if (state.topics.some((topic) => topic.name === name)) {
    return fail(`A topic named ${name} already exists. Choose Select an existing SNS topic.`);
  }
  const emails = input.emails
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (emails.length === 0) {
    return fail("Enter at least one email endpoint.");
  }
  const bad = emails.find((email) => !EMAIL.test(email));
  if (bad) {
    return fail(`${bad} isn't a valid email address.`);
  }
  return ok({ ...state, topics: [...state.topics, { name, arn: topicArn(name), emails }] });
}

export interface CreateAlarmInput {
  metric: ElbMetric | null;
  loadBalancer: string;
  targetGroup: string;
  statistic: Statistic;
  period: number;
  comparison: Comparison;
  threshold: string;
  notifications: Array<{ state: AlarmState; topic: string }>;
  name: string;
  description: string;
}

export const CREATE_ALARM_STEPS = ["Specify metric and conditions", "Configure actions", "Add name and description", "Preview and create"];

export function validateAlarmStep(state: AsgState, input: CreateAlarmInput, step: number): string | null {
  if (step === 0) {
    if (!input.metric) {
      return "Select a metric.";
    }
    if (input.threshold.trim() === "" || !Number.isFinite(Number(input.threshold))) {
      return "The threshold must be a number.";
    }
  }
  if (step === 1) {
    const missing = input.notifications.find((item) => !state.topics.some((topic) => topic.name === item.topic));
    if (missing) {
      return "Select an SNS topic for the notification, or choose Create topic to finish creating the new one.";
    }
  }
  if (step === 2) {
    const name = input.name.trim();
    if (!name) {
      return "Alarm name is required.";
    }
    if (name.length > 255) {
      return "The alarm name can have up to 255 characters.";
    }
    if (findAlarm(state, name)) {
      return `An alarm named ${name} already exists.`;
    }
  }
  return null;
}

export function createAlarm(state: AsgState, input: CreateAlarmInput, now: string): AsgResult {
  for (let step = 0; step < CREATE_ALARM_STEPS.length; step += 1) {
    const error = validateAlarmStep(state, input, step);
    if (error) {
      return fail(error);
    }
  }
  const alarm: Alarm = {
    name: input.name.trim(),
    description: input.description.trim(),
    metric: input.metric!,
    loadBalancer: input.loadBalancer,
    targetGroup: input.targetGroup,
    statistic: input.statistic,
    period: input.period,
    comparison: input.comparison,
    threshold: Number(input.threshold),
    notifications: input.notifications.map((item) => ({ ...item })),
    createdAt: now,
  };
  return ok({ ...state, alarms: [...state.alarms, alarm] });
}

export function deleteAlarm(state: AsgState, name: string): AsgResult {
  return ok({ ...state, alarms: state.alarms.filter((alarm) => alarm.name !== name) });
}

/** The metric's current value for an alarm's load balancer and target group, or null with no data. */
export function metricValue(state: AsgState, metric: ElbMetric, tgName: string): number | null {
  const targets = targetsFor(state, tgName).filter((target) => target.health !== "unused");
  if (targets.length === 0) {
    return null;
  }
  switch (metric) {
    case "UnHealthyHostCount":
      return targets.filter((target) => target.health === "unhealthy").length;
    case "HealthyHostCount":
      return targets.filter((target) => target.health === "healthy").length;
    case "RequestCount":
      return state.siteChecks.length;
    case "TargetResponseTime":
      return 0.004;
  }
}

function compare(value: number, comparison: Comparison, threshold: number): boolean {
  switch (comparison) {
    case "GreaterThanThreshold":
      return value > threshold;
    case "GreaterThanOrEqualToThreshold":
      return value >= threshold;
    case "LessThanThreshold":
      return value < threshold;
    case "LessThanOrEqualToThreshold":
      return value <= threshold;
  }
}

export function alarmState(state: AsgState, alarm: Alarm): AlarmState {
  const value = metricValue(state, alarm.metric, alarm.targetGroup);
  if (value === null) {
    return "INSUFFICIENT_DATA";
  }
  return compare(value, alarm.comparison, alarm.threshold) ? "ALARM" : "OK";
}

export const comparisonSymbol = (comparison: Comparison) => COMPARISONS.find((item) => item.value === comparison)!.symbol;

export function alarmCondition(alarm: Alarm): string {
  return `${alarm.metric} ${comparisonSymbol(alarm.comparison)} ${alarm.threshold} for 1 datapoints within ${alarm.period / 60} minute${alarm.period === 60 ? "" : "s"}`;
}

/** The two alarms a target tracking policy creates and manages. */
export function targetTrackingAlarms(state: AsgState): Array<{ name: string; state: AlarmState; condition: string }> {
  return state.groups.flatMap((group) =>
    group.policies
      .filter((policy) => policy.type === "TargetTrackingScaling")
      .flatMap((policy, index) => {
        const suffix = hex(nameHash(`${group.name}-${policy.name}-${index}`), 8);
        const short = METRIC_TYPES.find((item) => item.value === policy.metric)!.value.replace("ASGAverage", "");
        const alarms = [
          {
            name: `TargetTracking-${group.name}-AlarmHigh-${suffix}`,
            state: "OK" as AlarmState,
            condition: `${short} > ${policy.target} for 3 datapoints within 3 minutes`,
          },
        ];
        if (!policy.disableScaleIn) {
          alarms.push({
            name: `TargetTracking-${group.name}-AlarmLow-${suffix}`,
            state: "ALARM",
            condition: `${short} < ${Math.round(policy.target * 0.9)} for 15 datapoints within 15 minutes`,
          });
        }
        return alarms;
      }),
  );
}

/* ---------------------------------------------------------------------- */
/* Simulated metrics (deterministic)                                      */
/* ---------------------------------------------------------------------- */

/** Twelve five-minute CPU datapoints for a group, steady around 20-35%. */
export function cpuSeries(group: AutoScalingGroup): number[] {
  const seed = nameHash(group.name);
  const running = Math.max(1, activeInstances(group).length);
  return Array.from({ length: 12 }, (_, index) => {
    const wave = ((seed >> (index % 16)) & 7) * 1.6;
    return Math.round((18 + wave + 12 / running) * 10) / 10;
  });
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export function isHighlyAvailable(group: AutoScalingGroup): boolean {
  return group.azs.length >= 2 && group.min >= 2 && group.desired >= 2;
}

/** The group the lab checks: the first highly available one, or else the first one. */
export function labGroup(state: AsgState): AutoScalingGroup | undefined {
  return state.groups.find(isHighlyAvailable) ?? state.groups[0];
}

function albTargetGroup(state: AsgState, group: AutoScalingGroup): TargetGroup | undefined {
  return group.targetGroups
    .map((name) => findTargetGroup(state, name))
    .find((tg) => tg?.loadBalancer && findLoadBalancer(state, tg.loadBalancer)?.type === "application");
}

function attachedToAlb(state: AsgState, group: AutoScalingGroup): boolean {
  return Boolean(albTargetGroup(state, group)) && group.healthCheckType === "ELB";
}

function goodPolicy(policy: ScalingPolicy): boolean {
  return (
    policy.type === "TargetTrackingScaling" && policy.metric === "ASGAverageCPUUtilization" && policy.target >= 30 && policy.target <= 80
  );
}

function hasEmail(state: AsgState, alarm: Alarm): boolean {
  return alarm.notifications.some(
    (item) => item.state === "ALARM" && (state.topics.find((topic) => topic.name === item.topic)?.emails.length ?? 0) > 0,
  );
}

function goodCondition(alarm: Alarm): boolean {
  return (
    alarm.metric === "UnHealthyHostCount" &&
    ((alarm.comparison === "GreaterThanThreshold" && alarm.threshold === 0) ||
      (alarm.comparison === "GreaterThanOrEqualToThreshold" && alarm.threshold === 1))
  );
}

export function goodAlarm(state: AsgState, alarm: Alarm): boolean {
  return goodCondition(alarm) && hasEmail(state, alarm);
}

export function outageSurvived(state: AsgState): boolean {
  return state.siteChecks.some((check) => {
    const experiment = state.experiments.find((item) => item.id === check.experimentId);
    return check.status === 200 && experiment && experiment.affected > 0;
  });
}

export function asgLabTasks(state: AsgState): LabTask[] {
  const group = labGroup(state);
  const haDone = state.groups.some(isHighlyAvailable);
  let haHint: string | null = null;
  if (group && !haDone) {
    if (group.azs.length < 2) {
      haHint = `${dyn(group.name)} uses only ${dyn(group.azs[0])}. If that Availability Zone fails, every server fails with it. Edit the group's network and add a second Availability Zone.`;
    } else if (group.min < 2) {
      haHint = `The min desired capacity is ${dyn(group.min)}. Set min and desired capacity to at least 2 so the group keeps a server in more than one zone.`;
    } else {
      haHint = "Set the desired capacity to at least 2.";
    }
  }

  const albDone = state.groups.some((item) => attachedToAlb(state, item));
  let albHint: string | null = null;
  if (group && !albDone) {
    const tgs = group.targetGroups.map((name) => findTargetGroup(state, name)).filter(Boolean) as TargetGroup[];
    if (albTargetGroup(state, group)) {
      albHint = "The group uses EC2 health checks only. Turn on Elastic Load Balancing health checks so it also replaces servers that fail the load balancer's check.";
    } else if (tgs.some((tg) => tg.loadBalancer && findLoadBalancer(state, tg.loadBalancer)?.type === "network")) {
      albHint = "The group is behind a Network Load Balancer. This lab uses an Application Load Balancer, which checks the web page over HTTP.";
    } else if (tgs.length > 0) {
      albHint = "The group's target group isn't used by a load balancer yet. Create an Application Load Balancer that forwards to it.";
    }
  }

  const policies = state.groups.flatMap((item) => item.policies);
  const policyDone = policies.some(goodPolicy);
  let policyHint: string | null = null;
  if (!policyDone && policies.length > 0) {
    const policy = policies[policies.length - 1];
    policyHint =
      policy.metric !== "ASGAverageCPUUtilization"
        ? `${dyn(policy.name)} tracks ${dyn(metricLabel(policy.metric))}. This lab uses Average CPU utilization.`
        : `A target of ${dyn(policy.target)}% is too ${policy.target < 30 ? "low: the group would add servers almost all the time" : "high: servers would be overloaded before the group adds more"}. Pick a value from 30 to 80.`;
  }

  const outageDone = outageSurvived(state);
  let outageHint: string | null = null;
  const running = runningExperiment(state);
  const lastCheck = state.siteChecks[state.siteChecks.length - 1];
  if (!outageDone) {
    if (lastCheck?.experimentId && lastCheck.status === 503) {
      outageHint = "The site returned 503 during the outage: no healthy target was left. Spread the group across at least two Availability Zones behind the load balancer, then try again.";
    } else if (running && running.affected === 0) {
      outageHint = `No servers were running in ${dyn(running.az)}. Stop the experiment and pick an Availability Zone that has instances.`;
    } else if (running) {
      outageHint = "The outage is running. Open the load balancer's DNS name to check that the site still loads.";
    }
  }

  const alarmDone = state.alarms.some((alarm) => goodAlarm(state, alarm));
  let alarmHint: string | null = null;
  const lastAlarm = state.alarms[state.alarms.length - 1];
  if (!alarmDone && lastAlarm) {
    if (lastAlarm.metric !== "UnHealthyHostCount") {
      alarmHint = `${dyn(lastAlarm.name)} watches ${dyn(lastAlarm.metric)}. Alarm on UnHealthyHostCount so you hear about any failing server.`;
    } else if (!goodCondition(lastAlarm)) {
      alarmHint = "Use the condition UnHealthyHostCount Greater than 0 (or Greater/Equal 1), so one unhealthy server is enough to trigger the alarm.";
    } else {
      alarmHint = "The alarm has no email notification for the In alarm state. Add an SNS topic with your email address.";
    }
  }

  return [
    {
      id: "create-asg",
      title: "Create an Auto Scaling group across Availability Zones",
      detail:
        "Create an Auto Scaling group from web-server-template. Pick subnets in at least two Availability Zones and set the min and desired capacity to at least 2.",
      done: haDone,
      hint: haHint,
    },
    {
      id: "attach-alb",
      title: "Put an Application Load Balancer in front",
      detail:
        "Attach the group to an Application Load Balancer target group (in the wizard or from the group's Load balancing settings) and turn on Elastic Load Balancing health checks.",
      done: albDone,
      hint: albHint,
    },
    {
      id: "scaling-policy",
      title: "Add a target tracking scaling policy",
      detail: "On the Automatic scaling tab, create a target tracking policy on Average CPU utilization with a target from 30 to 80.",
      done: policyDone,
      hint: policyHint,
    },
    {
      id: "az-outage",
      title: "Survive an Availability Zone outage",
      detail:
        "In Resilience testing (simulated), start an Availability Zone power interruption in a zone that has servers. While it runs, open the load balancer's DNS name and check that the site still loads.",
      done: outageDone,
      hint: outageHint,
    },
    {
      id: "unhealthy-alarm",
      title: "Alarm on unhealthy servers",
      detail:
        "In CloudWatch, create an alarm on the target group's UnHealthyHostCount (greater than 0) that emails you through an SNS topic when it goes into alarm.",
      done: alarmDone,
      hint: alarmHint,
    },
  ];
}

export function asgProjectResources(state: AsgState): ProjectResource[] {
  const group = labGroup(state);
  const tg = group ? albTargetGroup(state, group) : undefined;
  const lb = tg?.loadBalancer ? findLoadBalancer(state, tg.loadBalancer) : undefined;
  const policy = state.groups.flatMap((item) => item.policies).find(goodPolicy);
  const experiment = state.experiments.find((item) =>
    state.siteChecks.some((check) => check.experimentId === item.id && check.status === 200),
  );
  const alarm = state.alarms.find((item) => goodAlarm(state, item));
  return [
    {
      label: "Auto Scaling group",
      value: group
        ? `${group.name}: ${group.azs.join(", ")}; min ${group.min}, desired ${group.desired}, max ${group.max} (${LAUNCH_TEMPLATE.instanceType})`
        : "None",
    },
    {
      label: "Load balancer",
      value: lb && tg ? `Application Load Balancer ${lb.name}, HTTP:80 to target group ${tg.name}, ELB health checks` : "None",
    },
    { label: "Scaling policy", value: policy ? `${policy.name}: target tracking, Average CPU utilization at ${policy.target}%` : "None" },
    {
      label: "Outage test",
      value: experiment
        ? `Simulated power interruption in ${experiment.az} stopped ${experiment.affected} instance${experiment.affected === 1 ? "" : "s"}; the site kept loading`
        : "Not run",
    },
    { label: "CloudWatch alarm", value: alarm ? `${alarm.name}: ${alarmCondition(alarm)}, emails through SNS` : "None" },
  ];
}
