import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ScaleSetConsole } from "./vmss-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const dialog = () => within(screen.getByRole("dialog"));

async function openHomeResource(user: User, name: string) {
  await user.click(nav().getByRole("button", { name: "Home" }));
  await user.click(within(screen.getByRole("table", { name: "Recent resources" })).getByRole("button", { name }));
}

describe("ScaleSetConsole", () => {
  it("walks through the high availability lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<ScaleSetConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();

    // Create the scale set. Reviewing an empty form fails validation first.
    await user.click(nav().getByRole("button", { name: "Virtual machine scale sets" }));
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create a virtual machine scale set" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Spot" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation failed. Required information is missing or not valid.")).toBeInTheDocument();
    expect(screen.getByText(/Basics > Virtual machine scale set name: The value must not be empty/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Basics" }));
    await user.type(screen.getByLabelText("Virtual machine scale set name"), "vmss-web");
    for (const zone of ["Zone 1", "Zone 2", "Zone 3"]) {
      await user.click(screen.getByRole("checkbox", { name: zone }));
    }
    expect(screen.getByText(/Zone-redundant: instances are spread evenly across zones 1, 2, 3/)).toBeInTheDocument();
    expect(screen.getByLabelText("Instance count")).toHaveValue("2");
    expect(screen.getByLabelText("Key pair name")).toHaveValue("vmss-web_key");

    await user.click(screen.getByRole("tab", { name: "Networking" }));
    await user.click(screen.getByRole("radio", { name: /Azure load balancer/ }));
    expect(screen.getByRole("radio", { name: /Application gateway/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Create a load balancer" }));
    expect(dialog().getByLabelText("Load balancer name")).toHaveValue("vmss-web-lb");
    expect(dialog().getByLabelText("Frontend port range start")).toHaveValue("50000");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(screen.getByLabelText("Select a load balancer")).toHaveValue("vmss-web-lb");

    await user.click(screen.getByRole("tab", { name: "Health" }));
    await user.click(screen.getByRole("checkbox", { name: /Enable application health monitoring/ }));
    await user.click(screen.getByRole("checkbox", { name: /Automatic repairs/ }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    expect(screen.getByText(/2 × Standard_B1ms: simulated price \$0\.0414 per hour/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
    expect(screen.getByText("vmss-web-lb")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(screen.getByRole("heading", { level: 1, name: "vmss-web" })).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Instances" }));
    const instances = within(screen.getByRole("table", { name: "Instances" }));
    expect(instances.getAllByText("Healthy")).toHaveLength(2);
    expect(instances.getByText("1")).toBeInTheDocument();
    expect(instances.getByText("2")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // The wizard's load balancer only has a TCP probe.
    expect(guide().getByText(/a TCP probe/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Overview" }));
    await user.click(screen.getByRole("button", { name: "vmss-web-lb" }));
    await user.click(nav().getByRole("button", { name: "Health probes" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(dialog().getByLabelText("Name"), "http-probe");
    await user.selectOptions(dialog().getByLabelText("Protocol"), "HTTP");
    await user.clear(dialog().getByLabelText("Path"));
    await user.type(dialog().getByLabelText("Path"), "health");
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(dialog().getByText("Path: the path must begin with a '/'.")).toBeInTheDocument();
    await user.clear(dialog().getByLabelText("Path"));
    await user.type(dialog().getByLabelText("Path"), "/");
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully added health probe 'http-probe'.")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Health probes" })).getByText("Not used")).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Load balancing rules" }));
    await user.click(screen.getByRole("button", { name: "vmss-web-lb-rule" }));
    await user.selectOptions(dialog().getByLabelText("Health probe"), "http-probe");
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByText("http-probe (HTTP:80/)")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Backend pools" }));
    expect(within(screen.getByRole("table", { name: "Backend pool bepool" })).getAllByText("Up")).toHaveLength(2);
    await answerQuestions(user, 1);

    // Custom autoscale. Saving without a scale out rule fails.
    await openHomeResource(user, "vmss-web");
    await user.click(nav().getByRole("button", { name: "Scaling" }));
    await user.click(screen.getByRole("radio", { name: /Custom autoscale/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/needs at least one scale out rule/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add a rule/ }));
    expect(dialog().getByLabelText("Metric name")).toHaveValue("Percentage CPU");
    await user.click(dialog().getByRole("button", { name: "Add" }));
    await user.click(screen.getByRole("button", { name: /Add a rule/ }));
    await user.selectOptions(dialog().getByLabelText("Operator"), "LessThan");
    await user.clear(dialog().getByLabelText("Metric threshold to trigger scale action (%)"));
    await user.type(dialog().getByLabelText("Metric threshold to trigger scale action (%)"), "30");
    await user.selectOptions(dialog().getByLabelText("Operation"), "DecreaseCount");
    await user.click(dialog().getByRole("button", { name: "Add" }));
    const rules = within(screen.getByRole("table", { name: "Scale rules" }));
    expect(rules.getByText("Scale out")).toBeInTheDocument();
    expect(rules.getByText("Scale in")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Maximum"));
    await user.type(screen.getByLabelText("Maximum"), "6");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully saved the autoscale setting 'vmss-web-Autoscale'.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // Take zone 1 down and browse the site.
    await user.click(nav().getByRole("button", { name: "Home" }));
    await user.click(nav().getByRole("button", { name: "Chaos Studio (simulated)" }));
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByText(/Zone 1 is down: 1 instance stopped responding/)).toBeInTheDocument();
    await openHomeResource(user, "vmss-web");
    await user.click(nav().getByRole("button", { name: "Instances" }));
    const during = within(screen.getByRole("table", { name: "Instances" }));
    expect(during.getByText("Deleting", { selector: "td" })).toBeInTheDocument();
    expect(during.getByText("3")).toBeInTheDocument();
    await openHomeResource(user, "vmss-web-lb");
    await user.click(screen.getByRole("button", { name: "Browse" }));
    expect(dialog().getByText(/200 OK/)).toBeInTheDocument();
    expect(dialog().getByText(/in zone (2|3)\./)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));
    await answerQuestions(user, 1);

    // An alert rule on Health Probe Status that emails.
    await user.click(nav().getByRole("button", { name: "Alerts" }));
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("menuitem", { name: "Alert rule" }));
    await user.click(screen.getByRole("tab", { name: "Condition" }));
    await user.selectOptions(screen.getByLabelText("Signal name"), "Health Probe Status");
    await user.selectOptions(screen.getByLabelText("Operator"), "LessThan");
    await user.type(screen.getByLabelText("Threshold value"), "90");
    await user.click(screen.getByRole("tab", { name: "Actions" }));
    await user.click(screen.getByRole("radio", { name: /Use quick actions/ }));
    await user.type(screen.getByLabelText("Action group name"), "ag-ha-lab");
    await user.type(screen.getByLabelText("Display name"), "ha-lab");
    await user.click(screen.getByRole("checkbox", { name: "Email" }));
    await user.type(screen.getByLabelText("Email address"), "me@example.com");
    await user.click(screen.getByRole("tab", { name: "Details" }));
    await user.selectOptions(screen.getByLabelText("Severity"), "1");
    await user.type(screen.getByLabelText("Alert rule name"), "unhealthy-instances");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created alert rule 'unhealthy-instances'.")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Alert rules" })).getByText("1 - Error")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({
        id: "high-availability-azure",
        labNumber: 6,
        provider: "azure",
        serviceName: "Azure Virtual Machine Scale Sets",
      });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.find((item) => item.label === "Outage test")?.value).toMatch(/zone 1 outage took down 1 instance/);
    });
  });

  it("hints when the scale set uses a single zone", async () => {
    const user = userEvent.setup();
    renderConsole(<ScaleSetConsole />);
    await user.click(nav().getByRole("button", { name: "Virtual machine scale sets" }));
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Virtual machine scale set name"), "vmss-one");
    await user.click(screen.getByRole("checkbox", { name: "Zone 1" }));
    expect(screen.getByText(/Zonal: every instance runs in zone 1/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(guide().getByText(/uses only zone 1/)).toBeInTheDocument();
    expect(completedCount()).toBe(0);
  });
});
