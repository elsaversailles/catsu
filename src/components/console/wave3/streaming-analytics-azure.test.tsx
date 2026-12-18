import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { DEFAULT_STREAM_QUERY } from "@/lib/console/wave3/streaming-analytics-azure-sim";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { StreamingAnalyticsAzureConsole } from "./streaming-analytics-azure";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const commands = () => within(screen.getByRole("toolbar", { name: "Commands" }));
const dialog = () => within(screen.getByRole("dialog"));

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

async function createContainer(user: User, name: string) {
  await user.click(commands().getByRole("button", { name: "+ Create" }));
  await user.type(dialog().getByLabelText("Name"), name);
  await user.click(dialog().getByRole("button", { name: "Create" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
}

async function replaceText(user: User, field: HTMLElement, text: string) {
  await user.clear(field);
  await user.click(field);
  await user.paste(text);
}

describe("StreamingAnalyticsAzureConsole", () => {
  it("builds the clickstream pipeline, validates it and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(
      <CloudLab labId="streaming-analytics" provider="azure" tour={false} console={StreamingAnalyticsAzureConsole} />,
    );
    expect(screen.getByRole("combobox", { name: "Search services" })).toBeInTheDocument();

    // 1. Standard namespace, clickstream hub with 4 partitions, analytics consumer group.
    await openService(user, "Event Hubs", "Azure Event Hubs");
    expect(screen.getByRole("heading", { level: 1, name: "Event Hubs" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create namespace" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Namespace name"), "eh-clickstream-lab");
    await user.selectOptions(screen.getByLabelText("Pricing tier"), "Basic");
    expect(screen.getAllByText(/Basic only has the \$Default consumer group/)[0]).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Pricing tier"), "Standard");
    expect(screen.getByLabelText("Throughput units")).toHaveValue(1);
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "eh-clickstream-lab" })).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Event Hubs" }));
    expect(screen.getByRole("heading", { level: 1, name: "eh-clickstream-lab | Event Hubs" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(dialog().getByLabelText("Event hub name"), "clickstream");
    await user.clear(dialog().getByLabelText("Partition count"));
    await user.type(dialog().getByLabelText("Partition count"), "0");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(dialog().getByText(/Partition count must be a whole number from 1 to 32/)).toBeInTheDocument();
    await user.clear(dialog().getByLabelText("Partition count"));
    await user.type(dialog().getByLabelText("Partition count"), "4");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(screen.getByRole("table", { name: "Event hubs" })).toHaveTextContent("clickstream");

    await user.click(nav().getByRole("button", { name: "Consumer groups" }));
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(dialog().getByLabelText("Consumer group name"), "analytics");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(screen.getByRole("table", { name: "Consumer groups" })).toHaveTextContent("analytics");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. ADLS Gen2 account with raw/curated/errors, then the job with its input and output.
    await openService(user, "Data Lake", "Azure Data Lake Storage");
    expect(screen.getByRole("heading", { level: 1, name: "Data Lake Storage" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Storage account name"), "stclickstreamlab");
    await user.click(screen.getByRole("tab", { name: "Advanced" }));
    const hns = within(screen.getByRole("radiogroup", { name: "Enable hierarchical namespace" }));
    expect(hns.getByRole("radio", { name: "Disabled" })).toBeChecked();
    expect(screen.getByText(/Turn on hierarchical namespace to make this an ADLS Gen2 lake/)).toBeInTheDocument();
    await user.click(hns.getByRole("radio", { name: "Enabled" }));
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "stclickstreamlab" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Containers" }));
    await createContainer(user, "raw");
    await createContainer(user, "curated");
    await createContainer(user, "errors");
    const containers = screen.getByRole("table", { name: "Containers" });
    for (const name of ["raw", "curated", "errors"]) expect(containers).toHaveTextContent(name);

    await openService(user, "Stream Analytics", "Azure Stream Analytics");
    expect(screen.getByRole("heading", { level: 1, name: "Stream Analytics jobs" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Job name"), "click-analytics");
    expect(screen.getByLabelText("Streaming units")).toHaveValue(3);
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "click-analytics" })).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Inputs" }));
    await user.click(commands().getByRole("button", { name: "+ Add input" }));
    expect(dialog().getByLabelText("Consumer group")).toHaveValue("analytics");
    await user.click(dialog().getByRole("button", { name: "Add input" }));
    expect(screen.getByRole("table", { name: "Inputs" })).toHaveTextContent("click-in");

    await user.click(nav().getByRole("button", { name: "Outputs" }));
    await user.click(commands().getByRole("button", { name: "+ Add output" }));
    expect(dialog().getByLabelText("Container")).toHaveValue("curated");
    expect(dialog().getByLabelText("Path pattern")).toHaveValue("clicks/{date}/{time}");
    await user.click(dialog().getByRole("button", { name: "Add output" }));
    expect(screen.getByRole("table", { name: "Outputs" })).toHaveTextContent("click-out");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Event-time query, event ordering tolerances, then Start.
    await user.click(nav().getByRole("button", { name: "Query" }));
    expect(screen.getByRole("heading", { level: 1, name: "click-analytics | Query" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Save query" }));
    expect(screen.getAllByText(/Use event time with TIMESTAMP BY event_time/)[0]).toBeInTheDocument();
    await replaceText(user, screen.getByRole("textbox", { name: "Query" }), DEFAULT_STREAM_QUERY);
    await user.click(commands().getByRole("button", { name: "Save query" }));
    expect(screen.getByText(/Query saved/)).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Start" }));
    await user.click(dialog().getByRole("button", { name: "Start job" }));
    expect(dialog().getByText(/late-arrival tolerance of 30 seconds/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Cancel" }));

    await user.click(nav().getByRole("button", { name: "Event ordering" }));
    expect(screen.getByLabelText("Late arrival tolerance (seconds)")).toHaveValue(5);
    await user.clear(screen.getByLabelText("Late arrival tolerance (seconds)"));
    await user.type(screen.getByLabelText("Late arrival tolerance (seconds)"), "30");
    await user.clear(screen.getByLabelText("Out-of-order tolerance (seconds)"));
    await user.type(screen.getByLabelText("Out-of-order tolerance (seconds)"), "10");
    await user.click(commands().getByRole("button", { name: "Save event ordering" }));
    expect(screen.getByText(/Late arrival 30 seconds and out-of-order 10 seconds are configured/)).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Query" }));
    await user.click(commands().getByRole("button", { name: "Start" }));
    expect(dialog().getByLabelText("Start time")).toHaveValue("Now");
    await user.click(dialog().getByRole("button", { name: "Start job" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Overview" }));
    expect(screen.getByText("Running")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Synapse workspace over the lake and a serverless SQL script.
    await openService(user, "Synapse", "Azure Synapse Analytics");
    expect(screen.getByRole("heading", { level: 1, name: "Azure Synapse Analytics" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Workspace name"), "syn-clickstream-lab");
    expect(screen.getByLabelText("Data Lake Storage Gen2 account")).toHaveValue("stclickstreamlab");
    expect(screen.getByLabelText("File system")).toHaveValue("curated");
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "syn-clickstream-lab" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Develop" }));
    await user.click(commands().getByRole("button", { name: "New SQL script" }));
    expect(screen.getByRole("heading", { level: 1, name: "syn-clickstream-lab | SQL script" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Run query" }));
    expect(screen.getByText(/Query completed\. dbo\.ClickWindows now reads/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Query results" })).toHaveTextContent("shoes");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Simulated producer batch, job monitoring, then the validation queries.
    await openService(user, "Event Hubs", "Azure Event Hubs");
    await user.click(screen.getByRole("button", { name: "eh-clickstream-lab" }));
    await user.click(nav().getByRole("button", { name: "Data generator" }));
    await user.click(screen.getByRole("button", { name: "Send events (simulated)" }));
    expect(screen.getByText(/Last batch: 12 events sent/)).toBeInTheDocument();
    const generated = screen.getByRole("table", { name: "Generated events" });
    expect(within(generated).getAllByText("late")).toHaveLength(2);
    expect(within(generated).getAllByText("malformed")).toHaveLength(2);

    await openService(user, "Stream Analytics", "Azure Stream Analytics");
    await user.click(screen.getByRole("button", { name: "click-analytics" }));
    await user.click(nav().getByRole("button", { name: "Job monitoring" }));
    expect(screen.getByRole("heading", { level: 1, name: "click-analytics | Monitoring" })).toBeInTheDocument();
    expect(screen.getByText("Input events").parentElement).toHaveTextContent("12");
    expect(screen.getByText("Malformed events").parentElement).toHaveTextContent("2");

    await openService(user, "Synapse", "Azure Synapse Analytics");
    await user.click(screen.getByRole("button", { name: "syn-clickstream-lab" }));
    await user.click(nav().getByRole("button", { name: "SQL script" }));
    await user.click(screen.getByRole("tab", { name: "Pipeline validation" }));
    await user.click(commands().getByRole("button", { name: "Run query" }));
    expect(screen.getByText("All validation checks passed")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Status counts" })).toHaveTextContent("delivered8");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({
        id: "streaming-analytics-azure",
        labId: "streaming-analytics",
        provider: "azure",
      });
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(project.resources).toHaveLength(6);
      expect(value("Event Hubs stream")).toBe(
        "eh-clickstream-lab (Standard, 1 throughput unit): clickstream with 4 partitions, consumer group analytics",
      );
      expect(value("Data lake")).toBe("stclickstreamlab (Standard, LRS, HNS enabled); containers raw, curated, errors");
      expect(value("Stream Analytics job")).toMatch(/click-analytics \(cloud, 3 SU\): click-in on analytics -> click-out to curated at clicks\/\{date\}\/\{time\}/);
      expect(value("Window and event ordering")).toMatch(/60-second tumbling window, TIMESTAMP BY event_time; late arrival 30s, out-of-order 10s \(Adjust\); Running/);
      expect(value("Synapse serverless SQL")).toMatch(/syn-clickstream-lab on stclickstreamlab\/curated: dbo\.ClickWindows, query completed/);
      expect(value("Validation")).toMatch(/^Green: 7 windows, sum\(event_count\) 18/);
    });
  });
});
