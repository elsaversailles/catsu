/**
 * Captures a screenshot of part of the simulator as a JPEG data URL.
 * Returns null instead of throwing, so a failed capture never blocks a lab.
 */
export async function captureElement(element: HTMLElement): Promise<string | null> {
  try {
    const { toJpeg } = await import("html-to-image");
    return await toJpeg(element, {
      quality: 0.82,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
      backgroundColor: "#f5f5f5",
      filter: (node) => !(node instanceof HTMLElement && node.dataset.captureExclude === "true"),
    });
  } catch {
    return null;
  }
}

/** The open dialog when there is one, otherwise the console's main area. */
export function captureTarget(): HTMLElement | null {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  return dialog ?? document.querySelector<HTMLElement>('[data-capture="main"]');
}
