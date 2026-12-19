import { IMAGE_UPLOAD_MAX_BYTES } from "@/lib/image-store";

const imageUrl = (key: string) => `/api/images/${encodeURIComponent(key)}`;

function toDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

/** The screenshot saved in the account, as a data URL, or null when there is none. */
export async function downloadImage(key: string): Promise<string | null> {
  try {
    const response = await fetch(imageUrl(key));
    return response.ok ? await toDataUrl(await response.blob()) : null;
  } catch {
    return null;
  }
}

/** Only JPEGs up to 1 MB are accepted by the server; anything else is skipped. */
export async function uploadImage(key: string, dataUrl: string): Promise<boolean> {
  if (!dataUrl.startsWith("data:image/jpeg")) {
    return false;
  }
  try {
    const blob = await (await fetch(dataUrl)).blob();
    if (blob.size > IMAGE_UPLOAD_MAX_BYTES) {
      return false;
    }
    const response = await fetch(imageUrl(key), {
      method: "PUT",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
    });
    return response.ok;
  } catch {
    return false;
  }
}