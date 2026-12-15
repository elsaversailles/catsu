import { Document, Font, Image as PdfImage, Page, StyleSheet, Text, View, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { CompletedProject, PortfolioProfile, ProjectWriteUp } from "@/lib/labs/types";

const navy = "#142d4e";
const blue = "#2453d4";
const blueDark = "#1d42b0";
const blueTint = "#edf3ff";
const muted = "#4b607a";
const line = "#d7e2f2";

const SANS = "Inter";
const DISPLAY = "Plus Jakarta Sans";

let fontsRegistered = false;

/** Registers the site's fonts (Inter, Plus Jakarta Sans). Needs the site's origin to load them. */
export function registerPdfFonts(origin: string): void {
  if (fontsRegistered) {
    return;
  }
  fontsRegistered = true;
  const url = (file: string) => `${origin}/pdf-fonts/${file}`;
  Font.register({
    family: SANS,
    fonts: [
      { src: url("inter-400.woff"), fontWeight: 400 },
      { src: url("inter-600.woff"), fontWeight: 600 },
      { src: url("inter-700.woff"), fontWeight: 700 },
    ],
  });
  Font.register({ family: DISPLAY, fonts: [{ src: url("jakarta-700.woff"), fontWeight: 700 }] });
  // Words are never hyphenated, so headings and names stay whole.
  Font.registerHyphenationCallback((word) => [word]);
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 64,
    paddingHorizontal: 52,
    fontFamily: SANS,
    fontSize: 10,
    lineHeight: 1.55,
    color: navy,
    backgroundColor: "#ffffff",
  },
  topBar: { position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: blue },
  brandRow: { flexDirection: "row", alignItems: "center" },
  logo: { width: 26, height: 26, marginRight: 8 },
  brand: { fontSize: 9.5, color: navy, fontFamily: SANS, fontWeight: 700 },
  brandSub: { fontSize: 9.5, color: muted },
  title: { marginTop: 18, fontSize: 25, fontFamily: DISPLAY, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.4 },
  author: { marginTop: 8, fontSize: 12, color: muted },
  metaRow: {
    marginTop: 16,
    flexDirection: "row",
    flexWrap: "wrap",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: "#f5f5f5",
  },
  metaItem: { marginRight: 20, fontSize: 9.5, color: muted },
  metaLabel: { fontWeight: 700, color: navy },
  badge: {
    marginTop: 14,
    alignSelf: "flex-start",
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#f0d3a8",
    backgroundColor: "#fff2e4",
    color: "#80481b",
    fontSize: 8.5,
    fontWeight: 600,
  },
  rule: { marginTop: 22, borderBottomWidth: 1, borderBottomColor: line },
  section: { marginTop: 22 },
  heading: { fontSize: 15, fontFamily: DISPLAY, fontWeight: 700, marginBottom: 6, color: navy },
  subheading: { fontSize: 10.5, fontWeight: 700, marginTop: 8, marginBottom: 2, color: blueDark },
  paragraph: { marginBottom: 4 },
  question: {
    marginTop: 6,
    marginBottom: 6,
    paddingVertical: 5,
    paddingHorizontal: 9,
    fontSize: 9,
    color: blueDark,
    backgroundColor: blueTint,
    borderLeftWidth: 3,
    borderLeftColor: blue,
  },
  stepNumber: { fontSize: 8.5, color: blue, fontWeight: 700, letterSpacing: 0.8, marginBottom: 2 },
  // Tall screenshots may use most of an A4 page, so their text stays readable.
  image: {
    marginTop: 4,
    marginBottom: 6,
    width: "100%",
    maxHeight: 560,
    objectFit: "contain",
    borderWidth: 1,
    borderColor: line,
    borderRadius: 4,
  },
  resourceRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#eef2f7", paddingVertical: 4 },
  resourceLabel: { width: "35%", color: muted },
  resourceValue: { width: "65%", fontWeight: 600 },
  footer: {
    position: "absolute",
    bottom: 26,
    left: 52,
    right: 52,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: line,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: 8.5,
    color: "#536780",
  },
  footerBrand: { flexDirection: "row", alignItems: "center" },
  footerLogo: { width: 12, height: 12, marginRight: 5 },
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
  logo,
}: {
  project: CompletedProject;
  profile: PortfolioProfile;
  images: Record<string, string>;
  /** The Tutorials Dojo mark as a data URL. */
  logo?: string;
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
        <View style={styles.topBar} fixed />
        <View style={styles.brandRow}>
          {logo && <PdfImage src={logo} style={styles.logo} />}
          <Text>
            <Text style={styles.brand}>Portfolio Labs</Text>
            <Text style={styles.brandSub}> by Tutorials Dojo</Text>
          </Text>
        </View>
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
          <View style={styles.footerBrand}>
            {logo && <PdfImage src={logo} style={styles.footerLogo} />}
            <Text>Built with Portfolio Labs by Tutorials Dojo</Text>
          </View>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
