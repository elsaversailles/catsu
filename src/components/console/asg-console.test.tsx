import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AutoScalingConsole } from "./asg-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: "EC2 navigation" }));
const dialog = () => within(screen.getByRole("dialog"));
/** Text on screen, skipping the hidden copies Cloudscape keeps for screen reader announcements. */
const shown = (text: RegExp) => screen.getByText(text, { ignore: "script, style, [hidden]" });

async function setValue(user: User, label: string, value: string) {
  const field = screen.getByRole("textbox", { name: label });
  await user.clear(field);
  await user.type(field, value);
}

/** Opens a Cloudscape select by its label and picks an option. */
async function choose(user: User, label: string, option: string | RegExp) {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${label}`) }));
  await user.click(screen.getByRole("option", { name: option }));
}

async function startGroupWizard(user: User, name: string) {
  await user.click(nav().getByRole("link", { name: "Auto Scaling Groups" }));
  await user.click(screen.getAllByRole("button", { name: "Create Auto Scaling group" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Auto Scaling group name" }), name);
  await user.click(screen.getByRole("button", { name: "Next" }));
}

describe("AutoScalingConsole", () => {
  it("walks through the high availability lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<AutoScalingConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "EC2 Dashboard" })).toBeInTheDocument();

    // Create the group. A new ALB in one zone is rejected first.
    await startGroupWizard(user, "web-asg");
    await user.click(screen.getByRole("checkbox", { name: /us-east-1a/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("radio", { name: /Attach to a new load balancer/ }));
    expect(screen.getByRole("textbox", { name: "Load balancer name" })).toHaveValue("web-asg-1");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown(/two different Availability Zones must be specified/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await user.click(screen.getByRole("checkbox", { name: /us-east-1b/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("checkbox", { name: /Turn on Elastic Load Balancing health checks/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await setValue(user, "Desired capacity", "2");
    await setValue(user, "Min desired capacity", "2");
    await setValue(user, "Max desired capacity", "4");
    for (let step = 0; step < 3; step += 1) {
      await user.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(screen.getByRole("heading", { level: 1, name: "Review" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create Auto Scaling group" }));
    expect(screen.getByText("web-asg, load balancer web-asg-1 and target group web-asg-1 created successfully.")).toBeInTheDocument();
    await answerQuestions(user, 2);
    expect(completedCount()).toBe(2);

    // Scaling policy: step scaling is rejected, target tracking on CPU works.
    await user.click(screen.getByRole("button", { name: "web-asg" }));
    await user.click(screen.getByRole("tab", { name: "Automatic scaling" }));
    await user.click(screen.getByRole("button", { name: "Create dynamic scaling policy" }));
    await choose(user, "Policy type", "Step scaling");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown(/need an existing CloudWatch alarm/)).toBeInTheDocument();
    await choose(user, "Policy type", "Target tracking scaling");
    expect(screen.getByRole("button", { name: /^Metric type/ })).toHaveTextContent("Average CPU utilization");
    await setValue(user, "Target value", "50");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Scaling policy Target Tracking Policy created for web-asg.")).toBeInTheDocument();
    expect(screen.getByText(/As required to maintain Average CPU utilization at 50/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // Power interruption in us-east-1a.
    await user.click(nav().getByRole("link", { name: "Resilience testing (simulated)" }));
    await choose(user, "Availability Zone", /^us-east-1a/);
    await user.click(screen.getByRole("button", { name: "Start experiment" }));
    await user.type(dialog().getByRole("textbox"), "start");
    await user.click(dialog().getByRole("button", { name: "Start experiment" }));
    expect(screen.getByText(/You have successfully started experiment EXP/)).toBeInTheDocument();

    // Activity shows the replacement in the healthy zone.
    await user.click(nav().getByRole("link", { name: "Auto Scaling Groups" }));
    await user.click(screen.getByRole("button", { name: "web-asg" }));
    await user.click(screen.getByRole("tab", { name: "Activity" }));
    expect(screen.getAllByText(/ELB system health check failure/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "Instance management" }));
    expect(screen.getAllByText("Unhealthy")).toHaveLength(1);

    // The target group shows the stopped target as unhealthy; the site still loads.
    await user.click(nav().getByRole("link", { name: "Load Balancers" }));
    await user.click(screen.getByRole("button", { name: "web-asg-1" }));
    await user.click(screen.getByRole("button", { name: "Open DNS name" }));
    expect(dialog().getByText("200 OK")).toBeInTheDocument();
    expect(dialog().getByText(/in us-east-1b/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // CloudWatch alarm on UnHealthyHostCount with an email topic.
    await user.click(nav().getByRole("link", { name: "Alarms" }));
    await user.click(screen.getByRole("button", { name: "Create alarm" }));
    await user.click(screen.getByRole("button", { name: "Select metric" }));
    await user.click(dialog().getByRole("button", { name: /ApplicationELB/ }));
    await user.click(dialog().getByRole("button", { name: /Per AppELB, per TG Metrics/ }));
    await user.click(dialog().getByRole("radio", { name: "Select UnHealthyHostCount for web-asg-1" }));
    await user.click(dialog().getByRole("button", { name: "Select metric" }));
    await user.click(screen.getByRole("radio", { name: "Greater" }));
    await user.type(screen.getByRole("textbox", { name: "than..." }), "0");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown(/Select an SNS topic for the notification/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Email endpoints that will receive the notification..." }), "me@example.com");
    await user.click(screen.getByRole("button", { name: "Create topic" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByRole("textbox", { name: "Alarm name" }), "web-unhealthy-hosts");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Create alarm" }));
    expect(screen.getByText("Successfully created alarm web-unhealthy-hosts.")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /web-unhealthy-hosts/ })).getByText("In alarm")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "high-availability-aws", labNumber: 6, provider: "aws" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
    });
    expect(guide().getByRole("button", { name: "Project saved" })).toBeDisabled();
  });

  it("hints at a single-zone group and fixes it from the Details tab", async () => {
    const user = userEvent.setup();
    renderConsole(<AutoScalingConsole />);
    await startGroupWizard(user, "solo-asg");
    await user.click(screen.getByRole("checkbox", { name: /us-east-1a/ }));
    for (let step = 0; step < 5; step += 1) {
      await user.click(screen.getByRole("button", { name: "Next" }));
    }
    await user.click(screen.getByRole("button", { name: "Create Auto Scaling group" }));
    expect(guide().getByText(/uses only us-east-1a/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "solo-asg" }));
    await user.click(screen.getByRole("button", { name: "Edit network" }));
    await user.click(dialog().getByRole("checkbox", { name: /us-east-1b/ }));
    await user.click(dialog().getByRole("button", { name: "Update" }));
    expect(guide().getByText(/min desired capacity is 1/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit group details" }));
    await setValue(user, "Min desired capacity", "3");
    await user.click(dialog().getByRole("button", { name: "Update" }));
    expect(dialog().getByText(/Min desired capacity must be less than or equal to max/)).toBeInTheDocument();
    await setValue(user, "Desired capacity", "2");
    await setValue(user, "Min desired capacity", "2");
    await setValue(user, "Max desired capacity", "4");
    await user.click(dialog().getByRole("button", { name: "Update" }));
    expect(guide().queryByText(/min desired capacity is 1/)).toBeNull();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // Without a load balancer, ELB health checks can't be turned on.
    await user.click(screen.getByRole("button", { name: "Edit health checks" }));
    await user.click(dialog().getByRole("checkbox", { name: /Elastic Load Balancing/ }));
    await user.click(dialog().getByRole("button", { name: "Update" }));
    expect(dialog().getByText(/need the group to be attached to a load balancer target group/)).toBeInTheDocument();
  });
});
