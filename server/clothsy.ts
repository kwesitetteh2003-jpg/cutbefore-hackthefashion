import crypto from "node:crypto";

export const CLOTHSY_BASE_URL = "https://api.clothsyai.fabricvton.com/api/v1";
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB official Clothsy limit
export const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png"]);

export interface ClothsyModeInfo {
  mode: "live" | "demo";
  configured: boolean;
  baseUrl: string;
  creditCostPerTryOn: number;
  freeAccountCredits: number;
}

export interface UploadResult {
  id: string;
  expiresAt: string;
  mode: "live" | "demo";
  reused?: boolean;
}

export interface CreateTryOnInput {
  personImageId?: string;
  personImageUrl?: string;
  garmentImageId?: string;
  garmentImageUrl?: string;
  garmentSlug?: string;
  title?: string;
  consent: boolean;
  idempotencyKey?: string;
}

export interface TryOnJob {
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

export class ClothsyApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ClothsyApiError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const DEMO_RESULTS: Record<string, string> = {
  "osu-ankara-kaba": "/studio/fit-kaba.jpg",
  "asante-royal-kente": "/studio/fit-kente.jpg",
  "accra-linen-kaftan": "/studio/fit-kaftan.jpg",
  "cape-coast-batik-jumpsuit": "/studio/fit-jumpsuit.jpg",
};

interface DemoJobState {
  id: string;
  createdAt: number;
  readyAt: number;
  resultUrl: string;
  idempotencyKey: string;
}

// In-memory cache & demo job registry (per server instance)
const resultCacheByIdempotency = new Map<string, TryOnJob>();
const demoJobs = new Map<string, DemoJobState>();

export function clearClothsyCaches(): void {
  resultCacheByIdempotency.clear();
  demoJobs.clear();
}

export function getClothsyApiKey(): string | null {
  const raw = process.env.CLOTHSY_API_KEY?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function getApiMode(): ClothsyModeInfo {
  const configured = Boolean(getClothsyApiKey());
  return {
    mode: configured ? "live" : "demo",
    configured,
    baseUrl: CLOTHSY_BASE_URL,
    creditCostPerTryOn: 1,
    freeAccountCredits: 20,
  };
}

/**
 * Builds a Clothsy-compliant Idempotency-Key (8-128 chars, [A-Za-z0-9_-]).
 * Deterministic on person + garment + title so duplicate clicks never double-charge.
 */
export function buildIdempotencyKey(personRef: string, garmentRef: string, title?: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${personRef}::${garmentRef}::${(title ?? "").trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 40);
  return `cb_${hash}`;
}

export function sanitizeGarmentTitle(title?: string): string | undefined {
  if (!title) return undefined;
  const cleaned = title.replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, 120);
}

export function validateImageUpload(bytes: Uint8Array, mimeType: string): void {
  const normalized = mimeType.toLowerCase().split(";")[0].trim();
  if (!ALLOWED_MIME_TYPES.has(normalized)) {
    throw new ClothsyApiError(
      400,
      "UNSUPPORTED_IMAGE",
      "Only JPEG and PNG images are supported by Clothsy AI.",
    );
  }
  if (bytes.byteLength === 0) {
    throw new ClothsyApiError(400, "EMPTY_IMAGE", "Uploaded image file is empty.");
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new ClothsyApiError(
      413,
      "IMAGE_TOO_LARGE",
      "Image exceeds Clothsy AI's 4 MB limit. Please resize to ~1600 px and retry.",
    );
  }
}

export async function uploadImageToClothsy(
  bytes: Uint8Array,
  mimeType: string,
  filename = "photo.jpg",
  fetchImpl: typeof fetch = fetch,
): Promise<UploadResult> {
  validateImageUpload(bytes, mimeType);
  const apiKey = getClothsyApiKey();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  if (!apiKey) {
    const digest = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 24);
    return {
      id: `demo_img_${digest}`,
      expiresAt,
      mode: "demo",
    };
  }

  const form = new FormData();
  const normalizedMime = mimeType.toLowerCase().includes("png") ? "image/png" : "image/jpeg";
  const blob = new Blob([new Uint8Array(bytes)], { type: normalizedMime });
  form.append("file", blob, filename);

  const res = await fetchImpl(`${CLOTHSY_BASE_URL}/images`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  if (!res.ok) {
    await throwParsedClothsyError(res);
  }

  const data = (await res.json()) as { id: string; expiresAt: string };
  return {
    id: data.id,
    expiresAt: data.expiresAt,
    mode: "live",
  };
}

export async function createTryOnJob(
  input: CreateTryOnInput,
  fetchImpl: typeof fetch = fetch,
): Promise<TryOnJob> {
  if (input.consent !== true) {
    throw new ClothsyApiError(
      400,
      "CONSENT_REQUIRED",
      "Explicit adult consent is required before processing any try-on image.",
    );
  }

  const personRef = input.personImageId || input.personImageUrl;
  const garmentRef = input.garmentImageId || input.garmentImageUrl || input.garmentSlug;

  if (!personRef) {
    throw new ClothsyApiError(400, "MISSING_PERSON_IMAGE", "A client photo is required.");
  }
  if (!garmentRef) {
    throw new ClothsyApiError(400, "MISSING_GARMENT_IMAGE", "A garment style image is required.");
  }

  const title = sanitizeGarmentTitle(input.title);
  const idempotencyKey =
    input.idempotencyKey && /^[A-Za-z0-9_-]{8,128}$/.test(input.idempotencyKey)
      ? input.idempotencyKey
      : buildIdempotencyKey(personRef, garmentRef, title);

  const cached = resultCacheByIdempotency.get(idempotencyKey);
  if (cached && cached.status === "success" && cached.resultUrl) {
    return {
      ...cached,
      cached: true,
      creditsCharged: 0,
    };
  }

  const apiKey = getClothsyApiKey();

  if (!apiKey) {
    const id = `demo_tryon_${crypto.randomUUID().slice(0, 12)}`;
    const fallbackUrl =
      (input.garmentSlug && DEMO_RESULTS[input.garmentSlug]) || "/studio/fit-kaba.jpg";
    const now = Date.now();
    demoJobs.set(id, {
      id,
      createdAt: now,
      readyAt: now + 1600,
      resultUrl: fallbackUrl,
      idempotencyKey,
    });
    return {
      id,
      status: "pending",
      resultUrl: null,
      mode: "demo",
      creditsCharged: 0,
      idempotencyKey,
      aiDisclosure: "Interactive Demo Mode — simulated studio preview. Set CLOTHSY_API_KEY on the server for live Clothsy AI try-ons.",
    };
  }

  const body: Record<string, unknown> = { consent: true };
  if (input.personImageId) body.personImageId = input.personImageId;
  else if (input.personImageUrl) body.personImageUrl = input.personImageUrl;

  if (input.garmentImageId) body.garmentImageId = input.garmentImageId;
  else if (input.garmentImageUrl) body.garmentImageUrl = input.garmentImageUrl;

  if (title) body.title = title;

  const res = await fetchImpl(`${CLOTHSY_BASE_URL}/tryons`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Idempotency-Key": idempotencyKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    await throwParsedClothsyError(res);
  }

  const data = (await res.json()) as { id: string; status: "pending" | "success" | "failed"; resultUrl?: string | null };
  return {
    id: data.id,
    status: data.status ?? "pending",
    resultUrl: data.resultUrl ?? null,
    mode: "live",
    creditsCharged: 1,
    idempotencyKey,
    aiDisclosure: "AI-generated fitting preview powered by Clothsy AI Virtual Try-On API.",
  };
}

export async function getTryOnJobStatus(
  id: string,
  idempotencyKey?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TryOnJob> {
  if (!id || id.length > 128) {
    throw new ClothsyApiError(400, "INVALID_TRYON_ID", "Invalid try-on job id.");
  }

  const apiKey = getClothsyApiKey();

  if (!apiKey || id.startsWith("demo_tryon_")) {
    const job = demoJobs.get(id);
    if (!job) {
      throw new ClothsyApiError(404, "NOT_FOUND", "Demo try-on session not found.");
    }
    const done = Date.now() >= job.readyAt;
    const payload: TryOnJob = {
      id: job.id,
      status: done ? "success" : "pending",
      resultUrl: done ? job.resultUrl : null,
      mode: "demo",
      creditsCharged: 0,
      idempotencyKey: job.idempotencyKey,
      aiDisclosure: "Interactive Demo Mode — simulated studio preview. Set CLOTHSY_API_KEY on the server for live Clothsy AI try-ons.",
    };
    if (done) {
      resultCacheByIdempotency.set(job.idempotencyKey, payload);
    }
    return payload;
  }

  const res = await fetchImpl(`${CLOTHSY_BASE_URL}/tryons/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (!res.ok) {
    await throwParsedClothsyError(res);
  }

  const data = (await res.json()) as {
    id: string;
    status: "pending" | "success" | "failed";
    resultUrl: string | null;
    message?: string;
  };

  const payload: TryOnJob = {
    id: data.id,
    status: data.status,
    resultUrl: data.resultUrl ?? null,
    message:
      data.status === "failed"
        ? data.message || "Try-on could not finish. Clothsy AI automatically refunded your credit."
        : data.message,
    mode: "live",
    creditsCharged: data.status === "failed" ? 0 : 1,
    idempotencyKey: idempotencyKey || data.id,
    aiDisclosure: "AI-generated fitting preview powered by Clothsy AI Virtual Try-On API.",
  };

  if (payload.status === "success" && payload.resultUrl && idempotencyKey) {
    resultCacheByIdempotency.set(idempotencyKey, payload);
  }

  return payload;
}

async function throwParsedClothsyError(res: Response): Promise<never> {
  const retryAfterHeader = res.headers.get("Retry-After");
  const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
  let code = `HTTP_${res.status}`;
  let message = `Clothsy API request failed with status ${res.status}.`;

  try {
    const body = (await res.json()) as { code?: string; error?: string; message?: string };
    if (body.code) code = body.code;
    if (body.error) message = body.error;
    else if (body.message) message = body.message;
  } catch {
    // keep default error message
  }

  if (code === "RATE_LIMITED") {
    message = retryAfterSeconds
      ? `Clothsy rate limit reached. Please wait ${retryAfterSeconds}s and try again.`
      : "Clothsy rate limit reached. Please pause a few seconds and try again.";
  } else if (code === "INVALID_API_KEY") {
    message = "Server CLOTHSY_API_KEY was rejected by Clothsy AI. Check your environment variable.";
  }

  throw new ClothsyApiError(res.status, code, message, Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined);
}
