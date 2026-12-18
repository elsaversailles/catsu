import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      width={340}
      height={280}
      title="AWS architecture in us-east-1: finance uploads invoices to the uploads bucket in Amazon S3, which sends Object Created events to the EventBridge default event bus. A rule matches uploads from that bucket and sends them to the SQS queue invoice-jobs. The Lambda function invoice-processor polls the queue in batches and writes a summary to the processed bucket. Messages that fail 3 times move to the dead-letter queue invoice-jobs-dlq."
    >
      <GroupShape x={4} y={4} width={332} height={268} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={12}
        y={28}
        width={316}
        height={238}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />
      <ServiceShape href="/icons/aws/s3-bucket-with-objects.svg" cx={70} y={56} size={40} label="Uploads bucket" detail="EventBridge on" />
      <Connector d="M92 76 H146" />
      <ConnectorLabel x={98} y={70} text="event" />
      <ServiceShape href="/icons/aws/eventbridge-rule.svg" cx={170} y={56} size={40} label="EventBridge rule" detail="Default event bus" />
      <Connector d="M194 76 H246" />
      <ServiceShape href="/icons/aws/sqs-queue.svg" cx={270} y={56} size={40} label="invoice-jobs" detail="SQS queue" />
      <Connector d="M270 132 V172" />
      <ConnectorLabel x={275} y={156} text="polls" />
      <ServiceShape href="/icons/aws/lambda-function.svg" cx={270} y={176} size={40} label="invoice-processor" detail="Batch size 10" />
      <Connector d="M248 196 H186" />
      <ConnectorLabel x={198} y={190} text="writes" />
      <ServiceShape href="/icons/aws/s3-bucket-with-objects.svg" cx={162} y={176} size={40} label="Processed bucket" detail="processed/*.json" />
      <Connector d="M250 90 H226 V150 H63 V172" dashed />
      <ConnectorLabel x={96} y={146} text="after 3 failed receives" />
      <NoteShape x={14} y={176} width={100} height={50} tone="warning" lines={["Dead-letter queue", "invoice-jobs-dlq", "max receives 3"]} />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: S3 upload events flow through an EventBridge rule and an SQS queue to a Lambda function",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "A valid invoice becomes processed/invoice-1001.json in the processed bucket" },
    { tone: "blocked", text: "A broken invoice fails 3 times, then SQS moves it to the dead-letter queue" },
    { tone: "setting", text: "The rule matches only Object Created events from the uploads bucket" },
  ],
};
