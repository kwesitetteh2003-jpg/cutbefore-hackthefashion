# CutBefore — Pre-Cut Virtual Fitting Studio for Bespoke Tailors & Clients

> **Try the style on your own body before the scissors touch the cloth.**

Built for **HackTheFashion Global'26** (**Fashion for Everyone** Track) using the **Clothsy AI Virtual Try-On API**.

**Live app:** https://cutbefore.vercel.app  
**Demo Video:** [Watch the demo](https://youtu.be/rO-JiZmLYIE)  
**Devpost:** https://devpost.com/software/cutbefore

## The Problem
Across Ghana, West Africa, and bespoke tailoring hubs worldwide, outfits for weddings, traditional engagements, naming ceremonies, and graduations are custom-sewn from expensive yards of Kente, Ankara, batik, or lace. Clients bring a fabric bundle and an inspiration photo to a neighborhood tailor — and once the scissors cut the cloth, **there is no undo**. Diaspora clients ordering outfits from Accra tailors also have no way to attend in-person fittings.

## What CutBefore Does
1. **One-Upload Client Photo & Adult Consent Gate:** Uploads the client's photo once via Clothsy `POST /images` (**0 credits**) and reuses the returned `img_...` ID for 24 hours across multiple styles. Client-side Canvas auto-resizes photos to `<= 1600 px` and `< 4 MB` JPEG/PNG. Explicit 18+ consent is enforced on both UI and server.
2. **Accra Bespoke Lookbook + Custom Tailor Reference Upload:** Preview authentic Ghanaian silhouettes (*Osu Structured Kaba & Slit*, *Asante Royal Kente Dress*, *Accra Embroidered Linen Kaftan*, *Cape Coast Batik Jumpsuit*) or upload any custom reference garment with a descriptive Clothsy `title` (`<= 120` chars) to optimize placement accuracy.
3. **Two-Pass Try-On for Two-Piece Ensembles:** Clothsy AI recommends one garment per image for placement accuracy. Two-piece lookbook outfits (*Osu Structured Kaba & Slit*) automatically run a sequential two-pass flow — Pass 1 fits the cropped top (*Kaba peplum blouse*) onto the client photo, and Pass 2 fits the cropped bottom (*Midi slit skirt*) onto Pass 1's output — with live per-pass UI progress, distinct deterministic `Idempotency-Key` headers, Pass 1 reuse on retry, and full credit-refund handling.
4. **Credit-Protected Clothsy AI Engine:** Server-side `server/clothsy.ts` wraps `POST /images`, `POST /tryons` (with deterministic SHA-256 `Idempotency-Key` headers so retries never double-charge), and `GET /tryons/{id}` polling with `RATE_LIMITED` / `failed` credit-refund handling and an in-memory result cache.
4. **Interactive Before/After Slider & Shortlist Pinboard:** Mouse, touch, and keyboard-accessible split slider + side-by-side view, clearly labelled as AI-generated previews, with a 4-look shortlist strip.
5. **Pre-Cut Tailor Approval Slip (Cut-Sheet):** Generates a printable Cut-Sheet and a one-tap **WhatsApp Sign-Off** message with fabric yardage, measurements, and tailoring notes before cutting.

## Architecture & Security
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite 6.
- **Server / API:** `server/clothsy.ts` + Vercel Serverless Functions (`/api/status`, `/api/upload`, `/api/tryon`, `/api/tryon-status`).
- **Key Isolation:** `CLOTHSY_API_KEY` is read strictly on the server via `process.env.CLOTHSY_API_KEY` and is never bundled into browser code.
- **Interactive Demo Mode:** When `CLOTHSY_API_KEY` is unset, the app runs in a clearly labelled Interactive Demo Mode with studio previews. Adding `CLOTHSY_API_KEY` switches automatically to Live Clothsy AI calls.

## Local Setup
```bash
npm install
cp .env.example .env
# Optional: add CLOTHSY_API_KEY=clothsy_live_... to .env for live Clothsy AI calls
npm test
npm run dev
```

## Deployment (Vercel)
1. Import this repository in Vercel.
2. Add `CLOTHSY_API_KEY` under **Project Settings → Environment Variables**.
3. Deploy — `vercel.json` serves the SPA and `/api/*` serverless functions automatically.

## AI Tools Disclosure
- **Core Product AI:** Clothsy AI Virtual Try-On API (`POST /images`, `POST /tryons`, `GET /tryons/{id}`) for virtual garment fitting.
- **Development Assistance:** AI coding and image-generation tools were used during development for code scaffolding, unit test authoring, and generating the synthetic studio sample assets used in Interactive Demo Mode. All architecture decisions, API integration logic, testing, and UX polish were reviewed and verified by the author.

## Two-Piece Ensemble Engineering

- **Solved with Two-Pass Try-On:** Earlier single-pass Clothsy AI runs on two-piece outfits (*Osu Structured Kaba & Slit*) occasionally fitted only the blouse or only the skirt, because Clothsy's API places one garment per image best. CutBefore now splits two-piece lookbook sets into separate top and bottom garment assets and runs a two-pass try-on (Pass 1: blouse on client photo; Pass 2: skirt on Pass 1's result), verified live on production with both pieces fitted. For custom two-piece uploads, uploading the top and bottom separately yields the same consistency. Note that on wide-stance trouser photos, Pass 2's lower drape closely tracks the client's leg stance.

## Created by

**Rufus Worlanyo** is a software developer. He designed and built CutBefore solo, from product design and interface to backend, API integration and deployment.

## License
MIT License — see [LICENSE](./LICENSE).
