import type { CompletedProject, PortfolioProfile } from "@/lib/labs/types";

/** Builds the project PDF. Loaded on demand because the PDF library is large. */
export async function renderProjectPdf(
  project: CompletedProject,
  profile: PortfolioProfile,
  images: Record<string, string>,
): Promise<Blob> {
  const [{ pdf }, { ProjectDocument }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("./project-document"),
  ]);
  // ProjectDocument uses no hooks, so it can be called directly to get the <Document> element.
  return pdf(ProjectDocument({ project, profile, images })).toBlob();
}

export function pdfFileName(project: CompletedProject, profile: PortfolioProfile): string {
  const slug = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const owner = slug(profile.displayName) || "my";
  return `${owner}-${project.labId}-${project.provider}.pdf`;
}
