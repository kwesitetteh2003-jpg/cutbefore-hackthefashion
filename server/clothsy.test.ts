import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildIdempotencyKey,
  clearClothsyCaches,
  ClothsyApiError,
  createTryOnJob,
  getApiMode,
  getTryOnJobStatus,
  MAX_IMAGE_BYTES,
  sanitizeGarmentTitle,
  uploadImageToClothsy,
  validateImageUpload,
} from "./clothsy";

describe("Clothsy server module", () => {
  afterEach(() => {
    delete process.env.CLOTHSY_API_KEY;
    clearClothsyCaches();
  });

  it("reports demo mode when CLOTHSY_API_KEY is absent and live mode when set", () => {
    expect(getApiMode().mode).toBe("demo");
    process.env.CLOTHSY_API_KEY = "clothsy_live_test_123";
    expect(getApiMode().mode).toBe("live");
    expect(getApiMode().configured).toBe(true);
  });

  it("generates deterministic Clothsy-compliant idempotency keys", () => {
    const k1 = buildIdempotencyKey("img_abc", "osu-ankara-kaba", "Structured Ankara Kaba");
    const k2 = buildIdempotencyKey("img_abc", "osu-ankara-kaba", "  structured ankara kaba ");
    expect(k1).toBe(k2);
    expect(k1).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });

  it("trims garment titles to Clothsy's 120-char maximum", () => {
    const longTitle = "A".repeat(160);
    expect(sanitizeGarmentTitle(longTitle)?.length).toBe(120);
  });

  it("rejects unsupported image types and >4MB payloads", () => {
    expect(() => validateImageUpload(new Uint8Array([1, 2, 3]), "image/webp")).toThrowError(ClothsyApiError);
    expect(() => validateImageUpload(new Uint8Array(MAX_IMAGE_BYTES + 1), "image/jpeg")).toThrowError(ClothsyApiError);
    expect(() => validateImageUpload(new Uint8Array([255, 216, 255]), "image/jpeg")).not.toThrow();
  });

  it("requires explicit adult consent before starting a try-on", async () => {
    await expect(
      createTryOnJob({
        personImageId: "demo_img_1",
        garmentSlug: "osu-ankara-kaba",
        consent: false,
      }),
    ).rejects.toThrowError(/consent/i);
  });

  it("runs live Clothsy upload -> create -> poll flow with mocked fetch and caches success", async () => {
    process.env.CLOTHSY_API_KEY = "clothsy_live_secret_xyz";
    const mockFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "img_live_123", expiresAt: "2026-12-30T18:00:00.000Z" }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "tryon_live_999", status: "pending", pollUrl: "/api/v1/tryons/tryon_live_999" }), { status: 202 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "tryon_live_999", status: "success", resultUrl: "https://api.clothsyai.fabricvton.com/i/result.jpg" }), { status: 200 }),
      );

    const uploaded = await uploadImageToClothsy(new Uint8Array([1, 2, 3]), "image/jpeg", "ama.jpg", mockFetch);
    expect(uploaded.id).toBe("img_live_123");
    expect(uploaded.mode).toBe("live");

    const started = await createTryOnJob(
      {
        personImageId: uploaded.id,
        garmentImageUrl: "https://example.com/kaba.jpg",
        title: "Structured Ankara Peplum Kaba and Slit",
        consent: true,
      },
      mockFetch,
    );
    expect(started.id).toBe("tryon_live_999");
    expect(started.creditsCharged).toBe(1);

    const finished = await getTryOnJobStatus(started.id, started.idempotencyKey, mockFetch);
    expect(finished.status).toBe("success");
    expect(finished.resultUrl).toBe("https://api.clothsyai.fabricvton.com/i/result.jpg");

    // Re-running the same photo + garment returns cached result at 0 credits without hitting fetch again
    const cached = await createTryOnJob(
      {
        personImageId: uploaded.id,
        garmentImageUrl: "https://example.com/kaba.jpg",
        title: "Structured Ankara Peplum Kaba and Slit",
        consent: true,
      },
      mockFetch,
    );
    expect(cached.cached).toBe(true);
    expect(cached.creditsCharged).toBe(0);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("handles HTTP 200 failed try-ons with automatic credit refund notice", async () => {
    process.env.CLOTHSY_API_KEY = "clothsy_live_secret_xyz";
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "tryon_fail_1", status: "failed", resultUrl: null }), { status: 200 }),
    );
    const status = await getTryOnJobStatus("tryon_fail_1", "cb_testkey123", mockFetch);
    expect(status.status).toBe("failed");
    expect(status.creditsCharged).toBe(0);
    expect(status.message).toMatch(/refunded/i);
  });
});
