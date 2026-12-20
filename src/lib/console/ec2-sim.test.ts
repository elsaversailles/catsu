import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  AMIS,
  changeInstanceType,
  cidrIncludes,
  cpuSeries,
  createAlarm,
  createInitialEc2State,
  createKeyPair,
  defaultAlarmName,
  ec2LabTasks,
  ec2ProjectResources,
  fastForwardWeek,
  isValidCidr,
  labInstance,
  launchInstance,
  LEARNER_IP,
  noteBlockedResize,
  refresh,
  setInboundRules,
  startInstance,
  stopInstance,
  viewMetrics,
  type AlarmInput,
  type Ec2Result,
  type Ec2State,
  type LaunchInput,
} from "./ec2-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: Ec2Result): Ec2State {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const firewall = { mode: "create" as const, ssh: true, sshSource: "anywhere" as const, sshCidr: "", https: false, http: true };

const launch: LaunchInput = {
  name: "web-server",
  amiId: AMIS[0].id,
  type: "t3.large",
  keyName: "web-key",
  firewall,
};

const done = (state: Ec2State) => Object.fromEntries(ec2LabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: Ec2State, id: string) => ec2LabTasks(state).find((task) => task.id === id)?.hint;

function launched(input: LaunchInput = launch): Ec2State {
  let state = unwrap(createKeyPair(createInitialEc2State(), { name: "web-key", type: "rsa", format: "pem" }, now));
  state = unwrap(launchInstance(state, input, now));
  return refresh(refresh(state));
}

const sgId = (state: Ec2State) => labInstance(state)!.securityGroupIds[0];
const id = (state: Ec2State) => labInstance(state)!.id;

describe("CIDR helpers", () => {
  it("validates and matches CIDR blocks", () => {
    expect(isValidCidr("0.0.0.0/0")).toBe(true);
    expect(isValidCidr(`${LEARNER_IP}/32`)).toBe(true);
    expect(isValidCidr("::/0")).toBe(true);
    expect(isValidCidr("203.0.113.25")).toBe(false);
    expect(isValidCidr("300.1.1.1/32")).toBe(false);
    expect(cidrIncludes("0.0.0.0/0", "198.51.100.7")).toBe(true);
    expect(cidrIncludes(`${LEARNER_IP}/32`, "198.51.100.7")).toBe(false);
    expect(cidrIncludes("198.51.100.0/24", "198.51.100.7")).toBe(true);
  });
});

describe("launching", () => {
  it("goes from Pending to Running over two refreshes", () => {
    let state = unwrap(launchInstance(createInitialEc2State(), { ...launch, keyName: null }, now));
    expect(labInstance(state)?.state).toBe("pending");
    expect(plainGuideText(hint(state, "launch-instance") ?? "")).toMatch(/Pending/);
    state = refresh(state);
    expect(labInstance(state)?.state).toBe("pending");
    state = refresh(state);
    expect(labInstance(state)?.state).toBe("running");
    expect(done(state)["launch-instance"]).toBe(true);
  });

  it("rejects a missing key pair and a bad custom SSH source", () => {
    const state = createInitialEc2State();
    expect(launchInstance(state, launch, now)).toEqual({ ok: false, error: expect.stringMatching(/key pair/) });
    const custom = { ...launch, keyName: null, firewall: { ...firewall, sshSource: "custom" as const, sshCidr: "10.0.0.1" } };
    expect(launchInstance(state, custom, now)).toEqual({ ok: false, error: expect.stringMatching(/The CIDR '10.0.0.1' is not valid/) });
  });

  it("hints when HTTP wasn't allowed or the type wasn't the requested one", () => {
    const noHttp = launched({ ...launch, firewall: { ...firewall, http: false } });
    expect(done(noHttp)["launch-instance"]).toBe(false);
    expect(plainGuideText(hint(noHttp, "launch-instance") ?? "")).toMatch(/HTTP/);
    const small = launched({ ...launch, type: "t3.micro" });
    expect(plainGuideText(hint(small, "launch-instance") ?? "")).toMatch(/asked for t3.large/);
  });
});

describe("security group rules", () => {
  it("closes SSH and keeps HTTP", () => {
    let state = launched();
    expect(done(state)["restrict-ssh"]).toBe(false);
    expect(
      setInboundRules(state, sgId(state), [
        { type: "ssh", portRange: "22", source: "203.0.113.25", description: "" },
        { type: "http", portRange: "80", source: "0.0.0.0/0", description: "" },
      ]),
    ).toEqual({ ok: false, error: expect.stringMatching(/The CIDR '203.0.113.25' is not valid/) });
    expect(
      setInboundRules(state, sgId(state), [
        { type: "http", portRange: "80", source: "0.0.0.0/0", description: "" },
        { type: "http", portRange: "80", source: "0.0.0.0/0", description: "" },
      ]),
    ).toEqual({ ok: false, error: expect.stringMatching(/same rule more than once/) });

    const removedBoth = unwrap(setInboundRules(state, sgId(state), [{ type: "ssh", portRange: "22", source: `${LEARNER_IP}/32`, description: "" }]));
    expect(done(removedBoth)["restrict-ssh"]).toBe(false);
    expect(plainGuideText(hint(removedBoth, "restrict-ssh") ?? "")).toMatch(/HTTP 80 was removed/);

    const allTraffic = unwrap(
      setInboundRules(state, sgId(state), [
        { type: "http", portRange: "80", source: "0.0.0.0/0", description: "" },
        { type: "all-traffic", portRange: "All", source: "::/0", description: "" },
      ]),
    );
    expect(done(allTraffic)["restrict-ssh"]).toBe(false);

    state = unwrap(
      setInboundRules(state, sgId(state), [
        { type: "ssh", portRange: "22", source: `${LEARNER_IP}/32`, description: "My IP" },
        { type: "http", portRange: "80", source: "0.0.0.0/0", description: "" },
      ]),
    );
    expect(done(state)["restrict-ssh"]).toBe(true);
    expect(done(state)["launch-instance"]).toBe(true);
  });
});

describe("metrics", () => {
  it("produces a deterministic quiet week", () => {
    const week = cpuSeries(60 + 7 * 24 * 60, "1w");
    expect(week.points).toHaveLength(168);
    expect(week.average).toBeGreaterThanOrEqual(3);
    expect(week.average).toBeLessThanOrEqual(6);
    expect(week.maximum).toBeLessThan(12);
    expect(cpuSeries(60 + 7 * 24 * 60, "1w")).toEqual(week);
  });

  it("needs the fast-forward and the 1w range", () => {
    let state = launched();
    state = viewMetrics(state, id(state), "1w");
    expect(done(state)["review-cpu"]).toBe(false);
    state = unwrap(fastForwardWeek(state, id(state)));
    state = viewMetrics(state, id(state), "1d");
    expect(plainGuideText(hint(state, "review-cpu") ?? "")).toMatch(/1w/);
    state = viewMetrics(state, id(state), "1w");
    expect(done(state)["review-cpu"]).toBe(true);
  });
});

describe("right-sizing", () => {
  it("needs a stopped instance and a small type, then running again", () => {
    let state = launched();
    expect(changeInstanceType(state, id(state), "t3.micro")).toEqual({ ok: false, error: expect.stringMatching(/must be in the stopped state/) });
    state = noteBlockedResize(state, id(state));
    expect(plainGuideText(hint(state, "right-size") ?? "")).toMatch(/Stop instance first/);

    state = refresh(unwrap(stopInstance(state, id(state))));
    expect(labInstance(state)?.state).toBe("stopped");
    const medium = unwrap(changeInstanceType(state, id(state), "t3.medium"));
    expect(plainGuideText(hint(medium, "right-size") ?? "")).toMatch(/still oversized/);

    state = unwrap(changeInstanceType(state, id(state), "t3.micro"));
    expect(plainGuideText(hint(state, "right-size") ?? "")).toMatch(/Start it again/);
    state = refresh(unwrap(startInstance(state, id(state))));
    expect(done(state)["right-size"]).toBe(true);
    expect(done(state)["launch-instance"]).toBe(true);
    expect(ec2ProjectResources(state).find((item) => item.label === "Right-sizing")?.value).toMatch(/saving \$53\.14\/month/);
  });
});

describe("CPU alarm", () => {
  const input = (state: Ec2State): AlarmInput => ({
    instanceId: id(state),
    notification: true,
    topic: null,
    newTopicName: "web-alerts",
    email: "me@example.com",
    metric: "CPUUtilization",
    statistic: "Average",
    operator: ">=",
    threshold: "80",
    periods: "1",
    periodMinutes: 5,
    name: defaultAlarmName(id(state), ">=", "CPUUtilization"),
  });

  it("wants CPU >= 80 with an email", () => {
    const state = launched();
    expect(createAlarm(state, { ...input(state), email: "nope" }, now).ok).toBe(false);
    const silent = unwrap(createAlarm(state, { ...input(state), notification: false }, now));
    expect(plainGuideText(hint(silent, "cpu-alarm") ?? "")).toMatch(/no email/);
    const low = unwrap(createAlarm(state, { ...input(state), threshold: "20" }, now));
    expect(plainGuideText(hint(low, "cpu-alarm") ?? "")).toMatch(/Use 80%/);
    const good = unwrap(createAlarm(state, input(state), now));
    expect(done(good)["cpu-alarm"]).toBe(true);
  });
});
