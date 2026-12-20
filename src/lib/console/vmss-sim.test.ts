import { hintMatching } from "@/lib/labs/guide-text-matchers";
import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  activeInstances,
  addHealthProbe,
  alertFired,
  averageCpu,
  browseSite,
  cancelZoneOutage,
  createAlertRule,
  createInitialVmssState,
  createLoadBalancer,
  createScaleSet,
  defaultAlertRuleInput,
  defaultAutoscaleRules,
  defaultCreateLbInput,
  defaultCreateScaleSetInput,
  defaultNewLbInput,
  deleteHealthProbe,
  deleteScaleSet,
  findLoadBalancer,
  findScaleSet,
  healthProbeStatus,
  instanceHealth,
  poolMembers,
  saveAutoscale,
  saveBackendPool,
  saveLbRule,
  setManualScale,
  siteResponse,
  startZoneOutage,
  validateCreateScaleSet,
  validateScaleSetName,
  vmssLabTasks,
  vmssProjectResources,
  type AlertRuleInput,
  type AutoscaleSetting,
  type CreateScaleSetInput,
  type VmssResult,
  type VmssState,
} from "./vmss-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: VmssResult): VmssState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function input(overrides: Partial<CreateScaleSetInput> = {}): CreateScaleSetInput {
  return { ...defaultCreateScaleSetInput(), name: "vmss-web", keyPairName: "vmss-web_key", ...overrides };
}

const task = (state: VmssState, id: string) => vmssLabTasks(state).find((item) => item.id === id)!;

/** A zone-redundant set behind a new load balancer, from the wizard. */
function withLb(zones: CreateScaleSetInput["zones"] = ["1", "2", "3"], count = 3): VmssState {
  const newLb = defaultNewLbInput("vmss-web");
  return unwrap(
    createScaleSet(
      createInitialVmssState(),
      input({ zones, instanceCount: count, lbMode: "azure", lbName: newLb.name, newLb, health: { enabled: true, protocol: "HTTP", port: 80, path: "/" }, automaticRepairs: true }),
      now,
    ),
  );
}

function httpProbe(state: VmssState): VmssState {
  let next = unwrap(addHealthProbe(state, "vmss-web-lb", { name: "http-probe", protocol: "HTTP", port: 80, path: "/", interval: 5 }));
  next = unwrap(
    saveLbRule(
      next,
      "vmss-web-lb",
      { name: "vmss-web-lb-rule", backendPool: "bepool", protocol: "TCP", frontendPort: 80, backendPort: 80, probe: "http-probe", idleTimeout: 4 },
      "vmss-web-lb-rule",
    ),
  );
  return next;
}

const autoscale = (overrides: Partial<AutoscaleSetting> = {}): AutoscaleSetting => ({
  name: "vmss-web-autoscale",
  scaleMode: "metric",
  rules: defaultAutoscaleRules(),
  minimum: 2,
  maximum: 6,
  default: 2,
  fixedCount: 2,
  ...overrides,
});

describe("scale set creation", () => {
  it("validates the name like the portal", () => {
    const state = createInitialVmssState();
    expect(validateScaleSetName(state, "")).toBe("The value must not be empty.");
    expect(validateScaleSetName(state, "-web")).toMatch(/must start with a letter or number/);
    const created = unwrap(createScaleSet(state, input(), now));
    expect(validateScaleSetName(created, "vmss-web")).toMatch(/already exists in resource group 'rg-ha-lab'/);
  });

  it("checks the admin account and instance count", () => {
    const errors = validateCreateScaleSet(createInitialVmssState(), input({ adminUsername: "admin", instanceCount: 11 }));
    expect(errors.adminUsername).toMatch(/reserved/);
    expect(errors.instanceCount).toMatch(/up to 10 instances/);
  });

  it("spreads Flexible instances evenly across the selected zones", () => {
    const state = unwrap(createScaleSet(createInitialVmssState(), input({ zones: ["1", "2", "3"], instanceCount: 4 }), now));
    const set = findScaleSet(state, "vmss-web")!;
    expect(set.instances.map((instance) => instance.zone)).toEqual(["1", "2", "3", "1"]);
    expect(set.instances[0].name).toMatch(/^vmss-web_[0-9a-f]{8}$/);
    expect(task(state, "create-vmss").done).toBe(true);
  });

  it("hints about a single zone and a single instance", () => {
    const oneZone = unwrap(createScaleSet(createInitialVmssState(), input({ zones: ["1"] }), now));
    expect(task(oneZone, "create-vmss")).toMatchObject({ done: false, hint: hintMatching(/only zone 1/) });
    const oneVm = unwrap(createScaleSet(createInitialVmssState(), input({ zones: ["1", "2"], instanceCount: 1 }), now));
    expect(plainGuideText(task(oneVm, "create-vmss").hint ?? "")).toMatch(/1 instance\b/);
    const fixed = unwrap(setManualScale(oneVm, "vmss-web", 2));
    expect(task(fixed, "create-vmss").done).toBe(true);
  });

  it("creates a load balancer with a TCP probe from the wizard", () => {
    const state = withLb();
    const lb = findLoadBalancer(state, "vmss-web-lb")!;
    expect(lb.pools).toEqual([{ name: "bepool", scaleSet: "vmss-web" }]);
    expect(lb.probes[0]).toMatchObject({ protocol: "TCP", port: 80 });
    expect(lb.natRules[0]).toMatchObject({ frontendPortStart: 50000, backendPort: 22 });
    expect(task(state, "load-balancer")).toMatchObject({ done: false, hint: hintMatching(/a TCP probe/) });
    expect(task(httpProbe(state), "load-balancer").done).toBe(true);
  });

  it("removes a deleted scale set from its backend pool", () => {
    const state = unwrap(deleteScaleSet(withLb(), "vmss-web"));
    expect(findLoadBalancer(state, "vmss-web-lb")!.pools[0].scaleSet).toBeNull();
  });
});

describe("load balancers", () => {
  it("creates one from Load balancers and adds the scale set later", () => {
    let state = unwrap(createScaleSet(createInitialVmssState(), input({ zones: ["1", "2"] }), now));
    state = unwrap(createLoadBalancer(state, { ...defaultCreateLbInput(), name: "lb-web", publicIpName: "lb-web-ip" }, now));
    expect(plainGuideText(task(state, "load-balancer").hint ?? "")).toMatch(/isn't in a load balancer backend pool/);
    state = unwrap(saveBackendPool(state, "lb-web", { name: "bepool", scaleSet: "vmss-web" }, true));
    expect(task(state, "load-balancer").done).toBe(true);
    expect(siteResponse(state, "lb-web").ok).toBe(true);
  });

  it("rejects duplicate probes, clashing rules and deleting a probe in use", () => {
    const state = httpProbe(withLb());
    expect(addHealthProbe(state, "vmss-web-lb", { name: "http-probe", protocol: "HTTP", port: 80, path: "/", interval: 5 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/already exists/),
    });
    expect(
      saveLbRule(state, "vmss-web-lb", { name: "second", backendPool: "bepool", protocol: "TCP", frontendPort: 80, backendPort: 80, probe: "http-probe", idleTimeout: 4 }, null),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/already uses frontend port 80/) });
    expect(deleteHealthProbe(state, "vmss-web-lb", "http-probe")).toMatchObject({ ok: false, error: expect.stringMatching(/in use/) });
  });

  it("marks every instance unhealthy when the probe path is wrong", () => {
    let state = unwrap(addHealthProbe(withLb(), "vmss-web-lb", { name: "bad", protocol: "HTTP", port: 80, path: "/health", interval: 5 }));
    state = unwrap(
      saveLbRule(state, "vmss-web-lb", { name: "", backendPool: "bepool", protocol: "TCP", frontendPort: 80, backendPort: 80, probe: "bad", idleTimeout: 4 }, "vmss-web-lb-rule"),
    );
    const lb = findLoadBalancer(state, "vmss-web-lb")!;
    expect(poolMembers(state, lb, "bepool").every((member) => member.probeUp === false)).toBe(true);
    expect(siteResponse(state, "vmss-web-lb")).toMatchObject({ ok: false, reason: expect.stringMatching(/fails the health probe 'bad'/) });
    expect(plainGuideText(task(state, "load-balancer").hint ?? "")).toMatch(/at \/health/);
  });
});

describe("autoscale", () => {
  it("validates limits and requires a scale out rule", () => {
    const state = withLb();
    expect(saveAutoscale(state, "vmss-web", autoscale({ minimum: 4, maximum: 2 }))).toMatchObject({ ok: false, error: expect.stringMatching(/less than or equal to the maximum/) });
    expect(saveAutoscale(state, "vmss-web", autoscale({ default: 9 }))).toMatchObject({ ok: false, error: expect.stringMatching(/between the minimum and maximum/) });
    expect(saveAutoscale(state, "vmss-web", autoscale({ rules: [] }))).toMatchObject({ ok: false, error: expect.stringMatching(/scale out rule/) });
  });

  it("is done with CPU scale out and in rules and a minimum of 2", () => {
    const state = withLb();
    const low = unwrap(saveAutoscale(state, "vmss-web", autoscale({ minimum: 1, default: 1 })));
    expect(plainGuideText(task(low, "autoscale").hint ?? "")).toMatch(/minimum is 1/);
    expect(findScaleSet(low, "vmss-web")!.capacity).toBe(3);
    const outOnly = unwrap(saveAutoscale(state, "vmss-web", autoscale({ rules: [defaultAutoscaleRules()[0]] })));
    expect(plainGuideText(task(outOnly, "autoscale").hint ?? "")).toMatch(/no scale in rule/);
    expect(task(unwrap(saveAutoscale(state, "vmss-web", autoscale())), "autoscale").done).toBe(true);
  });

  it("switching to manual scale turns autoscale off", () => {
    const state = unwrap(saveAutoscale(withLb(), "vmss-web", autoscale()));
    expect(findScaleSet(unwrap(setManualScale(state, "vmss-web", 2)), "vmss-web")!.autoscale).toBeNull();
  });
});

describe("zone outage", () => {
  it("routes to the healthy zones and repairs the lost instances", () => {
    let state = httpProbe(withLb());
    state = unwrap(startZoneOutage(state, "1", now));
    const set = findScaleSet(state, "vmss-web")!;
    expect(set.instances.filter((instance) => instance.provisioning === "Deleting")).toHaveLength(1);
    expect(activeInstances(set).map((instance) => instance.zone).sort()).toEqual(["2", "2", "3"]);
    expect(healthProbeStatus(state, "vmss-web-lb")).toBe(100);
    const visit = browseSite(state, "vmss-web-lb");
    expect(visit.response.ok).toBe(true);
    expect(task(visit.state, "zone-outage").done).toBe(true);
    state = unwrap(cancelZoneOutage(visit.state, now));
    expect(findScaleSet(state, "vmss-web")!.instances).toHaveLength(3);
  });

  it("autoscale adds an instance when the remaining ones get busy", () => {
    const newLb = defaultNewLbInput("vmss-web");
    let state = unwrap(
      createScaleSet(createInitialVmssState(), input({ zones: ["1", "2", "3"], instanceCount: 2, lbMode: "azure", lbName: newLb.name, newLb }), now),
    );
    state = unwrap(saveAutoscale(state, "vmss-web", autoscale()));
    expect(averageCpu(findScaleSet(state, "vmss-web")!)).toBe(45);
    state = unwrap(startZoneOutage(state, "1", now));
    const set = findScaleSet(state, "vmss-web")!;
    expect(set.capacity).toBe(3);
    expect(set.instances.filter((instance) => !instance.impaired).map((instance) => instance.zone)).toEqual(["2", "3"]);
  });

  it("a single-zone set goes down with its zone", () => {
    let state = withLb(["1"], 2);
    state = unwrap(startZoneOutage(state, "1", now));
    const set = findScaleSet(state, "vmss-web")!;
    expect(set.instances.every((instance) => instanceHealth(set, instance) === "Unhealthy")).toBe(true);
    const visit = browseSite(state, "vmss-web-lb");
    expect(visit.response.ok).toBe(false);
    expect(plainGuideText(task(visit.state, "zone-outage").hint ?? "")).toMatch(/didn't load during the zone 1 outage/);
  });

  it("hints when the chosen zone has no instances", () => {
    const state = unwrap(startZoneOutage(withLb(["1", "2"], 2), "3", now));
    expect(plainGuideText(task(state, "zone-outage").hint ?? "")).toMatch(/No instances were running in zone 3/);
  });
});

describe("alert rules", () => {
  const alert = (overrides: Partial<AlertRuleInput> = {}): AlertRuleInput => ({
    ...defaultAlertRuleInput("vmss-web-lb"),
    signal: "Health Probe Status",
    operator: "LessThan",
    threshold: "90",
    useQuickActions: true,
    actionGroupName: "ag-ha-lab",
    displayName: "ha-lab",
    email: true,
    emailAddress: "me@example.com",
    name: "unhealthy-instances",
    severity: 1,
    ...overrides,
  });

  it("validates the action group and name", () => {
    const state = withLb();
    expect(createAlertRule(state, alert({ displayName: "much-too-long-name" }), now)).toMatchObject({ ok: false, error: expect.stringMatching(/up to 12 characters/) });
    expect(createAlertRule(state, alert({ name: "" }), now)).toMatchObject({ ok: false, error: expect.stringMatching(/Alert rule name/) });
  });

  it("is done with Health Probe Status below 50 to 100 and an email", () => {
    const state = withLb();
    const dataPath = unwrap(createAlertRule(state, alert({ signal: "Data Path Availability" }), now));
    expect(plainGuideText(task(dataPath, "health-alert").hint ?? "")).toMatch(/Data Path Availability/);
    const low = unwrap(createAlertRule(state, alert({ threshold: "20" }), now));
    expect(plainGuideText(task(low, "health-alert").hint ?? "")).toMatch(/20%/);
    const good = unwrap(createAlertRule(state, alert(), now));
    expect(task(good, "health-alert").done).toBe(true);
    const rule = good.alertRules[0];
    expect(alertFired(good, rule)).toBe(false);
    const outage = unwrap(startZoneOutage(unwrap(setManualScale(good, "vmss-web", 3)), "2", now));
    // Repairs replace the instance, so the probe status recovers.
    expect(healthProbeStatus(outage, "vmss-web-lb")).toBe(100);
  });

  it("fires while instances fail their probe", () => {
    const newLb = defaultNewLbInput("vmss-web");
    let state = unwrap(createScaleSet(createInitialVmssState(), input({ zones: ["1", "2", "3"], instanceCount: 3, lbMode: "azure", lbName: newLb.name, newLb }), now));
    state = unwrap(createAlertRule(state, alert(), now));
    state = unwrap(startZoneOutage(state, "1", now));
    expect(healthProbeStatus(state, "vmss-web-lb")).toBe(67);
    expect(alertFired(state, state.alertRules[0])).toBe(true);
  });
});

it("summarises the project", () => {
  let state = httpProbe(withLb());
  state = unwrap(saveAutoscale(state, "vmss-web", autoscale()));
  const resources = vmssProjectResources(state);
  expect(resources.map((item) => item.label)).toEqual(["Virtual machine scale set", "Load balancer", "Autoscale", "Outage test", "Alert rule"]);
  expect(resources[0].value).toMatch(/zones 1, 2, 3; 3 instances of Standard_B1ms/);
  expect(resources[1].value).toMatch(/HTTP probe on port 80 at \//);
  expect(resources[2].value).toMatch(/CPU > 70% adds 1, CPU < 30% removes 1; min 2/);
});
