"use client";

/**
 * A simulated Android phone that floats at the bottom left of the console.
 * It is not part of the lab. It stands in for the phone a learner would hold,
 * so they can install an authenticator app and scan the console's QR code.
 * Excluded from the lab's screenshots.
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { parseOtpauthUri, secondsLeft, TOTP_STEP_SECONDS, totpCode } from "@/lib/console/totp";
import { usePhone } from "./phone-context";
import { QrSvg } from "./qr-code";

type Screen = "home" | "authenticator" | "scan";

/** The current time, refreshed every second. */
function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const iconProps = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/* ---------------------------------------------------------------------- */
/* Android chrome                                                         */
/* ---------------------------------------------------------------------- */

function StatusBar({ light }: { light: boolean }) {
  const now = useNow();
  const time = new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <div className={`flex items-center justify-between px-5 pb-1 pt-2.5 text-[12px] font-medium ${light ? "text-white" : "text-[#1f1f1f]"}`}>
      <span>{time}</span>
      <span className="flex items-center gap-1.5">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 20 .6 8.3a16 16 0 0 1 22.8 0L12 20Z" />
        </svg>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M2 22h20V2L2 22Z" />
        </svg>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16 4h-1.5V2h-5v2H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z" />
        </svg>
      </span>
    </div>
  );
}

function NavBar({ onBack, onHome }: { onBack: () => void; onHome: () => void }) {
  const button = "grid h-9 w-14 place-items-center rounded-full text-white/85 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";
  return (
    <nav aria-label="Phone navigation" className="flex items-center justify-around bg-black py-1.5">
      <button type="button" aria-label="Back" onClick={onBack} className={button}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20 3v18L4 12 20 3Z" />
        </svg>
      </button>
      <button type="button" aria-label="Home" onClick={onHome} className={button}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <circle cx="12" cy="12" r="8" />
        </svg>
      </button>
      <button type="button" aria-label="Recents (not part of this lab)" disabled className={`${button} cursor-not-allowed opacity-40`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="3" />
        </svg>
      </button>
    </nav>
  );
}

/* ---------------------------------------------------------------------- */
/* Home screen                                                            */
/* ---------------------------------------------------------------------- */

function AppIcon({
  label,
  color,
  glyph,
  onOpen,
}: {
  label: string;
  color: string;
  glyph: ReactNode;
  onOpen?: () => void;
}) {
  const disabled = !onOpen;
  const name = disabled ? `${label} (not part of this lab)` : label;
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={disabled}
      aria-label={name}
      title={name}
      className={`flex flex-col items-center gap-1.5 rounded-xl px-0.5 py-1 text-[10.5px] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${disabled ? "cursor-not-allowed opacity-60" : "hover:bg-white/10"}`}
    >
      <span className="grid h-12 w-12 place-items-center rounded-[14px] text-white shadow-md" style={{ background: color }}>
        {glyph}
      </span>
      <span aria-hidden="true" className="text-[11px] leading-tight">
        {label}
      </span>
    </button>
  );
}

function HomeScreen({ onOpenAuthenticator }: { onOpenAuthenticator: () => void }) {
  const now = useNow();
  const date = new Date(now);
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#1b3a6b] via-[#2a2f6e] to-[#3b2a63] px-4 pb-4 text-white">
      <div className="mt-6 text-center">
        <p className="text-[56px] font-light leading-none tracking-tight">
          {date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "")}
        </p>
        <p className="mt-2 text-[13px] text-white/85">
          {date.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}
        </p>
      </div>
      <div className="mt-auto grid grid-cols-3 gap-y-4">
        <AppIcon
          label="Authenticator"
          color="#1a73e8"
          onOpen={onOpenAuthenticator}
          glyph={
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-9-9" />
              <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
            </svg>
          }
        />
        <AppIcon
          label="Messages"
          color="#34a853"
          glyph={
            <svg {...iconProps} width={24} height={24}>
              <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
            </svg>
          }
        />
        <AppIcon
          label="Browser"
          color="#ea4335"
          glyph={
            <svg {...iconProps} width={24} height={24}>
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
            </svg>
          }
        />
        <AppIcon
          label="Settings"
          color="#5f6368"
          glyph={
            <svg {...iconProps} width={24} height={24}>
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
            </svg>
          }
        />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Authenticator app                                                      */
/* ---------------------------------------------------------------------- */

function Countdown({ seconds }: { seconds: number }) {
  const radius = 11;
  const circumference = 2 * Math.PI * radius;
  const low = seconds <= 5;
  return (
    <span className="relative grid h-9 w-9 shrink-0 place-items-center" role="img" aria-label={`${seconds} seconds until the next code`}>
      <svg width="36" height="36" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r={radius} fill="none" stroke="#e3e7ee" strokeWidth="3" />
        <circle
          cx="14"
          cy="14"
          r={radius}
          fill="none"
          stroke={low ? "#d93025" : "#1a73e8"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - seconds / TOTP_STEP_SECONDS)}
          transform="rotate(-90 14 14)"
        />
      </svg>
      <span aria-hidden="true" className={`absolute text-[10px] font-medium ${low ? "text-[#d93025]" : "text-[#3c4043]"}`}>
        {seconds}
      </span>
    </span>
  );
}

function AuthenticatorScreen({ onAddAccount }: { onAddAccount: () => void }) {
  const accounts = usePhone()?.accounts ?? [];
  const now = useNow();
  return (
    <div className="relative flex h-full flex-col bg-[#f8f9fc] text-[#1f1f1f]">
      <h2 className="bg-white px-4 py-3 text-[17px] font-medium shadow-sm">Authenticator</h2>
      {accounts.length === 0 ? (
        <div className="grid flex-1 place-items-center px-8 text-center">
          <div>
            <p className="text-[15px] font-medium">No accounts yet</p>
            <p className="mt-1.5 text-[12.5px] leading-5 text-[#5f6368]">
              Tap the plus button, then point the camera at the QR code on your screen.
            </p>
          </div>
        </div>
      ) : (
        <ul className="flex-1 overflow-y-auto">
          {accounts.map((account) => {
            const code = totpCode(account.secret, now);
            return (
              <li
                key={account.secret}
                aria-label={`${account.issuer} ${account.account}`}
                className="flex items-center justify-between gap-3 border-b border-[#e3e7ee] bg-white px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-[#3c4043]">{account.issuer}</p>
                  <p className="truncate text-[11.5px] text-[#5f6368]">{account.account}</p>
                  <p className="mt-1 text-[28px] leading-8 tracking-wider text-[#1a73e8] tabular-nums">
                    {`${code.slice(0, 3)} ${code.slice(3)}`}
                  </p>
                </div>
                <Countdown seconds={secondsLeft(now)} />
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        aria-label="Add account"
        onClick={onAddAccount}
        className="absolute bottom-4 right-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#1a73e8] text-white shadow-lg hover:bg-[#1765cc] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a73e8]"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  );
}

/** How long the camera "looks" at a QR code before the app adds the account. */
const SCAN_DELAY_MS = 1100;

function ScanScreen({ onDone }: { onDone: () => void }) {
  const phone = usePhone();
  const addAccount = phone?.addAccount;
  const payload = phone?.visibleQr ?? null;
  const account = useMemo(() => (payload ? parseOtpauthUri(payload) : null), [payload]);

  useEffect(() => {
    if (!account || !addAccount) {
      return;
    }
    const timer = window.setTimeout(() => {
      addAccount(account);
      onDone();
    }, SCAN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [account, addAccount, onDone]);

  const corner = "absolute h-6 w-6 border-white";
  let status = "Looking for a QR code…";
  let hint = "Open the Set up device step in the console so a QR code is on your screen.";
  if (payload && account) {
    status = "QR code found";
    hint = "Adding the account…";
  } else if (payload) {
    status = "Not an authenticator QR code";
    hint = "This code isn't a setup link for an authenticator app.";
  }

  return (
    <div className="flex h-full flex-col bg-[#0b0d10] text-white">
      <h2 className="px-4 py-3 text-[16px] font-medium">Scan a QR code</h2>
      <div className="grid flex-1 place-items-center bg-[radial-gradient(circle_at_50%_45%,#232a33,#0b0d10_70%)]">
        <div className="relative grid h-[200px] w-[200px] place-items-center">
          <span className={`${corner} left-0 top-0 rounded-tl-lg border-l-4 border-t-4`} />
          <span className={`${corner} right-0 top-0 rounded-tr-lg border-r-4 border-t-4`} />
          <span className={`${corner} bottom-0 left-0 rounded-bl-lg border-b-4 border-l-4`} />
          <span className={`${corner} bottom-0 right-0 rounded-br-lg border-b-4 border-r-4`} />
          {payload && <QrSvg payload={payload} size={148} />}
        </div>
      </div>
      <div className="px-5 pb-5 pt-3 text-center" aria-live="polite">
        <p className="text-[14px] font-medium">{status}</p>
        <p className="mt-1 text-[12px] leading-5 text-white/80">{hint}</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* The floating phone                                                     */
/* ---------------------------------------------------------------------- */

/** The button that takes the phone out or puts it away. Lives in the lab guide, outside the console. */
export function PhoneToggleButton() {
  const phone = usePhone();
  if (!phone) {
    return null;
  }
  const { open, setOpen } = phone;
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-controls="simulated-phone"
      className="inline-flex items-center gap-2 rounded-full border border-[#bfd0e7] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#2453d4] hover:border-[#2453d4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2453d4]"
    >
      <svg {...iconProps} width={16} height={16}>
        <rect x="6" y="2" width="12" height="20" rx="2.5" />
        <path d="M11 18h2" />
      </svg>
      {open ? "Hide MFA phone" : "Open MFA phone"}
    </button>
  );
}

export function PhoneOverlay() {
  const phone = usePhone();
  const open = phone?.open ?? false;
  const [screen, setScreen] = useState<Screen>("home");
  const goHome = useCallback(() => setScreen("home"), []);
  const goAuthenticator = useCallback(() => setScreen("authenticator"), []);
  const goScan = useCallback(() => setScreen("scan"), []);
  const goBack = useCallback(() => setScreen((current) => (current === "scan" ? "authenticator" : "home")), []);

  if (!open) {
    return null;
  }

  return (
    <section
      id="simulated-phone"
      role="region"
      aria-label="Phone"
      data-capture-exclude="true"
      className="fixed bottom-4 left-3 z-[3000] flex h-[min(580px,calc(100vh-2rem))] w-[264px] flex-col overflow-hidden rounded-[30px] border-[6px] border-[#0b0d10] bg-black shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
    >
      <div className={screen === "home" ? "bg-[#1b3a6b]" : screen === "scan" ? "bg-[#0b0d10]" : "bg-white"}>
        <StatusBar light={screen !== "authenticator"} />
      </div>
      <div className="min-h-0 flex-1">
        {screen === "home" && <HomeScreen onOpenAuthenticator={goAuthenticator} />}
        {screen === "authenticator" && <AuthenticatorScreen onAddAccount={goScan} />}
        {screen === "scan" && <ScanScreen onDone={goAuthenticator} />}
      </div>
      <NavBar onBack={goBack} onHome={goHome} />
    </section>
  );
}
