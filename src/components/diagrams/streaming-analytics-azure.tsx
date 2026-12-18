import type { LabDiagram } from "./kit";
import { Canvas, Connector, ConnectorLabel, GroupShape, NoteShape, ServiceShape } from "./kit";

export const diagram: LabDiagram = {
  label: "Azure streaming analytics architecture",
  Diagram: () => (
    <Canvas title="Clickstream events flow from producers to Event Hubs, Stream Analytics and a data lake, then Synapse serverless SQL" width={340} height={444}>
      <GroupShape
        x={96}
        y={18}
        width={240}
        height={362}
        stroke="#8a9bb5"
        icon="/icons/azure/resource-groups.svg"
        iconStyle="inset"
        label="rg-clickstream-analytics"
        labelColor="#334a68"
      />

      <ServiceShape href="/icons/azure/browser.svg" cx={46} y={55} size={34} label="Producers" detail="Web and app clicks" />
      <ServiceShape href="/icons/azure/event-hubs.svg" cx={150} y={58} size={36} label="Event Hubs" detail="4 partitions" />
      <ServiceShape href="/icons/azure/stream-analytics.svg" cx={270} y={58} size={36} label="Stream Analytics" detail="60-second windows" />
      <ServiceShape href="/icons/azure/data-lake.svg" cx={150} y={174} size={36} label="ADLS Gen2" detail="raw / curated / errors" />
      <ServiceShape href="/icons/azure/synapse.svg" cx={270} y={282} size={36} label="Synapse SQL" detail="Serverless external table" />

      <Connector d="M64 76 H128" />
      <ConnectorLabel x={72} y={70} text="events" />
      <Connector d="M168 76 H248" />
      <ConnectorLabel x={192} y={70} text="read" />
      <Connector d="M270 130 V150 H150 V170" />
      <ConnectorLabel x={196} y={145} text="windows" />
      <Connector d="M168 192 H232 V300 H248" />
      <ConnectorLabel x={237} y={252} text="query" />

      <NoteShape
        x={10}
        y={392}
        width={320}
        height={44}
        tone="info"
        lines={["Consumer group analytics · late 30 s · out-of-order 10 s", "Malformed JSON goes to the errors container"]}
      />
    </Canvas>
  ),
  legend: [
    { tone: "ok", text: "Curated one-minute windows are queryable through Synapse serverless SQL." },
    { tone: "blocked", text: "Malformed records are isolated in the errors container instead of blocking the stream." },
    { tone: "setting", text: "TIMESTAMP BY, TumblingWindow and event-ordering tolerances define event-time processing." },
  ],
};