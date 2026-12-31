import { afterEach, describe, expect, it, vi } from "vitest";
import { BESPOKE_STYLES } from "../data/lookbook";
import { runTwoPassTryOn, type TwoPassProgress } from "./twoPass";
import {
  clearClothsyCaches,
  createTryOnJob,
  getTryOnJobStatus,
} from "../../server/clothsy";

const kabaStyle = BESPOKE_STYLES.find((s) => s.slug === "osu-ankara-kaba")!;

describe("Two-pass try-on orchestration", () => {
  afterEach(() => {
    delete process.env.CLOTHSY_API_KEY;
    clearClothsyCaches();
  });

  it("configures osu-ankara-kaba with separate top and bottom two-piece metadata under 120 chars", () => {
    expect(kabaStyle.twoPiece).toBeDefined();
    expect(kabaStyle.twoPiece!.top.imageUrl).toBe("/studio/garment-kaba-top.jpg");
    expect(kabaStyle.twoPiece!.bottom.imageUrl).toBe("/studio/garment-kaba-bottom.jpg");
    expect(kabaStyle.twoPiece!.top.clothsyTitle.length).toBeLessThanOrEqual(120);
    expect(kabaStyle.twoPiece!.bottom.clothsyTitle.length).toBeLessThanOrEqual(120);
  });

  it("enforces adult consent before starting either pass", async () => {
    const startTryOn = vi.fn();
    const pollTryOnUntilDone = vi.fn();
    await expect(
      runTwoPassTryOn(
        {
          personImageId: "img_person_1",
          topGarmentImageId: "img_top_1",
          bottomGarmentImageId: "img_bot_1",
          garmentSlug: kabaStyle.slug,
          top: kabaStyle.twoPiece!.top,
          bottom: kabaStyle.twoPiece!.bottom,
          consent: false,
        },
        { startTryOn, pollTryOnUntilDone },
      ),
    ).rejects.toThrowError(/consent/i);
    expect(startTryOn).not.toHaveBeenCalled();
  });

  it("chains Pass 1 (top) resultUrl into Pass 2 (bottom) personImageUrl and emits progress for both passes", async () => {
    const progressEvents: TwoPassProgress[] = [];
    const startTryOn = vi
      .fn()
      .mockResolvedValueOnce({
        id: "job_pass1",
        status: "pending",
        resultUrl: null,
        mode: "live",
        creditsCharged: 1,
        idempotencyKey: "cb_pass1_key",
        aiDisclosure: "AI",
      })
      .mockResolvedValueOnce({
        id: "job_pass2",
        status: "pending",
        resultUrl: null,
        mode: "live",
        creditsCharged: 1,
        idempotencyKey: "cb_pass2_key",
        aiDisclosure: "AI",
      });

    const pollTryOnUntilDone = vi
      .fn()
      .mockImplementationOnce(async (_id, _key, onTick) => {
        onTick?.(4);
        return {
          id: "job_pass1",
          status: "success",
          resultUrl: "https://cdn.clothsy.test/pass1-top.jpg",
          mode: "live",
          creditsCharged: 1,
          idempotencyKey: "cb_pass1_key",
          aiDisclosure: "AI",
        };
      })
      .mockImplementationOnce(async (_id, _key, onTick) => {
        onTick?.(7);
        return {
          id: "job_pass2",
          status: "success",
          resultUrl: "https://cdn.clothsy.test/pass2-both.jpg",
          mode: "live",
          creditsCharged: 1,
          idempotencyKey: "cb_pass2_key",
          aiDisclosure: "AI",
        };
      });

    const res = await runTwoPassTryOn(
      {
        personImageId: "img_person_1",
        topGarmentImageId: "img_top_1",
        bottomGarmentImageId: "img_bot_1",
        garmentSlug: kabaStyle.slug,
        top: kabaStyle.twoPiece!.top,
        bottom: kabaStyle.twoPiece!.bottom,
        consent: true,
      },
      {
        startTryOn,
        pollTryOnUntilDone,
        onProgress: (p) => progressEvents.push(p),
      },
    );

    expect(startTryOn).toHaveBeenCalledTimes(2);
    expect(startTryOn).toHaveBeenNthCalledWith(1, {
      personImageId: "img_person_1",
      garmentImageId: "img_top_1",
      garmentSlug: "osu-ankara-kaba",
      title: kabaStyle.twoPiece!.top.clothsyTitle,
      consent: true,
    });
    expect(startTryOn).toHaveBeenNthCalledWith(2, {
      personImageUrl: "https://cdn.clothsy.test/pass1-top.jpg",
      garmentImageId: "img_bot_1",
      garmentSlug: "osu-ankara-kaba",
      title: kabaStyle.twoPiece!.bottom.clothsyTitle,
      consent: true,
    });

    expect(res.finalResult.resultUrl).toBe("https://cdn.clothsy.test/pass2-both.jpg");
    expect(res.totalCreditsCharged).toBe(2);
    expect(res.allCached).toBe(false);
    expect(res.passesCompleted).toBe(2);
    expect(progressEvents.some((e) => e.pass === 1 && e.stage === "polling" && e.elapsedSec === 4)).toBe(true);
    expect(progressEvents.some((e) => e.pass === 2 && e.stage === "polling" && e.elapsedSec === 7)).toBe(true);
  });

  it("stops immediately if Pass 1 fails and never starts Pass 2", async () => {
    const startTryOn = vi.fn().mockResolvedValueOnce({
      id: "job_p1_fail",
      status: "pending",
      resultUrl: null,
      mode: "live",
      creditsCharged: 1,
      idempotencyKey: "cb_p1_fail",
      aiDisclosure: "AI",
    });
    const pollTryOnUntilDone = vi.fn().mockResolvedValueOnce({
      id: "job_p1_fail",
      status: "failed",
      resultUrl: null,
      message: "Try-on could not finish. Clothsy AI automatically refunded your credit.",
      mode: "live",
      creditsCharged: 0,
      idempotencyKey: "cb_p1_fail",
      aiDisclosure: "AI",
    });

    await expect(
      runTwoPassTryOn(
        {
          personImageId: "img_person_1",
          topGarmentImageId: "img_top_1",
          bottomGarmentImageId: "img_bot_1",
          garmentSlug: kabaStyle.slug,
          top: kabaStyle.twoPiece!.top,
          bottom: kabaStyle.twoPiece!.bottom,
          consent: true,
        },
        { startTryOn, pollTryOnUntilDone },
      ),
    ).rejects.toThrowError(/refunded/i);

    expect(startTryOn).toHaveBeenCalledTimes(1);
  });

  it("preserves Pass 1 result when Pass 2 fails so retry only spends 1 credit for Pass 2", async () => {
    let savedPass1: any = null;
    const startTryOn = vi
      .fn()
      .mockResolvedValueOnce({
        id: "job_p1_ok",
        status: "success",
        resultUrl: "https://cdn.clothsy.test/p1.jpg",
        mode: "live",
        creditsCharged: 1,
        idempotencyKey: "cb_p1_ok",
        aiDisclosure: "AI",
      })
      .mockResolvedValueOnce({
        id: "job_p2_fail",
        status: "failed",
        resultUrl: null,
        mode: "live",
        creditsCharged: 0,
        idempotencyKey: "cb_p2_fail",
        aiDisclosure: "AI",
      })
      .mockResolvedValueOnce({
        id: "job_p2_retry_ok",
        status: "success",
        resultUrl: "https://cdn.clothsy.test/p2-final.jpg",
        mode: "live",
        creditsCharged: 1,
        idempotencyKey: "cb_p2_retry_ok",
        aiDisclosure: "AI",
      });

    await expect(
      runTwoPassTryOn(
        {
          personImageId: "img_person_1",
          topGarmentImageId: "img_top_1",
          bottomGarmentImageId: "img_bot_1",
          garmentSlug: kabaStyle.slug,
          top: kabaStyle.twoPiece!.top,
          bottom: kabaStyle.twoPiece!.bottom,
          consent: true,
        },
        {
          startTryOn,
          pollTryOnUntilDone: vi.fn(),
          onPass1Complete: (r) => {
            savedPass1 = r;
          },
        },
      ),
    ).rejects.toThrowError(/Pass 2.*refunded/i);

    expect(savedPass1?.resultUrl).toBe("https://cdn.clothsy.test/p1.jpg");

    // Retry with cachedPass1 skips Pass 1 and only charges 1 credit for Pass 2
    const retryRes = await runTwoPassTryOn(
      {
        personImageId: "img_person_1",
        topGarmentImageId: "img_top_1",
        bottomGarmentImageId: "img_bot_1",
        garmentSlug: kabaStyle.slug,
        top: kabaStyle.twoPiece!.top,
        bottom: kabaStyle.twoPiece!.bottom,
        consent: true,
        cachedPass1: savedPass1,
      },
      { startTryOn, pollTryOnUntilDone: vi.fn() },
    );

    expect(startTryOn).toHaveBeenCalledTimes(3);
    expect(retryRes.finalResult.resultUrl).toBe("https://cdn.clothsy.test/p2-final.jpg");
    expect(retryRes.totalCreditsCharged).toBe(1);
    expect(retryRes.allCached).toBe(false);
  });

  it("integrates with server/clothsy.ts with distinct deterministic Idempotency-Keys and full caching on repeat", async () => {
    process.env.CLOTHSY_API_KEY = "clothsy_live_test_key";
    const idempotencyKeysSent: string[] = [];

    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/tryons") && init?.method === "POST") {
        const headers = init.headers as Record<string, string>;
        idempotencyKeysSent.push(headers["Idempotency-Key"]);
        const body = JSON.parse(String(init.body));
        expect(body.consent).toBe(true);
        const passNum = idempotencyKeysSent.length;
        return new Response(
          JSON.stringify({ id: `tryon_p${passNum}`, status: "pending", pollUrl: `/api/v1/tryons/tryon_p${passNum}` }),
          { status: 202 },
        );
      }
      if (url.includes("/tryons/tryon_p1")) {
        return new Response(
          JSON.stringify({ id: "tryon_p1", status: "success", resultUrl: "https://api.clothsyai.fabricvton.com/i/p1.jpg" }),
          { status: 200 },
        );
      }
      if (url.includes("/tryons/tryon_p2")) {
        return new Response(
          JSON.stringify({ id: "tryon_p2", status: "success", resultUrl: "https://api.clothsyai.fabricvton.com/i/p2.jpg" }),
          { status: 200 },
        );
      }
      throw new Error("Unexpected URL: " + url);
    });

    const deps = {
      startTryOn: (payload: any) => createTryOnJob(payload, mockFetch),
      pollTryOnUntilDone: (id: string, key: string) => getTryOnJobStatus(id, key, mockFetch),
    };

    const first = await runTwoPassTryOn(
      {
        personImageId: "img_ama",
        topGarmentImageId: "img_kaba_top",
        bottomGarmentImageId: "img_kaba_bottom",
        garmentSlug: kabaStyle.slug,
        top: kabaStyle.twoPiece!.top,
        bottom: kabaStyle.twoPiece!.bottom,
        consent: true,
      },
      deps,
    );

    expect(first.finalResult.resultUrl).toBe("https://api.clothsyai.fabricvton.com/i/p2.jpg");
    expect(first.totalCreditsCharged).toBe(2);
    expect(idempotencyKeysSent).toHaveLength(2);
    expect(idempotencyKeysSent[0]).not.toBe(idempotencyKeysSent[1]);
    expect(mockFetch).toHaveBeenCalledTimes(4);

    // Repeat run hits server-side idempotency cache for both passes -> 0 credits, 0 extra fetch calls
    const second = await runTwoPassTryOn(
      {
        personImageId: "img_ama",
        topGarmentImageId: "img_kaba_top",
        bottomGarmentImageId: "img_kaba_bottom",
        garmentSlug: kabaStyle.slug,
        top: kabaStyle.twoPiece!.top,
        bottom: kabaStyle.twoPiece!.bottom,
        consent: true,
      },
      deps,
    );

    expect(second.finalResult.resultUrl).toBe("https://api.clothsyai.fabricvton.com/i/p2.jpg");
    expect(second.totalCreditsCharged).toBe(0);
    expect(second.allCached).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });
});
