"use client";

/**
 * State shared between a console and the simulated phone: the authenticator
 * accounts on the phone, and the QR code (if any) currently on the console's
 * screen for the phone's camera to find.
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { OtpAccount } from "@/lib/console/totp";

interface PhoneContextValue {
  accounts: OtpAccount[];
  /** Adds an account, or updates its label when the secret is already on the phone. */
  addAccount: (account: OtpAccount) => void;
  /** The otpauth:// link of the QR code on screen, or null. */
  visibleQr: string | null;
  /** Called by a QR code while it is on screen. Returns the cleanup. */
  registerQr: (payload: string) => () => void;
  /** Whether the phone is out on screen. */
  open: boolean;
  setOpen: (open: boolean) => void;
}

const PhoneContext = createContext<PhoneContextValue | null>(null);

export function PhoneProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState<OtpAccount[]>([]);
  const [visibleQr, setVisibleQr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const addAccount = useCallback((account: OtpAccount) => {
    setAccounts((current) =>
      current.some((item) => item.secret === account.secret)
        ? current.map((item) => (item.secret === account.secret ? account : item))
        : [...current, account],
    );
  }, []);

  const registerQr = useCallback((payload: string) => {
    setVisibleQr(payload);
    return () => setVisibleQr((current) => (current === payload ? null : current));
  }, []);

  const value = useMemo(
    () => ({ accounts, addAccount, visibleQr, registerQr, open, setOpen }),
    [accounts, addAccount, visibleQr, registerQr, open],
  );
  return <PhoneContext.Provider value={value}>{children}</PhoneContext.Provider>;
}

/** The phone's state, or null when the console has no phone. */
export function usePhone(): PhoneContextValue | null {
  return useContext(PhoneContext);
}
