// Brand voice material for the caption prompt (docs/AI_SPEC.md "Brand voice" and "Contoh gaya dari owner").
// The four examples are the owner's style guide, rewritten in AI_SPEC.md; they were never published as captions.
// They hold no prices, locations, or dates on purpose: the model copies whatever the examples contain.

/**
 * `offer: true` marks an example that talks about a deal. It is only shown to the model when the owner filled
 * `promo_price`; otherwise it would teach the model to invent offers (see findUnauthorizedOffers).
 */
export const OWNER_EXAMPLES = [
  {
    style: 'promo',
    offer: false,
    text: 'Keju lagi? Ya iyalah! 😋🧀 Creamy, cheesy, bikin nagih, siapa sanggup nolak? Gas DJAJAN hari ini!',
  },
  {
    style: 'soft_selling',
    offer: false,
    text: 'Pengen makan enak tapi dompet lagi tipis? 👀 Tenang, DJAJAN siap: creamy, gurih, dan bikin happy 💛',
  },
  {
    style: 'promo',
    offer: true,
    text: 'Psst, lagi ada promo nih! 👀 Menu favoritmu jadi lebih hemat di DJAJAN. Buruan sebelum kelewatan ✨',
  },
  {
    style: 'interaksi',
    offer: false,
    text: 'Kamu tim cheesy atau tim pedas? 🌶🧀 Di DJAJAN dua-duanya sama-sama bikin mood makan naik!',
  },
];

// Signature phrases from the owner's own past Instagram/Threads captions.
export const BRAND_PHRASES = [
  'Admin menyebut dirinya "Mijan".',
  'Sapaan pembeli: "Konco Njajan" atau "Kang Njajan".',
  'Tagline: "Njajanlah sebelum njajan itu dilarang".',
  'Suka plesetan tebak-tebakan, contoh: "Mangga, mangga apa yang bikin semua senang? MANGGAjak teman-teman…".',
];

// Suroboyoan vocabulary (from AI-1). Used sparingly so non-Javanese readers still follow the caption.
export const SUROBOYO_WORDS = [
  'rek', 'lur', 'arek-arek', 'mbois', 'pol / puol', 'cangkruk', 'wani', 'ae', 'koen', 'suuuiippp',
  'uenak', 'sueger', 'gak rewel', 'santuy', 'lapo', 'gak cangs ta?', 'loss',
];
