import type { Provider } from "@/lib/labs/types";
import { Canvas, Connector, GroupShape, ServiceShape, type LabDiagram } from "./kit";

/** A zone box. Lucidchart draws Availability Zones as dashed boxes without an icon. */
function ZoneBox({
  x,
  y,
  width,
  height,
  label,
  align,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  align: "start" | "end";
}) {
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill="none" stroke="#00a4a6" strokeWidth={1.25} strokeDasharray="5 3" />
      <text
        x={align === "start" ? x + 8 : x + width - 8}
        y={y + 15}
        textAnchor={align}
        fontSize={10.5}
        fontWeight={600}
        fill="#007a7c"
      >
        {label}
      </text>
    </g>
  );
}

function DownBadge({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={44} height={15} rx={7.5} fill="#fff3f4" stroke="#d9a0a8" />
      <text x={x + 22} y={y + 11} textAnchor="middle" fontSize={9} fontWeight={600} fill="#b52b3a">
        Outage
      </text>
    </g>
  );
}

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={340}
      title="AWS architecture: visitors reach an Application Load Balancer in us-east-1. It sends traffic to EC2 instances in an Auto Scaling group that spans two Availability Zones, us-east-1a and us-east-1b, and checks their health. A CloudWatch alarm watches the unhealthy host count. When one zone fails, the other zone keeps serving."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={170} y={4} size={36} label="Visitors" detail="Web browsers" />
      <Connector d="M170 76 V126" />

      <GroupShape x={4} y={86} width={332} height={250} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape x={12} y={110} width={316} height={220} stroke="#00a4a6" dashed icon="/icons/aws/group-region.svg" iconStyle="corner" label="Region · us-east-1" labelColor="#007a7c" />

      <ServiceShape href="/icons/aws/application-load-balancer.svg" cx={170} y={128} size={36} label="Load balancer" detail="Health checks" />
      <Connector d="M190 134 H226" dashed />
      <ServiceShape href="/icons/aws/cloudwatch-alarm.svg" cx={254} y={118} size={28} label="Alarm" detail="Unhealthy > 0" />

      <GroupShape x={20} y={204} width={300} height={120} stroke="#ed7100" dashed icon="/icons/aws/group-auto-scaling.svg" iconStyle="corner" label="Auto Scaling group" labelColor="#b45309" />
      <ZoneBox x={30} y={230} width={135} height={86} label="us-east-1a" align="end" />
      <ZoneBox x={175} y={230} width={135} height={86} label="us-east-1b" align="start" />

      <Connector d="M152 150 H48 V262 H79" />
      <Connector d="M188 150 H304 V262 H262" />

      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={97} y={246} size={32} label="EC2 instance" detail="Healthy" />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={244} y={246} size={32} label="EC2 instance" detail="Healthy" />
      <DownBadge x={254} y={235} />
    </Canvas>
  );
}

function AzureDiagram() {
  return (
    <Canvas
      width={340}
      height={340}
      title="Azure architecture: visitors reach an Azure Load Balancer in East US. It sends traffic to virtual machines in a scale set that spans availability zones 1 and 2, and checks them with a health probe. An Azure Monitor alert watches the health probe status. When one zone fails, the other zone keeps serving."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={170} y={4} size={36} label="Visitors" detail="Web browsers" />
      <Connector d="M170 76 V126" />

      <GroupShape x={4} y={86} width={332} height={250} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group · East US" />
      <GroupShape x={12} y={110} width={316} height={220} stroke="#8a8886" dashed icon="/icons/azure/virtual-networks.svg" iconStyle="inset" label="Virtual network" />

      <ServiceShape href="/icons/azure/load-balancers.svg" cx={170} y={128} size={36} label="Load balancer" detail="Health probe" />
      <Connector d="M190 134 H226" dashed />
      <ServiceShape href="/icons/azure/alerts.svg" cx={254} y={118} size={28} label="Alert" detail="Probe < 100%" />

      <GroupShape x={20} y={204} width={300} height={120} stroke="#8a8886" dashed icon="/icons/azure/vm-scale-sets.svg" iconStyle="inset" label="Scale set" />
      <ZoneBox x={30} y={230} width={135} height={86} label="Zone 1" align="end" />
      <ZoneBox x={175} y={230} width={135} height={86} label="Zone 2" align="start" />

      <Connector d="M152 150 H48 V262 H79" />
      <Connector d="M188 150 H304 V262 H262" />

      <ServiceShape href="/icons/azure/virtual-machine.svg" cx={97} y={246} size={32} label="VM instance" detail="Healthy" />
      <ServiceShape href="/icons/azure/virtual-machine.svg" cx={244} y={246} size={32} label="VM instance" detail="Healthy" />
      <DownBadge x={254} y={235} />
    </Canvas>
  );
}

export const highAvailabilityDiagrams: Record<Provider, LabDiagram> = {
  aws: {
    label: "Architecture: a load balancer spreads traffic across EC2 instances in two Availability Zones",
    Diagram: AwsDiagram,
    legend: [
      { tone: "ok", text: "If one Availability Zone fails, the load balancer sends traffic to the other" },
      { tone: "setting", text: "Auto Scaling replaces lost instances and scales on average CPU" },
      { tone: "blocked", text: "Unhealthy instances get no traffic, and the alarm emails the team" },
    ],
  },
  azure: {
    label: "Architecture: a load balancer spreads traffic across scale set VMs in two availability zones",
    Diagram: AzureDiagram,
    legend: [
      { tone: "ok", text: "If one zone fails, the load balancer sends traffic to the other" },
      { tone: "setting", text: "Autoscale adds and removes instances on CPU, with a minimum of 2" },
      { tone: "blocked", text: "Instances that fail the probe get no traffic, and the alert emails the team" },
    ],
  },
};
