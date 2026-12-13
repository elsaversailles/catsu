import type { Metadata } from "next";
import { BlobConsole } from "@/components/console/blob-console";

export const metadata: Metadata = {
  title: "Lab 1 (Azure): Host a static website",
  description:
    "A simulated cloud portal for practicing Azure Blob Storage static website hosting. No Azure account needed.",
};

export default function AzureStaticWebsiteLabPage() {
  return <BlobConsole />;
}
