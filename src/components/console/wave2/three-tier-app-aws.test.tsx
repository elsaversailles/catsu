import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { getLabScript } from "@/lib/labs/scripts";
import { CloudContext, type CloudContextValue } from "../cloud-context";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";
import { ThreeTierAppAwsConsole } from "./three-tier-app-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

/**
 * A minimal unified-console context, so the test can switch between VPC, EC2
 * and RDS the way search and Console Home do (through the console's entries).
 */
function withCloud() {
  let open: (serviceId: string) => void = () => {};
  const value: CloudContextValue = {
    labId: "three-tier-app",
    provider: "aws",
    script: getLabScript("three-tier-app", "aws"),
    currentService: null,
    place: "service",
    registerEntry: (handler) => {
      open = handler;
      return () => {};
    },
    openService: (service) => open(service.id),
    goHome: () => {},
    home: null,
    notice: null,
    clearNotice: () => {},
    tour: false,
  };
  return { value, open: (serviceId: string) => act(() => open(serviceId)) };
}

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const main = () => within(document.querySelector<HTMLElement>('[data-capture="main"]')!);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Text on screen, skipping the hidden copies Cloudscape keeps for screen reader announcements. */
const shown = (text: RegExp) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];

/** The trigger of a Cloudscape select or multiselect, by its form field label or its aria-label. */
function trigger(label: string): HTMLElement {
  for (const element of screen.queryAllByText(label, { selector: "label" })) {
    const button = element.id ? document.querySelector<HTMLElement>(`button[aria-labelledby~="${element.id}"]`) : null;
    if (button) return button;
  }
  // Selects that only have an aria-label (like the rules editor's "Type, rule 1").
  return screen.getAllByRole("button", { name: new RegExp(escape(label)) })[0];
}

async function choose(user: User, label: string, option: string | RegExp) {
  await user.click(trigger(label));
  await user.click(screen.getByRole("option", { name: option }));
}

async function chooseMany(user: User, label: string, options: Array<string | RegExp>) {
  await user.click(trigger(label));
  for (const option of options) {
    await user.click(screen.getByRole("option", { name: option }));
  }
  await user.keyboard("{Escape}");
}

async function fill(user: User, label: string, value: string) {
  const field = screen.queryByRole("textbox", { name: label }) ?? screen.getByRole("textbox", { name: new RegExp(escape(label)) });
  await user.clear(field);
  await user.type(field, value);
}

/** The rules editor's Source box. The first row's name comes from the column label, so find it by its aria-label. */
const sourceField = (row: number) => document.querySelector<HTMLInputElement>(`input[aria-label="Source, rule ${row}"]`)!;

const click = (user: User, name: string | RegExp) => user.click(screen.getAllByRole("button", { name })[0]);

async function createGroup(user: User, name: string, setRule: () => Promise<void>) {
  await user.click(nav().getByRole("link", { name: "Security groups" }));
  await click(user, "Create security group");
  await fill(user, "Security group name", name);
  await fill(user, "Description", `${name} for the booking app`);
  await choose(user, "VPC", /booking-vpc/);
  await click(user, "Add rule");
  await setRule();
  await click(user, "Create security group");
  expect(screen.getByText(new RegExp(`\\| ${name}\\) was created successfully`))).toBeInTheDocument();
}

async function launch(user: User, name: string, subnet: RegExp) {
  await click(user, "Launch instances");
  await fill(user, "Name", name);
  await choose(user, "VPC - required", /booking-vpc/);
  await choose(user, "Subnet", subnet);
  await user.click(screen.getByRole("radio", { name: /Select existing security group/ }));
  await chooseMany(user, "Common security groups", [/app-sg/]);
  await click(user, "Launch instance");
  expect(screen.getByText(new RegExp(`Successfully initiated launch of instance .* ${name}\\)`))).toBeInTheDocument();
}

async function analyze(user: User, source: [string, RegExp], destination: [string, RegExp], port: string, expected: "Reachable" | "Not reachable") {
  await user.click(nav().getByRole("link", { name: "Reachability Analyzer" }));
  await click(user, "Create and analyze path");
  await choose(user, "Source type", source[0]);
  await choose(user, "Source", source[1]);
  await choose(user, "Destination type", destination[0]);
  await choose(user, "Destination", destination[1]);
  await fill(user, "Destination port", port);
  await click(user, "Create and analyze path");
  expect(screen.getByText(/Analysis of path nip-.* succeeded/)).toBeInTheDocument();
  expect(main().getAllByText(expected, { exact: true }).length).toBeGreaterThan(0);
}

describe("ThreeTierAppAwsConsole", () => {
  it("walks through the three-tier lab and saves the project", async () => {
    const user = userEvent.setup();
    const cloud = withCloud();
    renderConsole(
      <CloudContext.Provider value={cloud.value}>
        <ThreeTierAppAwsConsole />
      </CloudContext.Provider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: /Your VPCs/ })).toBeInTheDocument();

    // 1. VPC and more: 2 AZs, 2 public and 4 private subnets, one NAT gateway.
    await click(user, "Create VPC");
    await user.click(screen.getByRole("radio", { name: "VPC and more" }));
    await fill(user, "Name tag auto-generation", "booking");
    await user.click(within(screen.getByRole("toolbar", { name: "Number of private subnets" })).getByRole("button", { name: "4" }));
    await user.click(within(screen.getByRole("toolbar", { name: "NAT gateways ($)" })).getByRole("button", { name: "In 1 AZ" }));
    await user.click(within(screen.getByRole("toolbar", { name: "VPC endpoints" })).getByRole("button", { name: "None" }));
    expect(screen.getByText(/booking-subnet-private4-us-east-1b · 10.0.176.0\/20/)).toBeInTheDocument();
    await click(user, "Create VPC");
    expect(screen.getByText(/Your VPC is ready: booking-vpc .* with 6 subnets, an internet gateway and 1 NAT gateway/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Security groups. app-sg first trusts 0.0.0.0/0, then is fixed to reference alb-sg.
    await createGroup(user, "alb-sg", async () => {
      await choose(user, "Type, rule 1", "HTTP");
      await choose(user, "Source type, rule 1", "Anywhere-IPv4");
    });
    await createGroup(user, "app-sg", async () => {
      await fill(user, "Port range, rule 1", "8080");
      await user.type(sourceField(1), "0.0.0.0/0");
    });
    expect(guide().getByText(/app-sg allows 8080 from 0.0.0.0\/0/)).toBeInTheDocument();
    await click(user, "Edit inbound rules");
    await choose(user, "Source type, rule 1", "Custom");
    await user.type(sourceField(1), "alb-sg");
    await click(user, "Save rules");
    expect(screen.getByText(/Inbound security group rules successfully modified .* app-sg/)).toBeInTheDocument();
    await createGroup(user, "db-sg", async () => {
      await choose(user, "Type, rule 1", "MYSQL/Aurora");
      await user.type(sourceField(1), "app-sg");
    });
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. RDS: a subnet group from the data subnets, then a Multi-AZ MySQL database.
    cloud.open("rds");
    await user.click(nav().getByRole("link", { name: "Subnet groups" }));
    await click(user, "Create DB subnet group");
    await fill(user, "Name", "booking-db-subnets");
    await fill(user, "Description", "Private data subnets");
    await choose(user, "VPC", /booking-vpc/);
    await chooseMany(user, "Availability Zones", ["us-east-1a", "us-east-1b"]);
    await chooseMany(user, "Subnets", [/private3/, /private4/]);
    await click(user, "Create");
    expect(screen.getByText(/Successfully created booking-db-subnets/)).toBeInTheDocument();

    await user.click(nav().getByRole("link", { name: "Databases" }));
    await click(user, "Create database");
    expect(screen.getByRole("radio", { name: /Multi-AZ DB instance deployment/ })).toBeChecked();
    await fill(user, "DB instance identifier", "booking-db");
    await user.type(screen.getByLabelText("Master password"), "short");
    await user.type(screen.getByLabelText("Confirm master password"), "short");
    await choose(user, "Virtual private cloud (VPC)", /booking-vpc/);
    await click(user, "Create database");
    expect(shown(/master password must be 8 to 41 characters/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Master password"), "Booking-2024");
    await user.type(screen.getByLabelText("Confirm master password"), "Booking-2024");
    await user.click(screen.getByRole("button", { name: "Remove default" }));
    await chooseMany(user, "Existing VPC security groups", [/db-sg/]);
    await click(user, "Create database");
    expect(screen.getByText(/Creating database booking-db/)).toBeInTheDocument();
    expect(completedCount()).toBe(2);
    await user.click(screen.getByRole("button", { name: "Refresh databases" }));
    expect(main().getByText("Available")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. EC2: two private app instances, a target group and an internet-facing ALB.
    cloud.open("ec2");
    await launch(user, "app-1", /private1/);
    await launch(user, "app-2", /private2/);
    await user.click(nav().getByRole("link", { name: "Target Groups" }));
    await click(user, "Create target group");
    await fill(user, "Target group name", "booking-tg");
    await fill(user, "Port", "8080");
    await choose(user, "VPC", /booking-vpc/);
    await fill(user, "Health check path", "/health");
    await click(user, "Next");
    expect(screen.getByRole("textbox", { name: "Ports for the selected instances" })).toHaveValue("8080");
    await user.click(screen.getByRole("checkbox", { name: "Select app-1" }));
    await user.click(screen.getByRole("checkbox", { name: "Select app-2" }));
    await click(user, "Include as pending below");
    await click(user, "Create target group");
    expect(screen.getByText("Successfully created target group: booking-tg")).toBeInTheDocument();
    expect(main().getAllByText(/not configured to receive traffic/)).toHaveLength(2);

    await user.click(nav().getByRole("link", { name: "Load Balancers" }));
    await click(user, "Create load balancer");
    await click(user, "Create Application Load Balancer");
    await fill(user, "Load balancer name", "booking-alb");
    await choose(user, "VPC", /booking-vpc/);
    await user.click(screen.getByRole("checkbox", { name: /^us-east-1a/ }));
    await choose(user, "Subnet, us-east-1a", /private1/);
    await user.click(screen.getByRole("checkbox", { name: /^us-east-1b/ }));
    await choose(user, "Subnet, us-east-1b", /private2/);
    await user.click(screen.getByRole("button", { name: "Remove default" }));
    await chooseMany(user, "Security groups", [/alb-sg/]);
    await choose(user, "Default action, forward to target group", /booking-tg/);
    await click(user, "Create load balancer");
    expect(shown(/internet-facing load balancer needs public subnets with an internet gateway route/)).toBeInTheDocument();
    await choose(user, "Subnet, us-east-1a", /public1/);
    await choose(user, "Subnet, us-east-1b", /public2/);
    await click(user, "Create load balancer");
    expect(screen.getByText(/Successfully created load balancer: booking-alb/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh load balancers" }));
    expect(main().getByText("Active")).toBeInTheDocument();
    await user.click(nav().getByRole("link", { name: "Target Groups" }));
    await user.click(main().getByRole("button", { name: "booking-tg" }));
    expect(main().getAllByText("healthy")).toHaveLength(2);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Reachability Analyzer: five paths, then browse the site.
    cloud.open("vpc");
    await analyze(user, ["Internet Gateways", /booking-igw/], ["Network Interfaces", /booking-alb/], "80", "Reachable");
    await analyze(user, ["Internet Gateways", /booking-igw/], ["Instances", /^app-1/], "8080", "Not reachable");
    expect(main().getByText(/app-1 has no public IPv4 address/)).toBeInTheDocument();
    await analyze(user, ["Network Interfaces", /booking-alb/], ["Instances", /^app-1/], "8080", "Reachable");
    await analyze(user, ["Instances", /^app-1/], ["Network Interfaces", /booking-db/], "3306", "Reachable");
    expect(guide().getByText(/Internet gateway → booking-db/)).toBeInTheDocument();
    await analyze(user, ["Internet Gateways", /booking-igw/], ["Network Interfaces", /booking-db/], "3306", "Not reachable");
    expect(main().getByText(/booking-db isn't publicly accessible/)).toBeInTheDocument();
    await user.click(nav().getByRole("link", { name: "Reachability Analyzer" }));
    await user.click(screen.getAllByRole("radio", { name: /^Select nip-/ })[0]);
    await click(user, "Analyze path");
    expect(screen.getByText(/Analysis of path nip-.* succeeded: booking-igw → ELB app\/booking-alb on port 80 is reachable/)).toBeInTheDocument();

    cloud.open("ec2");
    await user.click(nav().getByRole("link", { name: "Load Balancers" }));
    await user.click(main().getByRole("button", { name: "booking-alb" }));
    await click(user, "Browse site (simulated)");
    expect(within(screen.getByRole("dialog")).getByText(/200 OK/)).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "three-tier-app-aws", labId: "three-tier-app", provider: "aws" });
      expect(project.resources.find((item) => item.label === "VPC")?.value).toBe("booking-vpc (10.0.0.0/16)");
      expect(project.resources.find((item) => item.label === "Path results")?.value).toMatch(/^5 of 5/);
      expect(project.resources.find((item) => item.label === "Load balancer")?.value).toMatch(/booking-alb-\d+\.us-east-1\.elb\.amazonaws\.com → booking-tg \(2 healthy targets\)/);
      expect(project.writeUp?.sections).toHaveLength(5);
    });
  }, 120_000);
});
