"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { imageStore } from "@/lib/image-store";
import { authClient } from "./auth-client";
import { downloadImage, uploadImage } from "./images-api";
import { clearLocalAccountData, readLocalLabSnapshots } from "./local-data";
import { pushDirtySnapshots } from "./progress-api";

const SIGN_OUT_PUSH_MS = 3000;

export interface AccountUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface AccountValue {
  status: "loading" | "signed-in" | "signed-out";
  user: AccountUser | null;
  signIn: () => Promise<void>;
  /**
   * Sends unsynced labs, signs out, then removes this browser's copies of account data.
   * Resolves false (and stays signed in) when some progress could not be sent;
   * call again with `force` to sign out anyway.
   */
  signOut: (options?: { force?: boolean }) => Promise<boolean>;
}

const signedOut: AccountValue = {
  status: "signed-out",
  user: null,
  signIn: async () => {},
  signOut: async () => true,
};

const AccountContext = createContext<AccountValue>(signedOut);

/** Without an AccountProvider (existing tests, isolated components) the visitor is signed out. */
export function useAccount(): AccountValue {
  return useContext(AccountContext);
}

async function signIn() {
  await authClient.signIn.social({
    provider: "google",
    callbackURL: `${window.location.pathname}${window.location.search}`,
  });
}

async function signOut(options?: { force?: boolean }): Promise<boolean> {
  if (!options?.force && !(await pushDirtySnapshots(readLocalLabSnapshots(), SIGN_OUT_PUSH_MS))) {
    return false;
  }
  await authClient.signOut();
  await clearLocalAccountData();
  return true;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const sessionUser = data?.user;
  const signedIn = Boolean(sessionUser);
  useEffect(() => {
    imageStore.setRemote(signedIn ? { get: downloadImage, put: uploadImage } : null);
    return () => imageStore.setRemote(null);
  }, [signedIn]);
  const value = useMemo<AccountValue>(() => {
    if (sessionUser) {
      return {
        status: "signed-in",
        user: {
          id: sessionUser.id,
          name: sessionUser.name,
          email: sessionUser.email,
          image: sessionUser.image ?? null,
        },
        signIn,
        signOut,
      };
    }
    return { status: isPending ? "loading" : "signed-out", user: null, signIn, signOut };
  }, [sessionUser, isPending]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}