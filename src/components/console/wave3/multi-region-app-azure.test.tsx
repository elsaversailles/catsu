import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { MultiRegionAppAzureConsole } from "./multi-region-app-azure";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const commands = () => within(screen.getByRole("toolbar", { name: "Commands" }));

async function openService(user: User, query: string, name: string) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const list = screen.getByRole("listbox", { name: "Services" });
  const option = within(list).getByRole("option", { name: new RegExp(name) });
  await user.click(within(option).getByRole("button"));
}

async function reviewAndCreate(user: User) {
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
}

describe("MultiRegionAppAzureConsole", () => {
  it("builds the multi-Region shop, survives the game day and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="multi-region-app" provider="azure" tour={false} console={MultiRegionAppAzureConsole} />);
    expect(screen.getByRole("combobox", { name: "Search services" })).toBeInTheDocument();

    // 1. Cosmos DB multi-region writes plus a geo-redundant storage account.
    await openService(user, "Cosmos DB", "Azure Cosmos DB");
    expect(screen.getByRole("heading", { level: 1, name: "Azure Cosmos DB" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("heading", { level: 1, name: /Create Azure Cosmos DB Account/ })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Account Name"), "cosmos-shop-va");
    await user.click(screen.getByRole("tab", { name: "Global Distribution" }));
    await user.selectOptions(screen.getByLabelText("Region to add"), "westeurope");
    await user.click(screen.getByRole("button", { name: "Add region" }));
    const writes = within(screen.getByRole("radiogroup", { name: "Multi-region writes" }));
    await user.click(writes.getByRole("radio", { name: "Enabled" }));
    const failover = within(screen.getByRole("radiogroup", { name: "Automatic failover" }));
    await user.click(failover.getByRole("radio", { name: "Enabled" }));
    expect(screen.getByLabelText("Default consistency")).toHaveValue("Session");
    expect(screen.getByRole("radio", { name: /^Last Writer Wins/ })).toBeChecked();
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "cosmos-shop-va" })).toBeInTheDocument();
    expect(screen.getByText("East US, West Europe")).toBeInTheDocument();

    await openService(user, "Storage accounts", "Storage accounts");
    expect(screen.getByRole("heading", { level: 1, name: "Storage accounts" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Storage account name"), "stglobalshopva");
    expect(screen.getByRole("radio", { name: /^Geo-redundant storage \(GRS\)/ })).toBeChecked();
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "stglobalshopva" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Front Door profile, origin group and routing rule.
    await openService(user, "Front Door", "Azure Front Door");
    expect(screen.getByRole("heading", { level: 1, name: "Front Door and CDN profiles" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Name"), "fd-global-shop");
    expect(screen.getByLabelText("Endpoint hostname")).toHaveValue("shop.example.azurefd.net");
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "fd-global-shop" })).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Origin groups" }));
    expect(screen.getByRole("heading", { level: 1, name: "fd-global-shop | Origin groups" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create origin group" })).toBeInTheDocument();
    expect(screen.getByLabelText("Origin name 1")).toHaveValue("app-eastus");
    expect(screen.getByLabelText("Host name 2")).toHaveValue("app-westeurope.azurewebsites.net");
    expect(screen.getByLabelText("Health probe path")).toHaveValue("/health");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "fd-global-shop | Origin groups" })).toBeInTheDocument();
    expect(screen.getByText("og-shop")).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Routes" }));
    await user.click(screen.getByRole("button", { name: "+ Add route" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create route" })).toBeInTheDocument();
    expect(screen.getByLabelText("Origin group")).toHaveValue("og-shop");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "fd-global-shop | Routes" })).toBeInTheDocument();
    expect(screen.getByText("route-shop")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Traffic test from three locations.
    await user.click(nav().getByRole("button", { name: "Frontend manager" }));
    expect(screen.getByRole("heading", { level: 1, name: "fd-global-shop | Frontend manager" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Run traffic test" }));
    const results = within(screen.getByRole("table", { name: "Traffic test results" }));
    expect(results.getByText("app-eastus")).toBeInTheDocument();
    expect(results.getAllByText("app-westeurope")).toHaveLength(2);
    expect(results.getAllByText("200 OK")).toHaveLength(3);
    expect(screen.getByText(/All three locations returned 200, and both East US and West Europe served traffic/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Region outage game day.
    await user.click(nav().getByRole("button", { name: "Overview" }));
    await user.click(commands().getByRole("button", { name: "Start game day" }));
    expect(screen.getByText("Game day started")).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Refresh" }));
    expect(screen.getByText("East US is Unhealthy")).toBeInTheDocument();
    const recent = within(screen.getByRole("table", { name: "Recent requests (simulated)" }));
    expect(recent.getAllByText("app-westeurope")).toHaveLength(3);
    expect(recent.queryByText("app-eastus")).not.toBeInTheDocument();
    expect(screen.getByText("Valid for both Regions")).toBeInTheDocument();
    expect(screen.getByText("0 seconds (no data loss)")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Restore East US and read the recovery report.
    await user.click(commands().getByRole("button", { name: "Restore region" }));
    expect(screen.getByText("Recovery report")).toBeInTheDocument();
    expect(screen.getByText("East US is healthy again")).toBeInTheDocument();
    expect(screen.getByText("1m 30s")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({
        id: "multi-region-app-azure",
        labId: "multi-region-app",
        labNumber: 12,
        provider: "azure",
        serviceName: "Azure Front Door",
      });
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(value("Cosmos DB")).toMatch(/cosmos-shop-va \(NoSQL, East US \+ West Europe, Session consistency, multi-region writes on, Last Writer Wins/);
      expect(value("Storage account")).toMatch(/stglobalshopva \(GRS/);
      expect(value("Front Door")).toBe("fd-global-shop (Standard) at https://shop.example.azurefd.net");
      expect(value("Origin group")).toMatch(/app-eastus \(East US, priority 1, weight 100\), app-westeurope \(West Europe, priority 1, weight 100\)/);
      expect(value("Health probes")).toBe("HTTPS /health every 30s");
      expect(value("Game day")).toMatch(/RPO 0s, RTO 1m 30s, requests failed 0, orders lost 0/);
    });
  });
});