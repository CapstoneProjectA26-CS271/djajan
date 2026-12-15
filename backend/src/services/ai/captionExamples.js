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

/**
 * Captions the owner really published on Instagram and Threads (contoh_gaya_bahasa_djajan.txt, Des 2026).
 * Copied as written, with only these changes so the model has no facts to copy:
 * - other menu names are replaced with "[menu]";
 * - prices, dates, locations, package contents, offer mechanics, hashtags, and the persona name are left out,
 *   and so are offer-like or price claims ("ditraktir", "murah meriah") in examples that are not `offer`
 *   (captions that depend on them are not used at all);
 * - the brand name is written DJAJAN, as the system prompt requires.
 * `channels` lists where the example is shown: WhatsApp status gets the short Instagram ones.
 */
export const PUBLISHED_EXAMPLES = [
  {
    style: 'soft_selling',
    offer: false,
    channels: ['instagram', 'facebook', 'whatsapp'],
    text: 'GAJIAN CAIR JALAN-JALAN❌\nGAJIAN CAIR JAJAN-JAJAN✅\n\nBISA LANGSUNG ORDER SEKARANG KANG NJAJAN!🤩😋🍽',
  },
  {
    style: 'interaksi',
    offer: false,
    channels: ['instagram', 'facebook', 'whatsapp'],
    text: 'Rumah, rumah apa yang bisa bikin lega??\n….\nHOUSEEE banget, untung ada [menu]!!',
  },
  {
    style: 'interaksi',
    offer: false,
    channels: ['instagram', 'facebook'],
    text: 'Mangga, mangga apa yang bikin semua senang?\n\nMANGGAjak teman-teman beli [menu]!!! Hihihi….',
  },
  {
    style: 'soft_selling',
    offer: false,
    channels: ['instagram', 'facebook', 'whatsapp'],
    text: 'Awaass nanti jatuh cintaaa…\nCinta kepada si DJAJAN.\nJangan-jangan kuseleramu😋😋',
  },
  {
    style: 'promo',
    offer: false,
    channels: ['instagram', 'facebook'],
    text: 'Halo Konco DJAJAN!\n\nIni nih menu spesial kami, isiannya rame banget kayak malam minggu😆\n\nLESGOW!!! Grab yours!! 😍😍',
  },
  {
    style: 'promo',
    offer: true,
    channels: ['instagram', 'facebook', 'whatsapp'],
    text: 'APETIN PROMONYAAAA!!!!😍😋\n\nCuman modal chat dan klaim aja djajaners💛💚',
  },
  {
    style: 'interaksi',
    offer: false,
    channels: ['threads'],
    text: 'Tim mulut wajib ngunyah mendampingi aktivitas apapun, ANGKAT TANGAANNNN🫵🏼\nMac n Cheese yang cheesenya ngecheese banget, udah berangkatttt. Yang belom, nunggu apa? Gajian ya?🕺🏻',
  },
  {
    style: 'soft_selling',
    offer: false,
    channels: ['threads'],
    text: 'Mac n cheese dengan ngejunya ngeju creamy polll dijamin sendok pengen meluncur terus ke muluttt😋😋\nAda yang belum nyoba sesendok?🤔',
  },
  {
    style: 'interaksi',
    offer: false,
    channels: ['threads'],
    text: 'Wahai threads, pertemukan aku dengan kaum yang suka laperrr malem-malem🤯🤯',
  },
];

// Signature phrases from the owner's own past Instagram/Threads captions.
export const BRAND_PHRASES = [
  'Sapaan pembeli: "Konco Njajan" atau "Kang Njajan".',
  'Tagline: "Njajanlah sebelum njajan itu dilarang".',
  'Suka plesetan tebak-tebakan, contoh: "Mangga, mangga apa yang bikin semua senang? MANGGAjak teman-teman…".',
];

// Suroboyoan vocabulary (from AI-1). Used sparingly so non-Javanese readers still follow the caption.
export const SUROBOYO_WORDS = [
  'rek', 'lur', 'arek-arek', 'mbois', 'pol / puol', 'cangkruk', 'wani', 'ae', 'koen', 'suuuiippp',
  'uenak', 'sueger', 'gak rewel', 'santuy', 'lapo', 'gak cangs ta?', 'loss',
];
