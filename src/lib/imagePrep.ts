export interface PreparedImage {
  dataUrl: string;
  width: number;
  height: number;
  byteSize: number;
  resized: boolean;
  filename: string;
}

const MAX_DIMENSION = 1600; // Recommended by Clothsy AI docs for 4 MB limit & crisp detail
const MAX_BYTES = 4 * 1024 * 1024;

export async function prepareImageForClothsy(file: File): Promise<PreparedImage> {
  if (!["image/jpeg", "image/jpg", "image/png"].includes(file.type.toLowerCase())) {
    throw new Error("Please select a JPEG or PNG photo (Clothsy AI accepts JPEG/PNG up to 4 MB).");
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(bitmapUrl);
    const needsResize =
      img.naturalWidth > MAX_DIMENSION ||
      img.naturalHeight > MAX_DIMENSION ||
      file.size > MAX_BYTES * 0.85;

    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;
    if (needsResize) {
      const scale = Math.min(MAX_DIMENSION / img.naturalWidth, MAX_DIMENSION / img.naturalHeight, 1);
      targetW = Math.max(1, Math.round(img.naturalWidth * scale));
      targetH = Math.max(1, Math.round(img.naturalHeight * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not initialize image canvas.");
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = file.type === "image/png" && !needsResize ? "image/png" : "image/jpeg";
    let quality = 0.9;
    let dataUrl = canvas.toDataURL(outMime, quality);
    let byteSize = estimateBase64Bytes(dataUrl);

    while (byteSize > MAX_BYTES && quality > 0.5) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
      byteSize = estimateBase64Bytes(dataUrl);
    }

    if (byteSize > MAX_BYTES) {
      throw new Error("Image is still over 4 MB after compression. Try a smaller photo.");
    }

    return {
      dataUrl,
      width: targetW,
      height: targetH,
      byteSize,
      resized: needsResize,
      filename: file.name.replace(/\.[^.]+$/, "") + (outMime === "image/png" ? ".png" : ".jpg"),
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function fetchLocalAssetAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load studio asset: ${url}`);
  const blob = await res.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read studio image."));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image file."));
    img.src = src;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const base64 = dataUrl.split(",")[1] || "";
  return Math.floor((base64.length * 3) / 4);
}
