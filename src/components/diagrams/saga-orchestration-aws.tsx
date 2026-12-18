import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      height={440}
      title="AWS architecture: a client starts an execution of the order-fulfillment Standard state machine in AWS Step Functions, in us-east-1. The saga first records the order ID in the OrderIdempotency DynamoDB table with a conditional PutItem, then invokes the ReserveInventory, ChargePayment and ShipOrder Lambda functions in order. If ChargePayment fails, a Catch runs ReleaseInventory. If ShipOrder still fails after three retries with backoff and a 30 second timeout, a Catch runs RefundPayment, then ReleaseInventory, then sends the order to the order-failures SQS dead-letter queue. An EventBridge rule sends each SUCCEEDED or FAILED execution status change to the order-events SQS queue."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={238} y={4} size={30} label="Client" detail="orderId input" />
      <Connector d="M238 70 V130" />
      <ConnectorLabel x={160} y={102} text="StartExecution" />
      <GroupShape x={4} y={80} width={292} height={356} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={14}
        y={106}
        width={272}
        height={322}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />
      <GroupShape
        x={22}
        y={132}
        width={256}
        height={158}
        stroke="#cd2264"
        icon="/icons/aws/step-functions.svg"
        iconStyle="inset"
        label="Step Functions · order-fulfillment"
        labelColor="#a3184f"
      />
      <ServiceShape href="/icons/aws/lambda-function.svg" cx={62} y={160} size={32} label="Reserve" detail="ReserveInventory" />
      <Connector d="M80 176 H130" />
      <ServiceShape href="/icons/aws/lambda-function.svg" cx={150} y={160} size={32} label="Charge" detail="ChargePayment" />
      <Connector d="M168 176 H218" />
      <ServiceShape href="/icons/aws/lambda-function.svg" cx={238} y={160} size={32} label="Ship" detail="ShipOrder" />
      <Connector d="M150 228 V238" dashed />
      <Connector d="M238 228 V238" dashed />
      <NoteShape
        x={32}
        y={240}
        width={236}
        height={44}
        tone="warning"
        lines={["Compensations (Catch, dashed)", "Charge fails → ReleaseInventory", "Ship fails → RefundPayment → Release"]}
      />
      <Connector d="M58 290 V308" />
      <ConnectorLabel x={62} y={303} text="PutItem" />
      <Connector d="M150 290 V308" />
      <ConnectorLabel x={154} y={303} text="status change" />
      <ServiceShape href="/icons/aws/dynamodb-table.svg" cx={58} y={310} size={30} label="Idempotency" detail="OrderIdempotency" />
      <ServiceShape href="/icons/aws/eventbridge.svg" cx={150} y={310} size={30} label="EventBridge" detail="status rule" />
      <Connector d="M167 325 H221" />
      <ServiceShape href="/icons/aws/sqs-queue.svg" cx={238} y={310} size={30} label="order-events" detail="SQS queue" />
      <NoteShape
        x={32}
        y={376}
        width={236}
        height={44}
        tone="info"
        lines={["Dead-letter queue: SQS order-failures", "Retry ×3, backoff 2, timeout 30 s", "then Refund → Release → SendToDLQ"]}
      />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: a Step Functions saga records an idempotency key in DynamoDB, runs reserve, charge and ship Lambda tasks with compensations, and publishes status events through EventBridge to SQS",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "A happy-path order reserves stock, charges once and ships, and EventBridge delivers a SUCCEEDED event to order-events" },
    { tone: "blocked", text: "A duplicate start fails the attribute_not_exists(orderId) condition and ends in AlreadyProcessed, so it never charges twice" },
    { tone: "setting", text: "Retry 3 times (1 s, backoff 2, FULL jitter) with TimeoutSeconds 30, then compensate in reverse order and send to order-failures" },
  ],
};
