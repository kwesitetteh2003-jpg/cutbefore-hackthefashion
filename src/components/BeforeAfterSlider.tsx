import React, { useRef, useState } from "react";
import { Columns2, SlidersHorizontal, Sparkles } from "lucide-react";

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  styleName: string;
  mode: "live" | "demo";
  cached?: boolean;
  twoPass?: boolean;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  styleName,
  mode,
  cached,
  twoPass,
}) => {
  const [position, setPosition] = useState(52);
  const [viewMode, setViewMode] = useState<"slider" | "side">("slider");
  const containerRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.min(96, Math.max(4, Math.round(pct))));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1 && e.pointerType === "mouse") return;
    updateFromClientX(e.clientX);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPosition((p) => Math.max(4, p - 4));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPosition((p) => Math.min(96, p + 4));
    } else if (e.key === "Home") {
      e.preventDefault();
      setPosition(10);
    } else if (e.key === "End") {
      e.preventDefault();
      setPosition(90);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#171412] px-3 py-1 text-xs font-medium text-[#FAF7F2]">
            <Sparkles className="h-3.5 w-3.5 text-[#E5B85B]" />
            AI-Generated Fitting Preview
          </span>
          {mode === "demo" ? (
            <span className="inline-flex items-center rounded-full border border-[#C58B2B]/40 bg-[#C58B2B]/10 px-2.5 py-1 text-xs font-medium text-[#8C5E12]">
              Interactive Demo Preview
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-[#1E6B4B]/30 bg-[#1E6B4B]/10 px-2.5 py-1 text-xs font-medium text-[#1E6B4B]">
              Live Clothsy AI
            </span>
          )}
          {twoPass && (
            <span className="inline-flex items-center rounded-full border border-[#B87D1E]/35 bg-[#B87D1E]/10 px-2.5 py-1 text-xs font-medium text-[#8C5E12]">
              2-Pass Ensemble Fit
            </span>
          )}
          {cached && (
            <span className="inline-flex items-center rounded-full bg-[#ECE6DC] px-2.5 py-1 text-xs font-medium text-[#5F564C]">
              Cached · 0 credits
            </span>
          )}
        </div>

        <div className="inline-flex rounded-lg border border-[#E5DCCD] bg-[#FAF7F2] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("slider")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "slider"
                ? "bg-white text-[#171412] shadow-xs"
                : "text-[#6D6358] hover:text-[#171412]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Split Slider
          </button>
          <button
            type="button"
            onClick={() => setViewMode("side")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
              viewMode === "side"
                ? "bg-white text-[#171412] shadow-xs"
                : "text-[#6D6358] hover:text-[#171412]"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            Side by Side
          </button>
        </div>
      </div>

      {viewMode === "slider" ? (
        <div
          ref={containerRef}
          role="slider"
          tabIndex={0}
          aria-label={`Compare original client photo with ${styleName} fitting preview`}
          aria-valuemin={4}
          aria-valuemax={96}
          aria-valuenow={position}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onKeyDown={handleKeyDown}
          className="relative mx-auto aspect-[3/4] w-full max-w-[480px] cursor-ew-resize select-none overflow-hidden rounded-2xl border border-[#E5DCCD] bg-[#F1EBE0] shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B87D1E]"
        >
          {/* After (Fitted) full layer */}
          <img
            src={afterUrl}
            alt={`Virtual fitting preview wearing ${styleName}`}
            className="h-full w-full object-cover"
            draggable={false}
          />

          {/* Before (Original) clipped layer */}
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          >
            <img
              src={beforeUrl}
              alt="Original client photo"
              className="h-full w-full object-cover"
              draggable={false}
            />
          </div>

          {/* Labels */}
          <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
            Original
          </span>
          <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-[#171412]/80 px-2.5 py-1 text-[11px] font-medium text-[#FAF7F2] backdrop-blur-xs">
            Pre-Cut Preview
          </span>

          {/* Divider handle */}
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_10px_rgba(0,0,0,0.4)]"
            style={{ left: `${position}%` }}
          >
            <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-[#171412] text-white shadow-md">
              <span className="text-xs font-bold tracking-tighter">↔</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <figure className="overflow-hidden rounded-2xl border border-[#E5DCCD] bg-[#F1EBE0]">
            <img src={beforeUrl} alt="Original client photo" className="aspect-[3/4] w-full object-cover" />
            <figcaption className="border-t border-[#E5DCCD] bg-white px-3 py-2 text-xs font-medium text-[#5F564C]">
              Original Client Photo
            </figcaption>
          </figure>
          <figure className="overflow-hidden rounded-2xl border border-[#E5DCCD] bg-[#F1EBE0]">
            <img
              src={afterUrl}
              alt={`Virtual fitting preview wearing ${styleName}`}
              className="aspect-[3/4] w-full object-cover"
            />
            <figcaption className="border-t border-[#E5DCCD] bg-white px-3 py-2 text-xs font-medium text-[#171412]">
              Fitted: {styleName}{twoPass ? " (2-Pass Ensemble)" : ""}
            </figcaption>
          </figure>
        </div>
      )}

      <p className="text-center text-xs text-[#6D6358]">
        Drag the handle or use left/right arrow keys to inspect drape, neckline, and proportion before cutting cloth.
      </p>
    </div>
  );
};
