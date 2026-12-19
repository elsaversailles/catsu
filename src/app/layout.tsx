import type { Metadata } from "next";
import { Geist_Mono, Inter, Plus_Jakarta_Sans } from "next/font/google";
import { AccountProvider } from "@/lib/account/account-provider";
import { PortfolioProvider } from "@/lib/portfolio-store";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Portfolio Labs by Tutorials Dojo | Build your first cloud project",
    template: "%s | Portfolio Labs by Tutorials Dojo",
  },
  description:
    "Complete beginner cloud projects in your browser and turn each one into a portfolio page. No cloud account or credit card needed.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jakarta.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-[#f5f5f5] text-[#142d4e]">
        <AccountProvider>
          <PortfolioProvider>{children}</PortfolioProvider>
        </AccountProvider>
      </body>
    </html>
  );
}
