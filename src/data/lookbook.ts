export interface TwoPiecePart {
  label: string;
  imageUrl: string;
  clothsyTitle: string; // <= 120 chars, single-garment title for Clothsy placement accuracy
}

export interface BespokeStyle {
  slug: string;
  name: string;
  subtitle: string;
  clothsyTitle: string; // <= 120 chars, engineered for Clothsy placement accuracy
  imageUrl: string;
  demoFittedUrl: string;
  fabric: string;
  yardage: string;
  leadTime: string;
  tailorEstimateGhs: string;
  occasions: string[];
  cutNotes: string;
  twoPiece?: {
    top: TwoPiecePart;
    bottom: TwoPiecePart;
  };
}

export const SAMPLE_CLIENT = {
  name: "Ama Mensah",
  location: "Osu, Accra",
  imageUrl: "/studio/ama-base.jpg",
  caption: "Full-length studio portrait · Ideal front-facing lighting",
};

export const BESPOKE_STYLES: BespokeStyle[] = [
  {
    slug: "osu-ankara-kaba",
    name: "Osu Structured Kaba & Slit",
    subtitle: "Indigo, ochre & terracotta wax print",
    clothsyTitle: "Tailored Ghanaian indigo and ochre Ankara peplum kaba blouse and midi slit skirt",
    imageUrl: "/studio/garment-kaba.jpg",
    demoFittedUrl: "/studio/fit-kaba.jpg",
    fabric: "GTP / Woodin 100% Cotton Ankara",
    yardage: "6 yards (half piece)",
    leadTime: "4–6 days",
    tailorEstimateGhs: "GHS 350 – 550",
    occasions: ["Traditional Engagement", "Wedding Guest", "Thanksgiving"],
    cutNotes: "Structured boned peplum waist, crisp sweetheart neckline, high-waisted pencil slit skirt.",
    twoPiece: {
      top: {
        label: "Kaba peplum blouse",
        imageUrl: "/studio/garment-kaba-top.jpg",
        clothsyTitle: "Sleeveless Ghanaian indigo and ochre Ankara structured peplum kaba blouse with mandarin collar",
      },
      bottom: {
        label: "Midi slit skirt",
        imageUrl: "/studio/garment-kaba-bottom.jpg",
        clothsyTitle: "High-waisted Ghanaian indigo and ochre Ankara wax-print midi pencil slit skirt",
      },
    },
  },
  {
    slug: "asante-royal-kente",
    name: "Asante Royal Kente Dress",
    subtitle: "Handwoven gold, emerald & burgundy strip cloth",
    clothsyTitle: "Bespoke Ghanaian royal gold and emerald handwoven Kente structured ceremonial midi dress",
    imageUrl: "/studio/garment-kente.jpg",
    demoFittedUrl: "/studio/fit-kente.jpg",
    fabric: "Bonwire Handwoven Kente + Satin Lining",
    yardage: "6 yards + 3 yds lining",
    leadTime: "7–10 days",
    tailorEstimateGhs: "GHS 650 – 950",
    occasions: ["Engagement", "Naming Ceremony", "Gala"],
    cutNotes: "Aligned horizontal weave across bodice, subtle puff shoulder, breathable satin inner lining.",
  },
  {
    slug: "accra-linen-kaftan",
    name: "Accra Embroidered Kaftan",
    subtitle: "Warm ivory linen with burnt-sienna threadwork",
    clothsyTitle: "Modern West African warm ivory linen ceremonial kaftan dress with burnt sienna geometric embroidery",
    imageUrl: "/studio/garment-kaftan.jpg",
    demoFittedUrl: "/studio/fit-kaftan.jpg",
    fabric: "Heavyweight Breathable Cotton-Linen",
    yardage: "4.5 yards",
    leadTime: "3–5 days",
    tailorEstimateGhs: "GHS 280 – 450",
    occasions: ["Sunday Service", "Diaspora Homecoming", "Coastal Dinner"],
    cutNotes: "Relaxed ceremonial drape, reinforced geometric neckline embroidery, deep hidden side pockets.",
  },
  {
    slug: "cape-coast-batik-jumpsuit",
    name: "Cape Coast Batik Jumpsuit",
    subtitle: "Cobalt & warm gold hand-dyed wide-leg silhouette",
    clothsyTitle: "Tailored cobalt blue and warm gold hand-dyed Batik wide-leg belted jumpsuit with lapel collar",
    imageUrl: "/studio/garment-jumpsuit.jpg",
    demoFittedUrl: "/studio/fit-jumpsuit.jpg",
    fabric: "Artisanal Ghanaian Hand-Dyed Batik",
    yardage: "4 yards",
    leadTime: "4–5 days",
    tailorEstimateGhs: "GHS 300 – 480",
    occasions: ["Graduation", "Creative Mixer", "Evening Reception"],
    cutNotes: "Notched collar, detachable waist sash, wide-leg trouser hem calibrated for 2-inch heels.",
  },
];
