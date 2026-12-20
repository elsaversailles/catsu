"use client";

import qrcode from "qrcode-generator";
import { useEffect, useMemo } from "react";
import { usePhone } from "./phone-context";

/** Quiet zone around the code, in modules. The QR spec asks for 4. */
const QUIET_ZONE = 4;

/** A real, scannable QR code for `payload`, drawn as one SVG path. */
export function QrSvg({ payload, size, label }: { payload: string; size: number; label?: string }) {
  const { path, modules } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(payload);
    code.make();
    const count = code.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (code.isDark(row, col)) {
          d += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
        }
      }
    }
    return { path: d, modules: count + QUIET_ZONE * 2 };
  }, [payload]);

  return (
    <svg
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      viewBox={`0 0 ${modules} ${modules}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      style={{ display: "block", background: "#fff" }}
    >
      <path d={path} fill="#000" />
    </svg>
  );
}

/** A QR code on the console's screen. While it is mounted, the phone's camera can find it. */
export function ScannableQr({ payload, size = 176 }: { payload: string; size?: number }) {
  const registerQr = usePhone()?.registerQr;
  useEffect(() => registerQr?.(payload), [registerQr, payload]);
  return (
    <div style={{ width: size, height: size, border: "1px solid #d1d5db", borderRadius: 4, overflow: "hidden" }}>
      <QrSvg payload={payload} size={size - 2} label="QR code for the authenticator app" />
    </div>
  );
}
