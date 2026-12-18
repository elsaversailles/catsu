import { Canvas, Connector, ConnectorLabel, GroupShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={440}
      title="AWS architecture: shoppers resolve api.shop.example through Amazon Route 53. Health-checked latency records send them to an Application Load Balancer and an EC2 order app in us-east-1 or us-west-2. Each Region has an Orders global table replica and an S3 assets bucket. The global table keeps orders in sync and Cross-Region Replication copies assets, so a simulated us-east-1 outage leaves every shopper on us-west-2 with no lost orders."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={170} y={2} size={30} label="Shoppers" detail="api.shop.example" />
      <Connector d="M170 66 V112" />
      <ConnectorLabel x={178} y={88} text="DNS query" />
      <GroupShape
        x={4}
        y={92}
        width={332}
        height={340}
        stroke="#242f3e"
        icon="/icons/aws/group-aws-cloud.svg"
        iconStyle="corner"
        label="AWS Cloud"
      />
      <ServiceShape href="/icons/aws/route-53.svg" cx={170} y={112} size={28} label="Route 53" detail="Latency + health checks" />
      <Connector d="M156 126 H26 V233 H89" />
      <Connector d="M184 126 H314 V233 H251" />
      <GroupShape
        x={12}
        y={188}
        width={154}
        height={236}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />
      <GroupShape
        x={174}
        y={188}
        width={154}
        height={236}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-west-2"
        labelColor="#007a7c"
      />
      <ServiceShape href="/icons/aws/application-load-balancer.svg" cx={89} y={220} size={26} label="ALB" detail="alb-east" />
      <ServiceShape href="/icons/aws/application-load-balancer.svg" cx={251} y={220} size={26} label="ALB" detail="alb-west" />
      <Connector d="M89 280 V292" />
      <Connector d="M251 280 V292" />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={89} y={292} size={26} label="Order app" detail="EC2" />
      <ServiceShape href="/icons/aws/ec2-instance.svg" cx={251} y={292} size={26} label="Order app" detail="EC2" />
      <Connector d="M89 352 V360 H48 V366" />
      <Connector d="M89 360 H122 V366" />
      <Connector d="M251 352 V360 H218 V366" />
      <Connector d="M251 360 H292 V366" />
      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={48} y={366} size={24} label="assets" detail="Versioned" />
      <ServiceShape href="/icons/aws/dynamodb-table.svg" cx={122} y={366} size={24} label="Orders" detail="Global table" />
      <ServiceShape href="/icons/aws/dynamodb-table.svg" cx={218} y={366} size={24} label="Orders" detail="Global table" />
      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={292} y={366} size={24} label="replica" detail="Versioned" />
      <Connector d="M134 386 H206" dashed arrow={false} />
      <ConnectorLabel x={151} y={382} text="sync" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label:
    "Architecture: health-checked Route 53 latency records send shoppers to an ALB and EC2 order app in one of two Regions, with a global Orders table and replicated S3 assets",
  Diagram: AwsDiagram,
  legend: [
    {
      tone: "ok",
      text: "Latency records answer with the closest healthy Region: us-east-1 for North America and Europe, us-west-2 for Asia Pacific",
    },
    {
      tone: "blocked",
      text: "The simulated game day fails the us-east-1 ALB; health checks turn Unhealthy and every query moves to us-west-2 with 0 lost orders",
    },
    {
      tone: "setting",
      text: "DynamoDB global tables and S3 Cross-Region Replication keep both Regions in sync, and TTL 60 makes failover prompt",
    },
  ],
};