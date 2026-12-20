import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addHealthProbe,
  addPrivateEndpoint,
  addSubnet,
  backendHealth,
  browseGateway,
  checkPassed,
  createAppGateway,
  createInitialThreeTierState,
  createNsg,
  createSqlDatabase,
  createVm,
  createVnet,
  defaultCreateGatewayInput,
  defaultCreateSqlInput,
  defaultCreateVmInput,
  defaultCreateVnetInput,
  defaultNewServerInput,
  defaultProbeInput,
  defaultRuleInput,
  deleteInboundRule,
  deleteVnet,
  dissociatePublicIp,
  evaluateInbound,
  findGateway,
  findNsg,
  findVnet,
  gatewayFrontendIp,
  inboundRules,
  runConnectionTest,
  saveBackendPort,
  saveInboundRule,
  savePoolTargets,
  setPublicNetworkAccess,
  setSubnetNsg,
  suggestedRuleName,
  threeTierAppAzureProjectResources,
  threeTierAppAzureTasks,
  updateSubnet,
  validateCreateGateway,
  validateCreateSql,
  validateCreateVnet,
  validateSubnet,
  type ConnectionInput,
  type CreateGatewayInput,
  type CreateSqlInput,
  type RuleInput,
  type SimResult,
  type ThreeTierState,
} from "./three-tier-app-azure-sim";

const NOW = "2025-01-01T00:00:00.000Z";

function ok(result: SimResult): ThreeTierState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function errorOf(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected an error");
  }
  return result.error;
}

const task = (state: ThreeTierState, id: string) => threeTierAppAzureTasks(state).find((item) => item.id === id)!;

const LAB_SUBNETS = [
  { name: "snet-appgw", prefix: "10.10.0.0/24" },
  { name: "snet-app", prefix: "10.10.1.0/24" },
  { name: "snet-data", prefix: "10.10.2.0/24" },
];

function withVnet(): ThreeTierState {
  return ok(
    createVnet(
      createInitialThreeTierState(),
      { ...defaultCreateVnetInput(), resourceGroup: "rg-three-tier", name: "vnet-booking", addressSpace: "10.10.0.0/16", subnets: LAB_SUBNETS },
      NOW,
    ),
  );
}

function rule(state: ThreeTierState, nsg: string, change: Partial<RuleInput>): RuleInput {
  const base = defaultRuleInput(findNsg(state, nsg)!);
  const input = { ...base, ...change };
  return { ...input, name: change.name ?? suggestedRuleName(input) };
}

function withNsgs(): ThreeTierState {
  let state = withVnet();
  for (const name of ["nsg-app", "nsg-data"]) {
    state = ok(createNsg(state, { resourceGroup: "rg-three-tier", name, region: "eastus" }, NOW));
  }
  state = ok(setSubnetNsg(state, "vnet-booking", "snet-app", "nsg-app", NOW));
  state = ok(setSubnetNsg(state, "vnet-booking", "snet-data", "nsg-data", NOW));
  state = ok(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { sourceKind: "IP Addresses", sourceAddresses: "10.10.0.0/24", ports: "8080", protocol: "TCP", priority: "100" }), NOW));
  state = ok(saveInboundRule(state, "nsg-data", rule(state, "nsg-data", { sourceKind: "IP Addresses", sourceAddresses: "10.10.1.0/24", service: "MS SQL", ports: "1433", protocol: "TCP", priority: "100" }), NOW));
  state = ok(
    saveInboundRule(state, "nsg-data", rule(state, "nsg-data", { sourceKind: "Service Tag", sourceTag: "VirtualNetwork", service: "MS SQL", ports: "1433", protocol: "TCP", action: "Deny", priority: "200" }), NOW),
  );
  return state;
}

function sqlInput(change: Partial<CreateSqlInput> = {}): CreateSqlInput {
  return {
    ...defaultCreateSqlInput(),
    resourceGroup: "rg-three-tier",
    databaseName: "sqldb-booking",
    newServer: { ...defaultNewServerInput(), name: "sql-booking-vince" },
    connectivity: "private",
    privateEndpoints: [{ name: "pe-sql-booking", vnet: "vnet-booking", subnet: "snet-data", dnsIntegration: true }],
    ...change,
  };
}

function withSql(): ThreeTierState {
  return ok(createSqlDatabase(withNsgs(), sqlInput(), NOW));
}

function withVms(state = withSql()): ThreeTierState {
  for (const name of ["vm-app-1", "vm-app-2"]) {
    state = ok(createVm(state, { ...defaultCreateVmInput(), resourceGroup: "rg-three-tier", name, vnet: "vnet-booking", subnet: "snet-app", publicIp: "none" }, NOW));
  }
  return state;
}

function gatewayInput(change: Partial<CreateGatewayInput> = {}): CreateGatewayInput {
  return {
    ...defaultCreateGatewayInput(),
    resourceGroup: "rg-three-tier",
    name: "appgw-booking",
    vnet: "vnet-booking",
    subnet: "snet-appgw",
    publicIpName: "pip-appgw-booking",
    pools: [{ name: "pool-app", targets: ["vm-app-1", "vm-app-2"] }],
    rules: [{ name: "rule-http", priority: "100", listenerName: "listener-http", listenerPort: "80", pool: "pool-app", settingsName: "settings-8080", settingsPort: "8080" }],
    ...change,
  };
}

function withGateway(): ThreeTierState {
  let state = ok(createAppGateway(withVms(), gatewayInput(), NOW));
  state = ok(addHealthProbe(state, "appgw-booking", { ...defaultProbeInput("settings-8080"), name: "probe-health", path: "/health" }, NOW));
  return state;
}

const test = (state: ThreeTierState, input: Partial<ConnectionInput>) => {
  const result = runConnectionTest(state, { sourceType: "internet", source: "", destinationType: "manual", destination: "", protocol: "TCP", port: "80", ...input }, NOW);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result;
};

function allTests(state: ThreeTierState): ThreeTierState {
  const frontend = gatewayFrontendIp(findGateway(state, "appgw-booking")!);
  state = test(state, { destination: frontend, port: "80" }).state;
  state = test(state, { destinationType: "vm", destination: "vm-app-1", port: "8080" }).state;
  state = test(state, { sourceType: "gateway", source: "appgw-booking", destinationType: "vm", destination: "vm-app-1", port: "8080" }).state;
  state = test(state, { sourceType: "vm", source: "vm-app-1", destination: "10.10.2.4", port: "1433" }).state;
  state = test(state, { destination: "sql-booking-vince.database.windows.net", port: "1433" }).state;
  return state;
}

describe("three-tier-app azure: virtual network", () => {
  it("creates vnet-booking with three subnets and completes task 1", () => {
    const state = withVnet();
    expect(findVnet(state, "vnet-booking")?.subnets.map((subnet) => subnet.prefix)).toEqual(["10.10.0.0/24", "10.10.1.0/24", "10.10.2.0/24"]);
    expect(task(state, "create-vnet").done).toBe(true);
    expect(task(createInitialThreeTierState(), "create-vnet").done).toBe(false);
  });

  it("rejects overlapping, misaligned and out-of-range subnets", () => {
    expect(validateSubnet("10.10.0.0/16", [{ name: "snet-app", prefix: "10.10.1.0/24" }], { name: "snet-data", prefix: "10.10.1.0/24" })).toMatch(/overlaps with subnet 'snet-app'/);
    expect(validateSubnet("10.10.0.0/16", [], { name: "snet-data", prefix: "10.10.2.5/24" })).toMatch(/Did you mean 10\.10\.2\.0\/24/);
    expect(validateSubnet("10.10.0.0/16", [], { name: "snet-data", prefix: "10.20.0.0/24" })).toMatch(/isn't within the virtual network's address space/);
    const errors = validateCreateVnet(createInitialThreeTierState(), { ...defaultCreateVnetInput(), resourceGroup: "rg-three-tier", name: "vnet-booking", addressSpace: "10.10.0.0/16" });
    expect(errors.find(([label]) => label === "IP addresses > Subnets")?.[1]).toMatch(/default: .*isn't within/);
  });

  it("explains a wrong subnet range and lets the learner fix it on the Subnets page", () => {
    let state = ok(
      createVnet(
        createInitialThreeTierState(),
        { ...defaultCreateVnetInput(), resourceGroup: "rg-three-tier", name: "vnet-booking", addressSpace: "10.10.0.0/16", subnets: [LAB_SUBNETS[0], LAB_SUBNETS[1], { name: "snet-data", prefix: "10.10.3.0/24" }] },
        NOW,
      ),
    );
    expect(plainGuideText(task(state, "create-vnet").hint ?? "")).toMatch(/snet-data uses 10\.10\.3\.0\/24/);
    state = ok(updateSubnet(state, "vnet-booking", "snet-data", { name: "snet-data", prefix: "10.10.2.0/24" }, NOW));
    expect(task(state, "create-vnet").done).toBe(true);
    expect(errorOf(addSubnet(state, "vnet-booking", { name: "extra", prefix: "10.10.0.0/23" }, NOW))).toMatch(/overlaps/);
  });

  it("won't delete a virtual network that has resources in it", () => {
    const state = withVms();
    expect(errorOf(deleteVnet(state, "vnet-booking", NOW))).toMatch(/in use by vm-app-1, vm-app-2, pe-sql-booking/);
  });
});

describe("three-tier-app azure: NSG rules", () => {
  it("evaluates rules lowest priority number first, with the default rules last", () => {
    const state = withNsgs();
    const vnet = findVnet(state, "vnet-booking")!;
    const data = findNsg(state, "nsg-data")!;
    expect(inboundRules(data).map((item) => item.priority)).toEqual([100, 200, 65000, 65001, 65500]);
    expect(evaluateInbound(data, { sourceIp: "10.10.1.4", destinationIp: "10.10.2.4", port: 1433, protocol: "TCP" }, vnet).action).toBe("Allow");
    expect(evaluateInbound(data, { sourceIp: "10.10.0.4", destinationIp: "10.10.2.4", port: 1433, protocol: "TCP" }, vnet).name).toBe("DenyTagMS_SQLInbound");
    expect(evaluateInbound(data, { sourceIp: "10.10.0.4", destinationIp: "10.10.2.4", port: 22, protocol: "TCP" }, vnet).name).toBe("AllowVnetInBound");
    expect(task(state, "nsg-rules").done).toBe(true);
  });

  it("validates priority, names and address ranges", () => {
    const state = withNsgs();
    expect(errorOf(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { priority: "100", name: "Other" }), NOW))).toMatch(/already uses priority 100/);
    expect(errorOf(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { priority: "50" }), NOW))).toMatch(/between 100 and 4096/);
    expect(errorOf(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { sourceKind: "IP Addresses", sourceAddresses: "10.10.0.9/24" }), NOW))).toMatch(/Did you mean 10\.10\.0\.0\/24/);
    expect(errorOf(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { sourceKind: "Application security group" }), NOW))).toMatch(/no application security groups/);
  });

  it("keeps the task open when the app rule allows Any source", () => {
    let state = withVnet();
    state = ok(createNsg(state, { resourceGroup: "rg-three-tier", name: "nsg-app", region: "eastus" }, NOW));
    state = ok(setSubnetNsg(state, "vnet-booking", "snet-app", "nsg-app", NOW));
    state = ok(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { ports: "8080", protocol: "TCP" }), NOW));
    expect(task(state, "nsg-rules").done).toBe(false);
    expect(plainGuideText(task(state, "nsg-rules").hint ?? "")).toMatch(/lets anyone on the internet reach port 8080/);
  });

  it("explains that AllowVnetInBound lets every subnet reach SQL until the deny rule exists", () => {
    let state = withNsgs();
    state = ok(deleteInboundRule(state, "nsg-data", "DenyTagMS_SQLInbound", NOW));
    expect(plainGuideText(task(state, "nsg-rules").hint ?? "")).toMatch(/AllowVnetInBound \(65000\) still lets every subnet/);
  });

  it("explains a deny rule that runs before the allow rule", () => {
    let state = withNsgs();
    for (const name of ["DenyTagMS_SQLInbound", "AllowCidrBlockMS_SQLInbound"]) {
      state = ok(deleteInboundRule(state, "nsg-data", name, NOW));
    }
    state = ok(saveInboundRule(state, "nsg-data", rule(state, "nsg-data", { sourceKind: "Service Tag", sourceTag: "VirtualNetwork", ports: "1433", protocol: "TCP", action: "Deny", priority: "150", name: "DenyVnet" }), NOW));
    state = ok(saveInboundRule(state, "nsg-data", rule(state, "nsg-data", { sourceKind: "IP Addresses", sourceAddresses: "10.10.1.0/24", ports: "1433", protocol: "TCP", priority: "300", name: "AllowApp" }), NOW));
    expect(task(state, "nsg-rules").done).toBe(false);
    expect(plainGuideText(task(state, "nsg-rules").hint ?? "")).toMatch(/Rule DenyVnet \(priority 150\) denies the app tier too/);
  });
});

describe("three-tier-app azure: Azure SQL", () => {
  it("creates the database with a private endpoint at 10.10.2.4 and public access off", () => {
    const state = withSql();
    expect(state.privateEndpoints[0]).toMatchObject({ name: "pe-sql-booking", subnet: "snet-data", ip: "10.10.2.4", dnsIntegration: true });
    expect(state.sqlServers[0].publicNetworkAccess).toBe("Disabled");
    expect(task(state, "create-sql").done).toBe(true);
  });

  it("rejects a taken server name and weak SQL passwords", () => {
    const state = withNsgs();
    const taken = validateCreateSql(state, sqlInput({ newServer: { ...defaultNewServerInput(), name: "sql-booking" } }));
    expect(taken.find(([label]) => label === "Basics > Server")?.[1]).toMatch(/already in use/);
    const weak = validateCreateSql(state, sqlInput({ newServer: { ...defaultNewServerInput(), name: "sql-booking-x", auth: "sql", adminLogin: "admin", password: "short", confirmPassword: "short" } }));
    expect(weak.find(([label]) => label === "Basics > Server")?.[1]).toMatch(/typical system name/);
    const none = validateCreateSql(state, sqlInput({ privateEndpoints: [] }));
    expect(none.find(([label]) => label === "Networking > Private endpoints")?.[1]).toMatch(/at least one private endpoint/);
  });

  it("teaches the fix when the learner picked the public endpoint", () => {
    let state = ok(createSqlDatabase(withNsgs(), sqlInput({ connectivity: "public", privateEndpoints: [] }), NOW));
    expect(state.sqlServers[0].publicNetworkAccess).toBe("Enabled");
    expect(plainGuideText(task(state, "create-sql").hint ?? "")).toMatch(/has no private endpoint/);
    state = ok(addPrivateEndpoint(state, "sql-booking-vince", { name: "pe-sql-booking", vnet: "vnet-booking", subnet: "snet-data", dnsIntegration: true }, NOW));
    expect(plainGuideText(task(state, "create-sql").hint ?? "")).toMatch(/Public network access is still Enabled/);
    state = ok(setPublicNetworkAccess(state, "sql-booking-vince", "Disabled", NOW));
    expect(task(state, "create-sql").done).toBe(true);
  });
});

describe("three-tier-app azure: app tier and Application Gateway", () => {
  it("needs a dedicated subnet for the gateway", () => {
    const errors = validateCreateGateway(withVms(), gatewayInput({ subnet: "snet-app" }));
    expect(errors.find(([label]) => label === "Basics > Subnet")?.[1]).toMatch(/Application Gateway needs a dedicated subnet/);
  });

  it("keeps the task open while a VM has a public IP", () => {
    let state = ok(createVm(withSql(), { ...defaultCreateVmInput(), resourceGroup: "rg-three-tier", name: "vm-app-1", vnet: "vnet-booking", subnet: "snet-app" }, NOW));
    expect(state.vms[0].publicIpName).toBe("vm-app-1-ip");
    expect(plainGuideText(task(state, "deploy-app-tier").hint ?? "")).toMatch(/has a public IP address/);
    state = ok(dissociatePublicIp(state, "vm-app-1", NOW));
    expect(state.vms[0].publicIpName).toBeNull();
  });

  it("reports 404 from the default probe until a /health probe exists", () => {
    let state = ok(createAppGateway(withVms(), gatewayInput(), NOW));
    const gateway = findGateway(state, "appgw-booking")!;
    expect(gateway.instanceIps).toEqual(["10.10.0.4", "10.10.0.5"]);
    expect(backendHealth(state, gateway).every((row) => /invalid status code: 404/.test(row.details))).toBe(true);
    expect(browseGateway(state, gateway).status).toBe(502);
    expect(plainGuideText(task(state, "deploy-app-tier").hint ?? "")).toMatch(/Add a health probe/);
    state = ok(addHealthProbe(state, "appgw-booking", { ...defaultProbeInput("settings-8080"), name: "probe-health", path: "/health" }, NOW));
    expect(backendHealth(state, findGateway(state, "appgw-booking")!).map((row) => row.healthy)).toEqual([true, true]);
    expect(task(state, "deploy-app-tier").done).toBe(true);
  });

  it("shows NSG and port problems in backend health", () => {
    let state = withGateway();
    state = ok(saveInboundRule(state, "nsg-app", rule(state, "nsg-app", { ports: "*", action: "Deny", priority: "4000", name: "DenyAll" }), NOW));
    expect(backendHealth(state, findGateway(state, "appgw-booking")!)[0].healthy).toBe(true);
    state = ok(deleteInboundRule(state, "nsg-app", "AllowCidrBlockCustom8080Inbound", NOW));
    expect(backendHealth(state, findGateway(state, "appgw-booking")!)[0].details).toMatch(/NSG\/UDR\/Firewall is blocking.*DenyAll/);
    let ported = ok(saveBackendPort(withGateway(), "appgw-booking", "settings-8080", "80", NOW));
    expect(backendHealth(ported, findGateway(ported, "appgw-booking")!)[0].details).toMatch(/listens on port 8080/);
    ported = ok(savePoolTargets(ported, "appgw-booking", "pool-app", ["vm-app-1"], NOW));
    expect(plainGuideText(task(ported, "deploy-app-tier").hint ?? "")).toMatch(/missing vm-app-2/);
  });

  it("won't put a VM in the gateway subnet", () => {
    const state = withGateway();
    const result = createVm(state, { ...defaultCreateVmInput(), resourceGroup: "rg-three-tier", name: "vm-extra", vnet: "vnet-booking", subnet: "snet-appgw", publicIp: "none" }, NOW);
    expect(errorOf(result)).toMatch(/Application Gateway needs a dedicated subnet/);
  });
});

describe("three-tier-app azure: connection troubleshoot", () => {
  it("passes all five path checks and completes every task", () => {
    const state = allTests(withGateway());
    expect(state.runs.map((run) => [run.check, run.reachable, run.passed])).toEqual([
      ["internet-gateway", true, true],
      ["internet-vm", false, true],
      ["gateway-vm", true, true],
      ["vm-sql", true, true],
      ["internet-sql", false, true],
    ]);
    expect(state.runs[2].rules.find((hit) => hit.direction === "Inbound")).toMatchObject({ nsg: "nsg-app", rule: "AllowCidrBlockCustom8080Inbound", priority: 100 });
    expect(state.runs[4].summary).toMatch(/Deny Public Network Access is set to Yes/);
    expect(threeTierAppAzureTasks(state).every((item) => item.done)).toBe(true);
    const resources = threeTierAppAzureProjectResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.find((item) => item.label === "Application gateway")?.value).toMatch(/backend health 2\/2 healthy/);
  });

  it("resolves the server name to the private endpoint from inside the VNet", () => {
    const { run } = test(withGateway(), { sourceType: "vm", source: "vm-app-1", destination: "sql-booking-vince.database.windows.net", port: "1433" });
    expect(run.check).toBe("vm-sql");
    expect(run.resolvedIp).toBe("10.10.2.4");
    expect(run.notes.join(" ")).toMatch(/privatelink\.database\.windows\.net/);
    expect(run.notes.join(" ")).toMatch(/Private endpoint network policies are Disabled/);
  });

  it("applies nsg-data to the private endpoint once network policies are on", () => {
    let state = ok(updateSubnet(withGateway(), "vnet-booking", "snet-data", { name: "snet-data", prefix: "10.10.2.0/24", privateEndpointPolicy: "Enabled" }, NOW));
    const fromApp = test(state, { sourceType: "vm", source: "vm-app-1", destination: "10.10.2.4", port: "1433" }).run;
    expect(fromApp.rules.find((hit) => hit.direction === "Inbound")?.rule).toBe("AllowCidrBlockMS_SQLInbound");
    const fromGateway = test(state, { sourceType: "gateway", source: "appgw-booking", destination: "10.10.2.4", port: "1433" }).run;
    expect(fromGateway.reachable).toBe(false);
    expect(fromGateway.summary).toMatch(/DenyTagMS_SQLInbound/);
    state = test(state, { destination: "10.10.2.4", port: "1433" }).state;
    expect(state.runs[state.runs.length - 1].summary).toMatch(/private IP address/);
  });

  it("records a failed check and explains it", () => {
    let state = ok(setPublicNetworkAccess(withGateway(), "sql-booking-vince", "Enabled", NOW));
    state = test(state, { destination: "sql-booking-vince.database.windows.net", port: "1433" }).state;
    expect(checkPassed(state, "internet-sql")).toBe(false);
    expect(plainGuideText(task(state, "test-access").hint ?? "")).toMatch(/should be unreachable.*Public network access is still Enabled/);
  });

  it("rejects bad input", () => {
    const result = runConnectionTest(withGateway(), { sourceType: "vm", source: "", destinationType: "manual", destination: "x", protocol: "TCP", port: "80" }, NOW);
    expect(result.ok).toBe(false);
    const unknown = runConnectionTest(withGateway(), { sourceType: "internet", source: "", destinationType: "manual", destination: "nowhere", protocol: "TCP", port: "80" }, NOW);
    expect(unknown.ok ? "" : unknown.error).toMatch(/couldn't be resolved/);
  });
});
