import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape, type LabDiagram } from "./kit";

function AzureDiagram() {
  return (
    <Canvas
      height={400}
      title="Azure architecture in resource group rg-invoice-pipeline: an invoice uploaded to the uploads container in a storage account raises a Blob Created event on an Event Grid system topic. An event subscription, filtered to subjects in the uploads container, sends the event to the Service Bus queue invoice-jobs. The ProcessInvoice function in a Function App receives each message with its managed identity and writes a JSON summary to the processed container. Messages that fail three deliveries move to the queue's dead-letter queue."
    >
      <GroupShape x={4} y={4} width={292} height={392} stroke="#8a8886" icon="/icons/azure/resource-groups.svg" iconStyle="inset" label="Resource group · rg-invoice-pipeline" />
      <GroupShape x={12} y={28} width={276} height={96} stroke="#8a8886" dashed icon="/icons/azure/storage-accounts.svg" iconStyle="inset" label="Storage account" />

      <ServiceShape href="/icons/azure/storage-container.svg" cx={70} y={50} size={32} label="uploads" detail="Invoice CSVs" />
      <ServiceShape href="/icons/azure/storage-container.svg" cx={230} y={50} size={32} label="processed" detail="JSON summaries" />

      <Connector d="M70 116 V148" />
      <ConnectorLabel x={76} y={136} text="Blob Created" />
      <ServiceShape href="/icons/azure/event-grid-topics.svg" cx={70} y={150} size={32} label="System topic" detail="Event Grid" />
      <Connector d="M88 166 H133" />
      <ServiceShape href="/icons/azure/event-grid-subscriptions.svg" cx={150} y={151} size={30} label="Subscription" detail="To the queue" />
      <Connector d="M166 166 H186" dashed arrow={false} />
      <NoteShape x={186} y={142} width={84} height={48} tone="info" lines={["Subject filter", "uploads/ only", "Blob Created"]} />

      <Connector d="M150 214 V238" />
      <ServiceShape href="/icons/azure/service-bus.svg" cx={150} y={240} size={34} label="invoice-jobs" detail="Service Bus queue" />
      <Connector d="M132 257 H116" dashed arrow={false} />
      <NoteShape x={16} y={234} width={100} height={48} tone="warning" lines={["Dead-letter", "max delivery 3", "bad invoices"]} />

      <Connector d="M150 308 V324" />
      <ServiceShape href="/icons/azure/function-apps.svg" cx={150} y={326} size={34} label="ProcessInvoice" detail="Function App · identity" />
      <Connector d="M168 343 H282 V66 H250" />
      <ConnectorLabel x={196} y={338} text="writes summary" />
    </Canvas>
  );
}

export const diagram: LabDiagram = {
  label: "Architecture: uploads raise Event Grid events that wait in a Service Bus queue until a function writes each summary",
  Diagram: AzureDiagram,
  legend: [
    { tone: "ok", text: "A valid invoice becomes one message, and the function writes its summary to processed" },
    { tone: "blocked", text: "A broken invoice fails three deliveries, then moves to the dead-letter queue" },
    { tone: "setting", text: "The subject filter keeps the function's own writes to processed from looping back" },
  ],
};
