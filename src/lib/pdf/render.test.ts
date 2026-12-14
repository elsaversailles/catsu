// @vitest-environment node
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { CompletedProject } from "@/lib/labs/types";
import { buildWriteUp, taskQuestions } from "@/lib/labs/write-up";
import { pdfFileName, renderProjectPdf } from "./render";

const png = `data:image/png;base64,${readFileSync("public/tutorials-dojo-mark.png").toString("base64")}`;
const taskIds = Object.keys(taskQuestions("static-website", "aws"));

const project: CompletedProject = {
  id: "static-website-aws",
  labId: "static-website",
  labNumber: 1,
  labTitle: "Host a static website",
  provider: "aws",
  providerName: "AWS",
  serviceName: "Amazon S3",
  projectTitle: "Hosting my first website on Amazon S3",
  completedAt: "2026-12-13T12:00:00.000Z",
  containerName: "ana-portfolio-site",
  siteTitle: "Ana's site",
  tagline: "Learning cloud.",
  siteUrl: "http://ana-portfolio-site.s3-website-us-east-1.amazonaws.com",
  tier: "S3 Standard",
  rationale: "Visitors read it daily.",
  resources: [{ label: "S3 bucket", value: "ana-portfolio-site" }],
  examTopics: ["CLF-C02 3.6: object storage and storage classes"],
  writeUp: buildWriteUp({
    labId: "static-website",
    provider: "aws",
    projectId: "static-website-aws",
    taskIds,
    answers: Object.fromEntries(taskIds.map((id) => [id, `My answer about ${id}, written by the learner.`])),
    reflection: {
      intro: "I hosted a one-page website from object storage.",
      hardest: "The bucket policy resource needed /* at the end.",
      rewarding: "Seeing my page load from the endpoint.",
    },
    minutes: 27,
    capturedTaskIds: taskIds,
  }),
};

/**
 * Decompresses the content streams and decodes the hex glyph runs that
 * react-pdf writes, giving back the document's visible text in order.
 */
function pdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const parts: string[] = [];
  const pattern = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    let content: string;
    try {
      content = inflateSync(bytes.subarray(start, end)).toString("latin1");
    } catch {
      continue; // Not a deflate stream, such as image data.
    }
    for (const run of content.matchAll(/<([0-9a-f]+)>/g)) {
      parts.push(Buffer.from(run[1], "hex").toString("latin1"));
    }
  }
  return parts.join("");
}

describe("renderProjectPdf", () => {
  it("creates a PDF with the answers, reflection and screenshots", async () => {
    const images = Object.fromEntries(project.writeUp!.sections.map((section) => [section.imageKey!, png]));
    const blob = await renderProjectPdf(project, { displayName: "Ana Cruz", headline: "Cloud learner" }, images);
    const bytes = Buffer.from(await blob.arrayBuffer());

    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const raw = bytes.toString("latin1");
    expect((raw.match(/\/Subtype \/Image/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect((raw.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(2);

    const text = pdfText(bytes);
    expect(text).toContain("Hosting my first website on Amazon S3");
    expect(text).toContain("Ana Cruz");
    expect(text).toContain("Completed in a simulated environment");
    expect(text).toContain("This project took me about 27 minutes.");
    expect(text).toContain("The bucket policy resource needed /* at the end.");
    for (const section of project.writeUp!.sections) {
      expect(text).toContain(section.heading);
    }
    expect(text).toContain("My answer about bucket-policy, written by the learner.");
    // Exam topics stay out of the PDF.
    expect(text).not.toContain("CLF-C02");
  }, 30_000);

  it("names the file after the learner and lab", () => {
    expect(pdfFileName(project, { displayName: "Ana Cruz!", headline: "" })).toBe(
      "ana-cruz-static-website-aws.pdf",
    );
    expect(pdfFileName(project, { displayName: "", headline: "" })).toBe("my-static-website-aws.pdf");
  });
});
