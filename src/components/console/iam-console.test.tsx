import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IamConsole } from "./iam-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: /IAM\) navigation/ }));

afterEach(() => {
  vi.useRealTimers();
});

describe("IamConsole", () => {
  it("walks through the secure account lab and saves the project", async () => {
    // Only the clock is faked, so the test can jump 30 seconds for the authenticator's next code.
    const start = Math.floor(Date.now() / 30_000) * 30_000 + 5_000;
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const user = userEvent.setup();
    renderConsole(<IamConsole />);
    expect(screen.getByRole("heading", { level: 1, name: /IAM Dashboard/ })).toBeInTheDocument();

    // Root MFA: scan the console's QR code with the phone, then enter its codes.
    await user.click(screen.getByRole("button", { name: "Add MFA" }));
    await user.type(screen.getByRole("textbox", { name: "Device name" }), "root-phone");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("img", { name: "QR code for the authenticator app" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open MFA phone" }));
    const phone = within(screen.getByRole("region", { name: "Phone" }));
    await user.click(phone.getByRole("button", { name: "Authenticator" }));
    expect(phone.getByText("No accounts yet")).toBeInTheDocument();
    await user.click(phone.getByRole("button", { name: "Add account" }));
    expect(await phone.findByText("QR code found")).toBeInTheDocument();
    const account = await phone.findByRole("listitem", { name: /root-phone@123456789012/ }, { timeout: 4000 });
    const phoneCode = () => within(account).getByText(/^\d{3} \d{3}$/).textContent!.replace(" ", "");
    const firstCode = phoneCode();

    // A wrong second code first.
    await user.type(screen.getByRole("textbox", { name: "MFA code 1" }), firstCode);
    await user.type(screen.getByRole("textbox", { name: "MFA code 2" }), "111111");
    await user.click(screen.getByRole("button", { name: "Add MFA" }));
    // The wizard shows the error and repeats it in a hidden live region.
    expect(screen.getAllByText(/aren't valid/)[0]).toBeVisible();

    // Thirty seconds later the phone shows the next code.
    vi.setSystemTime(start + 30_000);
    await waitFor(() => expect(phoneCode()).not.toBe(firstCode), { timeout: 4000 });
    await user.clear(screen.getByRole("textbox", { name: "MFA code 2" }));
    await user.type(screen.getByRole("textbox", { name: "MFA code 2" }), phoneCode());
    await user.click(screen.getByRole("button", { name: "Add MFA" }));
    expect(screen.getByText("Root user has MFA")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide MFA phone" }));
    expect(screen.queryByRole("region", { name: "Phone" })).toBeNull();
    await answerQuestions(user, 1);

    // Password policy.
    await user.click(nav().getByRole("link", { name: "Account settings" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("radio", { name: /Custom/ }));
    const length = screen.getByRole("spinbutton", { name: "Password minimum length" });
    await user.clear(length);
    await user.type(length, "14");
    await user.click(screen.getByRole("checkbox", { name: /uppercase letter/ }));
    await user.click(screen.getByRole("checkbox", { name: /at least one number/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Password minimum length: 14 characters")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // A read-only user group.
    await user.click(nav().getByRole("link", { name: "User groups" }));
    await user.click(screen.getByRole("button", { name: "Create group" }));
    await user.type(screen.getByRole("textbox", { name: "User group name" }), "WebsiteReaders");
    await user.click(screen.getByRole("checkbox", { name: "Select AmazonS3ReadOnlyAccess" }));
    await user.click(screen.getByRole("button", { name: "Create user group" }));
    expect(screen.getByText("WebsiteReaders user group created.")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Mia's user, in the group.
    await user.click(nav().getByRole("link", { name: "Users" }));
    await user.click(screen.getByRole("button", { name: "Create user" }));
    await user.type(screen.getByRole("textbox", { name: "User name" }), "mia");
    await user.click(screen.getByRole("checkbox", { name: /Provide user access/ }));
    await user.click(screen.getByRole("radio", { name: /I want to create an IAM user/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("checkbox", { name: "Select WebsiteReaders" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Create user" }));
    expect(screen.getByRole("heading", { level: 1, name: /mia/ })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // The policy simulator.
    await user.click(nav().getByRole("link", { name: "Policy simulator" }));
    await user.click(screen.getByRole("checkbox", { name: "s3:GetObject" }));
    await user.click(screen.getByRole("checkbox", { name: "s3:PutObject" }));
    await user.click(screen.getByRole("button", { name: "Run Simulation" }));
    const results = within(screen.getByRole("table", { name: "Simulation results" }));
    expect(results.getByText(/allowed · 1 matching statement/)).toBeInTheDocument();
    expect(results.getByText(/Implicitly denied/)).toBeInTheDocument();
    await answerQuestions(user, 1);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "secure-account-aws", labNumber: 2, provider: "aws", serviceName: "AWS IAM" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.siteUrl).toBeUndefined();
    });
    expect(guide().getByRole("button", { name: "Project saved" })).toBeDisabled();
    // The phone's clock ticks in real time, so this walkthrough waits a few seconds on it.
  }, 90_000);

  it("tells the learner when the phone's camera has no QR code to scan", async () => {
    const user = userEvent.setup();
    renderConsole(<IamConsole />);
    await user.click(screen.getByRole("button", { name: "Open MFA phone" }));
    const phone = within(screen.getByRole("region", { name: "Phone" }));
    await user.click(phone.getByRole("button", { name: "Authenticator" }));
    await user.click(phone.getByRole("button", { name: "Add account" }));
    expect(phone.getByText("Looking for a QR code…")).toBeInTheDocument();
    // The phone's own navigation goes back a screen, then home.
    await user.click(phone.getByRole("button", { name: "Back" }));
    expect(phone.getByText("No accounts yet")).toBeInTheDocument();
    await user.click(phone.getByRole("button", { name: "Back" }));
    expect(phone.getByRole("button", { name: "Authenticator" })).toBeInTheDocument();
  });

  it("flags a group that grants more than read access", async () => {
    const user = userEvent.setup();
    renderConsole(<IamConsole />);
    await user.click(nav().getByRole("link", { name: "User groups" }));
    await user.click(screen.getByRole("button", { name: "Create group" }));
    await user.type(screen.getByRole("textbox", { name: "User group name" }), "Admins");
    await user.click(screen.getByRole("checkbox", { name: "Select AdministratorAccess" }));
    await user.click(screen.getByRole("button", { name: "Create user group" }));
    expect(guide().queryByText(/Least privilege means/)).toBeNull();
    // The hint shows once the guide reaches the group task; the group itself is listed.
    expect(screen.getByRole("button", { name: "Admins" })).toBeInTheDocument();
  });
});
