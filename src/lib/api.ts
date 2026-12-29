export interface ApiModeStatus {
  mode: "live" | "demo";
  configured: boolean;
  baseUrl: string;
  creditCostPerTryOn: number;
  freeAccountCredits: number;
}

export interface UploadedImageRef {
  id: string;
  expiresAt: string;
  mode: "live" | "demo";
}

export interface TryOnResult {
  id: string;
  status: "pending" | "success" | "failed";
  resultUrl: string | null;
  message?: string;
  mode: "live" | "demo";
  cached?: boolean;
  creditsCharged: number;
  idempotencyKey: string;
  aiDisclosure: string;
}

export async function fetchApiStatus(): Promise<ApiModeStatus> {
  const res = await fetch("/api/status");
  if (!res.ok) throw new Error("Unable to reach CutBefore API.");
  return (await res.json()) as ApiModeStatus;
}

export async function uploadImage(dataUrl: string, filename: string): Promise<UploadedImageRef> {
  const res = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl, filename }),
  });
  const data = (await res.json()) as UploadedImageRef & { error?: string; code?: string };
  if (!res.ok) {
    throw new Error(data.error || "Image upload failed.");
  }
  return data;
}

export async function startTryOn(payload: {
  personImageId?: string;
  personImageUrl?: string;
  garmentImageId?: string;
  garmentImageUrl?: string;
  garmentSlug?: string;
  title?: string;
  consent: boolean;
}): Promise<TryOnResult> {
  const res = await fetch("/api/tryon", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as TryOnResult & { error?: string; code?: string };
  if (!res.ok) {
    throw new Error(data.error || "Could not start virtual fitting.");
  }
  return data;
}

export async function pollTryOnUntilDone(
  jobId: string,
  idempotencyKey: string,
  onTick?: (elapsedSec: number) => void,
): Promise<TryOnResult> {
  const started = Date.now();
  const maxWaitMs = 95_000;

  while (Date.now() - started < maxWaitMs) {
    const res = await fetch(
      `/api/tryon-status?id=${encodeURIComponent(jobId)}&key=${encodeURIComponent(idempotencyKey)}`,
    );
    const data = (await res.json()) as TryOnResult & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Failed to check fitting status.");
    }
    if (data.status === "success" || data.status === "failed") {
      return data;
    }
    const elapsedSec = Math.max(1, Math.round((Date.now() - started) / 1000));
    onTick?.(elapsedSec);
    await new Promise((r) => setTimeout(r, 1200));
  }

  throw new Error("The fitting took longer than expected. Please try again — failed try-ons are auto-refunded.");
}
