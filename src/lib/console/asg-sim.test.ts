import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  activeInstances,
  alarmState,
  asgLabTasks,
  asgProjectResources,
  createAlarm,
  createGroup,
  createInitialAsgState,
  createLoadBalancer,
  createScalingPolicy,
  createTargetGroup,
  createTopic,
  defaultCreateGroupInput,
  findGroup,
  instanceId,
  openSite,
  setGroupHealthChecks,
  setGroupTargetGroups,
  siteResponse,
  startExperiment,
  stopExperiment,
  targetsFor,
  updateGroupNetwork,
  updateGroupSize,
  validateCreateGroupStep,
  type AsgResult,
  type AsgState,
  type CreateAlarmInput,
  type CreateGroupInput,
} from "./asg-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: AsgResult): AsgState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const done = (state: AsgState) => Object.fromEntries(asgLabTasks(state).map((task) => [task.id, task.done]));

function haInput(overrides: Partial<CreateGroupInput> = {}): CreateGroupInput {
  const base = defaultCreateGroupInput();
  return {
    ...base,
    name: "web-asg",
    azs: ["us-east-1a", "us-east-1b"],
    lbMode: "new",
    newLb: { type: "application", name: "web-alb", scheme: "internet-facing", targetGroupName: "web-tg" },
    elbHealthChecks: true,
    desired: 2,
    min: 2,
    max: 4,
    ...overrides,
  };
}

const alarmInput: CreateAlarmInput = {
  metric: "UnHealthyHostCount",
  loadBalancer: "web-alb",
  targetGroup: "web-tg",
  statistic: "Maximum",
  period: 60,
  comparison: "GreaterThanThreshold",
  threshold: "0",
  notifications: [{ state: "ALARM", topic: "web-alerts" }],
  name: "web-unhealthy-hosts",
  description: "",
};

describe("asg-sim", () => {
  it("creates deterministic instance IDs", () => {
    expect(instanceId(1)).toMatch(/^i-0[0-9a-f]{16}$/);
    expect(instanceId(1)).toBe(instanceId(1));
    expect(instanceId(1)).not.toBe(instanceId(2));
  });

  it("validates the wizard like the console", () => {
    const state = createInitialAsgState();
    const input = defaultCreateGroupInput();
    expect(validateCreateGroupStep(state, input, 0)).toBe("Auto Scaling group name is required.");
    expect(validateCreateGroupStep(state, { ...input, name: "a:b" }, 0)).toMatch(/colon/);
    expect(validateCreateGroupStep(state, input, 1)).toMatch(/at least one Availability Zone/);
    const oneAzAlb = { ...haInput(), azs: ["us-east-1a"] };
    expect(validateCreateGroupStep(state, oneAzAlb, 2)).toMatch(/two different Availability Zones/);
    expect(validateCreateGroupStep(state, { ...haInput(), desired: 5 }, 3)).toMatch(/Desired capacity must be/);
    expect(validateCreateGroupStep(state, { ...haInput(), min: 3, max: 2, desired: 2 }, 3)).toMatch(/Min desired capacity/);
  });

  it("spreads instances across the chosen Availability Zones", () => {
    const state = unwrap(createGroup(createInitialAsgState(), haInput({ azs: ["us-east-1a", "us-east-1b", "us-east-1c"], desired: 3, min: 3, max: 6 }), now));
    const group = findGroup(state, "web-asg")!;
    expect(group.instances.map((instance) => instance.az)).toEqual(["us-east-1a", "us-east-1b", "us-east-1c"]);
    expect(group.activities).toHaveLength(3);
    expect(group.activities[0].cause).toMatch(/increasing the capacity from 0 to 3/);
    expect(targetsFor(state, "web-tg").every((target) => target.health === "healthy")).toBe(true);
  });

  it("hints when the group is in one zone with a min of 1, and fixes it from the details page", () => {
    let state = unwrap(createGroup(createInitialAsgState(), { ...defaultCreateGroupInput(), name: "web-asg", azs: ["us-east-1a"] }, now));
    expect(plainGuideText(asgLabTasks(state)[0].hint ?? "")).toMatch(/uses only us-east-1a/);
    state = unwrap(updateGroupNetwork(state, "web-asg", ["us-east-1a", "us-east-1b"], now));
    expect(plainGuideText(asgLabTasks(state)[0].hint ?? "")).toMatch(/min desired capacity is 1/);
    state = unwrap(updateGroupSize(state, "web-asg", { desired: 2, min: 2, max: 4 }, now));
    expect(done(state)["create-asg"]).toBe(true);
    expect(activeInstances(findGroup(state, "web-asg")!).map((instance) => instance.az).sort()).toEqual(["us-east-1a", "us-east-1b"]);

    // Attach later through a separate target group and load balancer.
    state = unwrap(createTargetGroup(state, { name: "web-tg", healthCheckPath: "/" }, now));
    expect(createLoadBalancer(state, { name: "web-alb", scheme: "internet-facing", azs: ["us-east-1a"], targetGroup: "web-tg" }, now)).toMatchObject({ ok: false });
    state = unwrap(createLoadBalancer(state, { name: "web-alb", scheme: "internet-facing", azs: ["us-east-1a", "us-east-1b"], targetGroup: "web-tg" }, now));
    state = unwrap(setGroupTargetGroups(state, "web-asg", ["web-tg"]));
    expect(plainGuideText(asgLabTasks(state)[1].hint ?? "")).toMatch(/EC2 health checks only/);
    state = unwrap(setGroupHealthChecks(state, "web-asg", { elb: true, gracePeriod: 300 }));
    expect(done(state)["attach-alb"]).toBe(true);
  });

  it("rejects step scaling and checks the target", () => {
    let state = unwrap(createGroup(createInitialAsgState(), haInput(), now));
    const policy = { name: "cpu50", type: "StepScaling" as const, metric: "ASGAverageCPUUtilization" as const, target: 50, warmup: 300, disableScaleIn: false };
    expect(createScalingPolicy(state, "web-asg", policy)).toMatchObject({ ok: false, error: expect.stringMatching(/CloudWatch alarm/) });
    state = unwrap(createScalingPolicy(state, "web-asg", { ...policy, type: "TargetTrackingScaling", target: 95 }));
    expect(plainGuideText(asgLabTasks(state)[2].hint ?? "")).toMatch(/too high/);
    state = unwrap(createScalingPolicy(state, "web-asg", { ...policy, name: "cpu60", type: "TargetTrackingScaling", target: 60 }));
    expect(done(state)["scaling-policy"]).toBe(true);
  });

  it("keeps the site up during an AZ outage and replaces instances in the healthy zone", () => {
    let state = unwrap(createGroup(createInitialAsgState(), haInput(), now));
    state = unwrap(createTopic(state, { name: "web-alerts", emails: "me@example.com" }));
    state = unwrap(createAlarm(state, alarmInput, now));
    expect(alarmState(state, state.alarms[0])).toBe("OK");

    state = unwrap(startExperiment(state, "us-east-1a", now));
    const group = findGroup(state, "web-asg")!;
    expect(group.instances.filter((instance) => instance.impaired)).toHaveLength(1);
    expect(activeInstances(group).map((instance) => instance.az)).toEqual(["us-east-1b", "us-east-1b"]);
    expect(group.activities.some((activity) => /ELB system health check failure/.test(activity.cause))).toBe(true);
    expect(targetsFor(state, "web-tg").filter((target) => target.health === "unhealthy")).toHaveLength(1);
    expect(alarmState(state, state.alarms[0])).toBe("ALARM");

    const visit = openSite(state, "web-alb");
    expect(visit.response).toMatchObject({ status: 200, az: "us-east-1b" });
    state = visit.state;
    expect(done(state)["az-outage"]).toBe(true);
    expect(done(state)["unhealthy-alarm"]).toBe(true);

    state = unwrap(stopExperiment(state, now));
    const after = findGroup(state, "web-asg")!;
    expect(after.instances.map((instance) => instance.az).sort()).toEqual(["us-east-1a", "us-east-1b"]);
    expect(done(state)["az-outage"]).toBe(true);
    expect(asgProjectResources(state)[3].value).toMatch(/us-east-1a stopped 1 instance/);
  });

  it("returns 503 when the only zone fails", () => {
    let state = unwrap(createTargetGroup(createInitialAsgState(), { name: "web-tg", healthCheckPath: "/" }, now));
    state = unwrap(createLoadBalancer(state, { name: "web-alb", scheme: "internet-facing", azs: ["us-east-1a", "us-east-1b"], targetGroup: "web-tg" }, now));
    state = unwrap(createGroup(state, { ...haInput({ lbMode: "existing", existingTargetGroup: "web-tg", azs: ["us-east-1a"] }) }, now));
    state = unwrap(startExperiment(state, "us-east-1a", now));
    expect(siteResponse(state, "web-alb").status).toBe(503);
    expect(findGroup(state, "web-asg")!.activities[0].status).toBe("Failed");
    state = openSite(state, "web-alb").state;
    expect(done(state)["az-outage"]).toBe(false);
    expect(plainGuideText(asgLabTasks(state)[3].hint ?? "")).toMatch(/503/);
  });

  it("validates topics and only accepts an UnHealthyHostCount alarm with email", () => {
    let state = unwrap(createGroup(createInitialAsgState(), haInput(), now));
    expect(createTopic(state, { name: "bad name", emails: "me@example.com" })).toMatchObject({ ok: false });
    expect(createTopic(state, { name: "web-alerts", emails: "not-an-email" })).toMatchObject({ ok: false });
    expect(createAlarm(state, alarmInput, now)).toMatchObject({ ok: false, error: expect.stringMatching(/SNS topic/) });
    state = unwrap(createTopic(state, { name: "web-alerts", emails: "me@example.com" }));
    state = unwrap(createAlarm(state, { ...alarmInput, metric: "HealthyHostCount", comparison: "LessThanThreshold", threshold: "2" }, now));
    expect(plainGuideText(asgLabTasks(state)[4].hint ?? "")).toMatch(/watches HealthyHostCount/);
    expect(createAlarm(state, { ...alarmInput, name: state.alarms[0].name }, now)).toMatchObject({ ok: false });
  });
});
