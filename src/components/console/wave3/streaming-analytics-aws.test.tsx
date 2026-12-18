import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { defaultFlinkSql } from "@/lib/console/wave3/streaming-analytics-aws-sim";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { StreamingAnalyticsAwsConsole } from "./streaming-analytics-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const BUCKET = "shop-clickstream-lake";

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const search = () => screen.getByRole("combobox", { name: "Search services" });
/** Form errors are also copied into a hidden live region, so the same text can appear twice. */
const shows = (text: RegExp) => expect(screen.getAllByText(text)[0]).toBeInTheDocument();

/** Opens a service from the console's search bar, like a learner would. */
async function openService(user: User, query: string, name: RegExp) {
  await user.clear(search());
  await user.type(search(), query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  await user.click(match!);
}

/** Opens a Cloudscape select by its label and picks an option. */
async function choose(user: User, label: string, option: RegExp) {
  const triggers = screen
    .getAllByRole("button", { name: new RegExp(`^${label}`) })
    .filter((element) => element.getAttribute("aria-haspopup") === "listbox");
  await user.click(triggers[0]);
  await user.click(screen.getAllByRole("option", { name: option })[0]);
}

async function setNumber(user: User, label: string, value: string) {
  const field = screen.getByRole("spinbutton", { name: label });
  await user.clear(field);
  await user.type(field, value);
}

async function replaceText(user: User, field: HTMLElement, value: string) {
  await user.clear(field);
  await user.click(field);
  await user.paste(value);
}

describe("StreamingAnalyticsAwsConsole", () => {
  it("walks through the whole streaming analytics lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(
      <CloudLab labId="streaming-analytics" provider="aws" tour={false} console={StreamingAnalyticsAwsConsole} />,
    );
    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();

    // Task 1: create the stream, reproduce the hot shard, then fix the partition key.
    await openService(user, "kinesis", /Amazon Kinesis Data Streams/);
    expect(screen.getByRole("heading", { level: 1, name: "Data streams" })).toBeInTheDocument();
    expect(nav("Amazon Kinesis").getByRole("link", { name: "Data streams" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Create data stream" })[0]);
    await setNumber(user, "Maximum record size (MiB)", "20");
    await user.click(screen.getByRole("button", { name: "Create data stream" }));
    shows(/maximum record size must be between 1 MiB and 10 MiB/);
    await setNumber(user, "Maximum record size (MiB)", "1");
    await user.click(screen.getByRole("button", { name: "Create data stream" }));
    expect(screen.getByRole("status")).toHaveTextContent("Data stream clickstream was created successfully.");
    expect(screen.getByRole("heading", { level: 1, name: "clickstream" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Run producer" }));
    expect(screen.getByText("Hot shard detected")).toBeInTheDocument();
    expect(completedCount()).toBe(0);
    await choose(user, "Partition key", /^customerId$/);
    await user.click(screen.getByRole("button", { name: "Run producer" }));
    expect(screen.getByText("No hot shard")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // Task 2: the data lake bucket, then the Firehose delivery stream.
    await openService(user, "s3", /Amazon S3/);
    expect(nav("Amazon S3").getByRole("link", { name: "General purpose buckets" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByRole("textbox", { name: /Bucket name/ }), "Shop_Lake");
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    shows(/only lowercase letters, numbers, dots/);
    await replaceText(user, screen.getByRole("textbox", { name: /Bucket name/ }), BUCKET);
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    expect(screen.getByRole("status")).toHaveTextContent(`Bucket ${BUCKET} was created successfully.`);

    await openService(user, "firehose", /Amazon Data Firehose/);
    await user.click(nav("Amazon Data Firehose").getByRole("link", { name: "Delivery streams" }));
    await user.click(screen.getAllByRole("button", { name: "Create delivery stream" })[0]);
    await setNumber(user, "Buffer interval (seconds)", "30");
    await user.click(screen.getByRole("button", { name: "Create delivery stream" }));
    shows(/Buffer interval must be between 60 and 900 seconds/);
    await setNumber(user, "Buffer interval (seconds)", "60");
    await user.click(screen.getByRole("button", { name: "Create delivery stream" }));
    expect(screen.getByRole("status")).toHaveTextContent("Delivery stream clickstream-delivery was created successfully.");
    expect(screen.getByText(`s3://${BUCKET}/raw/clicks/`)).toBeInTheDocument();
    expect(screen.getByText("GZIP")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deliver sample records" }));
    expect(screen.getByText("Sample records delivered")).toBeInTheDocument();
    const delivered = within(screen.getByRole("table", { name: "Delivered objects" }));
    expect(delivered.getAllByText(/^raw\/clicks\//).length).toBeGreaterThan(0);
    expect(delivered.getAllByText(/^errors\//).length).toBeGreaterThan(0);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // Task 3: the Flink application. Broken SQL teaches what the window needs.
    await openService(user, "flink", /Managed Service for Apache Flink/);
    await user.click(nav("Amazon Managed Service for Apache Flink").getByRole("link", { name: "Applications" }));
    await user.click(screen.getAllByRole("button", { name: "Create application" })[0]);
    await user.click(screen.getByRole("button", { name: "Create application" }));
    expect(screen.getByRole("status")).toHaveTextContent("Application click-agg was created.");
    expect(screen.getByRole("button", { name: "Run application" })).toBeDisabled();

    const editor = screen.getByRole("textbox", { name: "Flink SQL" });
    await replaceText(user, editor, "SELECT * FROM clicks;");
    await user.click(screen.getByRole("button", { name: "Validate application" }));
    expect(screen.getByText("Application code has validation errors")).toBeInTheDocument();
    shows(/Add a tumbling window: TUMBLE/);
    shows(/WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND/);

    await replaceText(user, screen.getByRole("textbox", { name: "Flink SQL" }), defaultFlinkSql());
    await user.click(screen.getByRole("button", { name: "Validate application" }));
    expect(screen.getByText("Application code validated")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run application" }));
    expect(screen.getByRole("status")).toHaveTextContent(/The application is running\. 4 windows were written/);
    expect(within(screen.getByRole("table", { name: "Window outputs" })).getAllByRole("rowheader")).toHaveLength(4);
    expect(screen.getByText("1 late record and 1 malformed record in this run.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // Task 4: crawl the curated data, then query it in Athena.
    await openService(user, "glue", /AWS Glue/);
    expect(nav("AWS Glue").getByRole("link", { name: "Crawlers" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run crawler" })).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Add crawler" })[0]);
    await user.click(screen.getByRole("button", { name: "Create crawler" }));
    expect(screen.getByRole("status")).toHaveTextContent("Crawler click-crawler was created.");
    await user.click(screen.getByRole("button", { name: "Run crawler" }));
    expect(screen.getByRole("status")).toHaveTextContent(/added the shop_analytics\.clicks_per_minute table with the eventHour partition/);
    await user.click(screen.getByRole("button", { name: "View tables" }));
    expect(within(screen.getByRole("table", { name: "Glue tables" })).getByText("clicks_per_minute")).toBeInTheDocument();

    await openService(user, "athena", /Amazon Athena/);
    expect(nav("Amazon Athena").getByRole("link", { name: "Query editor" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run query" }));
    expect(screen.getByText("Choose the shop_analytics database before you run the query.")).toBeInTheDocument();
    await choose(user, "Database", /^shop_analytics$/);
    const queryEditor = screen.getByRole("textbox", { name: /New query/ });
    await replaceText(user, queryEditor, "SELECT * FROM clicks_per_minute");
    await user.click(screen.getByRole("button", { name: "Run query" }));
    expect(screen.getByText(/This query scans every partition/)).toBeInTheDocument();
    await replaceText(user, queryEditor, "SELECT * FROM clicks_per_minute WHERE eventhour = '2026-01-15-10'");
    await user.click(screen.getByRole("button", { name: "Run query" }));
    expect(screen.getByRole("status")).toHaveTextContent("Query succeeded. 4 rows returned from clicks_per_minute.");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // Task 5: both validation queries turn the pipeline report green.
    expect(screen.getByText("Pipeline report needs attention")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Run aggregate check" }));
    expect(screen.getByRole("status")).toHaveTextContent("Aggregate check returned 4 windows.");
    await user.click(screen.getByRole("button", { name: "Error check" }));
    await user.click(screen.getByRole("button", { name: "Run error check" }));
    expect(screen.getByRole("status")).toHaveTextContent("Error check found 1 late record and 1 malformed record.");
    expect(screen.getByText("All checks passed")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ labId: "streaming-analytics", provider: "aws" });
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources).toHaveLength(6);
      expect(project.resources.find((item) => item.label === "Kinesis stream")?.value).toBe(
        "clickstream: 2 shards, provisioned, partition key customerId, 1 MiB record limit",
      );
      expect(project.resources.find((item) => item.label === "Firehose delivery stream")?.value).toBe(
        `clickstream-delivery: clickstream to s3://${BUCKET}/raw/clicks/ (GZIP, errors errors/)`,
      );
      expect(project.resources.find((item) => item.label === "Glue Data Catalog")?.value).toMatch(
        /^shop_analytics\.clicks_per_minute at s3:\/\/shop-clickstream-lake\/curated\/ \(partitions: eventHour\)/,
      );
      expect(project.resources.find((item) => item.label === "Athena validation")?.value).toMatch(
        /4 windows, 1 late, 1 malformed, hot shard fixed/,
      );
    });
  }, 180_000);
});
