import type { Provider } from "@/lib/labs/types";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={340}
      title="AWS architecture: visitors reach a t3.micro EC2 instance in a public subnet of the default VPC in us-east-1. Its security group allows HTTP from anywhere and SSH only from the learner's IP. A CloudWatch alarm watches CPU and emails the team above 80 percent."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={170} y={4} size={40} label="Visitors" detail="Web browsers" />
      <Connector d="M170 82 V212" />
      <ConnectorLabel x={178} y={100} text="HTTP :80" />

      <GroupShape x={4} y={112} width={332} height={224} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape x={14} y={138} width={312} height={192} stroke="#00a4a6" dashed icon="/icons/aws/group-region.svg" iconStyle="corner" label="Region · us-east-1" labelColor="#007a7c" />
      <GroupShape x={24} y={164} width={200} height={160} stroke="#8c4fff" icon="/icons/aws/group-vpc.svg" iconStyle="corner" label="VPC" labelColor="#693cc5" />
      <GroupShape x={34} y={190} width={180} height={126} stroke="#7aa116" icon="/icons/aws/group-public-subnet.svg" iconStyle="corner" label="Public subnet" labelColor="#248814" />

      <NoteShape x={42} y={214} width={86} height={50} tone="info" lines={["Security group", "HTTP 80: any", "SSH 22: my IP"]} />
      <Connector d="M128 238 H148" dashed arrow={false} />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={170} y={214} size={40} label="EC2 instance" detail="t3.micro" />

      <Connector d="M214 234 H252" dashed />
      <ServiceShape href="/icons/aws/cloudwatch-alarm.svg" cx={275} y={214} size={40} label="CPU alarm" detail="> 80% · email" />
    </Canvas>
  );
}

function AzureDiagram() {
  return (
    <Canvas
      width={340}
      height={340}
      title="Azure architecture: visitors reach a Standard_B1ms virtual machine in a virtual network in a resource group. Its network security group allows HTTP from any source and SSH only from the learner's IP. An Azure Monitor alert rule watches CPU and emails the team above 80 percent."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={170} y={4} size={40} label="Visitors" detail="Web browsers" />
      <Connector d="M170 82 V208" />
      <ConnectorLabel x={178} y={100} text="HTTP :80 to the public IP" />

      <GroupShape x={4} y={112} width={332} height={224} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group" />
      <GroupShape x={14} y={140} width={214} height={188} stroke="#8a8886" dashed icon="/icons/azure/virtual-networks.svg" iconStyle="inset" label="Virtual network" />

      <NoteShape x={26} y={210} width={96} height={50} tone="info" lines={["NSG inbound rules", "HTTP 80: any", "SSH 22: my IP"]} />
      <Connector d="M122 234 H148" dashed arrow={false} />
      <ServiceShape href="/icons/azure/virtual-machine.svg" cx={170} y={210} size={40} label="Virtual machine" detail="Standard_B1ms" />

      <Connector d="M228 230 H258" dashed />
      <ServiceShape href="/icons/azure/alerts.svg" cx={280} y={210} size={40} label="CPU alert" detail="> 80% · email" />
    </Canvas>
  );
}

export const virtualServerDiagrams: Record<Provider, LabDiagram> = {
  aws: {
    label: "Architecture: visitors reach a right-sized EC2 web server whose security group limits SSH, with a CPU alarm",
    Diagram: AwsDiagram,
    legend: [
      { tone: "ok", text: "HTTP open to everyone, so the website loads" },
      { tone: "blocked", text: "SSH only from one IP address, not 0.0.0.0/0" },
      { tone: "setting", text: "Sized from a week of CPU metrics: t3.large down to t3.micro or t3.small" },
    ],
  },
  azure: {
    label: "Architecture: visitors reach a right-sized Azure VM whose network security group limits SSH, with a CPU alert",
    Diagram: AzureDiagram,
    legend: [
      { tone: "ok", text: "HTTP open to any source, so the website loads" },
      { tone: "blocked", text: "SSH only from one IP address, not Any" },
      { tone: "setting", text: "Sized from a week of CPU metrics: D4s v5 down to B1ms or B2s" },
    ],
  },
};
