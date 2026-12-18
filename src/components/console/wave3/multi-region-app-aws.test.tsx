import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import {
  answerQuestions,
  completedCount,
  finishLab,
  guide,
  renderConsole,
  savedProjects,
  type User,
} from "../test-helpers";
import { MultiRegionAppAwsConsole } from "./multi-region-app-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];

async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

async function choose(
  user: User,
  label: string,
  option: string | RegExp,
  scope: Pick<typeof screen, "getByRole"> = screen,
) {
  await user.click(scope.getByRole("button", { name: new RegExp(`^${label.replace(/[*()]/g, "\\$&")}`) }));
  await user.click(scope.getByRole("option", { name: option }));
}

/** Clicks the last button with this name: the form's submit follows the page header action. */
async function submitButton(user: User, name: string) {
  const buttons = screen.getAllByRole("button", { name });
  await user.click(buttons[buttons.length - 1]);
}

async function createBucket(user: User, name: string, west = false) {
  await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Bucket name" }), name);
  if (west) {
    await choose(user, "AWS Region", /US West \(Oregon\)/);
  }
  await user.click(screen.getByRole("radio", { name: /Enable/ }));
  await submitButton(user, "Create bucket");
  expect(shown(`Successfully created bucket ${name}.`)).toBeInTheDocument();
}

async function createHealthCheck(user: User, name: string, west = false) {
  await user.click(screen.getAllByRole("button", { name: "Create health check" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Name" }), name);
  if (west) {
    await choose(user, "Region", /US West \(Oregon\)/);
  }
  await submitButton(user, "Create health check");
  expect(shown(`Successfully created health check ${name}.`)).toBeInTheDocument();
}

async function createLatencyRecord(user: User, check: RegExp, west = false) {
  await user.click(screen.getAllByRole("button", { name: "Create record" })[0]);
  if (west) {
    await choose(user, "Region", /US West \(Oregon\)/);
  }
  await choose(user, "Health check", check);
  await submitButton(user, "Create record");
  expect(shown("Successfully created record for shop.example.")).toBeInTheDocument();
}

function resultRow(location: string) {
  const row = screen.getByRole("rowheader", { name: location }).closest("tr");
  if (!row) throw new Error(`No row for ${location}`);
  return row;
}

describe("MultiRegionAppAwsConsole", () => {
  it("opens Route 53 hosted zones when rendered on its own", () => {
    renderConsole(<MultiRegionAppAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Hosted zones" })).toBeInTheDocument();
    expect(nav("Route 53").getByRole("link", { name: "Hosted zones" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Create hosted zone" })[0]).toBeInTheDocument();
  });

  it("walks through the active-active lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="multi-region-app" provider="aws" tour={false} console={MultiRegionAppAwsConsole} />);

    // 1. DynamoDB Orders global table.
    await openService(user, "dynamodb", /DynamoDB/);
    await user.click(nav("DynamoDB").getByRole("link", { name: "Tables" }));
    await user.click(screen.getAllByRole("button", { name: "Create table" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Table name" }), "Orders");
    await user.type(screen.getByRole("textbox", { name: "Partition key" }), "orderId");
    await user.click(screen.getByRole("checkbox", { name: /Point-in-time recovery/ }));
    await submitButton(user, "Create table");
    expect(shown("The Orders table was created successfully.")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Global tables" }));
    await user.click(screen.getByRole("button", { name: "Add replica" }));
    await choose(user, "Region", /US West \(Oregon\)/, dialog());
    await user.click(dialog().getByRole("button", { name: "Add replica" }));
    expect(screen.getByText("CREATING")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    expect(screen.getAllByText("ACTIVE", { ignore: "script, style, [hidden]" })).toHaveLength(2);
    expect(screen.queryByText("CREATING")).not.toBeInTheDocument();

    // S3 versioning and Cross-Region Replication.
    await openService(user, "s3", /Amazon S3/);
    await createBucket(user, "shop-assets");
    await createBucket(user, "shop-assets-replica", true);
    await user.click(screen.getByRole("button", { name: "shop-assets" }));
    await user.click(screen.getByRole("tab", { name: "Management" }));
    await user.click(screen.getAllByRole("button", { name: "Create replication rule" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Replication rule name" }), "replicate-all");
    await choose(user, "IAM role", /^s3-replication-role/);
    await submitButton(user, "Create replication rule");
    expect(shown("Successfully created replication rule replicate-all.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Public hosted zone, health checks and latency records.
    await openService(user, "route 53", /Route 53/);
    await user.click(nav("Route 53").getByRole("link", { name: "Hosted zones" }));
    await user.click(screen.getAllByRole("button", { name: "Create hosted zone" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Domain name" }), "shop.example");
    await submitButton(user, "Create hosted zone");
    expect(shown("Successfully created hosted zone shop.example.")).toBeInTheDocument();

    await user.click(nav("Route 53").getByRole("link", { name: "Health checks" }));
    await createHealthCheck(user, "api-east-health");
    await createHealthCheck(user, "api-west-health", true);

    await user.click(nav("Route 53").getByRole("link", { name: "Hosted zones" }));
    await user.click(screen.getByRole("button", { name: "shop.example" }));
    await createLatencyRecord(user, /api-east-health/);
    await createLatencyRecord(user, /api-west-health/, true);
    expect(screen.getByRole("table", { name: "Records" })).toHaveTextContent("alb-east");
    expect(screen.getByRole("table", { name: "Records" })).toHaveTextContent("alb-west");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Prove the nearest healthy Region answers from every location.
    await user.click(nav("Route 53").getByRole("link", { name: "Traffic simulator" }));
    await user.click(screen.getAllByRole("button", { name: "Run traffic test" })[0]);
    expect(resultRow("North America")).toHaveTextContent("us-east-1");
    expect(resultRow("Europe")).toHaveTextContent("us-east-1");
    expect(resultRow("Asia Pacific")).toHaveTextContent("us-west-2");
    expect(screen.getAllByText("200 OK")).toHaveLength(3);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Game day: fail us-east-1, refresh health, and prove zero lost orders.
    await user.click(nav("Route 53").getByRole("link", { name: "Hosted zones" }));
    await user.click(screen.getAllByRole("button", { name: "Start game day" })[0]);
    expect(shown("Game day started: the us-east-1 ALB is failing (simulated).")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    expect(screen.getByText("Unhealthy")).toBeInTheDocument();
    expect(screen.getByText("Recent DNS queries during failover")).toBeInTheDocument();
    expect(screen.getByText("Orders lost (RPO)")).toBeInTheDocument();
    await user.click(nav("Route 53").getByRole("link", { name: "Traffic simulator" }));
    await user.click(screen.getAllByRole("button", { name: "Run traffic test" })[0]);
    expect(resultRow("North America")).toHaveTextContent("us-west-2");
    expect(resultRow("Europe")).toHaveTextContent("us-west-2");
    expect(resultRow("Asia Pacific")).toHaveTextContent("us-west-2");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Restore us-east-1, read the report and show balanced routing.
    await user.click(nav("Route 53").getByRole("link", { name: "Hosted zones" }));
    await user.click(screen.getAllByRole("button", { name: "Restore Region" })[0]);
    expect(screen.getByText("Recovery report")).toBeInTheDocument();
    expect(screen.getByText("RTO")).toBeInTheDocument();
    await user.click(nav("Route 53").getByRole("link", { name: "Traffic simulator" }));
    await user.click(screen.getAllByRole("button", { name: "Run traffic test" })[0]);
    expect(new Set(["North America", "Europe", "Asia Pacific"].map((location) => {
      const row = resultRow(location);
      return row.textContent?.includes("us-west-2") ? "us-west-2" : "us-east-1";
    }))).toEqual(new Set(["us-east-1", "us-west-2"]));
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);
    await finishLab(user);

    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("multi-region-app");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((row) => [row.label, row.value]));
    expect(resources["Global table"]).toBe(
      "Orders (orderId String, on-demand, PITR on, replicas us-east-1 + us-west-2 ACTIVE)",
    );
    expect(resources["S3 replication"]).toBe(
      "shop-assets -> shop-assets-replica (us-west-2, versioned, Cross-Region Replication)",
    );
    expect(resources["Hosted zone"]).toBe(
      "shop.example (public), api.shop.example latency A records alb-east/alb-west, TTL 60",
    );
    expect(resources["Health checks"]).toMatch(/api-east-health.*api-west-health/);
    expect(resources["Failover result"]).toBe("us-east-1 outage: all locations served by us-west-2, 0 orders lost");
    expect(resources["RPO / RTO"]).toBe("RPO 0 orders, RTO 60 s, outage 180 s, requests failed 0");
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual([
      "create-replica",
      "configure-global-routing",
      "verify-routing",
      "failover-region",
      "restore-region",
    ]);
    expect(guide().getByText(/5 of 5 tasks complete/)).toBeInTheDocument();
  }, 120_000);
});