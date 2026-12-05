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
const BODIES = {
  promo: {
    plain: ({ name, price }) => `Laper? Gas ${name} dari DJAJAN! 🧀 Creamy, gurih, bikin nagih, cukup ${price} aja.`,
    offer: ({ name, price }) => `Psst, ${name} lagi promo! 👀 Di DJAJAN sekarang ${price}. Buruan sebelum kelewatan ✨`,
  },
  soft_selling: {
    plain: ({ name, price }) =>
      `Pengen makan enak tapi dompet lagi tipis? 👀 ${name} dari DJAJAN jawabannya: creamy, gurih, bikin happy, cuma ${price} 💛`,
    offer: ({ name, price }) =>
      `Pengen makan enak tapi dompet lagi tipis? 👀 ${name} dari DJAJAN jawabannya: creamy, gurih, bikin happy, sekarang ${price} 💛`,
  },
  interaksi: {
    plain: ({ name, price }) =>
      `Kamu tim cheesy atau tim gurih? 🧀 Dua-duanya ada di ${name} dari DJAJAN, cuma ${price}! Komen timmu ya!`,
    offer: ({ name, price }) =>
      `Kamu tim cheesy atau tim gurih? 🧀 Dua-duanya ada di ${name} dari DJAJAN, sekarang ${price}! Komen timmu ya!`,
  },
};

/**
 * @param {{ style: string, channel: string, name: string, price: number, promoPrice?: number|null }} input
 * @returns {string}
 */
export function buildTemplateCaption({ style, channel, name, price, promoPrice = null }) {
  const priceText = promoPrice
    ? `cuma ${formatRupiah(promoPrice)} (biasanya ${formatRupiah(price)})`
    : formatRupiah(price);
  const body = BODIES[style][promoPrice ? 'offer' : 'plain']({ name, price: priceText });
  const hashtags = HASHTAGS[channel];

  const full = [body, CALL_TO_ACTION, hashtags].filter(Boolean).join('\n\n');
  if ([...full].length <= CHANNEL_GUIDE[channel].maxLength) return full;

  // Only reached with a very long menu name: keep the essentials.
  return `${name} dari DJAJAN, ${priceText}. Pesan lewat WhatsApp atau klik tautan di bawah!`;
}
