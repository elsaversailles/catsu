import { LabArchitecture } from "@/components/lab-architecture";
import { SitePreview } from "@/components/site-preview";
import type { CompletedProject } from "@/lib/labs/types";

/** The website a static-site project serves, or the lab's architecture diagram for every other lab. */
export function ProjectVisual({ project, compact = false }: { project: CompletedProject; compact?: boolean }) {
  if (project.siteUrl) {
    return (
      <SitePreview
        title={project.siteTitle ?? ""}
        tagline={project.tagline ?? ""}
        siteUrl={project.siteUrl}
        provider={project.provider}
        compact={compact}
      />
    );
  }
  return (
    <div className={compact ? "" : "max-w-xl"}>
      <LabArchitecture labId={project.labId} provider={project.provider} />
    </div>
  );
}
