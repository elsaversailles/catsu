import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ThreeTierAppAzureConsole } from "./three-tier-app-azure";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const dialog = () => within(screen.getByRole("dialog"));
const results = () => within(screen.getByRole("region", { name: "Connection troubleshoot results" }));

async function openService(user: User, service: string) {
  await user.click(nav().getByRole("button", { name: "Home" }));
  await user.click(nav().getByRole("button", { name: service }));
}

async function reviewAndCreate(user: User) {
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
}

async function addSubnet(user: User, name: string, start?: string) {
  await user.click(screen.getByRole("button", { name: "Add a subnet" }));
  await user.type(dialog().getByLabelText("Name"), name);
  if (start) {
    await user.clear(dialog().getByLabelText("Starting address"));
    await user.type(dialog().getByLabelText("Starting address"), start);
  }
  await user.click(dialog().getByRole("button", { name: "Add" }));
}

async function createNsg(user: User, name: string) {
  await user.click(screen.getByRole("button", { name: "+ Create" }));
  await user.selectOptions(screen.getByLabelText("Resource group"), "rg-three-tier");
  await user.type(screen.getByLabelText("Name"), name);
  await reviewAndCreate(user);
  expect(screen.getByRole("heading", { level: 1, name: name })).toBeInTheDocument();
}

async function addRule(user: User, rule: { source: "Any" | "IP Addresses" | "Service Tag"; addresses?: string; service?: string; action?: "Deny"; priority?: string }) {
  await user.click(screen.getByRole("button", { name: "+ Add" }));
  await user.selectOptions(dialog().getByLabelText("Source"), rule.source);
  if (rule.addresses) {
    await user.type(dialog().getByLabelText("Source IP addresses/CIDR ranges"), rule.addresses);
  }
  if (rule.service) {
    await user.selectOptions(dialog().getByLabelText("Service"), rule.service);
  } else {
    await user.click(dialog().getByRole("radio", { name: "TCP" }));
  }
  if (rule.action) {
    await user.click(dialog().getByRole("radio", { name: rule.action }));
  }
  if (rule.priority) {
    await user.clear(dialog().getByLabelText("Priority"));
    await user.type(dialog().getByLabelText("Priority"), rule.priority);
  }
  await user.click(dialog().getByRole("button", { name: "Add" }));
}

async function createVm(user: User, name: string, publicIp: "None" | null) {
  await user.click(screen.getByRole("button", { name: "+ Create" }));
  await user.selectOptions(screen.getByLabelText("Resource group"), "rg-three-tier");
  await user.type(screen.getByLabelText("Virtual machine name"), name);
  await user.click(screen.getByRole("tab", { name: "Networking" }));
  expect(screen.getByLabelText("Virtual network")).toHaveValue("vnet-booking");
  await user.selectOptions(screen.getByLabelText("Subnet"), "snet-app");
  expect(screen.getByText(/can be reached from the internet without going through Application Gateway/)).toBeInTheDocument();
  if (publicIp) {
    await user.selectOptions(screen.getByLabelText("Public IP"), "none");
  }
  await reviewAndCreate(user);
  expect(screen.getByRole("heading", { level: 1, name })).toBeInTheDocument();
}

async function runTest(user: User) {
  await user.click(screen.getByRole("button", { name: "Run diagnostic tests" }));
}

describe("ThreeTierAppAzureConsole", () => {
  it("walks through the secure three-tier lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<ThreeTierAppAzureConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Virtual networks" })).toBeInTheDocument();

    // 1. The virtual network and its three subnets.
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create virtual network" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation failed. Required information is missing or not valid.")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Basics" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-three-tier");
    await user.type(screen.getByLabelText("Virtual network name"), "vnet-booking");
    await user.click(screen.getByRole("tab", { name: "IP addresses" }));
    await user.clear(screen.getByLabelText("Address space"));
    await user.type(screen.getByLabelText("Address space"), "10.10.0.0/16");
    expect(screen.getByText(/10\.0\.0\.0\/24 isn't within the virtual network's address space 10\.10\.0\.0\/16/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete subnet default" }));
    await addSubnet(user, "snet-appgw");
    await addSubnet(user, "snet-app");
    await addSubnet(user, "snet-data", "10.10.1.0");
    expect(dialog().getByText(/overlaps with subnet 'snet-app' \(10\.10\.1\.0\/24\)/)).toBeInTheDocument();
    await user.clear(dialog().getByLabelText("Starting address"));
    await user.type(dialog().getByLabelText("Starting address"), "10.10.2.0");
    await user.click(dialog().getByRole("button", { name: "Add" }));
    const subnets = within(screen.getByRole("table", { name: "Subnets" }));
    expect(subnets.getByText("10.10.2.0 - 10.10.2.255")).toBeInTheDocument();
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "vnet-booking" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. NSGs: nsg-app only lets the gateway subnet in on 8080.
    await user.click(nav().getByRole("button", { name: "Network security groups" }));
    await createNsg(user, "nsg-app");
    await user.click(nav().getByRole("button", { name: "Subnets" }));
    await user.click(screen.getByRole("button", { name: "+ Associate" }));
    await user.selectOptions(dialog().getByLabelText("Virtual network"), "vnet-booking");
    await user.selectOptions(dialog().getByLabelText("Subnet"), "snet-app");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(screen.getByText("Successfully associated nsg-app with snet-app.")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Inbound security rules" }));
    const inbound = within(screen.getByRole("table", { name: "Inbound security rules" }));
    expect(inbound.getByText("AllowVnetInBound")).toBeInTheDocument();
    expect(inbound.getByText("AllowAzureLoadBalancerInBound")).toBeInTheDocument();
    expect(inbound.getByText("DenyAllInBound")).toBeInTheDocument();
    await addRule(user, { source: "Any" });
    expect(screen.getByText("Successfully created security rule 'AllowAnyCustom8080Inbound'.")).toBeInTheDocument();
    expect(guide().getByText(/lets anyone on the internet reach port 8080/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete rule AllowAnyCustom8080Inbound" }));
    await addRule(user, { source: "IP Addresses", addresses: "10.10.0.9/24" });
    expect(dialog().getByText(/Did you mean 10\.10\.0\.0\/24/)).toBeInTheDocument();
    await user.clear(dialog().getByLabelText("Source IP addresses/CIDR ranges"));
    await user.type(dialog().getByLabelText("Source IP addresses/CIDR ranges"), "10.10.0.0/24");
    await user.click(dialog().getByRole("button", { name: "Add" }));
    expect(screen.getByText("Successfully created security rule 'AllowCidrBlockCustom8080Inbound'.")).toBeInTheDocument();

    // nsg-data, associated from the virtual network's Subnets page.
    await user.click(nav().getByRole("button", { name: "All network security groups" }));
    await createNsg(user, "nsg-data");
    await user.click(nav().getByRole("button", { name: "Virtual networks" }));
    await user.click(screen.getByRole("button", { name: "vnet-booking" }));
    await user.click(nav().getByRole("button", { name: "Subnets" }));
    await user.click(screen.getByRole("button", { name: "snet-data" }));
    await user.selectOptions(dialog().getByLabelText("Network security group"), "nsg-data");
    await user.selectOptions(dialog().getByLabelText("Private endpoint network policy"), "Enabled");
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully saved subnet 'snet-data'.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "nsg-data" }));
    await user.click(nav().getByRole("button", { name: "Inbound security rules" }));
    await addRule(user, { source: "IP Addresses", addresses: "10.10.1.0/24", service: "MS SQL" });
    expect(guide().getByText(/AllowVnetInBound \(65000\) still lets every subnet/)).toBeInTheDocument();
    await addRule(user, { source: "Service Tag", service: "MS SQL", action: "Deny", priority: "200" });
    expect(screen.getByText("Successfully created security rule 'DenyTagMS_SQLInbound'.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Azure SQL behind a private endpoint in snet-data.
    await openService(user, "SQL databases");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-three-tier");
    await user.type(screen.getByLabelText("Database name"), "sqldb-booking");
    await user.click(screen.getByRole("button", { name: "Create new" }));
    await user.type(dialog().getByLabelText("Server name"), "sql-booking");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(dialog().getByText(/is already in use/)).toBeInTheDocument();
    await user.type(dialog().getByLabelText("Server name"), "-vince");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(screen.getByRole("option", { name: "(new) sql-booking-vince (East US)" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Networking" }));
    await user.click(screen.getByRole("radio", { name: "Private endpoint" }));
    await user.click(screen.getByRole("button", { name: "Add private endpoint" }));
    await user.type(dialog().getByLabelText("Name"), "pe-sql-booking");
    await user.selectOptions(dialog().getByLabelText("Subnet"), "snet-data");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(within(screen.getByRole("table", { name: "Private endpoints" })).getByText("pe-sql-booking")).toBeInTheDocument();
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "sqldb-booking" })).toBeInTheDocument();
    expect(screen.getByText("sql-booking-vince.database.windows.net")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Private app VMs and the application gateway.
    await openService(user, "Virtual machines");
    await createVm(user, "vm-app-1", "None");
    await user.click(nav().getByRole("button", { name: "All virtual machines" }));
    await createVm(user, "vm-app-2", null);
    expect(guide().getByText(/vm-app-2 has a public IP address/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Network settings" }));
    await user.click(screen.getByRole("button", { name: "Dissociate public IP" }));
    expect(screen.getByText("Dissociated public IP address vm-app-2-ip from vm-app-2-nic.")).toBeInTheDocument();

    await openService(user, "Application gateways");
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.selectOptions(screen.getByLabelText("Resource group"), "rg-three-tier");
    await user.type(screen.getByLabelText("Application gateway name"), "appgw-booking");
    expect(screen.getByLabelText("Tier")).toHaveValue("Standard_v2");
    await user.selectOptions(screen.getByLabelText("Subnet"), "snet-app");
    expect(screen.getByText(/Application Gateway needs a dedicated subnet/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Subnet"), "snet-appgw");
    await user.click(screen.getByRole("tab", { name: "Frontends" }));
    await user.click(screen.getByRole("button", { name: "Add new" }));
    await user.type(dialog().getByLabelText("Name"), "pip-appgw-booking");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(screen.getByLabelText("Public IP address")).toHaveValue("pip-appgw-booking");
    await user.click(screen.getByRole("tab", { name: "Backends" }));
    await user.click(screen.getByRole("button", { name: "Add a backend pool" }));
    await user.type(dialog().getByLabelText("Name"), "pool-app");
    await user.click(dialog().getByRole("checkbox", { name: /vm-app-1/ }));
    await user.click(dialog().getByRole("checkbox", { name: /vm-app-2/ }));
    await user.click(dialog().getByRole("button", { name: "Add" }));
    await user.click(screen.getByRole("tab", { name: "Configuration" }));
    await user.click(screen.getByRole("button", { name: "Add a routing rule" }));
    await user.type(dialog().getByLabelText("Rule name"), "rule-http");
    await user.type(dialog().getByLabelText("Listener name"), "listener-http");
    await user.click(dialog().getByRole("tab", { name: "Backend targets" }));
    expect(dialog().getByLabelText("Backend target")).toHaveValue("pool-app");
    await user.type(dialog().getByLabelText("Backend settings name"), "settings-8080");
    await user.clear(dialog().getByLabelText("Backend port"));
    await user.type(dialog().getByLabelText("Backend port"), "8080");
    await user.click(dialog().getByRole("button", { name: "Add" }));
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "appgw-booking" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Backend health" }));
    expect(screen.getAllByText(/Received invalid status code: 404/)).toHaveLength(2);
    expect(guide().getByText(/the default probe requests \/, which the app answers with 404/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Health probes" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(dialog().getByLabelText("Name"), "probe-health");
    await user.clear(dialog().getByLabelText("Path"));
    await user.type(dialog().getByLabelText("Path"), "/health");
    await user.click(dialog().getByRole("button", { name: "Add" }));
    await user.click(nav().getByRole("button", { name: "Backend health" }));
    expect(within(screen.getByRole("table", { name: "Backend health" })).getAllByText("Healthy")).toHaveLength(2);
    await user.click(nav().getByRole("button", { name: "Backend pools" }));
    expect(screen.getByText("2: vm-app-1, vm-app-2")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Overview" }));
    await user.click(screen.getByRole("button", { name: "Browse site (simulated)" }));
    expect(dialog().getByText(/200 OK\. The booking site loaded through appgw-booking/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Network Watcher connection troubleshoot.
    await openService(user, "Network Watcher");
    await user.click(nav().getByRole("button", { name: "Connection troubleshoot" }));
    await user.selectOptions(screen.getByLabelText("Source type"), "internet");
    await user.click(screen.getByRole("button", { name: /Use gateway frontend IP/ }));
    await runTest(user);
    expect(results().getByText("Reachable")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Select a virtual machine" }));
    expect(screen.getByLabelText("Destination virtual machine")).toHaveValue("vm-app-1");
    await user.clear(screen.getByLabelText("Destination port"));
    await user.type(screen.getByLabelText("Destination port"), "8080");
    await runTest(user);
    expect(results().getByText(/vm-app-1 has no public IP address/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Source type"), "gateway");
    await runTest(user);
    expect(results().getByText("Reachable")).toBeInTheDocument();
    expect(within(results().getByRole("table", { name: "NSG diagnostic" })).getByText("AllowCidrBlockCustom8080Inbound")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Source type"), "vm");
    await user.click(screen.getByRole("radio", { name: "Enter manually" }));
    await user.click(screen.getByRole("button", { name: "Use private endpoint IP (10.10.2.4)" }));
    await user.clear(screen.getByLabelText("Destination port"));
    await user.type(screen.getByLabelText("Destination port"), "1433");
    await runTest(user);
    expect(results().getByText("Reachable")).toBeInTheDocument();
    expect(within(results().getByRole("table", { name: "NSG diagnostic" })).getByText("AllowCidrBlockMS_SQLInbound")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Source type"), "internet");
    await user.click(screen.getByRole("button", { name: "Use SQL server name" }));
    await runTest(user);
    expect(results().getByText(/Connection was denied because Deny Public Network Access is set to Yes/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "three-tier-app-azure", labId: "three-tier-app", labNumber: 9, provider: "azure", serviceName: "Azure Virtual Network" });
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(value("Virtual network")).toMatch(/^vnet-booking \(10\.10\.0\.0\/16/);
      expect(value("Subnets")).toBe("snet-appgw 10.10.0.0/24, snet-app 10.10.1.0/24 (nsg-app), snet-data 10.10.2.0/24 (nsg-data)");
      expect(value("NSG inbound rules")).toMatch(/nsg-data: Allow TCP 1433 from 10\.10\.1\.0\/24 \(100\), Deny TCP 1433 from VirtualNetwork \(200\)/);
      expect(value("Azure SQL")).toMatch(/public network access Disabled, private endpoint pe-sql-booking at 10\.10\.2\.4/);
      expect(value("Application gateway")).toMatch(/backend health 2\/2 healthy/);
      expect(value("Path tests")).not.toMatch(/not tested/);
    });
  });
});
