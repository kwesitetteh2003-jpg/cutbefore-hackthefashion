import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  FileCheck2,
  ImagePlus,
  Loader2,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { BESPOKE_STYLES, SAMPLE_CLIENT, type BespokeStyle } from "./data/lookbook";
import { fetchLocalAssetAsDataUrl, prepareImageForClothsy } from "./lib/imagePrep";
import {
  fetchApiStatus,
  pollTryOnUntilDone,
  startTryOn,
  uploadImage,
  type ApiModeStatus,
  type TryOnResult,
} from "./lib/api";
import { runTwoPassTryOn, type TwoPassProgress } from "./lib/twoPass";
import { BeforeAfterSlider } from "./components/BeforeAfterSlider";
import { CutSheetModal, type CutSheetItem } from "./components/CutSheetModal";

interface FittedLook {
  key: string;
  styleName: string;
  fabric: string;
  yardage: string;
  tailorEstimateGhs: string;
  defaultNotes: string;
  beforeUrl: string;
  afterUrl: string;
  mode: "live" | "demo";
  cached?: boolean;
  creditsCharged: number;
  twoPass?: boolean;
}

export default function App() {
  const [apiStatus, setApiStatus] = useState<ApiModeStatus | null>(null);
  const [creditsUsed, setCreditsUsed] = useState(0);

  // Client photo state
  const [clientName, setClientName] = useState(SAMPLE_CLIENT.name);
  const [clientPreviewUrl, setClientPreviewUrl] = useState<string>(SAMPLE_CLIENT.imageUrl);
  const [clientDataUrl, setClientDataUrl] = useState<string | null>(null);
  const [clientFilename, setClientFilename] = useState("ama-base.jpg");
  const [clientMeta, setClientMeta] = useState<string>(SAMPLE_CLIENT.caption);
  const [personImageId, setPersonImageId] = useState<string | null>(null);
  const [adultConsent, setAdultConsent] = useState(true);

  // Garment selection state
  const [garmentTab, setGarmentTab] = useState<"lookbook" | "custom">("lookbook");
  const [selectedStyle, setSelectedStyle] = useState<BespokeStyle>(BESPOKE_STYLES[0]);
  const [customGarmentUrl, setCustomGarmentUrl] = useState<string | null>(null);
  const [customGarmentFilename, setCustomGarmentFilename] = useState("custom-style.jpg");
  const [customGarmentTitle, setCustomGarmentTitle] = useState("");
  const [customGarmentImageId, setCustomGarmentImageId] = useState<string | null>(null);
  const [lookbookGarmentIds, setLookbookGarmentIds] = useState<Record<string, string>>({});
  const [fittedCache, setFittedCache] = useState<Record<string, FittedLook>>({});

  // Try-on lifecycle state
  const [stage, setStage] = useState<"idle" | "uploading" | "submitting" | "polling" | "done" | "error">("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [twoPassProgress, setTwoPassProgress] = useState<TwoPassProgress | null>(null);
  const [pass1Cache, setPass1Cache] = useState<Record<string, TryOnResult>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeLook, setActiveLook] = useState<FittedLook | null>(null);
  const [shortlist, setShortlist] = useState<FittedLook[]>([]);
  const [cutSheetItem, setCutSheetItem] = useState<CutSheetItem | null>(null);

  const clientFileRef = useRef<HTMLInputElement>(null);
  const garmentFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchApiStatus()
      .then(setApiStatus)
      .catch(() =>
        setApiStatus({
          mode: "demo",
          configured: false,
          baseUrl: "https://api.clothsyai.fabricvton.com/api/v1",
          creditCostPerTryOn: 1,
          freeAccountCredits: 20,
        }),
      );
  }, []);

  const handleClientPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const prepared = await prepareImageForClothsy(file);
      setClientPreviewUrl(prepared.dataUrl);
      setClientDataUrl(prepared.dataUrl);
      setClientFilename(prepared.filename);
      setPersonImageId(null); // new photo invalidates previous 24h Clothsy image id
      setClientMeta(
        `${prepared.width}×${prepared.height}px · ${(prepared.byteSize / 1024).toFixed(0)} KB${
          prepared.resized ? " (auto-resized for Clothsy)" : ""
        }`,
      );
      setClientName("Custom Client");
      setAdultConsent(false); // require fresh explicit consent on new photo
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not process client photo.");
    }
  };

  const handleCustomGarmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const prepared = await prepareImageForClothsy(file);
      setCustomGarmentUrl(prepared.dataUrl);
      setCustomGarmentFilename(prepared.filename);
      setCustomGarmentImageId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not process reference style image.");
    }
  };

  const handleUseSampleClient = () => {
    setClientName(SAMPLE_CLIENT.name);
    setClientPreviewUrl(SAMPLE_CLIENT.imageUrl);
    setClientDataUrl(null);
    setClientFilename("ama-base.jpg");
    setClientMeta(SAMPLE_CLIENT.caption);
    setPersonImageId(null);
    setAdultConsent(true);
    setErrorMsg(null);
  };

  const currentCacheKey =
    garmentTab === "custom"
      ? `${clientPreviewUrl}::custom::${customGarmentUrl ?? ""}::${customGarmentTitle.trim().toLowerCase()}`
      : `${clientPreviewUrl}::lookbook::${selectedStyle.slug}`;
  const cachedSelectedLook = fittedCache[currentCacheKey] ?? null;

  const handleRunTryOn = async () => {
    setErrorMsg(null);

    if (!adultConsent) {
      setErrorMsg("Please confirm adult photo consent before running a virtual fitting.");
      return;
    }

    if (garmentTab === "custom" && !customGarmentUrl) {
      setErrorMsg("Upload a tailor reference garment photo or switch to the Accra Lookbook.");
      return;
    }

    if (cachedSelectedLook) {
      setActiveLook({ ...cachedSelectedLook, cached: true, creditsCharged: 0 });
      setStage("done");
      return;
    }

    try {
      // Step 1: Upload client photo once (0 credits, reusable 24h on Clothsy)
      setStage("uploading");
      setElapsedSec(0);

      let activePersonId = personImageId;
      if (!activePersonId) {
        const dataUrl = clientDataUrl || (await fetchLocalAssetAsDataUrl(clientPreviewUrl));
        const uploaded = await uploadImage(dataUrl, clientFilename);
        activePersonId = uploaded.id;
        setPersonImageId(uploaded.id);
      }

      // Step 2 & 3: Two-pass flow for two-piece lookbook ensembles, single-pass otherwise
      const isTwoPieceLookbook = garmentTab === "lookbook" && Boolean(selectedStyle.twoPiece);

      let finalResult: TryOnResult;
      let totalCreditsCharged = 0;
      let allCached = false;
      let title: string;

      if (isTwoPieceLookbook && selectedStyle.twoPiece) {
        title = selectedStyle.clothsyTitle;
        const { top, bottom } = selectedStyle.twoPiece;
        let topGarmentId: string | undefined;
        let bottomGarmentId: string | undefined;

        if (apiStatus?.mode === "live") {
          const topKey = `${selectedStyle.slug}:top`;
          const bottomKey = `${selectedStyle.slug}:bottom`;

          if (lookbookGarmentIds[topKey]) {
            topGarmentId = lookbookGarmentIds[topKey];
          } else {
            const topDataUrl = await fetchLocalAssetAsDataUrl(top.imageUrl);
            const uploadedTop = await uploadImage(topDataUrl, `${selectedStyle.slug}-top.jpg`);
            topGarmentId = uploadedTop.id;
            setLookbookGarmentIds((prev) => ({ ...prev, [topKey]: uploadedTop.id }));
          }

          if (lookbookGarmentIds[bottomKey]) {
            bottomGarmentId = lookbookGarmentIds[bottomKey];
          } else {
            const botDataUrl = await fetchLocalAssetAsDataUrl(bottom.imageUrl);
            const uploadedBot = await uploadImage(botDataUrl, `${selectedStyle.slug}-bottom.jpg`);
            bottomGarmentId = uploadedBot.id;
            setLookbookGarmentIds((prev) => ({ ...prev, [bottomKey]: uploadedBot.id }));
          }
        }

        const twoPassRes = await runTwoPassTryOn(
          {
            personImageId: activePersonId,
            topGarmentImageId: topGarmentId,
            bottomGarmentImageId: bottomGarmentId,
            garmentSlug: selectedStyle.slug,
            top,
            bottom,
            consent: true,
            cachedPass1: pass1Cache[currentCacheKey] ?? null,
          },
          {
            startTryOn,
            pollTryOnUntilDone,
            onProgress: (p) => {
              setTwoPassProgress(p);
              setStage(p.stage);
              setElapsedSec(p.elapsedSec);
            },
            onPass1Complete: (p1) => {
              setPass1Cache((prev) => ({ ...prev, [currentCacheKey]: p1 }));
            },
          },
        );

        finalResult = twoPassRes.finalResult;
        totalCreditsCharged = twoPassRes.totalCreditsCharged;
        allCached = twoPassRes.allCached;
      } else {
        setTwoPassProgress(null);
        let activeGarmentId: string | undefined;
        let garmentSlug: string | undefined;

        if (garmentTab === "custom" && customGarmentUrl) {
          activeGarmentId = customGarmentImageId || undefined;
          if (!activeGarmentId) {
            const uploadedG = await uploadImage(customGarmentUrl, customGarmentFilename);
            activeGarmentId = uploadedG.id;
            setCustomGarmentImageId(uploadedG.id);
          }
          title = customGarmentTitle.trim() || "Custom bespoke tailored garment";
        } else {
          garmentSlug = selectedStyle.slug;
          title = selectedStyle.clothsyTitle;
          if (apiStatus?.mode === "live") {
            const existingId = lookbookGarmentIds[selectedStyle.slug];
            if (existingId) {
              activeGarmentId = existingId;
            } else {
              const gDataUrl = await fetchLocalAssetAsDataUrl(selectedStyle.imageUrl);
              const uploadedG = await uploadImage(gDataUrl, `${selectedStyle.slug}.jpg`);
              activeGarmentId = uploadedG.id;
              setLookbookGarmentIds((prev) => ({ ...prev, [selectedStyle.slug]: uploadedG.id }));
            }
          }
        }

        // Step 3: Create idempotent Clothsy try-on job
        setStage("submitting");
        const started = await startTryOn({
          personImageId: activePersonId,
          garmentImageId: activeGarmentId,
          garmentSlug,
          title,
          consent: true,
        });

        finalResult = started;
        if (started.status === "pending") {
          setStage("polling");
          finalResult = await pollTryOnUntilDone(started.id, started.idempotencyKey, setElapsedSec);
        }

        if (finalResult.status === "failed" || !finalResult.resultUrl) {
          throw new Error(
            finalResult.message ||
              "Clothsy could not finish this try-on. Your credit was automatically refunded.",
          );
        }

        totalCreditsCharged = finalResult.cached ? 0 : finalResult.creditsCharged;
        allCached = Boolean(finalResult.cached);
      }

      if (totalCreditsCharged > 0) {
        setCreditsUsed((c) => c + totalCreditsCharged);
      }

      const fitted: FittedLook = {
        key: `${activePersonId}:${garmentTab === "custom" ? customGarmentFilename : selectedStyle.slug}`,
        styleName: garmentTab === "custom" ? title : selectedStyle.name,
        fabric: garmentTab === "custom" ? "Client's own fabric" : selectedStyle.fabric,
        yardage: garmentTab === "custom" ? "4–6 yards (confirm with tailor)" : selectedStyle.yardage,
        tailorEstimateGhs: garmentTab === "custom" ? "Quote by tailor" : selectedStyle.tailorEstimateGhs,
        defaultNotes:
          garmentTab === "custom"
            ? "Match reference neckline, sleeve volume, and waist shaping shown in approved preview."
            : selectedStyle.cutNotes,
        beforeUrl: clientPreviewUrl,
        afterUrl: finalResult.resultUrl!,
        mode: finalResult.mode,
        cached: allCached,
        creditsCharged: totalCreditsCharged,
        twoPass: isTwoPieceLookbook,
      };

      setFittedCache((prev) => ({ ...prev, [currentCacheKey]: fitted }));
      setActiveLook(fitted);
      setTwoPassProgress(null);
      setStage("done");
    } catch (err) {
      setTwoPassProgress(null);
      setStage("error");
      setErrorMsg(err instanceof Error ? err.message : "Virtual fitting failed.");
    }
  };

  const handlePinLook = (look: FittedLook) => {
    setShortlist((prev) => {
      if (prev.some((item) => item.key === look.key)) return prev;
      return [look, ...prev].slice(0, 4);
    });
  };

  const isPinned = activeLook ? shortlist.some((s) => s.key === activeLook.key) : false;
  const isBusy = stage === "uploading" || stage === "submitting" || stage === "polling";

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#171412]">
      {/* Subtle Kente woven thread bar */}
      <div className="kente-thread h-1 w-full" aria-hidden="true" />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[#E8DFD1] bg-[#FAF7F2]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#171412] text-[#E5B85B] shadow-xs">
              <Scissors className="h-4 w-4" />
            </div>
            <div>
              <span className="font-editorial text-2xl font-bold leading-none tracking-tight text-[#171412]">
                CutBefore
              </span>
              <p className="text-[11px] font-medium tracking-wide text-[#6D6358]">
                Pre-Cut Virtual Fitting Studio · Accra & Diaspora
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {apiStatus?.mode === "live" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1E6B4B]/30 bg-[#1E6B4B]/10 px-3 py-1 text-xs font-semibold text-[#1E6B4B]">
                <span className="h-2 w-2 rounded-full bg-[#1E6B4B]" />
                Live Clothsy AI
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-[#C58B2B]/40 bg-[#C58B2B]/10 px-3 py-1 text-xs font-semibold text-[#8C5E12]"
                title="Add CLOTHSY_API_KEY in server environment variables to switch to live Clothsy API calls"
              >
                <span className="h-2 w-2 rounded-full bg-[#C58B2B]" />
                <span className="sm:hidden">Demo Mode</span><span className="hidden sm:inline">Demo Mode · Ready for CLOTHSY_API_KEY</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5DCCD] bg-white px-3 py-1 text-xs font-medium text-[#5F564C]">
              Credits: <strong className="text-[#171412]">{creditsUsed}</strong> /{" "}
              {apiStatus?.freeAccountCredits ?? 20}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Compact Editorial Hero Strip */}
        <section className="mb-7 flex flex-col justify-between gap-4 border-b border-[#EAE1D3] pb-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#A84A28]">
              Bespoke Tailoring · Zero-Waste Confidence
            </p>
            <h1 className="font-editorial mt-1 text-3xl font-semibold leading-tight text-[#171412] sm:text-4xl">
              Try the style on your own body before the scissors touch the cloth.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5F564C]">
              Upload one client photo, preview Kente, Ankara, or any tailor reference silhouette with Clothsy AI,
              compare shortlisted looks side-by-side, and send a locked Pre-Cut Approval Slip over WhatsApp.
            </p>
          </div>

          <ol className="flex flex-wrap gap-2 text-xs font-medium text-[#5F564C]">
            <li className="rounded-full border border-[#E5DCCD] bg-white px-3 py-1.5">
              <strong className="text-[#171412]">1.</strong> Client Photo & Consent
            </li>
            <li className="rounded-full border border-[#E5DCCD] bg-white px-3 py-1.5">
              <strong className="text-[#171412]">2.</strong> Fit & Compare
            </li>
            <li className="rounded-full border border-[#E5DCCD] bg-white px-3 py-1.5">
              <strong className="text-[#171412]">3.</strong> Tailor Cut-Sheet
            </li>
          </ol>
        </section>

        {/* Main 2-Column Studio Workspace */}
        <div className="grid gap-6 lg:grid-cols-[410px_1fr] lg:items-start">
          {/* LEFT RAIL: Controls */}
          <div className="space-y-5">
            {/* Step 1: Client Photo & Adult Consent */}
            <section className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-[0_1px_3px_rgba(23,20,18,0.04)]">
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-xl font-semibold text-[#171412]">
                  1. Client Photo
                </h2>
                <button
                  type="button"
                  onClick={handleUseSampleClient}
                  className="text-xs font-medium text-[#A84A28] underline-offset-2 hover:underline"
                >
                  Use Sample (Ama)
                </button>
              </div>

              <div className="mt-3.5 flex items-center gap-3.5">
                <img
                  src={clientPreviewUrl}
                  alt="Selected client portrait"
                  className="h-20 w-16 shrink-0 rounded-xl border border-[#E6DDD0] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-[#171412]">{clientName}</div>
                  <p className="mt-0.5 text-xs text-[#6D6358]">{clientMeta}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => clientFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CCB8] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#171412] hover:bg-[#F2EAE0]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload Photo
                    </button>
                    {personImageId && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E6B4B]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        24h ID ready
                      </span>
                    )}
                  </div>
                  <input
                    ref={clientFileRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleClientPhotoUpload}
                    className="sr-only"
                    aria-label="Upload client photo JPEG or PNG"
                  />
                </div>
              </div>

              {/* Explicit Adult Consent Gate */}
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#EFE7DA] bg-[#FAF7F2] p-3 text-xs leading-relaxed text-[#4A433B]">
                <input
                  type="checkbox"
                  checked={adultConsent}
                  onChange={(e) => setAdultConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#C8BBA7] accent-[#171412]"
                />
                <span>
                  <strong>Adult consent confirmed:</strong> The person in this photo is 18+ and agreed to
                  AI virtual fitting processing. (Required by Clothsy AI & Responsible AI policy.)
                </span>
              </label>
            </section>

            {/* Step 2: Bespoke Style Lookbook or Custom Upload */}
            <section className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-[0_1px_3px_rgba(23,20,18,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-editorial whitespace-nowrap text-xl font-semibold text-[#171412]">
                  2. Choose Style
                </h2>
                <div className="inline-flex rounded-lg border border-[#E5DCCD] bg-[#FAF7F2] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setGarmentTab("lookbook")}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 font-medium transition ${
                      garmentTab === "lookbook"
                        ? "bg-white text-[#171412] shadow-xs"
                        : "text-[#6D6358] hover:text-[#171412]"
                    }`}
                  >
                    Lookbook
                  </button>
                  <button
                    type="button"
                    onClick={() => setGarmentTab("custom")}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      garmentTab === "custom"
                        ? "bg-white text-[#171412] shadow-xs"
                        : "text-[#6D6358] hover:text-[#171412]"
                    }`}
                  >
                    Custom
                  </button>
                </div>
              </div>

              {garmentTab === "lookbook" ? (
                <div className="mt-3.5 grid grid-cols-2 gap-3">
                  {BESPOKE_STYLES.map((style) => {
                    const active = selectedStyle.slug === style.slug;
                    return (
                      <button
                        key={style.slug}
                        type="button"
                        onClick={() => setSelectedStyle(style)}
                        className={`group overflow-hidden rounded-xl border text-left transition ${
                          active
                            ? "border-[#171412] ring-2 ring-[#171412]/10"
                            : "border-[#E6DDD0] hover:border-[#C5B69F]"
                        }`}
                      >
                        <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#F3EEE6]">
                          <img
                            src={style.imageUrl}
                            alt={style.name}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                          />
                          {style.twoPiece && (
                            <span className="absolute left-2 top-2 rounded-full bg-[#171412]/80 px-2 py-0.5 text-[10px] font-semibold text-[#E5B85B] backdrop-blur-xs">
                              2-Pass
                            </span>
                          )}
                          {active && (
                            <span className="absolute right-2 top-2 rounded-full bg-[#171412] px-2 py-0.5 text-[10px] font-semibold text-[#FAF7F2]">
                              Selected
                            </span>
                          )}
                        </div>
                        <div className="p-2.5">
                          <div className="line-clamp-1 text-xs font-semibold text-[#171412]">
                            {style.name}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6D6358]">
                            {style.yardage} · {style.leadTime}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-3.5 space-y-3">
                  <button
                    type="button"
                    onClick={() => garmentFileRef.current?.click()}
                    className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D8CCB8] bg-[#FAF7F2] px-4 py-6 text-center transition hover:border-[#B87D1E]"
                  >
                    {customGarmentUrl ? (
                      <img
                        src={customGarmentUrl}
                        alt="Uploaded custom reference garment"
                        className="h-36 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <ImagePlus className="h-7 w-7 text-[#8C7B6B]" />
                        <span className="mt-2 text-xs font-semibold text-[#171412]">
                          Upload Tailor Reference Photo
                        </span>
                        <span className="mt-0.5 text-[11px] text-[#6D6358]">
                          JPEG or PNG, auto-resized under 4 MB · Single garment works best
                        </span>
                      </>
                    )}
                  </button>
                  <input
                    ref={garmentFileRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleCustomGarmentUpload}
                    className="sr-only"
                    aria-label="Upload custom garment reference photo"
                  />

                  <label className="block text-xs font-medium text-[#5F564C]">
                    Garment Title for Clothsy AI Placement ({customGarmentTitle.length}/120)
                    <input
                      type="text"
                      maxLength={120}
                      placeholder="e.g. Tailored emerald lace corset kaba and floor-length slit"
                      value={customGarmentTitle}
                      onChange={(e) => setCustomGarmentTitle(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#DDD2C0] bg-white px-3 py-2 text-sm text-[#171412] focus:border-[#B87D1E] focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {/* Primary Action CTA */}
              <button
                type="button"
                disabled={isBusy || !adultConsent}
                onClick={handleRunTryOn}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#171412] px-4 py-3 text-sm font-semibold text-[#FAF7F2] shadow-sm transition hover:bg-[#2C2621] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {stage === "uploading" && "Uploading photos (0 credits)..."}
                    {stage === "submitting" &&
                      (twoPassProgress
                        ? `Pass ${twoPassProgress.pass}/2: Starting ${twoPassProgress.partLabel}...`
                        : "Starting idempotent fitting...")}
                    {stage === "polling" &&
                      (twoPassProgress
                        ? `Pass ${twoPassProgress.pass}/2: Fitting ${twoPassProgress.partLabel} (${elapsedSec}s)...`
                        : `Tailoring preview (${elapsedSec}s)...`)}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-[#E5B85B]" />
                    Preview Before Cutting
                    <span className="ml-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium">
                      {cachedSelectedLook
                        ? "Cached · 0 credits"
                        : garmentTab === "lookbook" && selectedStyle.twoPiece
                          ? apiStatus?.mode === "live"
                            ? "2 credits · 2-pass"
                            : "Demo · 2-pass"
                          : apiStatus?.mode === "live"
                            ? "1 credit"
                            : "Demo"}
                    </span>
                  </>
                )}
              </button>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-[#A84A28]/30 bg-[#A84A28]/8 p-3 text-xs text-[#8A3519]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT STAGE: Fitting Canvas & Shortlist */}
          <div className="space-y-5">
            <section
              aria-live="polite"
              className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-[0_1px_3px_rgba(23,20,18,0.04)] sm:p-6"
            >
              {isBusy ? (
                <div className="flex min-h-[460px] flex-col items-center justify-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF7F2] border border-[#E5DCCD]">
                    <Loader2 className="h-7 w-7 animate-spin text-[#B87D1E]" />
                  </div>
                  <h3 className="font-editorial mt-4 text-2xl font-semibold text-[#171412]">
                    Draping {garmentTab === "custom" ? "your custom style" : selectedStyle.name}
                  </h3>
                  <p className="mt-1.5 max-w-md text-sm text-[#5F564C]">
                    {twoPassProgress
                      ? `Two-pass ensemble fitting: Pass ${twoPassProgress.pass} of 2 (${twoPassProgress.partLabel}) so both the top and bottom pieces drape accurately.`
                      : apiStatus?.mode === "live"
                        ? "Clothsy AI is fitting the garment to your photo via our server-side idempotent job. Most fittings finish in under 30 seconds."
                        : "Running simulated Clothsy async workflow (POST /images → POST /tryons → GET /tryons/{id}) in Interactive Demo Mode."}
                  </p>
                  {garmentTab === "lookbook" && selectedStyle.twoPiece && (
                    <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                          twoPassProgress?.pass === 2
                            ? "border-[#1E6B4B]/30 bg-[#1E6B4B]/10 text-[#1E6B4B]"
                            : "border-[#B87D1E]/40 bg-[#B87D1E]/10 text-[#8C5E12]"
                        }`}
                      >
                        {twoPassProgress?.pass === 2 ? "✓" : "1."} Pass 1: {selectedStyle.twoPiece.top.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                          twoPassProgress?.pass === 2
                            ? "border-[#B87D1E]/40 bg-[#B87D1E]/10 text-[#8C5E12]"
                            : "border-[#E5DCCD] bg-[#FAF7F2] text-[#8C7B6B]"
                        }`}
                      >
                        2. Pass 2: {selectedStyle.twoPiece.bottom.label}
                      </span>
                    </div>
                  )}
                  <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs">
                    <span className="rounded-full bg-[#1E6B4B]/10 px-3 py-1 font-medium text-[#1E6B4B]">
                      ✓ Consent verified
                    </span>
                    <span className="rounded-full bg-[#FAF7F2] border border-[#E5DCCD] px-3 py-1 font-medium text-[#5F564C]">
                      <Clock className="mr-1 inline h-3.5 w-3.5" />
                      {elapsedSec}s elapsed
                    </span>
                  </div>
                </div>
              ) : activeLook ? (
                <div className="space-y-5">
                  <BeforeAfterSlider
                    beforeUrl={activeLook.beforeUrl}
                    afterUrl={activeLook.afterUrl}
                    styleName={activeLook.styleName}
                    mode={activeLook.mode}
                    cached={activeLook.cached}
                    twoPass={activeLook.twoPass}
                  />

                  {/* Tailoring Spec Card + Actions */}
                  <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#ECE4D7] bg-[#FAF7F2] p-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-editorial text-xl font-semibold text-[#171412]">
                          {activeLook.styleName}
                        </h3>
                        {activeLook.twoPass && (
                          <span className="rounded-full border border-[#B87D1E]/35 bg-[#B87D1E]/10 px-2 py-0.5 text-[11px] font-medium text-[#8C5E12]">
                            Two-pass fit (top + bottom)
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#5F564C]">
                        {activeLook.fabric} · <strong>{activeLook.yardage}</strong> · Est.{" "}
                        {activeLook.tailorEstimateGhs}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handlePinLook(activeLook)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CCB8] bg-white px-3.5 py-2 text-xs font-semibold text-[#171412] hover:bg-[#F5EFE5]"
                      >
                        <Bookmark className={`h-3.5 w-3.5 ${isPinned ? "fill-[#B87D1E] text-[#B87D1E]" : ""}`} />
                        {isPinned ? "Pinned to Shortlist" : "Pin to Compare"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCutSheetItem({
                            styleName: activeLook.styleName,
                            fabric: activeLook.fabric,
                            yardage: activeLook.yardage,
                            tailorEstimateGhs: activeLook.tailorEstimateGhs,
                            resultUrl: activeLook.afterUrl,
                            defaultNotes: activeLook.defaultNotes,
                            mode: activeLook.mode,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#A84A28] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#8E3C1F]"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Approve & Create Cut-Sheet
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Polished Initial / Empty Fitting Stage */
                <div className="grid items-center gap-6 py-2 md:grid-cols-[240px_1fr]">
                  <div className="relative mx-auto aspect-[3/4] w-full max-w-[240px] overflow-hidden rounded-2xl border border-[#E5DCCD] bg-[#F3EEE6]">
                    <img
                      src={clientPreviewUrl}
                      alt="Client ready for fitting"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-2.5 left-2.5 right-2.5 rounded-lg bg-[#171412]/80 px-2.5 py-1.5 text-center text-[11px] font-medium text-[#FAF7F2] backdrop-blur-xs">
                      Ready to fit: {garmentTab === "custom" ? (customGarmentTitle.trim() || "Custom Style") : selectedStyle.name}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF7F2] border border-[#E5DCCD] px-3 py-1 text-xs font-semibold text-[#8C5E12]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Idempotent & Credit-Protected
                    </span>
                    <h2 className="font-editorial text-3xl font-semibold leading-tight text-[#171412]">
                      Prevent costly fabric mistakes before the first cut.
                    </h2>
                    <p className="text-sm leading-relaxed text-[#5F564C]">
                      Selected silhouette: <strong className="text-[#171412]">{selectedStyle.name}</strong>{" "}
                      ({selectedStyle.fabric}, {selectedStyle.yardage}). Click{" "}
                      <strong>Preview Before Cutting</strong> on the left to drape it onto{" "}
                      {clientName} and compare before vs. after.
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={isBusy || !adultConsent || (garmentTab === "custom" && !customGarmentUrl)}
                        onClick={handleRunTryOn}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#171412] px-5 py-3 text-sm font-semibold text-[#FAF7F2] shadow-sm transition hover:bg-[#2C2621] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="h-4 w-4 text-[#E5B85B]" />
                        Preview {garmentTab === "custom" ? (customGarmentTitle.trim() || "Custom Style") : selectedStyle.name}
                      </button>
                    </div>
                    <ul className="space-y-2 text-xs text-[#5F564C]">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E6B4B]" />
                        <span>
                          Client photo uploads once (<strong>0 credits</strong>) and stays reusable for 24 hours.
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E6B4B]" />
                        <span>
                          Deterministic <code className="rounded bg-[#F3EEE6] px-1">Idempotency-Key</code> +
                          result cache prevents double-charging.
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1E6B4B]" />
                        <span>
                          Export a printable or WhatsApp-ready <strong>Tailor Cut-Sheet</strong> once approved.
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>
              )}
            </section>

            {/* Shortlist Comparison Strip */}
            {shortlist.length > 0 && (
              <section className="rounded-2xl border border-[#E6DDD0] bg-white p-5 shadow-[0_1px_3px_rgba(23,20,18,0.04)]">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-editorial text-xl font-semibold text-[#171412]">
                      Pinned Shortlist ({shortlist.length}/4)
                    </h3>
                    <p className="text-xs text-[#6D6358]">
                      Compare fitted silhouettes side-by-side before choosing which one to cut.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShortlist([])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#6D6358] hover:text-[#171412]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Clear
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {shortlist.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setActiveLook(item)}
                      className={`overflow-hidden rounded-xl border text-left transition ${
                        activeLook?.key === item.key
                          ? "border-[#171412] ring-2 ring-[#171412]/10"
                          : "border-[#E6DDD0] hover:border-[#C5B69F]"
                      }`}
                    >
                      <img
                        src={item.afterUrl}
                        alt={item.styleName}
                        className="aspect-[3/4] w-full object-cover"
                      />
                      <div className="p-2">
                        <div className="line-clamp-1 text-xs font-semibold text-[#171412]">
                          {item.styleName}
                        </div>
                        <div className="text-[11px] text-[#6D6358]">{item.yardage}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>

      <footer className="mt-10 border-t border-[#EAE1D3] bg-[#F5EFE6]/60 py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 text-xs text-[#6D6358] sm:flex-row sm:items-center sm:px-6">
          <p>
            <strong className="text-[#171412]">CutBefore</strong> · Built for HackTheFashion Global&apos;26 (Fashion for Everyone Track) · Powered by Clothsy AI Virtual Try-On API.
          </p>
          <p>
            Server-side key isolation · Explicit adult consent · AI-generated outputs clearly labelled.
          </p>
        </div>
      </footer>

      {cutSheetItem && (
        <CutSheetModal
          item={cutSheetItem}
          clientName={clientName}
          onClose={() => setCutSheetItem(null)}
        />
      )}
    </div>
  );
}
