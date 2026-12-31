import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pairs = [
  ["binary-src/garment-kaba-top.jpg.b64", "public/studio/garment-kaba-top.jpg"],
  ["binary-src/garment-kaba-bottom.jpg.b64", "public/studio/garment-kaba-bottom.jpg"],
];

for (const [srcRel, dstRel] of pairs) {
  const src = path.join(root, srcRel);
  const dst = path.join(root, dstRel);
  if (!fs.existsSync(dst) && fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const b64 = fs.readFileSync(src, "utf8").trim();
    fs.writeFileSync(dst, Buffer.from(b64, "base64"));
  }
}
