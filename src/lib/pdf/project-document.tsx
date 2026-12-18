import { Document, Font, Image as PdfImage, Link, Page, StyleSheet, Text, View, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { CompletedProject, PortfolioProfile, ProjectWriteUp } from "@/lib/labs/types";

/*
 * The look of the Tutorials Dojo study guides: Roboto, dark blue text, a
 * running header with the logo and a right-aligned title, grey rules, orange
 * label pills, and the portal link and page number in the footer.
 */
const blue = "#1c4587";
const text = "#1f3a68";
const muted = "#4a5d7e";
const orange = "#e06c00";
const rule = "#9e9e9e";
const link = "#1155cc";

const FONT = "Roboto";
/** A4 height in points. The footer is placed from the top: react-pdf misplaces fixed elements anchored with bottom. */
const PAGE_HEIGHT = 841.89;
const FOOTER_HEIGHT = 44;
export const PORTAL_URL = "https://portal.tutorialsdojo.com/";

let fontsRegistered = false;

/** Registers Roboto, the study guides' font. Needs the site's origin to load it. */
export function registerPdfFonts(origin: string): void {
  if (fontsRegistered) {
    return;
  }
  fontsRegistered = true;
  const url = (file: string) => `${origin}/pdf-fonts/${file}`;
  Font.register({
    family: FONT,
    fonts: [
      { src: url("roboto-400-normal.woff"), fontWeight: 400 },
      { src: url("roboto-400-italic.woff"), fontWeight: 400, fontStyle: "italic" },
      { src: url("roboto-700-normal.woff"), fontWeight: 700 },
      { src: url("roboto-700-italic.woff"), fontWeight: 700, fontStyle: "italic" },
    ],
  });
  // Words are never hyphenated, so headings and names stay whole.
  Font.registerHyphenationCallback((word) => [word]);
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 104,
    paddingBottom: 76,
    paddingHorizontal: 56,
    fontFamily: FONT,
    fontSize: 10.5,
    lineHeight: 1.45,
    color: text,
    backgroundColor: "#ffffff",
  },
  // Running header: logo on the left, title and author right-aligned, then a rule.
  header: {
    position: "absolute",
    top: 28,
    left: 40,
    right: 40,
    paddingBottom: 12,
    borderBottomWidth: 0.75,
    borderBottomColor: rule,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logo: { width: 40, height: 40 },
  headerText: { flex: 1, marginLeft: 16, textAlign: "right" },
  headerTitle: { fontSize: 10, fontWeight: 700, color: blue },
  headerByline: { fontSize: 10, fontWeight: 700, fontStyle: "italic", color: blue },
  title: { fontSize: 20, fontWeight: 700, lineHeight: 1.25, color: blue },
  author: { marginTop: 4, fontSize: 11, color: muted },
  metaRow: { marginTop: 10, flexDirection: "row", flexWrap: "wrap" },
  metaItem: { marginRight: 18, fontSize: 9.5, color: muted },
  metaLabel: { fontWeight: 700, color: blue },
  // The orange pills the guides use for labels like "Domain 1:".
  pill: {
    alignSelf: "flex-start",
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: orange,
    color: "#ffffff",
    fontSize: 8.5,
    fontWeight: 700,
  },
  badge: { marginTop: 12 },
  section: { marginTop: 18 },
  heading: { fontSize: 12, fontWeight: 700, marginBottom: 4, color: blue },
  subheading: { fontSize: 10.5, fontWeight: 700, marginTop: 6, marginBottom: 1, color: blue },
  // Body text sits indented under its heading, like the guides' lists.
  body: { paddingLeft: 24 },
  paragraph: { marginBottom: 3 },
  question: { marginTop: 4, marginBottom: 3, fontStyle: "italic", color: muted },
  stepNumber: { marginBottom: 4 },
  // Tall screenshots may use most of an A4 page, so their text stays readable.
  image: {
    marginTop: 4,
    marginBottom: 6,
    width: "100%",
    maxHeight: 520,
    objectFit: "contain",
    borderWidth: 0.75,
    borderColor: "#d9d9d9",
  },
  resourceRow: { flexDirection: "row", paddingVertical: 2 },
  resourceLabel: { width: "35%", color: muted },
  resourceValue: { width: "65%", fontWeight: 700 },
  // Footer: a rule, the portal link on the left and the page number on the right.
  footer: {
    position: "absolute",
    top: PAGE_HEIGHT - 28 - FOOTER_HEIGHT,
    height: FOOTER_HEIGHT,
    left: 40,
    right: 40,
    paddingTop: 14,
    borderTopWidth: 0.75,
    borderTopColor: rule,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    fontSize: 9.5,
  },
  footerLink: { color: link, textDecoration: "underline" },
  // Filled in at render time, so it's placed on its own, level with the footer link.
  pageNumber: {
    position: "absolute",
    top: PAGE_HEIGHT - 28 - FOOTER_HEIGHT + 14 + 0.75,
    right: 40,
    width: 40,
    textAlign: "right",
    fontSize: 9.5,
    color: blue,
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
      <View style={styles.body}>
        <Text style={styles.paragraph}>
          This project took me about {writeUp.minutes} {writeUp.minutes === 1 ? "minute" : "minutes"}.
        </Text>
        <Text style={styles.subheading}>The most challenging part</Text>
        <Paragraphs text={writeUp.hardest} />
        <Text style={styles.subheading}>The most rewarding part</Text>
        <Paragraphs text={writeUp.rewarding} />
      </View>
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
        <View style={styles.header} fixed>
          {logo && <PdfImage src={logo} style={styles.logo} />}
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>Portfolio Labs by Tutorials Dojo: {project.projectTitle}</Text>
            {profile.displayName ? <Text style={styles.headerByline}>by {profile.displayName}</Text> : null}
          </View>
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
        <Text style={[styles.pill, styles.badge]}>Completed in a simulated environment</Text>

        {writeUp && (
          <>
            <View style={styles.section}>
              <Text style={styles.heading}>Introducing the project</Text>
              <View style={styles.body}>
                <Paragraphs text={writeUp.intro} />
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.heading}>Tools and concepts</Text>
              <View style={styles.body}>
                <Text style={styles.paragraph}>Services I used: {writeUp.services.join(", ")}.</Text>
                <Text style={styles.paragraph}>Key concepts I practiced: {writeUp.concepts.join(", ")}.</Text>
              </View>
            </View>

            <Reflection writeUp={writeUp} />

            {writeUp.sections.map((section, index) => {
              const image = section.imageKey ? images[section.imageKey] : undefined;
              return (
                <View key={section.taskId} style={styles.section} wrap>
                  {/* Keep the heading with its screenshot. */}
                  <View wrap={false}>
                    <Text style={[styles.pill, styles.stepNumber]}>Step {index + 1}:</Text>
                    <Text style={styles.heading}>{section.heading}</Text>
                    {image && <PdfImage src={image} style={styles.image} />}
                  </View>
                  <View style={styles.body}>
                    <Text style={styles.question}>{section.question}</Text>
                    <Paragraphs text={section.answer} />
                  </View>
                </View>
              );
            })}
          </>
        )}

        <View style={styles.section} wrap={false}>
          <Text style={styles.heading}>What I built</Text>
          <View style={styles.body}>
            {project.resources.map((resource) => (
              <View key={resource.label} style={styles.resourceRow}>
                <Text style={styles.resourceLabel}>{resource.label}</Text>
                <Text style={styles.resourceValue}>{resource.value}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Link src={PORTAL_URL}>
            <Text style={styles.footerLink}>{PORTAL_URL}</Text>
          </Link>
        </View>
        <Text style={styles.pageNumber} render={({ pageNumber }) => `${pageNumber}`} fixed />
      </Page>
    </Document>
  );
}
