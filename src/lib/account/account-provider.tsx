"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { authClient } from "./auth-client";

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
  signOut: () => Promise<void>;
}

const signedOut: AccountValue = {
  status: "signed-out",
  user: null,
  signIn: async () => {},
  signOut: async () => {},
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

async function signOut() {
  await authClient.signOut();
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const sessionUser = data?.user;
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