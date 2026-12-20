import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  allocateElasticIp,
  appInstances,
  browseResponse,
  createAndAnalyzePath,
  createDatabase,
  createDbSubnetGroup,
  createInitialThreeTierState,
  createLoadBalancer,
  createNatGateway,
  createSecurityGroup,
  createTargetGroup,
  createVpcAndMore,
  createVpcOnly,
  DEFAULT_USER_DATA,
  DEFAULT_VPC_ID,
  deleteVpc,
  findTargetGroup,
  groupsIn,
  isPublicSubnet,
  labGroups,
  labVpc,
  launchInstance,
  modifyDatabase,
  NEW_SUBNET_GROUP,
  pathEndpoints,
  planSubnets,
  reanalyzePath,
  refreshDatabases,
  refreshLoadBalancers,
  refreshNatGateways,
  routeTableFor,
  setHealthCheckPath,
  setInboundRules,
  setRoutes,
  subnetsIn,
  targetHealth,
  terminateInstance,
  threeTierAppAwsResources,
  threeTierAppAwsTasks,
  type CreateDatabaseInput,
  type NatOption,
  type SimResult,
  type ThreeTierState,
} from "./three-tier-app-aws-sim";

function ok(result: SimResult): ThreeTierState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}
function error(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected an error");
  }
  return result.error;
}
const tasks = (state: ThreeTierState) => threeTierAppAwsTasks(state);
const doneMap = (state: ThreeTierState) => Object.fromEntries(tasks(state).map((task) => [task.id, task.done]));
const hint = (state: ThreeTierState, index: number) => tasks(state)[index].hint;

function withVpc(nat: NatOption = "1az"): ThreeTierState {
  return ok(
    createVpcAndMore(createInitialThreeTierState(), {
      nameTag: "booking",
      autoGenerate: true,
      cidr: "10.0.0.0/16",
      azs: ["us-east-1a", "us-east-1b"],
      publicSubnets: 2,
      privateSubnets: 4,
      nat,
      s3Endpoint: false,
      dnsHostnames: true,
      dnsResolution: true,
    }),
  );
}
const vpcId = (state: ThreeTierState) => labVpc(state)!.id;
const subnet = (state: ThreeTierState, name: string) => state.subnets.find((item) => item.name === `booking-subnet-${name}`)!;
const rule = (type: "http" | "custom-tcp" | "mysql", portRange: string, source: string) => ({ type, portRange, source, description: "" });

function withGroups(): ThreeTierState {
  let state = withVpc();
  state = ok(createSecurityGroup(state, { name: "alb-sg", description: "ALB", vpcId: vpcId(state), inbound: [rule("http", "80", "0.0.0.0/0")] }));
  state = ok(createSecurityGroup(state, { name: "app-sg", description: "App", vpcId: vpcId(state), inbound: [rule("custom-tcp", "8080", "alb-sg")] }));
  state = ok(createSecurityGroup(state, { name: "db-sg", description: "DB", vpcId: vpcId(state), inbound: [rule("mysql", "3306", "app-sg")] }));
  return state;
}

function dbInput(state: ThreeTierState, overrides: Partial<CreateDatabaseInput> = {}): CreateDatabaseInput {
  return {
    engineVersion: "MySQL 8.4.3",
    template: "production",
    deployment: "multi-az-instance",
    identifier: "booking-db",
    masterUsername: "admin",
    credentials: "secrets-manager",
    password: "",
    confirmPassword: "",
    instanceClass: "db.m7g.large",
    storageGb: "100",
    vpcId: vpcId(state),
    subnetGroup: "booking-db-subnets",
    publicAccess: false,
    securityGroupIds: [labGroups(state).db!.id],
    port: "3306",
    ...overrides,
  };
}

function withDatabase(): ThreeTierState {
  let state = withGroups();
  state = ok(
    createDbSubnetGroup(state, {
      name: "booking-db-subnets",
      description: "Data tier",
      vpcId: vpcId(state),
      subnetIds: [subnet(state, "private3-us-east-1a").id, subnet(state, "private4-us-east-1b").id],
    }),
  );
  state = ok(createDatabase(state, dbInput(state)));
  return refreshDatabases(state);
}

function launch(state: ThreeTierState, name: string, subnetName: string, overrides: { publicIp?: boolean; groups?: string[] } = {}) {
  return ok(
    launchInstance(state, {
      name,
      instanceType: "t3.micro",
      vpcId: vpcId(state),
      subnetId: subnet(state, subnetName).id,
      autoAssignPublicIp: overrides.publicIp ?? false,
      firewall: "existing",
      securityGroupIds: overrides.groups ?? [labGroups(state).app!.id],
      userData: DEFAULT_USER_DATA,
    }),
  );
}

function withAppTier(): ThreeTierState {
  let state = withDatabase();
  state = launch(state, "app-1", "private1-us-east-1a");
  state = launch(state, "app-2", "private2-us-east-1b");
  const targets = appInstances(state).map((instance) => ({ instanceId: instance.id, port: 8080 }));
  state = ok(createTargetGroup(state, { name: "booking-tg", port: "8080", vpcId: vpcId(state), healthPath: "/health", targets }));
  state = ok(
    createLoadBalancer(state, {
      name: "booking-alb",
      scheme: "internet-facing",
      vpcId: vpcId(state),
      subnetIds: [subnet(state, "public1-us-east-1a").id, subnet(state, "public2-us-east-1b").id],
      securityGroupIds: [labGroups(state).alb!.id],
      listeners: [{ protocol: "HTTP", port: "80", targetGroupArn: state.targetGroups[0].arn }],
    }),
  );
  return refreshLoadBalancers(state);
}

const endpoint = (state: ThreeTierState, label: RegExp) => pathEndpoints(state).find((item) => label.test(item.label))!.id;
const analyze = (state: ThreeTierState, source: RegExp, destination: RegExp, port: string) =>
  ok(createAndAnalyzePath(state, { name: "", sourceId: endpoint(state, source), destinationId: endpoint(state, destination), port }));

describe("three-tier app (AWS) simulator", () => {
  it("starts with only the default VPC and no task done", () => {
    const state = createInitialThreeTierState();
    expect(state.vpcs).toHaveLength(1);
    expect(state.vpcs[0].id).toBe(DEFAULT_VPC_ID);
    expect(tasks(state).map((task) => task.id)).toEqual(["create-vpc", "security-groups", "create-database", "launch-app-tier", "test-access"]);
    expect(tasks(state).every((task) => !task.done && task.hint === null)).toBe(true);
  });

  it("plans VPC and more subnets like the console", () => {
    const plan = planSubnets({ nameTag: "booking", autoGenerate: true, cidr: "10.0.0.0/16", azs: ["us-east-1a", "us-east-1b"], publicSubnets: 2, privateSubnets: 4 });
    expect(plan.map((item) => `${item.name} ${item.cidr}`)).toEqual([
      "booking-subnet-public1-us-east-1a 10.0.0.0/20",
      "booking-subnet-public2-us-east-1b 10.0.16.0/20",
      "booking-subnet-private1-us-east-1a 10.0.128.0/20",
      "booking-subnet-private2-us-east-1b 10.0.144.0/20",
      "booking-subnet-private3-us-east-1a 10.0.160.0/20",
      "booking-subnet-private4-us-east-1b 10.0.176.0/20",
    ]);
  });

  it("creates the VPC with public and private subnets and a NAT gateway", () => {
    const state = withVpc();
    const vpc = labVpc(state)!;
    expect(vpc.name).toBe("booking-vpc");
    expect(subnetsIn(state, vpc.id)).toHaveLength(6);
    expect(isPublicSubnet(state, subnet(state, "public1-us-east-1a").id)).toBe(true);
    expect(isPublicSubnet(state, subnet(state, "private1-us-east-1a").id)).toBe(false);
    expect(routeTableFor(state, subnet(state, "private4-us-east-1b").id)!.routes[1].target).toMatch(/^nat-/);
    expect(doneMap(state)["create-vpc"]).toBe(true);
    expect(error(createVpcOnly(state, { name: "x", cidr: "10.0.1.5/16" }))).toMatch(/Did you mean 10.0.0.0\/16/);
  });

  it("keeps the VPC task open without a NAT gateway, and fixes it with a NAT gateway and routes", () => {
    let state = withVpc("none");
    expect(doneMap(state)["create-vpc"]).toBe(false);
    expect(plainGuideText(hint(state, 0) ?? "")).toMatch(/no route to a NAT gateway/);
    expect(error(createNatGateway(state, { name: "nat", subnetId: subnet(state, "public1-us-east-1a").id, connectivity: "public", allocationId: "" }))).toMatch(
      /Elastic IP/,
    );
    const allocated = allocateElasticIp(state);
    state = ok(createNatGateway(allocated.state, { name: "nat", subnetId: subnet(state, "public1-us-east-1a").id, connectivity: "public", allocationId: allocated.allocationId }));
    state = refreshNatGateways(state);
    const natId = state.natGateways[0].id;
    for (const name of ["private1-us-east-1a", "private2-us-east-1b", "private3-us-east-1a", "private4-us-east-1b"]) {
      const table = routeTableFor(state, subnet(state, name).id)!;
      expect(error(setRoutes(state, table.id, [{ destination: "0.0.0/0", target: natId }]))).toMatch(/malformed/);
      state = ok(setRoutes(state, table.id, [{ destination: "0.0.0.0/0", target: natId }]));
    }
    expect(doneMap(state)["create-vpc"]).toBe(true);
  });

  it("explains a VPC only VPC and deletes it", () => {
    let state = ok(createVpcOnly(createInitialThreeTierState(), { name: "booking", cidr: "10.0.0.0/16" }));
    expect(plainGuideText(hint(state, 0) ?? "")).toMatch(/VPC only creates just the VPC/);
    state = ok(deleteVpc(state, vpcId(state)));
    expect(state.vpcs).toHaveLength(1);
  });

  it("chains the security groups and rejects references that don't exist yet", () => {
    let state = withVpc();
    expect(error(createSecurityGroup(state, { name: "app-sg", description: "App", vpcId: vpcId(state), inbound: [rule("custom-tcp", "8080", "alb-sg")] }))).toMatch(
      /does not exist in this VPC/,
    );
    expect(error(createSecurityGroup(state, { name: "x", description: "", vpcId: vpcId(state), inbound: [] }))).toMatch(/description/);
    state = withGroups();
    expect(doneMap(state)["security-groups"]).toBe(true);
    const { app } = labGroups(state);
    expect(app!.inbound[0].source).toEqual({ kind: "sg", groupId: labGroups(state).alb!.id });
  });

  it("keeps the security group task open when a tier trusts an IP range", () => {
    let state = withGroups();
    const { app, db } = labGroups(state);
    state = ok(setInboundRules(state, app!.id, [rule("custom-tcp", "8080", "0.0.0.0/0")]));
    expect(doneMap(state)["security-groups"]).toBe(false);
    expect(plainGuideText(hint(state, 1) ?? "")).toMatch(/app-sg allows 8080 from 0.0.0.0\/0.*reference alb-sg/);
    state = ok(setInboundRules(state, app!.id, [rule("custom-tcp", "8080", "alb-sg")]));
    state = ok(setInboundRules(state, db!.id, [rule("mysql", "3306", "10.0.0.0/16")]));
    expect(plainGuideText(hint(state, 1) ?? "")).toMatch(/db-sg allows 3306 from 10.0.0.0\/16/);
    expect(error(setInboundRules(state, db!.id, [rule("mysql", "3306", "10.0.0.0/33")]))).toMatch(/not valid/);
  });

  it("flags groups created in the default VPC", () => {
    let state = withVpc();
    state = ok(createSecurityGroup(state, { name: "alb-sg", description: "ALB", vpcId: DEFAULT_VPC_ID, inbound: [rule("http", "80", "0.0.0.0/0")] }));
    expect(plainGuideText(hint(state, 1) ?? "")).toMatch(/alb-sg is in the default VPC/);
  });

  it("creates a Multi-AZ private database that becomes Available on refresh", () => {
    let state = withGroups();
    expect(
      error(createDbSubnetGroup(state, { name: "one", description: "x", vpcId: vpcId(state), subnetIds: [subnet(state, "private3-us-east-1a").id] })),
    ).toMatch(/Current AZ coverage: us-east-1a/);
    expect(error(createDatabase(state, dbInput(state, { credentials: "self-managed", password: "short", confirmPassword: "short" })))).toMatch(/8 to 41/);
    expect(error(createDatabase(state, dbInput(state, { identifier: "1db" })))).toMatch(/first character must be a letter/);
    state = withDatabase();
    const db = state.databases[0];
    expect(db.secondaryAz).toBe("us-east-1b");
    expect(doneMap(state)["create-database"]).toBe(true);
  });

  it("teaches about public subnets, Single-AZ, public access and the default group", () => {
    let state = withGroups();
    state = ok(createDatabase(state, dbInput(state, { subnetGroup: NEW_SUBNET_GROUP })));
    state = refreshDatabases(state);
    expect(plainGuideText(hint(state, 2) ?? "")).toMatch(/includes public subnets/);

    state = withDatabase();
    const defaultSg = groupsIn(state, vpcId(state)).find((group) => group.isDefault)!;
    state = refreshDatabases(ok(modifyDatabase(state, "booking-db", { deployment: "single-az", publicAccess: true, securityGroupIds: [defaultSg.id, labGroups(state).db!.id] })));
    expect(plainGuideText(hint(state, 2) ?? "")).toMatch(/Single-AZ/);
    state = refreshDatabases(ok(modifyDatabase(state, "booking-db", { deployment: "multi-az-instance", publicAccess: true, securityGroupIds: [defaultSg.id] })));
    expect(plainGuideText(hint(state, 2) ?? "")).toMatch(/Public access set to Yes/);
    state = ok(modifyDatabase(state, "booking-db", { deployment: "multi-az-instance", publicAccess: false, securityGroupIds: [defaultSg.id] }));
    expect(error(modifyDatabase(state, "booking-db", { deployment: "single-az", publicAccess: false, securityGroupIds: [defaultSg.id] }))).toMatch(/not in available state/);
    state = refreshDatabases(state);
    expect(plainGuideText(hint(state, 2) ?? "")).toMatch(/db-sg is its only VPC security group/);
  });

  it("puts the app tier behind a load balancer with healthy targets", () => {
    const state = withAppTier();
    expect(doneMap(state)["launch-app-tier"]).toBe(true);
    expect(browseResponse(state, "booking-alb").status).toBe(200);
    expect(state.loadBalancers[0].dnsName).toMatch(/^booking-alb-\d{10}\.us-east-1\.elb\.amazonaws\.com$/);
  });

  it("rejects an internet-facing load balancer in private subnets", () => {
    const state = withGroups();
    const tg = ok(createTargetGroup(state, { name: "booking-tg", port: "8080", vpcId: vpcId(state), healthPath: "/health", targets: [] }));
    const message = error(
      createLoadBalancer(tg, {
        name: "booking-alb",
        scheme: "internet-facing",
        vpcId: vpcId(tg),
        subnetIds: [subnet(tg, "private1-us-east-1a").id, subnet(tg, "private2-us-east-1b").id],
        securityGroupIds: [labGroups(tg).alb!.id],
        listeners: [{ protocol: "HTTP", port: "80", targetGroupArn: tg.targetGroups[0].arn }],
      }),
    );
    expect(message).toMatch(/internet-facing load balancer needs public subnets with an internet gateway route/);
    expect(
      error(
        createLoadBalancer(tg, {
          name: "booking-alb",
          scheme: "internet-facing",
          vpcId: vpcId(tg),
          subnetIds: [subnet(tg, "public1-us-east-1a").id],
          securityGroupIds: [labGroups(tg).alb!.id],
          listeners: [{ protocol: "HTTP", port: "80", targetGroupArn: tg.targetGroups[0].arn }],
        }),
      ),
    ).toMatch(/two different Availability Zones/);
  });

  it("marks targets unhealthy for a wide-open group, a wrong path or a public instance", () => {
    let state = withAppTier();
    const group = state.targetGroups[0];
    state = ok(setHealthCheckPath(state, group.arn, "/"));
    expect(targetHealth(state, findTargetGroup(state, group.arn)!, group.targets[0]).description).toMatch(/\[302\]/);
    state = ok(setHealthCheckPath(state, group.arn, "/health"));
    state = ok(setInboundRules(state, labGroups(state).app!.id, [rule("custom-tcp", "8080", "db-sg")]));
    expect(targetHealth(state, findTargetGroup(state, group.arn)!, group.targets[0]).reason).toBe("Target.Timeout");
    expect(plainGuideText(hint(state, 3) ?? "")).toMatch(/unhealthy/);

    state = withDatabase();
    state = launch(state, "app-1", "private1-us-east-1a", { publicIp: true });
    expect(plainGuideText(hint(state, 3) ?? "")).toMatch(/has a public IP address/);
    state = ok(terminateInstance(state, state.instances[0].id));
    state = launch(state, "app-1", "public1-us-east-1a");
    expect(plainGuideText(hint(state, 3) ?? "")).toMatch(/public subnet/);
  });

  it("can't install the app without a NAT gateway route", () => {
    let state = withVpc("none");
    state = ok(createSecurityGroup(state, { name: "app-sg", description: "App", vpcId: vpcId(state), inbound: [] }));
    state = launch(state, "app-1", "private1-us-east-1a");
    expect(state.instances[0].appInstalled).toBe(false);
    expect(plainGuideText(hint(state, 3) ?? "")).toMatch(/couldn't install the app/);
  });

  it("analyzes the five paths with explanations and completes every task", () => {
    let state = withAppTier();
    state = analyze(state, /booking-igw/, /ELB app\/booking-alb/, "80");
    expect(state.paths[0].reachable).toBe(true);
    state = analyze(state, /booking-igw/, /^app-1$/, "8080");
    expect(state.paths[1]).toMatchObject({ reachable: false });
    expect(state.paths[1].explanation).toMatch(/no public IPv4 address/);
    state = analyze(state, /ELB app\/booking-alb/, /^app-1$/, "8080");
    expect(state.paths[2].reachable).toBe(true);
    state = analyze(state, /^app-1$/, /RDSNetworkInterface/, "3306");
    expect(state.paths[3].reachable).toBe(true);
    expect(plainGuideText(hint(state, 4) ?? "")).toMatch(/Internet gateway → booking-db/);
    state = analyze(state, /booking-igw/, /RDSNetworkInterface/, "3306");
    expect(state.paths[4].explanation).toMatch(/isn't publicly accessible/);
    expect(tasks(state).every((task) => task.done)).toBe(true);

    const resources = threeTierAppAwsResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.length).toBeLessThanOrEqual(7);
    expect(resources.find((item) => item.label === "VPC")?.value).toBe("booking-vpc (10.0.0.0/16)");
    expect(resources.find((item) => item.label === "Path results")?.value).toMatch(/^5 of 5/);
  });

  it("explains blocked paths and re-analyzes after a fix", () => {
    let state = withAppTier();
    const { app, db } = labGroups(state);
    state = ok(setInboundRules(state, db!.id, []));
    state = analyze(state, /^app-1$/, /RDSNetworkInterface/, "3306");
    expect(state.paths[0].explanation).toMatch(/db-sg.*TCP 3306 from app-1/);
    expect(plainGuideText(hint(state, 4) ?? "")).toMatch(/should be reachable/);
    state = ok(setInboundRules(state, db!.id, [rule("mysql", "3306", app!.name)]));
    state = ok(reanalyzePath(state, state.paths[0].id));
    expect(state.paths[0]).toMatchObject({ reachable: true, analysisCount: 2 });

    // app-1 reaches the internet through the NAT gateway.
    state = analyze(state, /^app-1$/, /booking-igw/, "443");
    expect(state.paths[1].reachable).toBe(true);
    expect(state.paths[1].hops.join(" ")).toMatch(/NAT gateway/);
    expect(error(createAndAnalyzePath(state, { name: "", sourceId: endpoint(state, /^app-1$/), destinationId: endpoint(state, /^app-1$/), port: "80" }))).toMatch(/different/);
  });
});
