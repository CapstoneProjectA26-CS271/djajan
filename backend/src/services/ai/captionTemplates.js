// Last-resort captions (docs/AI_SPEC.md "Fallback & batas"): used for a variant the LLM could not get right, or for
// all three when no LLM answers. Deterministic, so they always pass checkCaptionText (see captionTemplates.test.js).
import { CHANNEL_GUIDE, formatRupiah } from './captionPrompt.js';

const HASHTAGS = {
  instagram: '#DJAJAN #jajansurabaya #jajanmurah',
  facebook: '#DJAJAN #jajansurabaya #jajanmurah',
  threads: '#jajansurabaya',
  whatsapp: '',
};

const CALL_TO_ACTION = 'Pesan lewat WhatsApp atau klik tautan di bawah ya, Konco Njajan!';

// `price` is the line about price: the normal price, or "cuma Rp20.000 (biasanya Rp25.000)" during a promo.
// Each style has 3 distinct openings/angles so fallback variants are never identical.
const BODIES = {
  promo: {
    plain: [
      ({ name, price }) => `Laper? Gas ${name} dari DJAJAN! 🧀 Creamy, gurih, bikin nagih, cukup ${price} aja.`,
      ({ name, price }) => `Waktunya ngemil enak bareng DJAJAN! ✨ Cobain ${name}, rasanya mantap pol dan harganya cuma ${price}.`,
      ({ name, price }) => `Jangan sampai kehabisan! ${name} dari DJAJAN siap nemenin harimu, cukup ${price} aja 💛`,
    ],
    offer: [
      ({ name, price }) => `Psst, ${name} lagi promo! 👀 Di DJAJAN sekarang ${price}. Buruan sebelum kelewatan ✨`,
      ({ name, price }) => `Kabar baik buat Konco Njajan! ${name} dari DJAJAN harganya lagi ${price}. Yuk langsung amankan 🧀`,
      ({ name, price }) => `Momen pas buat jajan hemat! Nikmati ${name} dari DJAJAN sekarang ${price} aja 💛`,
    ],
  },
  soft_selling: {
    plain: [
      ({ name, price }) =>
        `Pengen makan enak tapi dompet lagi tipis? 👀 ${name} dari DJAJAN jawabannya: creamy, gurih, bikin happy, cuma ${price} 💛`,
      ({ name, price }) =>
        `Mood lagi butuh yang gurih dan creamy? 🧀 ${name} dari DJAJAN pas banget nemenin santaimu, harganya cuma ${price}.`,
      ({ name, price }) =>
        `Nggak perlu bingung cari camilan hari ini, rek! Ada ${name} dari DJAJAN yang siap bikin harimu makin seru, cukup ${price} ✨`,
    ],
    offer: [
      ({ name, price }) =>
        `Pengen makan enak tapi dompet lagi tipis? 👀 ${name} dari DJAJAN jawabannya: creamy, gurih, bikin happy, sekarang ${price} 💛`,
      ({ name, price }) =>
        `Lagi pengen ngemil tanpa mikir panjang? 🧀 Pas banget, ${name} dari DJAJAN sekarang ${price}. Yuk cobain!`,
      ({ name, price }) =>
        `Teman santai paling pas buat hari ini: ${name} dari DJAJAN! Mumpung sekarang ${price}, langsung gaskeun ✨`,
    ],
  },
  interaksi: {
    plain: [
      ({ name, price }) =>
        `Kamu tim cheesy atau tim gurih? 🧀 Dua-duanya ada di ${name} dari DJAJAN, cuma ${price}! Komen timmu ya!`,
      ({ name, price }) =>
        `Kalau lagi pengen ${name} dari DJAJAN (${price}), kamu tim makan siang atau tim ngemil sore nih, rek? 👀`,
      ({ name, price }) =>
        `Satu kata buat ${name} dari DJAJAN yang harganya cuma ${price} ini? ✨ Tulis di kolom komentar ya, Konco Njajan!`,
    ],
    offer: [
      ({ name, price }) =>
        `Kamu tim cheesy atau tim gurih? 🧀 Dua-duanya ada di ${name} dari DJAJAN, sekarang ${price}! Komen timmu ya!`,
      ({ name, price }) =>
        `Mumpung ${name} dari DJAJAN sekarang ${price}, kamu tim langsung borong atau tim ajak temen patungan nih? 👀`,
      ({ name, price }) =>
        `Siapa yang dari kemarin nungguin ${name} dari DJAJAN turun harga? 🧀 Sekarang ${price}, tag temenmu di bawah!`,
    ],
  },
};

/**
 * @param {{ style: string, channel: string, name: string, price: number, promoPrice?: number|null, variantIndex?: number }} input
 * @returns {string}
 */
export function buildTemplateCaption({ style, channel, name, price, promoPrice = null, variantIndex = 0 }) {
  const priceText = promoPrice
    ? `cuma ${formatRupiah(promoPrice)} (biasanya ${formatRupiah(price)})`
    : formatRupiah(price);
  const templates = BODIES[style][promoPrice ? 'offer' : 'plain'];
  const pick = templates[variantIndex % templates.length];
  const body = pick({ name, price: priceText });
  const hashtags = HASHTAGS[channel];

  const full = [body, CALL_TO_ACTION, hashtags].filter(Boolean).join('\n\n');
  if ([...full].length <= CHANNEL_GUIDE[channel].maxLength) return full;

  // Only reached with a very long menu name: keep the essentials.
  const short = `${name} dari DJAJAN, ${priceText}. Pesan lewat WhatsApp atau klik tautan di bawah!`;
  if ([...short].length <= CHANNEL_GUIDE[channel].maxLength) return short;
  // A 100-character name with a promo price on WhatsApp: the name and price are what must stay.
  return `${name} dari DJAJAN, ${priceText}.`;
}
