import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addInboundRule,
  cpuSeries,
  createAlertRule,
  createInitialVmState,
  createVm,
  deleteInboundRule,
  deploymentResources,
  fastForwardWeek,
  labVm,
  LEARNER_IP,
  monthlyCost,
  portOpenToInternet,
  resizeVm,
  ruleToInput,
  startVm,
  stopVm,
  updateInboundRule,
  validateCreateVm,
  viewMetrics,
  vmLabTasks,
  vmProjectResources,
  type AlertInput,
  type CreateVmInput,
  type RuleInput,
  type VmResult,
  type VmState,
} from "./vm-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: VmResult): VmState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const input: CreateVmInput = {
  name: "web-vm",
  resourceGroup: "web-rg",
  newResourceGroup: true,
  region: "eastus",
  imageId: "ubuntu-24_04-lts",
  size: "Standard_D4s_v5",
  authType: "ssh",
  username: "azureuser",
  password: "",
  confirmPassword: "",
  keyName: "web-vm_key",
  publicInbound: "selected",
  ports: ["SSH", "HTTP"],
};

const done = (state: VmState) => Object.fromEntries(vmLabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: VmState, id: string) => vmLabTasks(state).find((task) => task.id === id)?.hint;
const created = (overrides: Partial<CreateVmInput> = {}) => unwrap(createVm(createInitialVmState(), { ...input, ...overrides }, now));
const sshRule = (state: VmState) => labVm(state)!.inbound.find((rule) => rule.name === "SSH")!;
const myIp = (state: VmState): RuleInput => ({ ...ruleToInput(sshRule(state)), sourceType: "My IP address" });

const alert: AlertInput = {
  vmName: "web-vm",
  signal: "Percentage CPU",
  aggregation: "Average",
  operator: "GreaterThan",
  threshold: "80",
  frequencyMinutes: 1,
  windowMinutes: 5,
  actions: "quick",
  actionGroupName: "web-alerts",
  displayName: "web-alerts",
  emailOn: true,
  email: "me@example.com",
  severity: 3,
  name: "high-cpu",
  description: "",
  enabled: true,
  autoResolve: true,
};

describe("vm-sim", () => {
  it("validates the Basics tab like the portal", () => {
    const state = createInitialVmState();
    const errors = validateCreateVm(state, { ...input, name: "web_vm!", username: "admin", resourceGroup: "rg-portfolio-labs", keyName: "" });
    expect(errors.name).toMatch(/cannot contain non-ASCII or special characters/);
    expect(errors.username).toMatch(/reserved/);
    expect(errors.resourceGroup).toMatch(/already exists/);
    expect(errors.keyName).toMatch(/must not be empty/);
    expect(validateCreateVm(state, { ...input, name: "web-vm-" }).name).toMatch(/end with '\.' or '-'/);
    expect(validateCreateVm(state, { ...input, authType: "password", password: "short", confirmPassword: "short" }).password).toMatch(/between 12 and 72/);
  });

  it("creates a VM with its NSG rules and supporting resources", () => {
    const state = created();
    const vm = labVm(state)!;
    expect(state.resourceGroups).toContain("web-rg");
    expect(vm.inbound.map((rule) => `${rule.priority} ${rule.name}`)).toEqual([
      "300 SSH",
      "320 HTTP",
      "65000 AllowVnetInBound",
      "65001 AllowAzureLoadBalancerInBound",
      "65500 DenyAllInBound",
    ]);
    expect(deploymentResources(vm).map((item) => item.type)).toEqual(
      expect.arrayContaining(["Microsoft.Network/networkInterfaces", "Microsoft.Network/networkSecurityGroups", "Microsoft.Compute/disks"]),
    );
    expect(vm.deploymentName).toBe("CreateVm-canonical.ubuntu-24_04-lts-server-20261214100000");
    expect(done(state)["create-vm"]).toBe(true);
    expect(createVm(state, input, now)).toMatchObject({ ok: false, error: expect.stringMatching(/already exists in resource group 'web-rg'/) });
  });

  it("hints when the wrong size or no HTTP port was chosen", () => {
    expect(plainGuideText(hint(created({ size: "Standard_B1s" }), "create-vm") ?? "")).toMatch(/asked for Standard_D4s_v5/);
    const noHttp = created({ ports: ["SSH"] });
    expect(done(noHttp)["create-vm"]).toBe(false);
    expect(plainGuideText(hint(noHttp, "create-vm") ?? "")).toMatch(/Allow HTTP \(80\)/);
  });

  it("evaluates NSG rules by priority", () => {
    let state = created();
    expect(portOpenToInternet(labVm(state)!.inbound, 22)).toBe(true);
    expect(plainGuideText(hint(state, "restrict-ssh") ?? "")).toMatch(/still open to any source/);

    // A deny rule with a lower priority number wins over the SSH allow.
    const deny: RuleInput = { ...ruleToInput(sshRule(state)), name: "DenySshInternet", priority: "200", action: "Deny" };
    const denied = unwrap(addInboundRule(state, "web-vm", deny, now));
    expect(done(denied)["restrict-ssh"]).toBe(true);

    expect(addInboundRule(state, "web-vm", { ...deny, priority: "300" }, now)).toMatchObject({ ok: false, error: expect.stringMatching(/'SSH' already uses priority 300/) });
    expect(addInboundRule(state, "web-vm", { ...deny, priority: "50" }, now)).toMatchObject({ ok: false, error: expect.stringMatching(/between 100 and 4096/) });
    expect(updateInboundRule(state, "web-vm", "SSH", { ...myIp(state), sourceType: "IP Addresses", source: "203.0.113.999" }, now)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not a valid IP address/),
    });

    state = unwrap(updateInboundRule(state, "web-vm", "SSH", myIp(state), now));
    expect(sshRule(state).source).toBe(LEARNER_IP);
    expect(done(state)["restrict-ssh"]).toBe(true);

    // An Any-port allow reopens SSH.
    const anyPort: RuleInput = { ...ruleToInput(sshRule(state)), name: "AllowAll", priority: "100", sourceType: "Any", service: "Custom", ports: "*", protocol: "Any" };
    const reopened = unwrap(addInboundRule(state, "web-vm", anyPort, now));
    expect(plainGuideText(hint(reopened, "restrict-ssh") ?? "")).toMatch(/'AllowAll' allows port 22/);

    const noHttp = unwrap(deleteInboundRule(state, "web-vm", "HTTP", now));
    expect(done(noHttp)["restrict-ssh"]).toBe(false);
    expect(plainGuideText(hint(noHttp, "restrict-ssh") ?? "")).toMatch(/HTTP \(80\) is closed too/);
    expect(deleteInboundRule(state, "web-vm", "DenyAllInBound", now)).toMatchObject({ ok: false });
  });

  it("produces a deterministic week of low CPU on Standard_D4s_v5", () => {
    let state = created();
    state = unwrap(fastForwardWeek(state, "web-vm"));
    const week = cpuSeries(labVm(state)!, "7d");
    expect(week.average).toBeGreaterThanOrEqual(3);
    expect(week.average).toBeLessThanOrEqual(6);
    expect(week.maximum).toBeLessThan(12);
    expect(cpuSeries(labVm(state)!, "7d")).toEqual(week);
    expect(done(viewMetrics(state, "web-vm", "24h"))["review-cpu"]).toBe(false);
    expect(plainGuideText(hint(state, "review-cpu") ?? "")).toMatch(/Last 7 days/);
    expect(done(viewMetrics(state, "web-vm", "7d"))["review-cpu"]).toBe(true);
  });

  it("resizes and hints for the common wrong sizes", () => {
    let state = created();
    expect(monthlyCost("Standard_D4s_v5")).toBeCloseTo(140.16);
    expect(hint(unwrap(resizeVm(state, "web-vm", "Standard_D2s_v5", now)), "resize-vm")).toMatch(/still oversized/);
    expect(hint(unwrap(resizeVm(state, "web-vm", "Standard_B1s", now)), "resize-vm")).toMatch(/only 1 GiB of memory/);
    expect(resizeVm(state, "web-vm", "Standard_D4s_v5", now)).toMatchObject({ ok: false, error: expect.stringMatching(/already size/) });

    state = unwrap(stopVm(state, "web-vm", now));
    state = unwrap(resizeVm(state, "web-vm", "Standard_B1ms", now));
    expect(done(state)["resize-vm"]).toBe(false);
    expect(plainGuideText(hint(state, "resize-vm") ?? "")).toMatch(/VM is stopped/);
    state = unwrap(startVm(state, "web-vm", now));
    expect(done(state)["resize-vm"]).toBe(true);

    // The same work on 1 vCPU shows as about four times the percentage.
    state = unwrap(fastForwardWeek(state, "web-vm"));
    expect(cpuSeries(labVm(state)!, "7d").average).toBeGreaterThan(12);
  });

  it("creates an alert rule with an email action", () => {
    const state = created();
    expect(createAlertRule(state, { ...alert, threshold: "" }, now)).toMatchObject({ ok: false, error: expect.stringMatching(/must be a number/) });
    expect(createAlertRule(state, { ...alert, displayName: "web-server-alerts" }, now)).toMatchObject({ ok: false, error: expect.stringMatching(/between 1 and 12/) });
    expect(createAlertRule(state, { ...alert, email: "me" }, now)).toMatchObject({ ok: false, error: expect.stringMatching(/valid email/) });

    const low = unwrap(createAlertRule(state, { ...alert, name: "low-cpu", operator: "LessThan" }, now));
    expect(plainGuideText(hint(low, "cpu-alert") ?? "")).toMatch(/Greater than/);
    const noEmail = unwrap(createAlertRule(state, { ...alert, actions: "none" }, now));
    expect(plainGuideText(hint(noEmail, "cpu-alert") ?? "")).toMatch(/no email action/);

    const good = unwrap(createAlertRule(state, alert, now));
    expect(done(good)["cpu-alert"]).toBe(true);
    expect(createAlertRule(good, { ...alert, actionGroupName: "other" }, now)).toMatchObject({ ok: false, error: expect.stringMatching(/'high-cpu' already exists/) });
  });

  it("summarises the project", () => {
    let state = created();
    state = unwrap(updateInboundRule(state, "web-vm", "SSH", myIp(state), now));
    state = unwrap(fastForwardWeek(state, "web-vm"));
    state = unwrap(resizeVm(state, "web-vm", "Standard_B2s", now));
    state = unwrap(createAlertRule(state, alert, now));
    const resources = Object.fromEntries(vmProjectResources(state).map((item) => [item.label, item.value]));
    expect(resources["Resizing"]).toBe(
      "Standard_D4s_v5 ($140.16/month) to Standard_B2s ($30.37/month), saving $109.79/month (simulated prices)",
    );
    expect(resources["Network security group inbound rules"]).toContain(`300 SSH: Allow TCP 22 from ${LEARNER_IP}`);
    expect(resources["Percentage CPU (1 week on Standard_D4s_v5)"]).toMatch(/^Average \d\.\d%, maximum \d+\.\d%$/);
    expect(resources["Alert rule"]).toMatch(/greater than 80%, emails me@example.com/);
  });
});
