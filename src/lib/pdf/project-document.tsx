import { Document, Font, Image as PdfImage, Link, Page, StyleSheet, Text, View, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement, ReactNode } from "react";
import type { CompletedProject, PortfolioProfile, ProjectWriteUp } from "@/lib/labs/types";

/* Tutorials Dojo study-guide palette. */
const blue = "#1c4587";
const blueSoft = "#eef4fc";
const text = "#1f3a68";
const muted = "#4a5d7e";
const orange = "#e06c00";
const orangeSoft = "#fff4e8";
const rule = "#9e9e9e";
const border = "#d4dce8";
const link = "#1155cc";

const FONT = "Roboto";
/** A4 height in points. Fixed elements are placed from the top because react-pdf misplaces bottom-anchored elements. */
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
  Font.registerHyphenationCallback((word) => [word]);
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 104,
    paddingBottom: 64,
    paddingHorizontal: 56,
    fontFamily: FONT,
    fontSize: 10.25,
    lineHeight: 1.48,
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
  headerTitle: { fontSize: 9.5, fontWeight: 700, color: blue },
  headerByline: { marginTop: 1, fontSize: 9.5, fontWeight: 700, fontStyle: "italic", color: blue },

  // Opening summary.
  eyebrow: { fontSize: 8.5, fontWeight: 700, letterSpacing: 0.8, color: orange, textTransform: "uppercase" },
  title: { marginTop: 4, fontSize: 21, fontWeight: 700, lineHeight: 1.2, color: blue },
  author: { marginTop: 5, fontSize: 10.5, color: muted },
  badge: { marginTop: 10 },
  pill: {
    alignSelf: "flex-start",
    paddingVertical: 2.5,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: orange,
    color: "#ffffff",
    fontSize: 8.25,
    fontWeight: 700,
  },
  summaryCard: {
    marginTop: 16,
    borderWidth: 0.75,
    borderColor: border,
    borderRadius: 5,
    backgroundColor: blueSoft,
    padding: 12,
  },
  summaryTitle: { marginBottom: 8, fontSize: 11.5, fontWeight: 700, color: blue },
  metaRow: { flexDirection: "row" },
  metaColumn: { width: "33.333%", paddingRight: 8 },
  metaColumnBorder: { borderRightWidth: 0.6, borderRightColor: border },
  metaColumnMiddle: { paddingLeft: 10 },
  metaColumnLast: { paddingLeft: 10, paddingRight: 0 },
  metaLabel: { marginBottom: 2, fontSize: 7.75, fontWeight: 700, letterSpacing: 0.5, color: muted, textTransform: "uppercase" },
  metaValue: { fontSize: 10, fontWeight: 700, color: blue },

  // Reusable content sections.
  section: { marginTop: 16 },
  sectionHeader: { marginBottom: 7, flexDirection: "row", alignItems: "center" },
  sectionMarker: { width: 4, height: 15, marginRight: 7, borderRadius: 2, backgroundColor: orange },
  heading: { fontSize: 12, fontWeight: 700, color: blue },
  body: { paddingLeft: 11 },
  paragraph: { marginBottom: 3 },
  overviewCard: {
    borderLeftWidth: 2.5,
    borderLeftColor: orange,
    backgroundColor: orangeSoft,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  tags: { marginTop: 3, flexDirection: "row", flexWrap: "wrap" },
  tag: {
    marginRight: 5,
    marginBottom: 5,
    paddingVertical: 2.5,
    paddingHorizontal: 6,
    borderWidth: 0.6,
    borderColor: border,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    fontSize: 8.25,
    color: blue,
  },

  // Reflection: completion time plus two compact cards.
  reflectionSection: { marginTop: 10 },
  reflectionHeading: { flex: 1, fontSize: 12, fontWeight: 700, color: blue },
  reflectionDuration: { fontSize: 8.5, fontWeight: 700, color: orange },
  reflectionRow: { paddingLeft: 11, flexDirection: "row" },
  reflectionCard: {
    width: "49%",
    borderWidth: 0.65,
    borderColor: border,
    borderRadius: 4,
    padding: 6,
    backgroundColor: "#fafbfd",
  },
  reflectionCardRight: { marginLeft: "2%" },
  reflectionLabel: { marginBottom: 2, fontSize: 8.5, fontWeight: 700, color: blue },
  reflectionText: { fontSize: 8.75, lineHeight: 1.35, color: text },

  // Resource summary table.
  resourceTable: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderWidth: 0.65,
    borderColor: border,
    borderRadius: 4,
    backgroundColor: "#f7f9fc",
    padding: 4,
  },
  resourceItem: {
    width: "33.333%",
    minHeight: 35,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  resourceLabel: { marginBottom: 1, fontSize: 7.25, fontWeight: 700, letterSpacing: 0.3, color: muted, textTransform: "uppercase" },
  resourceValue: { fontSize: 8.25, fontWeight: 700, lineHeight: 1.25, color: text },

  // Task pages.
  stepSection: { marginTop: 4 },
  stepHeader: { marginBottom: 7, flexDirection: "row", alignItems: "center" },
  stepNumber: { marginRight: 8 },
  stepHeading: { flex: 1, fontSize: 14, fontWeight: 700, color: blue },
  imageFrame: {
    padding: 5,
    borderWidth: 0.7,
    borderColor: border,
    borderRadius: 4,
    backgroundColor: "#f7f9fc",
  },
  image: { width: "100%", maxHeight: 488, objectFit: "contain" },
  imageCaption: { marginTop: 4, textAlign: "center", fontSize: 7.75, fontStyle: "italic", color: muted },
  answerCard: {
    marginTop: 9,
    borderLeftWidth: 2.5,
    borderLeftColor: orange,
    backgroundColor: orangeSoft,
    paddingVertical: 7,
    paddingHorizontal: 9,
  },
  answerLabel: { marginBottom: 2, fontSize: 7.75, fontWeight: 700, letterSpacing: 0.45, color: orange, textTransform: "uppercase" },
  question: { marginBottom: 5, fontSize: 9, fontStyle: "italic", color: muted },
  answerText: { fontSize: 9.75, color: text },

  // Footer: a rule, portal link on the left and page number on the right.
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

type ParagraphStyle = typeof styles.reflectionText | typeof styles.answerText;

function Paragraphs({ text: value, style }: { text: string; style?: ParagraphStyle }) {
  return (
    <>
      {value
        .split(/\n+/)
        .filter((part) => part.trim())
        .map((part, index) => (
          <Text key={index} style={[styles.paragraph, style]}>
            {part.trim()}
          </Text>
        ))}
    </>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionMarker} />
      <Text style={styles.heading}>{children}</Text>
    </View>
  );
}

function Tags({ values }: { values: string[] }) {
  return (
    <View style={styles.tags}>
      {values.map((value) => (
        <Text key={value} style={styles.tag}>
          {value}
        </Text>
      ))}
    </View>
  );
}

function Reflection({ writeUp }: { writeUp: ProjectWriteUp }) {
  return (
    <View style={[styles.section, styles.reflectionSection]} wrap={false}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionMarker} />
        <Text style={styles.reflectionHeading}>Project reflection</Text>
        <Text style={styles.reflectionDuration}>{writeUp.minutes} min</Text>
      </View>
      <View style={styles.reflectionRow}>
        <View style={styles.reflectionCard}>
          <Text style={styles.reflectionLabel}>Most challenging</Text>
          <Paragraphs text={writeUp.hardest} style={styles.reflectionText} />
        </View>
        <View style={[styles.reflectionCard, styles.reflectionCardRight]}>
          <Text style={styles.reflectionLabel}>Most rewarding</Text>
          <Paragraphs text={writeUp.rewarding} style={styles.reflectionText} />
        </View>
      </View>
    </View>
  );
}

function Resources({ project }: { project: CompletedProject }) {
  return (
    <View style={styles.section} wrap={false}>
      <SectionHeading>What I built</SectionHeading>
      <View style={[styles.body, styles.resourceTable]}>
        {project.resources.map((resource) => (
          <View key={resource.label} style={styles.resourceItem}>
            <Text style={styles.resourceLabel}>{resource.label}</Text>
            <Text style={styles.resourceValue}>{resource.value}</Text>
          </View>
        ))}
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

        <Text style={styles.eyebrow}>Portfolio project</Text>
        <Text style={styles.title}>{project.projectTitle}</Text>
        <Text style={styles.author}>
          {profile.displayName}
          {profile.headline ? `  ·  ${profile.headline}` : ""}
        </Text>
        <Text style={[styles.pill, styles.badge]}>Completed in a simulated environment</Text>

        <View style={styles.summaryCard} wrap={false}>
          <Text style={styles.summaryTitle}>Project at a glance</Text>
          <View style={styles.metaRow}>
            <View style={[styles.metaColumn, styles.metaColumnBorder]}>
              <Text style={styles.metaLabel}>Cloud</Text>
              <Text style={styles.metaValue}>{project.providerName}</Text>
            </View>
            <View style={[styles.metaColumn, styles.metaColumnBorder, styles.metaColumnMiddle]}>
              <Text style={styles.metaLabel}>Primary service</Text>
              <Text style={styles.metaValue}>{project.serviceName}</Text>
            </View>
            <View style={[styles.metaColumn, styles.metaColumnLast]}>
              <Text style={styles.metaLabel}>Completed</Text>
              <Text style={styles.metaValue}>{formatDate(project.completedAt)}</Text>
            </View>
          </View>
        </View>

        {writeUp && (
          <>
            <View style={styles.section} wrap={false}>
              <SectionHeading>Project overview</SectionHeading>
              <View style={[styles.body, styles.overviewCard]}>
                <Paragraphs text={writeUp.intro} />
              </View>
            </View>

            <View style={styles.section} wrap={false}>
              <SectionHeading>Tools and concepts</SectionHeading>
              <View style={styles.body}>
                <Text style={styles.metaLabel}>Services used</Text>
                <Tags values={writeUp.services} />
                <Text style={styles.metaLabel}>Skills practised</Text>
                <Tags values={writeUp.concepts} />
              </View>
            </View>

            <Resources project={project} />
            <Reflection writeUp={writeUp} />

            {writeUp.sections.map((section, index) => {
              const image = section.imageKey ? images[section.imageKey] : undefined;
              return (
                <View key={section.taskId} style={styles.stepSection} break={Boolean(image)} wrap>
                  <View style={styles.stepHeader} wrap={false}>
                    <Text style={[styles.pill, styles.stepNumber]}>Step {index + 1}</Text>
                    <Text style={styles.stepHeading}>{section.heading}</Text>
                  </View>
                  {image && (
                    <View style={styles.imageFrame} wrap={false}>
                      <PdfImage src={image} style={styles.image} />
                      <Text style={styles.imageCaption}>Screenshot captured after completing this step</Text>
                    </View>
                  )}
                  <View style={styles.answerCard} wrap={false}>
                    <Text style={styles.answerLabel}>What I learned</Text>
                    <Text style={styles.question}>{section.question}</Text>
                    <Paragraphs text={section.answer} style={styles.answerText} />
                  </View>
                </View>
              );
            })}
          </>
        )}

        {!writeUp && <Resources project={project} />}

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
