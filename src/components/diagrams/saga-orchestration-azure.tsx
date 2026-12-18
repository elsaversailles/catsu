import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";
function AzureDiagram() {
  return (
    <Canvas
      height={552}
      title="Azure architecture: an order API starts the OrderSagaOrchestrator in a Durable Functions task hub named OrderTaskHub, in the resource group rg-order-saga in East US. The orchestrator first checks the Idempotency container in Azure Cosmos DB, partitioned by /orderId, then calls the ReserveInventory, ChargePayment and ShipOrder activities in order. ShipOrder retries 3 times starting at 1 second with a backoff coefficient of 2, under a 30 second durable timer. If the payment is declined, ReleaseInventory runs. If shipping times out, RefundPayment runs and then ReleaseInventory. Each order publishes an event to the order-events Service Bus topic, which has duplicate detection and the subscriptions Notifications and Audit. Failed orders go to the order-failures Service Bus queue, which dead-letters expired messages and triggers the order-exceptions Logic App."
    >
      <ServiceShape href="/icons/azure/browser.svg" cx={238} y={4} size={30} label="Order API" detail="starts the saga" />
      <Connector d="M238 68 V104" />
      <ConnectorLabel x={160} y={78} text="HTTP start" />
      <GroupShape x={4} y={84} width={292} height={462} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group · rg-order-saga" />
      <GroupShape
        x={14}
        y={106}
        width={272}
        height={156}
        stroke="#0078d4"
        icon="/icons/azure/function-apps.svg"
        iconStyle="inset"
        label="Durable Functions · OrderTaskHub"
        labelColor="#005a9e"
      />
      <ServiceShape href="/icons/azure/function-apps.svg" cx={54} y={132} size={30} label="Reserve" detail="ReserveInventory" />
      <Connector d="M71 147 H131" />
      <ServiceShape href="/icons/azure/function-apps.svg" cx={150} y={132} size={30} label="Charge" detail="ChargePayment" />
      <Connector d="M167 147 H227" />
      <ServiceShape href="/icons/azure/function-apps.svg" cx={246} y={132} size={30} label="Ship" detail="ShipOrder" />
      <NoteShape x={22} y={206} width={108} height={46} tone="info" lines={["Retry policy", "3 tries, 1 s, x2", "Ship timer 30 s"]} />
      <Connector d="M150 196 V204" dashed />
      <Connector d="M246 196 V204" dashed />
      <NoteShape
        x={136}
        y={206}
        width={142}
        height={46}
        tone="warning"
        lines={["Compensations (reverse)", "Declined: Release", "Timeout: Refund, Release"]}
      />
      <Connector d="M62 262 V290" />
      <ConnectorLabel x={68} y={280} text="dedupe" />
      <Connector d="M238 262 V290" />
      <ConnectorLabel x={200} y={280} text="events" />
      <Connector d="M150 262 V378" />
      <ConnectorLabel x={156} y={300} text="on failure" />
      <ServiceShape href="/icons/azure/cosmos-db.svg" cx={62} y={292} size={30} label="Idempotency" detail="/orderId" />
      <ServiceShape href="/icons/azure/service-bus.svg" cx={238} y={292} size={30} label="order-events" detail="Service Bus topic" />
      <Connector d="M238 356 V370" />
      <NoteShape x={186} y={372} width={100} height={46} tone="info" lines={["Subscriptions", "Notifications", "Audit"]} />
      <ServiceShape href="/icons/azure/service-bus.svg" cx={150} y={380} size={30} label="order-failures" detail="Service Bus queue" />
      <NoteShape x={14} y={372} width={92} height={46} tone="warning" lines={["Dead-letter", "expired failures", "kept in DLQ"]} />
      <Connector d="M106 395 H133" dashed arrow={false} />
      <Connector d="M150 444 V470" />
      <ConnectorLabel x={156} y={462} text="triggers" />
      <ServiceShape href="/icons/azure/logic-apps.svg" cx={150} y={472} size={30} label="order-exceptions" detail="Logic App · run-after" />
    </Canvas>
  );
}
export const diagram: LabDiagram = {
  label: "Architecture: a Durable Functions saga checks a Cosmos DB idempotency record, runs reserve, charge and ship activities with compensations, publishes to a Service Bus topic, and sends failures to a queue that triggers a Logic Apps exception workflow",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "A happy-path order reserves stock, charges once and ships, and the order-events topic delivers it to Notifications and Audit" },
    { tone: "blocked", text: "A duplicate start finds its /orderId record in Cosmos DB and Service Bus drops the repeat message, so the card is charged once" },
    { tone: "setting", text: "Retry 3 times (1 s, backoff 2) under a 30 s durable timer, then compensate in reverse order and send the order to order-failures" },
  ],
};
