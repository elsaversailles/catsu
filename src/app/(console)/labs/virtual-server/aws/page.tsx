import type { Metadata } from "next";
import { Ec2Console } from "@/components/console/ec2-console";

export const metadata: Metadata = {
  title: "Lab 5 (AWS): Launch and right-size a virtual server",
  description:
    "A simulated AWS console for practicing Amazon EC2 and CloudWatch: launch an instance, tighten its security group, read CPU metrics, change the instance type and add a CPU alarm.",
};

export default function AwsVirtualServerLabPage() {
  return <Ec2Console />;
}
