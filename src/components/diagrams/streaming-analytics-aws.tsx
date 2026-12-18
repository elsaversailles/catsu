import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={380}
      height={350 + 22}
      title="AWS architecture in us-east-1: web and mobile clients send clickstream events to an Amazon Kinesis data stream with 2 shards. Amazon Data Firehose buffers the records, calls the enrich-clicks Lambda transform and lands them in S3 under raw/clicks/, with malformed records under errors/. Amazon Managed Service for Apache Flink reads the same stream and writes one-minute tumbling-window aggregates to S3 curated/clicks_per_minute/. An AWS Glue crawler catalogs the curated table and Amazon Athena queries it with SQL."
    >
      <GroupShape x={4} y={4} width={372} height={364} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={12}
        y={28}
        width={356}
        height={336}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />

      <ServiceShape href="/icons/aws/client.svg" cx={55} y={56} size={40} label="Producers" detail="Web + mobile" />
      <Connector d="M77 76 H118" />
      <ConnectorLabel x={86} y={70} text="events" />
      <ServiceShape href="/icons/aws/kinesis.svg" cx={140} y={56} size={40} label="clickstream" detail="2 shards" />
      <Connector d="M162 76 H213" />
      <ConnectorLabel x={170} y={70} text="records" />
      <ServiceShape href="/icons/aws/firehose.svg" cx={235} y={56} size={40} label="Firehose" detail="60s buffer" />
      <Connector d="M257 76 H303" />
      <ConnectorLabel x={262} y={70} text="GZIP" />
      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={325} y={56} size={40} label="S3 raw" detail="raw/clicks/" />

      <Connector d="M235 132 V156" />
      <ConnectorLabel x={240} y={148} text="transform" />
      <ServiceShape href="/icons/aws/lambda.svg" cx={235} y={160} size={40} label="enrich-clicks" detail="Adds eventHour" />

      <Connector d="M140 132 V156" />
      <ConnectorLabel x={145} y={148} text="consume" />
      <ServiceShape href="/icons/aws/managed-flink.svg" cx={140} y={160} size={40} label="click-agg" detail="1-min TUMBLE" />

      <Connector d="M325 132 V158" dashed />
      <NoteShape x={285} y={160} width={80} height={52} tone="warning" lines={["Malformed", "1 record", "errors/"]} />

      <NoteShape x={20} y={160} width={82} height={52} tone="info" lines={["Partition key", "customerId", "no hot shard"]} />

      <Connector d="M140 236 V258" />
      <ConnectorLabel x={145} y={251} text="windows" />
      <ServiceShape href="/icons/aws/amazon-s3.svg" cx={140} y={262} size={40} label="S3 curated" detail="clicks_per_minute" />
      <Connector d="M213 282 H162" />
      <ConnectorLabel x={173} y={274} text="crawls" />
      <ServiceShape href="/icons/aws/glue.svg" cx={235} y={262} size={40} label="Glue crawler" detail="shop_analytics" />
      <Connector d="M257 282 H303" />
      <ConnectorLabel x={262} y={274} text="catalog" />
      <ServiceShape href="/icons/aws/athena.svg" cx={325} y={262} size={40} label="Athena" detail="SQL checks" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label:
    "Architecture: clickstream events flow through Kinesis to Firehose and Flink, land in S3 raw and curated, and are cataloged by Glue for Athena queries",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "customerId spreads 1,200 events evenly across the 2 shards" },
    { tone: "blocked", text: "A fixed key of all sends every event to one hot shard" },
    { tone: "setting", text: "1-minute TUMBLE windows with a 30-second watermark land in curated/" },
  ],
};