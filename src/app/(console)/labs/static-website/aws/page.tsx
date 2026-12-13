import type { Metadata } from "next";
import { S3Console } from "@/components/console/s3-console";

export const metadata: Metadata = {
  title: "Lab 1 (AWS): Host a static website",
  description:
    "A simulated object storage console for practicing Amazon S3 static website hosting. No AWS account needed.",
};

export default function AwsStaticWebsiteLabPage() {
  return <S3Console />;
}
