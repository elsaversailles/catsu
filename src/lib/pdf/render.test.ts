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

/** Reads each PDF object's dictionary and, when it has one, its inflated stream. */
function pdfObjects(bytes: Buffer): Map<number, { dict: string; stream?: string }> {
  const raw = bytes.toString("latin1");
  const objects = new Map<number, { dict: string; stream?: string }>();
  for (const match of raw.matchAll(/(\d+) 0 obj\b/g)) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endobj", start);
    const body = raw.slice(start, end);
    const streamAt = body.search(/stream\r?\n/);
    if (streamAt === -1) {
      objects.set(Number(match[1]), { dict: body });
      continue;
    }
    const dataStart = start + streamAt + (body[streamAt + 6] === "\r" ? 8 : 7);
    const dataEnd = raw.indexOf("endstream", dataStart);
    let stream: string | undefined;
    try {
      stream = inflateSync(bytes.subarray(dataStart, dataEnd)).toString("latin1");
    } catch {
      stream = undefined; // Not a deflate stream, such as image data.
    }
    objects.set(Number(match[1]), { dict: body.slice(0, streamAt), stream });
  }
  return objects;
}

/** Parses a ToUnicode CMap into glyph code → text. */
function parseCMap(cmap: string): Map<string, string> {
  const map = new Map<string, string>();
  const utf16 = (hex: string | undefined) => (hex ? Buffer.from(hex, "hex").swap16().toString("utf16le") : "");
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, src, dst] of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(src.toLowerCase(), utf16(dst));
    }
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, lo, hi, rest] of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F\s]+>)/g)) {
      const from = parseInt(lo, 16);
      const to = parseInt(hi, 16);
      // Ligatures map to several characters, like <0066 006c> for "fl".
      const targets = [...rest.matchAll(/<([0-9a-fA-F\s]+)>/g)].map((target) => target[1].replace(/\s/g, ""));
      for (let code = from; code <= to; code++) {
        const key = code.toString(16).padStart(lo.length, "0");
        if (rest.startsWith("[")) {
          map.set(key, utf16(targets[code - from]));
        } else {
          const base = parseInt(targets[0], 16) + (code - from);
          map.set(key, String.fromCodePoint(base));
        }
      }
    }
  }
  return map;
}

/**
 * Gives back the document's visible text in order. The PDF embeds the
 * site's fonts, so glyph runs are decoded through each font's ToUnicode map.
 */
function pdfText(bytes: Buffer): string {
  const objects = pdfObjects(bytes);
  const fonts = new Map<string, Map<string, string>>();
  for (const { dict } of objects.values()) {
    for (const [, resources] of dict.matchAll(/\/Font\s*<<([\s\S]*?)>>/g)) {
      for (const [, name, ref] of resources.matchAll(/\/(\w+)\s+(\d+) 0 R/g)) {
        const toUnicode = objects.get(Number(ref))?.dict.match(/\/ToUnicode (\d+) 0 R/);
        const cmap = toUnicode && objects.get(Number(toUnicode[1]))?.stream;
        if (cmap) {
          fonts.set(name, parseCMap(cmap));
        }
      }
    }
  }

  const parts: string[] = [];
  for (const { dict, stream } of objects.values()) {
    if (!stream || /\/Type\s*\/(XObject|Font)|CMap/.test(dict) || stream.includes("begincmap")) {
      continue;
    }
    let font: Map<string, string> | undefined;
    for (const token of stream.matchAll(/\/(\w+)\s+[\d.]+\s+Tf|<([0-9a-fA-F]+)>/g)) {
      if (token[1]) {
        font = fonts.get(token[1]);
      } else if (font) {
        const hex = token[2].toLowerCase();
        const width = [...font.keys()][0]?.length ?? 4;
        for (let at = 0; at < hex.length; at += width) {
          parts.push(font.get(hex.slice(at, at + width)) ?? "");
        }
      }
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
    expect(text).toContain("Project at a glance");
    expect(text).toContain("Project overview");
    expect(text).toContain("SERVICES USED");
    expect(text).toContain("SKILLS PRACTISED");
    expect(text).toContain("WHAT I LEARNED");
    expect(text).toContain("Screenshot captured after completing this step");
    expect(text).toContain("Project reflection");
    expect(text).toContain("27 min");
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
