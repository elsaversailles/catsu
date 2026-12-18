import { Canvas, Connector, ConnectorLabel, GroupShape, INK, MUTED, ServiceShape, type LabDiagram } from "./kit";

/** An Availability Zone: Lucidchart draws it as a dashed box without an icon. */
function ZoneBox({ x, y, width, height, label }: { x: number; y: number; width: number; height: number; label: string }) {
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill="none" stroke="#00a4a6" strokeWidth={1.25} strokeDasharray="5 3" />
      <text x={x + 8} y={y + 14} fontSize={10.5} fontWeight={600} fill="#007a7c">
        {label}
      </text>
    </g>
  );
}

/** One subnet box per tier and zone. */
function Subnet({ x, y, tier }: { x: number; y: number; tier: "public" | "app" | "data" }) {
  const isPublic = tier === "public";
  return (
    <GroupShape
      x={x}
      y={y}
      width={128}
      height={84}
      stroke={isPublic ? "#7aa116" : "#00a4a6"}
      icon={isPublic ? "/icons/aws/group-public-subnet.svg" : "/icons/aws/group-private-subnet.svg"}
      iconStyle="corner"
      label={isPublic ? "Public subnet" : tier === "app" ? "App subnet" : "Data subnet"}
      labelColor={isPublic ? "#3f6212" : "#007a7c"}
    />
  );
}

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={458}
      title="AWS architecture: visitors on the internet reach an internet-facing Application Load Balancer in two public subnets of booking-vpc in us-east-1. The load balancer forwards to EC2 app instances in private app subnets in us-east-1a and us-east-1b. The app instances connect to a Multi-AZ RDS for MySQL database: the primary in a private data subnet in us-east-1a and a standby in us-east-1b. A NAT gateway in a public subnet gives the private subnets outbound internet access. Security groups chain alb-sg, app-sg and db-sg."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={170} y={2} size={30} label="Visitors" detail="Internet" />
      <GroupShape x={4} y={76} width={332} height={378} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape x={10} y={100} width={320} height={348} stroke="#00a4a6" dashed icon="/icons/aws/group-region.svg" iconStyle="corner" label="Region · us-east-1" labelColor="#007a7c" />
      <GroupShape x={18} y={124} width={304} height={318} stroke="#8c4fff" icon="/icons/aws/group-vpc.svg" iconStyle="corner" label="VPC · 10.0.0.0/16" labelColor="#6b21a8" />
      <ZoneBox x={26} y={146} width={142} height={290} label="us-east-1a" />
      <ZoneBox x={172} y={146} width={142} height={290} label="us-east-1b" />
      <Subnet x={33} y={162} tier="public" />
      <Subnet x={179} y={162} tier="public" />
      <Subnet x={33} y={252} tier="app" />
      <Subnet x={179} y={252} tier="app" />
      <Subnet x={33} y={342} tier="data" />
      <Subnet x={179} y={342} tier="data" />

      <Connector d="M170 66 V180" />
      {/* The load balancer spans both public subnets; its label sits to the right so the connectors stay clear. */}
      <image href="/icons/aws/application-load-balancer.svg" x={157} y={182} width={26} height={26} />
      <text x={189} y={193} fontSize={11.5} fontWeight={600} fill={INK}>
        Load balancer
      </text>
      <text x={189} y={206} fontSize={10} fill={MUTED}>
        alb-sg · HTTP 80
      </text>
      <ServiceShape href="/icons/aws/nat-gateway.svg" cx={72} y={182} size={26} label="NAT gateway" detail="Outbound only" />

      <Connector d="M157 195 H140 V270" />
      <Connector d="M176 208 V232 H286 V270" />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={140} y={272} size={26} label="app-1" detail="app-sg" />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={286} y={272} size={26} label="app-2" detail="app-sg" />

      <Connector d="M140 333 V360" />
      <Connector d="M286 333 V339 H148 V360" />
      <ServiceShape href="/icons/aws/rds-instance.svg" cx={140} y={362} size={26} label="Primary" detail="db-sg" />
      <ServiceShape href="/icons/aws/rds-instance.svg" cx={286} y={362} size={26} label="Standby" detail="Multi-AZ" />
      <Connector d="M155 375 H271" dashed arrow={false} />
      <ConnectorLabel x={196} y={388} text="sync" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: a load balancer in public subnets, app servers in private subnets and a Multi-AZ database in private data subnets",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "Visitors reach only the load balancer, which forwards to the app servers on port 8080" },
    { tone: "setting", text: "Each security group trusts only the group in front of it: alb-sg, then app-sg, then db-sg" },
    { tone: "blocked", text: "The internet can't reach the app servers or the database: private subnets, no public IP" },
  ],
};
