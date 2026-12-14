import type { Metadata } from "next";
import { AutoScalingConsole } from "@/components/console/asg-console";

export const metadata: Metadata = {
  title: "Lab 6 (AWS): Explain high availability",
  description:
    "A simulated EC2 console for practicing high availability: Auto Scaling groups across Availability Zones, an Application Load Balancer, scaling policies, a zone outage and CloudWatch alarms.",
};

export default function AwsHighAvailabilityLabPage() {
  return <AutoScalingConsole />;
}
