import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VmConsole } from "./vm-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const main = () => within(screen.getByRole("main"));
const vmNav = () => within(screen.getByRole("navigation", { name: "web-vm navigation" }));

async function createVm(user: User, http = true) {
  await user.click(main().getByRole("button", { name: "+ Create" }));
  await user.click(screen.getByRole("menuitem", { name: "Azure virtual machine" }));
  expect(screen.getByRole("heading", { level: 1, name: "Create a virtual machine" })).toBeInTheDocument();

  // New resource group.
  await user.click(screen.getByRole("button", { name: "Create new" }));
  await user.type(screen.getByLabelText("Name *"), "web-rg");
  await user.click(screen.getByRole("button", { name: "OK" }));
  expect(screen.getByLabelText("Resource group *")).toHaveValue("web-rg");

  // An invalid name is the first mistake.
  await user.type(screen.getByLabelText("Virtual machine name *"), "web_vm!");
  expect(screen.getByText("Virtual machine name cannot contain non-ASCII or special characters.")).toBeInTheDocument();
  await user.clear(screen.getByLabelText("Virtual machine name *"));
  await user.type(screen.getByLabelText("Virtual machine name *"), "web-vm");
  expect(screen.getByLabelText("Image *")).toHaveDisplayValue("Ubuntu Server 24.04 LTS - x64 Gen2");
  await user.selectOptions(screen.getByLabelText(/^Size \*/), "Standard_D4s_v5");
  expect(screen.getByLabelText(/^Size \*/)).toHaveDisplayValue("Standard_D4s_v5 - 4 vcpus, 16 GiB memory ($140.16/month)");
  expect(screen.getByLabelText("Key pair name *")).toHaveValue("web-vm_key");
  if (http) {
    await user.click(screen.getByRole("checkbox", { name: "HTTP (80)" }));
  }
  expect(screen.getByText(/This will allow all IP addresses to access your virtual machine/)).toBeInTheDocument();

  await user.click(screen.getByRole("tab", { name: "Networking" }));
  expect(screen.getByText("(new) web-vm-vnet")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  expect(screen.getByText("1 X Standard_D4s_v5 by Microsoft")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  const dialog = within(screen.getByRole("dialog", { name: "Generate new key pair" }));
  await user.click(dialog.getByRole("button", { name: "Download private key and create resource" }));

  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  const deployment = within(screen.getByRole("table", { name: "Deployment details" }));
  expect(deployment.getByText("web-vm-nsg")).toBeInTheDocument();
  expect(deployment.getByText("Microsoft.Network/networkInterfaces")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
  expect(screen.getByRole("heading", { level: 1, name: "web-vm" })).toBeInTheDocument();
}

describe("VmConsole", () => {
  it("walks through the virtual server lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<VmConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Virtual machines" })).toBeInTheDocument();

    // 1. Create the Standard_D4s_v5 the team asked for, with HTTP open.
    await createVm(user);
    expect(main().getByText("Standard_D4s_v5 (4 vcpus, 16 GiB memory)")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // 2. Close SSH. A duplicate priority and a bad IP come first.
    await user.click(vmNav().getByRole("button", { name: "Network settings" }));
    const rules = within(screen.getByRole("table", { name: "Inbound port rules" }));
    expect(rules.getByText("DenyAllInBound")).toBeInTheDocument();
    await user.click(rules.getByRole("button", { name: "SSH" }));
    let panel = within(screen.getByRole("dialog", { name: "SSH" }));
    await user.selectOptions(panel.getByLabelText("Source"), "IP Addresses");
    await user.type(panel.getByLabelText("Source IP addresses/CIDR ranges *"), "203.0.113.999");
    await user.clear(panel.getByLabelText("Priority *"));
    await user.type(panel.getByLabelText("Priority *"), "320");
    await user.click(panel.getByRole("button", { name: "Save" }));
    expect(panel.getByText(/Security rule 'HTTP' already uses priority 320/)).toBeInTheDocument();
    await user.clear(panel.getByLabelText("Priority *"));
    await user.type(panel.getByLabelText("Priority *"), "300");
    await user.click(panel.getByRole("button", { name: "Save" }));
    expect(panel.getByText(/'203\.0\.113\.999' is not a valid IP address/)).toBeInTheDocument();
    await user.selectOptions(panel.getByLabelText("Source"), "My IP address");
    expect(panel.getByLabelText("Source IP addresses/CIDR ranges *")).toHaveValue("203.0.113.25");
    await user.click(panel.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully updated security rule 'SSH'.")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Inbound port rules" })).getByText("203.0.113.25")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Adding a rule from the menu works too.
    await user.click(main().getByRole("button", { name: "+ Create port rule" }));
    await user.click(screen.getByRole("menuitem", { name: "Inbound port rule" }));
    panel = within(screen.getByRole("dialog", { name: "Add inbound security rule" }));
    await user.selectOptions(panel.getByLabelText("Service"), "HTTPS");
    expect(panel.getByLabelText("Name *")).toHaveValue("AllowAnyHTTPSInbound");
    await user.click(panel.getByRole("button", { name: "Add" }));
    expect(screen.getByText("Successfully created security rule 'AllowAnyHTTPSInbound'.")).toBeInTheDocument();

    // 3. A week of CPU metrics.
    await user.click(vmNav().getByRole("button", { name: "Metrics" }));
    await user.click(main().getByRole("button", { name: "Fast-forward one week (simulated)" }));
    await user.selectOptions(screen.getByLabelText("Time range"), "7d");
    expect(screen.getByText(/Percentage CPU \(Avg\): \d\.\d% · Max: \d+\.\d%/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Resize: D2s v5 is still too big.
    await user.click(vmNav().getByRole("button", { name: "Size" }));
    expect(screen.getByText(/changing its size will cause it to be restarted/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Select Standard_D2s_v5" }));
    await user.click(screen.getByRole("button", { name: "Resize" }));
    expect(guide().getByText(/Standard_D2s_v5 is still oversized/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Select Standard_B1ms" }));
    expect(screen.getByText("Saves $54.97/month")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Resize" }));
    expect(screen.getByText(/Successfully resized virtual machine 'web-vm' to Standard_B1ms/)).toBeInTheDocument();
    await answerQuestions(user, 1);

    // 5. CPU alert rule with an email quick action.
    await user.click(vmNav().getByRole("button", { name: "Alerts" }));
    await user.click(main().getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("menuitem", { name: "Alert rule" }));
    await user.click(screen.getByRole("tab", { name: "Condition" }));
    await user.selectOptions(screen.getByLabelText(/^Signal name/), "Percentage CPU");
    await user.type(screen.getByLabelText("Threshold value *"), "80");
    expect(screen.getByText("$0.10")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next >" }));
    await user.click(screen.getByRole("radio", { name: /Use quick actions/ }));
    await user.type(screen.getByLabelText("Action group name *"), "web-alerts");
    await user.type(screen.getByLabelText(/^Display name/), "web-alerts");
    await user.click(screen.getByRole("checkbox", { name: "Email" }));
    await user.type(screen.getByLabelText("Email address *"), "me@example.com");
    await user.click(screen.getByRole("tab", { name: "Review + create" }));
    // The name is still missing.
    expect(screen.getByText(/Details: Alert rule name: The value must not be empty/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "Details" }));
    expect(screen.getByLabelText("Severity *")).toHaveDisplayValue("3 - Informational");
    await user.type(screen.getByLabelText("Alert rule name *"), "web-vm-high-cpu");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created alert rule 'web-vm-high-cpu'.")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Alert rules" })).toHaveTextContent("Whenever the average percentage cpu is greater than 80%");
    await answerQuestions(user, 1);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "virtual-server-azure", labNumber: 5, provider: "azure", serviceName: "Azure Virtual Machines" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.find((item) => item.label === "Resizing")?.value).toMatch(/Standard_B1ms \(\$15\.11\/month\), saving \$125\.05/);
    });
  });

  it("hints when HTTP wasn't allowed at creation", async () => {
    const user = userEvent.setup();
    renderConsole(<VmConsole />);
    await createVm(user, false);
    expect(guide().getByText(/Allow HTTP \(80\) from the internet/)).toBeInTheDocument();
  });

  it("hints when HTTP is removed while closing SSH", async () => {
    const user = userEvent.setup();
    renderConsole(<VmConsole />);
    await createVm(user);
    await answerQuestions(user, 1);
    await user.click(vmNav().getByRole("button", { name: "Network settings" }));
    await user.click(within(screen.getByRole("table", { name: "Inbound port rules" })).getByRole("button", { name: "HTTP" }));
    await user.click(within(screen.getByRole("dialog", { name: "HTTP" })).getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Successfully deleted security rule 'HTTP'.")).toBeInTheDocument();
    expect(guide().getByText(/HTTP \(80\) is closed\. Add an inbound rule/)).toBeInTheDocument();
    await user.click(within(screen.getByRole("table", { name: "Inbound port rules" })).getByRole("button", { name: "SSH" }));
    await user.click(within(screen.getByRole("dialog", { name: "SSH" })).getByRole("button", { name: "Delete" }));
    expect(screen.getByText("Successfully deleted security rule 'SSH'.")).toBeInTheDocument();
    expect(guide().getByText(/HTTP \(80\) is closed too/)).toBeInTheDocument();
  });
});
