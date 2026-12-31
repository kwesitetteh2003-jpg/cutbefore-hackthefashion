import type { TryOnResult } from "./api";
import type { TwoPiecePart } from "../data/lookbook";

export interface TwoPassProgress {
  pass: 1 | 2;
  totalPasses: 2;
  partLabel: string;
  stage: "submitting" | "polling";
  elapsedSec: number;
}

export interface TwoPassTryOnInput {
  personImageId: string;
  topGarmentImageId?: string;
  bottomGarmentImageId?: string;
  garmentSlug?: string;
  top: TwoPiecePart;
  bottom: TwoPiecePart;
  consent: boolean;
  cachedPass1?: TryOnResult | null;
}

export interface TwoPassTryOnDeps {
  startTryOn: (payload: {
    personImageId?: string;
    personImageUrl?: string;
    garmentImageId?: string;
    garmentImageUrl?: string;
    garmentSlug?: string;
    title?: string;
    consent: boolean;
  }) => Promise<TryOnResult>;
  pollTryOnUntilDone: (
    jobId: string,
    idempotencyKey: string,
    onTick?: (elapsedSec: number) => void,
  ) => Promise<TryOnResult>;
  onProgress?: (progress: TwoPassProgress) => void;
  onPass1Complete?: (pass1Result: TryOnResult) => void;
}

export interface TwoPassTryOnResult {
  finalResult: TryOnResult;
  pass1Result: TryOnResult;
  pass2Result: TryOnResult;
  totalCreditsCharged: number;
  allCached: boolean;
  passesCompleted: 2;
}

/**
 * Runs a sequential two-pass Clothsy try-on for two-piece ensembles:
 *   Pass 1: Fits the top garment onto the client photo (personImageId).
 *   Pass 2: Fits the bottom garment onto the Pass 1 result (personImageUrl).
 *
 * Preserves adult consent enforcement, deterministic per-pass Idempotency-Keys,
 * server & client caching (Pass 1 result can be reused if Pass 2 is retried),
 * and automatic credit-refund messaging on failure.
 */
export async function runTwoPassTryOn(
  input: TwoPassTryOnInput,
  deps: TwoPassTryOnDeps,
): Promise<TwoPassTryOnResult> {
  if (input.consent !== true) {
    throw new Error("Please confirm adult photo consent before running a virtual fitting.");
  }

  // Pass 1: Top garment on client photo (reuse cached Pass 1 if available)
  let pass1Result: TryOnResult;
  let pass1WasReused = false;

  if (input.cachedPass1 && input.cachedPass1.status === "success" && input.cachedPass1.resultUrl) {
    pass1Result = { ...input.cachedPass1, cached: true, creditsCharged: 0 };
    pass1WasReused = true;
  } else {
    deps.onProgress?.({
      pass: 1,
      totalPasses: 2,
      partLabel: input.top.label,
      stage: "submitting",
      elapsedSec: 0,
    });

    const started1 = await deps.startTryOn({
      personImageId: input.personImageId,
      garmentImageId: input.topGarmentImageId,
      garmentSlug: input.garmentSlug,
      title: input.top.clothsyTitle,
      consent: true,
    });

    pass1Result = started1;
    if (started1.status === "pending") {
      deps.onProgress?.({
        pass: 1,
        totalPasses: 2,
        partLabel: input.top.label,
        stage: "polling",
        elapsedSec: 0,
      });
      pass1Result = await deps.pollTryOnUntilDone(
        started1.id,
        started1.idempotencyKey,
        (elapsedSec) =>
          deps.onProgress?.({
            pass: 1,
            totalPasses: 2,
            partLabel: input.top.label,
            stage: "polling",
            elapsedSec,
          }),
      );
    }

    if (pass1Result.status === "failed" || !pass1Result.resultUrl) {
      throw new Error(
        pass1Result.message ||
          `Pass 1 (${input.top.label}) could not finish. Your credit was automatically refunded.`,
      );
    }

    deps.onPass1Complete?.(pass1Result);
  }

  // Pass 2: Bottom garment on top of Pass 1's fitted output
  deps.onProgress?.({
    pass: 2,
    totalPasses: 2,
    partLabel: input.bottom.label,
    stage: "submitting",
    elapsedSec: 0,
  });

  const started2 = await deps.startTryOn({
    personImageUrl: pass1Result.resultUrl!,
    garmentImageId: input.bottomGarmentImageId,
    garmentSlug: input.garmentSlug,
    title: input.bottom.clothsyTitle,
    consent: true,
  });

  let pass2Result: TryOnResult = started2;
  if (started2.status === "pending") {
    deps.onProgress?.({
      pass: 2,
      totalPasses: 2,
      partLabel: input.bottom.label,
      stage: "polling",
      elapsedSec: 0,
    });
    pass2Result = await deps.pollTryOnUntilDone(
      started2.id,
      started2.idempotencyKey,
      (elapsedSec) =>
        deps.onProgress?.({
          pass: 2,
          totalPasses: 2,
          partLabel: input.bottom.label,
          stage: "polling",
          elapsedSec,
        }),
    );
  }

  if (pass2Result.status === "failed" || !pass2Result.resultUrl) {
    throw new Error(
      pass2Result.message ||
        `Pass 1 (${input.top.label}) succeeded, but Pass 2 (${input.bottom.label}) could not finish. Pass 2's credit was automatically refunded — retry to reuse Pass 1 at 0 extra credits.`,
    );
  }

  const pass1Credits = pass1WasReused || pass1Result.cached ? 0 : pass1Result.creditsCharged;
  const pass2Credits = pass2Result.cached ? 0 : pass2Result.creditsCharged;

  return {
    finalResult: pass2Result,
    pass1Result,
    pass2Result,
    totalCreditsCharged: pass1Credits + pass2Credits,
    allCached: Boolean((pass1WasReused || pass1Result.cached) && pass2Result.cached),
    passesCompleted: 2,
  };
}
