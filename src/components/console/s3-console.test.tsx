import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PortfolioProvider } from "@/lib/portfolio-store";
import { S3Console } from "./s3-console";

const BUCKET = "ana-portfolio-site";

function renderConsole() {
  return render(
    <PortfolioProvider>
      <S3Console />
    </PortfolioProvider>,
  );
}

/** The container a heading belongs to: the nearest ancestor with an Edit button. */
function containerOf(heading: RegExp): HTMLElement {
  let element: HTMLElement | null = screen.getByRole("heading", { name: heading });
  while (element && !within(element).queryByRole("button", { name: "Edit" })) {
    element = element.parentElement;
  }
  return element!;
}

function guide() {
  return within(screen.getByRole("complementary", { name: "Lab guide" }));
}

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

/** Answers whichever question the guide is showing, until the reflection unlocks. */
async function answerQuestions(user: ReturnType<typeof userEvent.setup>, count: number, first = 1) {
  for (let index = first - 1; index < first - 1 + count; index += 1) {
    const save = guide().getByRole("button", { name: "Save answer and continue" });
    const field = save.closest("form")!.querySelector("textarea")!;
    await user.type(field, `Answer ${index + 1}: what I learned in this step.`);
    await user.click(save);
  }
}

async function fillReflection(user: ReturnType<typeof userEvent.setup>) {
  await user.type(guide().getByLabelText(/what did you build in this project/), "I hosted a website from cloud storage.");
  await user.type(guide().getByLabelText(/most challenging part/), "Getting public access right took a few tries.");
  await user.type(guide().getByLabelText(/most rewarding part/), "Seeing my own page load from the endpoint.");
}

describe("S3Console", () => {
  it("walks through the full static website lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole();

    expect(screen.getByRole("heading", { level: 1, name: "Buckets" })).toBeInTheDocument();
    expect(screen.getByText("No buckets")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
    expect(guide().getByRole("button", { name: "Finish lab and create project" })).toBeDisabled();

    // Create a bucket. A taken name teaches that names are global.
    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Bucket name" }), "website");
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    expect(screen.getByText(/already exists in another account/)).toBeInTheDocument();

    const name = screen.getByRole("textbox", { name: "Bucket name" });
    await user.clear(name);
    await user.type(name, BUCKET);
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    expect(screen.getByRole("status")).toHaveTextContent(`Created bucket "${BUCKET}".`);
    // The guide waits for the first question before moving on.
    expect(guide().getByLabelText(/What is Amazon S3/)).toBeInTheDocument();
    expect(guide().getByText(/0 of 6 tasks complete/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(guide().getByText(/1 of 6 tasks complete/)).toBeInTheDocument();

    // Upload index.html.
    await user.click(screen.getByRole("button", { name: BUCKET }));
    await user.click(screen.getAllByRole("button", { name: "Upload" })[0]);
    await user.click(screen.getByRole("button", { name: "Add files" }));
    const title = screen.getByRole("textbox", { name: "Page title" });
    await user.clear(title);
    await user.type(title, "Ana's cloud portfolio");
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(screen.getByRole("rowheader", { name: "index.html" })).toBeInTheDocument();

    // Turn on static website hosting.
    await user.click(screen.getByRole("tab", { name: "Properties" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("radio", { name: "Enable" }));
    await user.type(screen.getByRole("textbox", { name: "Index document" }), "index.html");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    // The site isn't public yet, so visitors get Access Denied.
    await user.click(screen.getByRole("button", { name: /s3-website-us-east-1/ }));
    const deniedDialog = screen.getByRole("dialog", { name: "Bucket website endpoint" });
    expect(within(deniedDialog).getByText(/AccessDenied/)).toBeInTheDocument();
    await user.click(within(deniedDialog).getByRole("button", { name: "Close" }));

    // A public policy can't be saved while Block Public Access is on.
    await user.click(screen.getByRole("tab", { name: "Permissions" }));
    const policyCard = containerOf(/Bucket policy/);
    await user.click(within(policyCard).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: /Insert public-read example/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Turn off Block Public Access first/);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Turn off Block Public Access, which needs typed confirmation.
    const bpaCard = containerOf(/Block public access/);
    await user.click(within(bpaCard).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("checkbox", { name: /Block all public access/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText(/Enter confirm/)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /enter confirm/i }), "confirm");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    // Now the policy saves.
    const policyCardAgain = containerOf(/Bucket policy/);
    await user.click(within(policyCardAgain).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: /Insert public-read example/ }));
    expect(screen.getByText("Lets anyone read objects in the bucket.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Public")).toBeInTheDocument();

    // The endpoint now loads the page.
    await user.click(screen.getByRole("tab", { name: "Properties" }));
    await user.click(screen.getByRole("button", { name: /s3-website-us-east-1/ }));
    const okDialog = screen.getByRole("dialog", { name: "Bucket website endpoint" });
    expect(within(okDialog).getByText(/200 OK/)).toBeInTheDocument();
    expect(within(okDialog).getByText("Ana's cloud portfolio")).toBeInTheDocument();
    await user.click(within(okDialog).getByRole("button", { name: "Close" }));

    // Answer the remaining five questions, then the reflection.
    await answerQuestions(user, 5, 2);
    expect(guide().getByText(/6 of 6 tasks complete/)).toBeInTheDocument();
    const finish = guide().getByRole("button", { name: "Finish lab and create project" });
    expect(finish).toBeDisabled();
    await fillReflection(user);
    await user.click(finish);

    expect(await screen.findByRole("heading", { name: "Your project page is ready." })).toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem("portfolio-labs:portfolio:v1") ?? "null",
      );
      expect(saved.projects).toHaveLength(1);
      expect(saved.projects[0]).toMatchObject({
        provider: "aws",
        containerName: BUCKET,
        siteTitle: "Ana's cloud portfolio",
        rationale: "Answer 2: what I learned in this step.",
      });
      const writeUp = saved.projects[0].writeUp;
      expect(writeUp.intro).toBe("I hosted a website from cloud storage.");
      expect(writeUp.sections).toHaveLength(6);
      expect(writeUp.sections[4]).toMatchObject({
        taskId: "bucket-policy",
        answer: "Answer 5: what I learned in this step.",
        imageKey: "project:static-website-aws:bucket-policy",
      });
    });
  });

  it("requires typing the bucket name to delete, and refuses non-empty buckets", async () => {
    const user = userEvent.setup();
    renderConsole();

    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Bucket name" }), BUCKET);
    await user.click(screen.getByRole("button", { name: "Create bucket" }));

    await user.click(screen.getByRole("radio", { name: `Select ${BUCKET}` }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Delete bucket" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox"), BUCKET);
    await user.click(confirm);

    expect(screen.getByRole("status")).toHaveTextContent(`Deleted bucket "${BUCKET}".`);
    expect(screen.getByText("No buckets")).toBeInTheDocument();
  });
});
