"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account/account-provider";

const controlClass =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-[#4b607a] hover:bg-[#e8eef8] hover:text-[#142d4e]";

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.82-.07-1.6-.21-2.36H12v4.47h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.27-2.09 3.57-5.17 3.57-8.73Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3A7.2 7.2 0 0 1 12 19.2a7.2 7.2 0 0 1-6.76-4.97H1.24v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.24 14.23a7.2 7.2 0 0 1 0-4.46V6.68H1.24a12 12 0 0 0 0 10.64l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.76 0 3.34.61 4.59 1.8l3.43-3.43A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.24 6.68l4 3.09A7.2 7.2 0 0 1 12 4.8Z"
      />
    </svg>
  );
}

function initialsOf(name: string) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}

export function AccountMenu() {
  const { status, user, signIn, signOut } = useAccount();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  if (status === "loading") {
    // Fixed size so the header does not jump when the session arrives.
    return <span aria-hidden="true" className="ml-1 inline-block h-11 w-24 rounded-full bg-[#e8eef8]" />;
  }

  if (status === "signed-out" || !user) {
    return (
      <button type="button" onClick={() => void signIn()} className={controlClass}>
        <GoogleMark />
        Sign in
      </button>
    );
  }

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.name}`}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-11 items-center justify-center rounded-full"
      >
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google avatar; a plain img avoids remotePatterns config
          <img
            src={user.image}
            alt=""
            referrerPolicy="no-referrer"
            className="size-9 rounded-full border border-[#d7e2f2] object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-full bg-[#2453d4]/10 text-xs font-semibold text-[#1d42b0]"
          >
            {initialsOf(user.name)}
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-[#d7e2f2] bg-white p-2 shadow-lg"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold text-[#142d4e]">{user.name}</p>
            <p className="truncate text-xs text-[#4b607a]">{user.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              close();
              void (async () => {
                if ((await signOut()) === false && window.confirm("Some progress hasn't reached your account yet. Sign out anyway?")) {
                  await signOut({ force: true });
                }
              })();
            }}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#142d4e] hover:bg-[#e8eef8]"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}