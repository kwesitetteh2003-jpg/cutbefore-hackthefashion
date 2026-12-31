import React, { useEffect, useState } from "react";
import { Check, Copy, Printer, Scissors, X } from "lucide-react";

export interface CutSheetItem {
  styleName: string;
  fabric: string;
  yardage: string;
  tailorEstimateGhs: string;
  resultUrl: string;
  defaultNotes: string;
  mode: "live" | "demo";
}

interface CutSheetModalProps {
  item: CutSheetItem;
  clientName: string;
  onClose: () => void;
}

export const CutSheetModal: React.FC<CutSheetModalProps> = ({ item, clientName, onClose }) => {
  const [tailorShop, setTailorShop] = useState("Auntie Rose Atelier, Osu — Accra");
  const [eventDate, setEventDate] = useState("2027-02-14");
  const [bust, setBust] = useState("36");
  const [waist, setWaist] = useState("29");
  const [hip, setHip] = useState("40");
  const [length, setLength] = useState("44");
  const [notes, setNotes] = useState(item.defaultNotes);
  const [copied, setCopied] = useState(false);

  const approvalCode = `CB-${Math.abs(item.styleName.length * 7919).toString().slice(0, 4)}`;

  const whatsappSummary = [
    `*CutBefore Pre-Cut Tailor Approval (${approvalCode})*`,
    `Client: ${clientName || "Walk-in / Diaspora Client"}`,
    `Atelier: ${tailorShop}`,
    `Approved Style: ${item.styleName}`,
    `Fabric & Yardage: ${item.fabric} (${item.yardage})`,
    `Target Event Date: ${eventDate}`,
    `Measurements (in): Bust ${bust}" | Waist ${waist}" | Hip ${hip}" | Length ${length}"`,
    `Tailoring Notes: ${notes}`,
    `Status: Client approved AI fitting preview before cutting cloth.`,
  ].join("\n");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(whatsappSummary);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = whatsappSummary;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cutsheet-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5DCCD] bg-white shadow-2xl">
        <div className="kente-thread h-1.5 w-full" />
        <div className="flex items-start justify-between border-b border-[#EFE8DC] px-6 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#A84A28]">
              Pre-Cut Sign-Off · {approvalCode}
            </p>
            <h2 id="cutsheet-title" className="font-editorial text-2xl font-semibold text-[#171412]">
              Tailor Cut-Sheet & Client Approval
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cut-sheet"
            className="no-print rounded-lg p-1.5 text-[#6D6358] hover:bg-[#FAF7F2] hover:text-[#171412]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 p-6 sm:grid-cols-[180px_1fr]">
          <div className="space-y-2">
            <img
              src={item.resultUrl}
              alt={`Approved fitting for ${item.styleName}`}
              className="aspect-[3/4] w-full rounded-xl border border-[#E5DCCD] object-cover"
            />
            <p className="text-[11px] leading-snug text-[#6D6358]">
              AI-generated fitting preview ({item.mode === "live" ? "Clothsy AI" : "Demo Preview"}). Confirm drape & neckline before cutting.
            </p>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl bg-[#FAF7F2] p-3.5 text-sm">
              <div className="font-semibold text-[#171412]">{item.styleName}</div>
              <div className="mt-1 text-xs text-[#5F564C]">
                {item.fabric} · <strong>{item.yardage}</strong> · Est. {item.tailorEstimateGhs}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#5F564C]">
                Tailor / Atelier
                <input
                  type="text"
                  value={tailorShop}
                  onChange={(e) => setTailorShop(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#DDD2C0] bg-white px-3 py-2 text-sm text-[#171412] focus:border-[#B87D1E] focus:outline-none"
                />
              </label>
              <label className="block text-xs font-medium text-[#5F564C]">
                Event / Pickup Date
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#DDD2C0] bg-white px-3 py-2 text-sm text-[#171412] focus:border-[#B87D1E] focus:outline-none"
                />
              </label>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-[#5F564C]">Body Measurements (inches)</p>
              <div className="grid grid-cols-4 gap-2">
                {[
                  ["Bust", bust, setBust],
                  ["Waist", waist, setWaist],
                  ["Hip", hip, setHip],
                  ["Length", length, setLength],
                ].map(([label, val, setter]) => (
                  <label key={label as string} className="block text-[11px] text-[#6D6358]">
                    {label as string}
                    <input
                      type="text"
                      value={val as string}
                      onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                      className="mt-0.5 w-full rounded-lg border border-[#DDD2C0] px-2 py-1.5 text-sm font-medium text-[#171412]"
                    />
                  </label>
                ))}
              </div>
            </div>

            <label className="block text-xs font-medium text-[#5F564C]">
              Neckline, Sleeve & Seam Notes
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#DDD2C0] bg-white px-3 py-2 text-sm text-[#171412] focus:border-[#B87D1E] focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8DC] bg-[#FAF7F2] px-6 py-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E6B4B]">
            <Scissors className="h-4 w-4" />
            Ready to cut — client & tailor aligned
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CCB8] bg-white px-4 py-2 text-sm font-medium text-[#171412] hover:bg-[#F5EFE5]"
            >
              <Printer className="h-4 w-4" />
              Print Cut-Sheet
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-4 py-2 text-sm font-semibold text-[#FAF7F2] hover:bg-[#2C2621]"
            >
              {copied ? <Check className="h-4 w-4 text-[#7EE0A3]" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied for WhatsApp!" : "Copy WhatsApp Sign-Off"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
