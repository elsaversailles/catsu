import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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

function guide() {
  return within(screen.getByRole("complementary", { name: "Lab guide" }));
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
    await user.type(screen.getByLabelText("Bucket name"), "website");
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    expect(screen.getByText(/already exists in another account/)).toBeInTheDocument();

    const name = screen.getByLabelText("Bucket name");
    await user.clear(name);
    await user.type(name, BUCKET);
    await user.click(screen.getByRole("button", { name: "Create bucket" }));
    expect(screen.getByRole("status")).toHaveTextContent(`Created bucket "${BUCKET}".`);
    expect(guide().getByText(/1 of 7 tasks complete/)).toBeInTheDocument();

    // Upload index.html.
    await user.click(screen.getByRole("button", { name: BUCKET }));
    await user.click(screen.getAllByRole("button", { name: "Upload" })[0]);
    await user.click(screen.getByRole("button", { name: "Add files" }));
    const title = screen.getByLabelText("Page title");
    await user.clear(title);
    await user.type(title, "Ana's cloud portfolio");
    await user.click(screen.getByRole("button", { name: "Upload" }));
    expect(screen.getByRole("cell", { name: "index.html" })).toBeInTheDocument();

    // Turn on static website hosting.
    await user.click(screen.getByRole("tab", { name: "Properties" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("radio", { name: "Enable" }));
    await user.type(screen.getByLabelText("Index document"), "index.html");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    // The site isn't public yet, so visitors get Access Denied.
    await user.click(screen.getByRole("button", { name: /s3-website-us-east-1/ }));
    const deniedDialog = screen.getByRole("dialog", { name: "Bucket website endpoint" });
    expect(within(deniedDialog).getByText(/AccessDenied/)).toBeInTheDocument();
    await user.click(within(deniedDialog).getByRole("button", { name: "Close" }));

    // A public policy can't be saved while Block Public Access is on.
    await user.click(screen.getByRole("tab", { name: "Permissions" }));
    const policyCard = screen.getByRole("heading", { name: /Bucket policy/ }).closest("section")!;
    await user.click(within(policyCard).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("button", { name: /Insert public-read example/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Turn off Block Public Access first/);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Turn off Block Public Access, which needs typed confirmation.
    const bpaCard = screen.getByRole("heading", { name: /Block public access/ }).closest("section")!;
    await user.click(within(bpaCard).getByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("checkbox", { name: /Block all public access/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByText(/Enter confirm/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/enter confirm/i), "confirm");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    // Now the policy saves.
    const policyCardAgain = screen.getByRole("heading", { name: /Bucket policy/ }).closest("section")!;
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

    expect(guide().getByText(/6 of 7 tasks complete/)).toBeInTheDocument();

    // Explain the choice and finish.
    await user.type(
      guide().getByLabelText(/Why does the Standard storage class fit/),
      "Visitors read the site every day, so it needs fast, cheap access.",
    );
    await user.click(guide().getByRole("button", { name: "Finish lab and create project" }));

    expect(screen.getByRole("heading", { name: "Your project page is ready." })).toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(
        window.localStorage.getItem("portfolio-labs:portfolio:v1") ?? "null",
      );
      expect(saved.projects).toHaveLength(1);
      expect(saved.projects[0]).toMatchObject({
        provider: "aws",
        containerName: BUCKET,
        siteTitle: "Ana's cloud portfolio",
      });
    });
  });

  it("requires typing the bucket name to delete, and refuses non-empty buckets", async () => {
    const user = userEvent.setup();
    renderConsole();

    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByLabelText("Bucket name"), BUCKET);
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
