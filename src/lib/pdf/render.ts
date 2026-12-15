import type { CompletedProject, PortfolioProfile } from "@/lib/labs/types";

async function toDataUrl(url: string): Promise<string | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return undefined;
    }
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

/** Builds the project PDF. Loaded on demand because the PDF library is large. */
export async function renderProjectPdf(
  project: CompletedProject,
  profile: PortfolioProfile,
  images: Record<string, string>,
): Promise<Blob> {
  // In the browser, fonts and the logo load from the site. In Node (tests), from public/.
  const base = typeof window === "undefined" ? `${process.cwd()}/public` : window.location.origin;
  const [{ pdf }, { ProjectDocument, registerPdfFonts }, logo] = await Promise.all([
    import("@react-pdf/renderer"),
    import("./project-document"),
    typeof window === "undefined" ? undefined : toDataUrl("/tutorials-dojo-mark.png"),
  ]);
  registerPdfFonts(base);
  // ProjectDocument uses no hooks, so it can be called directly to get the <Document> element.
  return pdf(ProjectDocument({ project, profile, images, logo })).toBlob();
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
