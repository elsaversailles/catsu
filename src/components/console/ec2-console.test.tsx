import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Ec2Console } from "./ec2-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: "EC2 navigation" }));
const main = () => within(screen.getByRole("main"));
const INSTANCE = "i-0a4f3c9e2b71d5086";

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A Cloudscape select: its trigger button's name holds its label (and aria-label), then the current value. */
function selectTrigger(label: string): HTMLElement {
  const [trigger, ...others] = screen
    .getAllByRole("button", { name: new RegExp(escape(label)) })
    .filter((element) => element.getAttribute("aria-haspopup") === "listbox");
  expect(others).toHaveLength(0);
  return trigger;
}

/** Form errors are also copied into a hidden live region, so the same text can appear twice. */
const shows = (text: RegExp) => expect(screen.getAllByText(text)[0]).toBeVisible();

async function choose(user: User, label: string, option: string) {
  await user.click(selectTrigger(label));
  await user.click(screen.getByRole("option", { name: new RegExp(`^${escape(option)}`) }));
}

async function menu(user: User, label: string, ...path: string[]) {
  await user.click(main().getByRole("button", { name: label }));
  for (const item of path) {
    await user.click(screen.getByRole("menuitem", { name: item }));
  }
}

async function launchT3Large(user: User, http = true) {
  await user.click(nav().getByRole("link", { name: "EC2 Dashboard" }));
  await user.click(main().getByRole("button", { name: "Launch instance" }));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "web-server");
  await choose(user, "Instance type", "t3.large");
  expect(screen.getByText(/0\.0832 USD per Hour/)).toBeInTheDocument();
  if (http) {
    await user.click(screen.getByRole("checkbox", { name: /Allow HTTP traffic from the internet/ }));
  }
  expect(screen.getByText(/Rules with source of 0\.0\.0\.0\/0 allow all IP addresses/)).toBeInTheDocument();

  // Forgetting the key pair is the first mistake.
  await user.click(screen.getByRole("button", { name: "Launch instance" }));
  expect(screen.getByText(/Key pair name is required/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create new key pair" }));
  const dialog = within(screen.getByRole("dialog", { name: "Create key pair" }));
  await user.type(dialog.getByRole("textbox", { name: "Key pair name" }), "web-key");
  await user.click(dialog.getByRole("button", { name: "Create key pair" }));
  expect(selectTrigger("Key pair name - required")).toHaveTextContent("web-key (RSA)");

  await user.click(screen.getByRole("button", { name: "Launch instance" }));
  expect(screen.getByText(/Successfully initiated launch of instance/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "View all instances" }));
  const table = within(screen.getByRole("table", { name: "Instances" }));
  expect(table.getByText("Pending")).toBeInTheDocument();
  await user.click(main().getByRole("button", { name: "Refresh" }));
  expect(table.getByText("Running")).toBeInTheDocument();
}

describe("Ec2Console", () => {
  it("walks through the virtual server lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<Ec2Console />);
    expect(screen.getByRole("heading", { level: 1, name: "EC2 Dashboard" })).toBeInTheDocument();

    // 1. Launch the t3.large the team asked for, with HTTP open.
    await launchT3Large(user);
    await answerQuestions(user, 1);

    // 2. Close SSH, with an invalid CIDR first.
    await user.click(main().getByRole("button", { name: INSTANCE }));
    await user.click(screen.getByRole("tab", { name: "Security" }));
    await user.click(main().getByRole("button", { name: /launch-wizard-1/ }));
    await user.click(screen.getByRole("button", { name: "Edit inbound rules" }));
    await choose(user, "Source type, rule 1", "Custom");
    await user.type(screen.getByRole("textbox", { name: "Source, rule 1" }), "203.0.113.25");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    shows(/The CIDR '203.0.113.25' is not valid/);
    await choose(user, "Source type, rule 1", "My IP");
    expect(screen.getByRole("textbox", { name: "Source, rule 1" })).toHaveValue("203.0.113.25/32");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(screen.getByText(/Inbound security group rules successfully modified/)).toBeInTheDocument();
    await answerQuestions(user, 1);

    // 3. A week of CPU metrics.
    await user.click(nav().getByRole("link", { name: "Instances" }));
    await user.click(main().getByRole("button", { name: INSTANCE }));
    await user.click(screen.getByRole("tab", { name: "Monitoring" }));
    await user.click(screen.getByRole("button", { name: "Fast-forward one week (simulated)" }));
    await user.click(screen.getByRole("button", { name: "1w" }));
    expect(screen.getByText(/Average \d\.\d% · Maximum \d+\.\d%/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Right-size: trying while running is blocked.
    await menu(user, "Actions", "Instance settings", "Change instance type");
    expect(screen.getByText(/the instance must be in the stopped state/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(guide().getByText(/Stop instance first/)).toBeInTheDocument();
    await menu(user, "Instance state", "Stop instance");
    await user.click(within(screen.getByRole("dialog", { name: "Stop instance?" })).getByRole("button", { name: "Stop" }));
    await user.click(main().getByRole("button", { name: "Refresh" }));
    expect(main().getAllByText("Stopped").length).toBeGreaterThan(0);
    await menu(user, "Actions", "Instance settings", "Change instance type");
    await choose(user, "New instance type", "t3.micro");
    expect(screen.getByText("Saves $53.14")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText(/Successfully changed the instance type/)).toBeInTheDocument();
    expect(guide().getByText(/Start it again/)).toBeInTheDocument();
    await menu(user, "Instance state", "Start instance");
    await user.click(main().getByRole("button", { name: "Refresh" }));
    expect(main().getAllByText("Running").length).toBeGreaterThan(0);
    await answerQuestions(user, 1);

    // 5. CPU alarm with an email notification.
    await menu(user, "Actions", "Monitor and troubleshoot", "Manage CloudWatch alarms");
    await user.click(screen.getByRole("switch", { name: "Alarm notification" }));
    await user.type(screen.getByRole("textbox", { name: "Notification recipients" }), "me@example.com");
    await user.type(screen.getByRole("textbox", { name: "Percent" }), "80");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText(/Successfully created alarm awsec2-/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Alarms" })).toHaveTextContent("CPU utilization (Average) >= 80%");
    await answerQuestions(user, 1);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "virtual-server-aws", labNumber: 5, provider: "aws", serviceName: "Amazon EC2" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.find((item) => item.label === "Right-sizing")?.value).toMatch(/t3\.micro/);
    });
  });

  it("hints when HTTP wasn't allowed at launch", async () => {
    const user = userEvent.setup();
    renderConsole(<Ec2Console />);
    await launchT3Large(user, false);
    expect(guide().getByText(/Allow HTTP traffic from the internet \(port 80/)).toBeInTheDocument();
  });
});
