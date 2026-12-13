import { Document, Image as PdfImage, Page, StyleSheet, Text, View, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { CompletedProject, PortfolioProfile, ProjectWriteUp } from "@/lib/labs/types";

const navy = "#142d4e";
const blue = "#2453d4";
const muted = "#4b607a";
const line = "#d7e2f2";

const styles = StyleSheet.create({
  page: {
    paddingTop: 48,
    paddingBottom: 64,
    paddingHorizontal: 52,
    fontFamily: "Helvetica",
    fontSize: 10.5,
    lineHeight: 1.5,
    color: navy,
  },
  brand: { fontSize: 9, color: blue, fontFamily: "Helvetica-Bold", letterSpacing: 0.4 },
  title: { marginTop: 10, fontSize: 24, fontFamily: "Helvetica-Bold", lineHeight: 1.2 },
  author: { marginTop: 8, fontSize: 12, color: muted },
  metaRow: { marginTop: 14, flexDirection: "row", flexWrap: "wrap" },
  metaItem: { marginRight: 18, fontSize: 9.5, color: muted },
  metaLabel: { fontFamily: "Helvetica-Bold", color: navy },
  badge: {
    marginTop: 14,
    alignSelf: "flex-start",
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 10,
    backgroundColor: "#fff2e4",
    color: "#80481b",
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
  },
  rule: { marginTop: 22, borderBottomWidth: 1, borderBottomColor: line },
  section: { marginTop: 22 },
  heading: { fontSize: 15, fontFamily: "Helvetica-Bold", marginBottom: 6 },
  subheading: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 8, marginBottom: 2 },
  paragraph: { marginBottom: 4 },
  question: { marginTop: 6, fontSize: 9, color: muted, fontFamily: "Helvetica-Oblique" },
  stepNumber: { fontSize: 9, color: blue, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  // Tall screenshots may use most of an A4 page, so their text stays readable.
  image: {
    marginTop: 4,
    marginBottom: 6,
    width: "100%",
    maxHeight: 560,
    objectFit: "contain",
  },
  resourceRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#eef2f7", paddingVertical: 4 },
  resourceLabel: { width: "35%", color: muted },
  resourceValue: { width: "65%" },
  footer: {
    position: "absolute",
    bottom: 28,
    left: 52,
    right: 52,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8.5,
    color: "#8b98aa",
  },
});

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n+/)
        .filter((part) => part.trim())
        .map((part, index) => (
          <Text key={index} style={styles.paragraph}>
            {part.trim()}
          </Text>
        ))}
    </>
  );
}

function Reflection({ writeUp }: { writeUp: ProjectWriteUp }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Project reflection</Text>
      <Text style={styles.paragraph}>
        This project took me about {writeUp.minutes} {writeUp.minutes === 1 ? "minute" : "minutes"}.
      </Text>
      <Text style={styles.subheading}>The most challenging part</Text>
      <Paragraphs text={writeUp.hardest} />
      <Text style={styles.subheading}>The most rewarding part</Text>
      <Paragraphs text={writeUp.rewarding} />
    </View>
  );
}

export function ProjectDocument({
  project,
  profile,
  images,
}: {
  project: CompletedProject;
  profile: PortfolioProfile;
  images: Record<string, string>;
}): ReactElement<DocumentProps> {
  const writeUp = project.writeUp;
  return (
    <Document
      title={project.projectTitle}
      author={profile.displayName}
      subject={`${project.labTitle} (${project.providerName})`}
      creator="Portfolio Labs by Tutorials Dojo"
      producer="Portfolio Labs by Tutorials Dojo"
    >
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>PORTFOLIO LABS BY TUTORIALS DOJO</Text>
        <Text style={styles.title}>{project.projectTitle}</Text>
        <Text style={styles.author}>
          {profile.displayName}
          {profile.headline ? `  ·  ${profile.headline}` : ""}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.metaItem}>
            <Text style={styles.metaLabel}>Cloud: </Text>
            {project.providerName}
          </Text>
          <Text style={styles.metaItem}>
            <Text style={styles.metaLabel}>Service: </Text>
            {project.serviceName}
          </Text>
          <Text style={styles.metaItem}>
            <Text style={styles.metaLabel}>Completed: </Text>
            {formatDate(project.completedAt)}
          </Text>
        </View>
        <Text style={styles.badge}>Completed in a simulated environment</Text>
        <View style={styles.rule} />

        {writeUp && (
          <>
            <View style={styles.section}>
              <Text style={styles.heading}>Introducing the project</Text>
              <Paragraphs text={writeUp.intro} />
            </View>

            <View style={styles.section}>
              <Text style={styles.heading}>Tools and concepts</Text>
              <Text style={styles.paragraph}>Services I used: {writeUp.services.join(", ")}.</Text>
              <Text style={styles.paragraph}>Key concepts I practiced: {writeUp.concepts.join(", ")}.</Text>
            </View>

            <Reflection writeUp={writeUp} />

            {writeUp.sections.map((section, index) => {
              const image = section.imageKey ? images[section.imageKey] : undefined;
              return (
                <View key={section.taskId} style={styles.section} wrap>
                  {/* Keep the heading with its screenshot. */}
                  <View wrap={false}>
                    <Text style={styles.stepNumber}>STEP {index + 1}</Text>
                    <Text style={styles.heading}>{section.heading}</Text>
                    {image && <PdfImage src={image} style={styles.image} />}
                  </View>
                  <Text style={styles.question}>{section.question}</Text>
                  <Paragraphs text={section.answer} />
                </View>
              );
            })}
          </>
        )}

        <View style={styles.section} wrap={false}>
          <Text style={styles.heading}>What I built</Text>
          {project.resources.map((resource) => (
            <View key={resource.label} style={styles.resourceRow}>
              <Text style={styles.resourceLabel}>{resource.label}</Text>
              <Text style={styles.resourceValue}>{resource.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text>Built with Portfolio Labs by Tutorials Dojo</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
