import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AwsDiagram() {
  return (
    <Canvas
      height={386}
      title="AWS architecture: shoppers send POST /checkout to the checkout-api REST API in Amazon API Gateway, in us-east-1. API Gateway invokes the checkout-api Lambda function through its live alias, and the function charges the card on the external payments.example.com service. Version 8 lowered the payment client timeout to 300 ms, and the fix points live back to version 7. API Gateway and Lambda send metrics to a CloudWatch dashboard, the function writes JSON logs that Logs Insights queries, and X-Ray records traces. A CloudWatch alarm on the error rate notifies the checkout-oncall SNS topic, which emails the on-call engineer."
    >
      <ServiceShape href="/icons/aws/client.svg" cx={58} y={4} size={30} label="Shoppers" detail="POST /checkout" />
      <Connector d="M58 70 V130" />
      <GroupShape x={166} y={6} width={130} height={44} stroke="#545b64" dashed iconStyle="inset" label="payments.example.com" />
      <ConnectorLabel x={174} y={40} text="External payments API" />
      <GroupShape x={4} y={80} width={292} height={302} stroke="#242f3e" icon="/icons/aws/group-aws-cloud.svg" iconStyle="corner" label="AWS Cloud" />
      <GroupShape
        x={14}
        y={106}
        width={272}
        height={270}
        stroke="#00a4a6"
        dashed
        icon="/icons/aws/group-region.svg"
        iconStyle="corner"
        label="Region · us-east-1"
        labelColor="#007a7c"
      />

      <ServiceShape href="/icons/aws/api-gateway.svg" cx={58} y={132} size={36} label="API Gateway" detail="checkout-api" />
      <Connector d="M78 150 H130" />
      <ConnectorLabel x={84} y={144} text="invoke" />
      <ServiceShape href="/icons/aws/lambda-function.svg" cx={150} y={132} size={36} label="checkout-api" detail="alias live" />
      <Connector d="M170 142 H241 V52" />
      <ConnectorLabel x={176} y={136} text="POST /charge" />
      <NoteShape x={198} y={150} width={84} height={46} tone="warning" lines={["live alias", "v8: 300 ms", "v7: 3000 ms"]} />

      <Connector d="M58 202 V224" dashed />
      <Connector d="M150 202 V224" dashed />
      <Connector d="M150 212 H242 V224" dashed />
      <ConnectorLabel x={62} y={216} text="metrics" />
      <ConnectorLabel x={126} y={220} text="logs" />
      <ConnectorLabel x={204} y={208} text="traces" />
      <ServiceShape href="/icons/aws/cloudwatch.svg" cx={58} y={226} size={30} label="CloudWatch" detail="checkout-ops" />
      <ServiceShape href="/icons/aws/cloudwatch-logs.svg" cx={150} y={226} size={30} label="Logs Insights" detail="JSON logs" />
      <ServiceShape href="/icons/aws/x-ray.svg" cx={242} y={226} size={30} label="X-Ray" detail="Trace Map" />

      <Connector d="M58 288 V306" />
      <ServiceShape href="/icons/aws/cloudwatch-alarm.svg" cx={58} y={308} size={28} label="Alarm" detail="error rate > 5%" />
      <Connector d="M76 322 H132" />
      <ServiceShape href="/icons/aws/sns.svg" cx={150} y={308} size={28} label="SNS" detail="checkout-oncall" />
      <Connector d="M168 322 H224" />
      <ConnectorLabel x={176} y={316} text="email" />
      <ServiceShape href="/icons/aws/email-notification.svg" cx={242} y={308} size={28} label="On-call" detail="notification" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: API Gateway invokes a Lambda alias that calls a payments service, watched by CloudWatch metrics, logs, an alarm and X-Ray traces",
  Diagram: AwsDiagram,
  legend: [
    { tone: "ok", text: "Pointing the live alias back to version 7 brings the error rate under 5%, and the alarm returns to OK" },
    { tone: "blocked", text: "Version 8 gives up on payment calls after 300 ms, so about 22% of checkouts fail with PaymentGatewayTimeout" },
    { tone: "setting", text: "The alarm watches e1 = 100 * m2 / m1 (5XXError over Count) for 3 of 5 one-minute datapoints" },
  ],
};
