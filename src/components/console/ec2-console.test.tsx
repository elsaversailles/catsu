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

async function menu(user: User, label: string, ...path: string[]) {
  await user.click(main().getByRole("button", { name: label }));
  for (const item of path) {
    await user.click(screen.getByRole("menuitem", { name: item }));
  }
}

async function launchT3Large(user: User, http = true) {
  await user.click(nav().getByRole("button", { name: "EC2 Dashboard" }));
  await user.click(main().getByRole("button", { name: "Launch instance" }));
  await user.type(screen.getByLabelText("Name"), "web-server");
  await user.selectOptions(screen.getByLabelText("Instance type"), "t3.large");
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
  await user.type(dialog.getByLabelText("Key pair name"), "web-key");
  await user.click(dialog.getByRole("button", { name: "Create key pair" }));
  expect(screen.getByLabelText("Key pair name - required")).toHaveValue("web-key");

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
    await user.selectOptions(screen.getByLabelText("Source type, rule 1"), "custom");
    await user.type(screen.getByLabelText("Source, rule 1"), "203.0.113.25");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(screen.getByText(/The CIDR '203.0.113.25' is not valid/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Source type, rule 1"), "my-ip");
    expect(screen.getByLabelText("Source, rule 1")).toHaveValue("203.0.113.25/32");
    await user.click(screen.getByRole("button", { name: "Save rules" }));
    expect(screen.getByText(/Inbound security group rules successfully modified/)).toBeInTheDocument();
    await answerQuestions(user, 1);

    // 3. A week of CPU metrics.
    await user.click(nav().getByRole("button", { name: "Instances" }));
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
    await user.selectOptions(screen.getByLabelText("New instance type"), "t3.micro");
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
    await user.click(within(screen.getByRole("radiogroup", { name: "Alarm notification" })).getByRole("radio", { name: "Enabled" }));
    await user.type(screen.getByLabelText("Notification recipients"), "me@example.com");
    await user.type(screen.getByLabelText("Percent"), "80");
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
