import { describe, it, expect } from 'vitest';
import {
  buildCaptionContext,
  CaptionFormatError,
  checkCaptionStyle,
  checkCaptionText,
  findInventedVariants,
  findMisspelledBrand,
  findRupiahAmounts,
  fixBrandSpelling,
  fixJakartaPronouns,
  findSuroboyoWords,
  maskPrices,
  normalizeCaptionText,
  parseCaptionResponse,
  repairCaptionText,
} from '../src/services/ai/captionOutputValidator.js';

const instagram = buildCaptionContext({ name: 'Signature Mac', price: 25000, channel: 'instagram' });
const whatsappPromo = buildCaptionContext({ name: 'Signature Mac', price: 25000, promoPrice: 20000, channel: 'whatsapp' });
const GOOD = 'Laper malam? Signature Mac dari DJAJAN creamy pol, cuma Rp25.000! Pesan lewat WhatsApp ya 🧀';

describe('findRupiahAmounts', () => {
  it.each([
    ['Rp25.000', 25000],
    ['Rp 25.000', 25000],
    ['Rp25000', 25000],
    ['Rp. 25,000', 25000],
    ['Rp25.000,00', 25000],
    ['Rp25rb', 25000],
    ['Rp 25 ribu', 25000],
    ['25rb', 25000],
    ['25 ribu', 25000],
    ['25K', 25000],
    ['12,5k', 12500],
  ])('reads "%s" as %i', (text, amount) => {
    expect(findRupiahAmounts(`harga ${text} aja`).map((found) => found.amount)).toEqual([amount]);
  });

  it('does not read numbers that are not prices', () => {
    expect(findRupiahAmounts('isi 4 pcs, 2kali lipat, 100% keju, 08 jam')).toEqual([]);
  });
});

describe('checkCaptionText', () => {
  it('accepts a correct caption', () => {
    expect(checkCaptionText(GOOD, instagram)).toEqual([]);
  });

  it('accepts the name with different case and spacing', () => {
    expect(checkCaptionText(GOOD.replace('Signature Mac', 'SIGNATURE  mac'), instagram)).toEqual([]);
  });

  it.each([
    ['an empty text', '   ', 'teks kosong'],
    ['a missing name', 'Mac keju DJAJAN cuma Rp25.000!', 'nama menu "Signature Mac" tidak disebut persis'],
    ['a missing price', 'Signature Mac dari DJAJAN enak pol!', 'harga Rp25.000 tidak disebut'],
    ['an invented amount', `${GOOD} Ongkir cuma 5rb!`, 'ada nominal yang tidak boleh: "5rb"'],
    ['a link', `${GOOD} djajan.id/menu`, 'tidak boleh ada tautan'],
    ['a phone number', `${GOOD} WA 0812-3456-7890`, 'tidak boleh ada nomor telepon'],
    ['an offer without a promo price', `${GOOD} Diskon spesial!`, 'tidak boleh menyebut penawaran tanpa harga promo: diskon'],
    ['a persona name (issue #25)', `Halo, Mijan di sini! ${GOOD}`, 'jangan menyebut nama persona atau admin (Mijan)'],
    ['another persona name', `${GOOD} Salam dari mimin`, 'jangan menyebut nama persona atau admin (mimin)'],
  ])('rejects %s', (_case, text, message) => {
    expect(checkCaptionText(text, instagram).join('; ')).toContain(message);
  });

  it('rejects a caption over the channel limit', () => {
    expect(checkCaptionText(`${GOOD} ${'a'.repeat(600)}`, instagram).join()).toContain('maksimal 600 karakter');
  });

  it('counts an emoji as one character', () => {
    const text = `Signature Mac Rp25.000 ${'🧀'.repeat(570)}`;
    expect(checkCaptionText(text, instagram)).toEqual([]);
  });

  it('rejects hashtags on WhatsApp and more than 8 elsewhere', () => {
    expect(checkCaptionText('Signature Mac Rp20.000 #djajan', whatsappPromo).join()).toContain('tidak boleh memakai hashtag');
    expect(checkCaptionText(`${GOOD} #a #b #c #d #e #f #g #h #i`, instagram).join()).toContain('hashtag ada 9');
  });

  it('with a promo price requires the promo price and allows the normal price and offers', () => {
    expect(checkCaptionText('Signature Mac lagi promo: Rp20.000 dari Rp25.000!', whatsappPromo)).toEqual([]);
    expect(checkCaptionText('Signature Mac cuma Rp25.000!', whatsappPromo).join()).toContain('harga Rp20.000 tidak disebut');
  });
});

describe('persona names', () => {
  it.each(['Konco Njajan', 'Kang Njajan', 'njajanlah sebelum njajan itu dilarang', 'mijangan'])(
    'does not flag %s',
    (phrase) => {
      expect(checkCaptionText(`${GOOD} ${phrase}`, instagram).join()).not.toContain('persona');
    },
  );
});

describe('repairCaptionText', () => {
  it('removes links and phone numbers and fixes a wrong price', () => {
    const repaired = repairCaptionText('Signature Mac cuma Rp5.000! Cek https://bit.ly/x atau 081234567890', instagram);

    expect(repaired).toContain('Rp25.000');
    expect(repaired).not.toContain('bit.ly');
    expect(checkCaptionText(repaired, instagram)).toEqual([]);
  });

  it('appends the price when it is missing', () => {
    const repaired = repairCaptionText('Signature Mac dari DJAJAN enak pol!', instagram);
    expect(repaired.endsWith('Cuma Rp25.000!')).toBe(true);
  });

  it('removes the sentence that names a persona (issue #25)', () => {
    const repaired = repairCaptionText(`Halo, Mijo di sini! ${GOOD}`, instagram);

    expect(repaired).toBe(GOOD);
    expect(checkCaptionText(repaired, instagram)).toEqual([]);
  });

  it('cannot fix a missing name', () => {
    const repaired = repairCaptionText('Mac keju enak!', instagram);
    expect(checkCaptionText(repaired, instagram).join()).toContain('nama menu');
  });
});

describe('maskPrices', () => {
  it('hides every amount', () => {
    expect(maskPrices('Classic Mac Rp15.000, besok 12rb')).toBe('Classic Mac [harga], besok [harga]');
  });
});

describe('parseCaptionResponse', () => {
  const styles = ['promo', 'soft_selling', 'interaksi'];

  it('reads the variants and assigns styles by position', () => {
    const raw = '```json\n{"variants":[{"style":"x","text":" a "},{"text":"b"},{"style":"promo","text":"c"}]}\n```';
    expect(parseCaptionResponse(raw, styles)).toEqual([
      { style: 'promo', text: 'a' },
      { style: 'soft_selling', text: 'b' },
      { style: 'interaksi', text: 'c' },
    ]);
  });

  it.each([
    ['not JSON', 'Berikut caption-nya:', 'bukan JSON'],
    ['two variants', '{"variants":[{"text":"a"},{"text":"b"}]}', 'tepat 3 item'],
    ['no variants', '{"captions":[]}', 'tepat 3 item'],
  ])('rejects %s', (_case, raw, message) => {
    expect(() => parseCaptionResponse(raw, styles)).toThrow(CaptionFormatError);
    expect(() => parseCaptionResponse(raw, styles)).toThrow(message);
  });

  it('turns a missing text into an empty string for the checks to reject', () => {
    expect(parseCaptionResponse('{"variants":[{},{},{}]}', styles)[0].text).toBe('');
  });
});

describe('savings amounts', () => {
  const classicPromo = buildCaptionContext({ name: 'Classic Mac', price: 15000, promoPrice: 12000, channel: 'whatsapp' });

  it.each([
    'Classic Mac cuma Rp12.000! Normalnya Rp15.000, jadi hemat Rp12.000.',
    'Classic Mac cuma Rp12.000, hemat Rp3.000 dari harga Rp15.000!',
    'Classic Mac cuma Rp12.000, ada potongan 3rb!',
    'Classic Mac Rp12.000, lebih murah Rp3.000!',
  ])('rejects a stated savings amount: %s', (text) => {
    expect(checkCaptionText(text, classicPromo).join(' ')).toContain('jangan menyebut nominal hemat');
  });

  it('allows the promo and normal price without a savings amount', () => {
    expect(checkCaptionText('Classic Mac cuma Rp12.000 (normal Rp15.000), lebih hemat!', classicPromo)).toEqual([]);
  });

  it('repair drops the sentence with the savings amount and keeps the rest', () => {
    const text = 'Classic Mac cuma Rp12.000! Normalnya Rp15.000, jadi hemat Rp12.000. Gas pesan!';

    const repaired = repairCaptionText(text, classicPromo);

    expect(repaired).toBe('Classic Mac cuma Rp12.000! Gas pesan!');
    expect(checkCaptionText(repaired, classicPromo)).toEqual([]);
  });
});

describe('invented variants', () => {
  const signature = buildCaptionContext({
    name: 'Signature Mac',
    price: 25000,
    channel: 'instagram',
    category: 'mac & cheese',
    description: 'Mac & cheese ukuran medium dengan chicken dan saus keju yang creamy.',
  });

  it.each([
    ['Tim Cheesy atau Tim Spicy? Signature Mac cuma Rp25.000!', 'pedas'],
    ['Signature Mac ekstra chicken pedas, Rp25.000!', 'pedas'],
    ['Signature Mac pakai topping mozzarella, Rp25.000!', 'topping'],
    ['Signature Mac dengan chicken crunchy, Rp25.000!', 'crispy'],
  ])('rejects a variant the menu does not have: %s', (text, label) => {
    const errors = checkCaptionText(text, signature).join(' ');

    expect(errors).toContain(label);
    expect(errors).toContain('tidak ada di data menu');
  });

  it('allows a claim that the description supports', () => {
    const spicy = buildCaptionContext({
      name: 'Mac Pedas',
      price: 20000,
      channel: 'instagram',
      description: 'Mac & cheese dengan saus sambal level 3.',
    });

    expect(findInventedVariants('Mac Pedas level 3, sambalnya nendang! Rp20.000', spicy)).toEqual([]);
  });

  it('does not flag ordinary words', () => {
    expect(
      checkCaptionText('Signature Mac creamy, cheesy, bikin next level happy, cuma Rp25.000! Tim makan siang mana?', signature),
    ).toEqual([]);
  });
});

describe('Suroboyoan words', () => {
  it('counts whole words only, without brand phrases and hashtags', () => {
    const text =
      'Konco Njajan, Signature Mac bikin happy rek! Njajanlah sebelum njajan itu dilarang. Polos, ikan, kita. #Mbois';

    expect(findSuroboyoWords(text)).toEqual(['rek']);
  });

  it('allows up to three', () => {
    expect(checkCaptionStyle('Classic Mac mbois pol, uenak puol, Rp15.000 ae!')).toHaveLength(1);
    expect(checkCaptionStyle('Classic Mac mbois pol, enak banget, Rp15.000 ae!')).toEqual([]);
  });

  it('names the words in the message for the retry', () => {
    const [message] = checkCaptionStyle('Lapo rek? Mangan Signature Mac sing uenak iki ae, koen mesti seneng.');

    expect(message).toContain('kata Suroboyoan terlalu banyak');
    expect(message).toContain('lapo, rek, mangan');
    expect(message).toContain('maksimal 3');
  });
});

describe('brand spelling', () => {
  const classic = buildCaptionContext({ name: 'Classic Mac', price: 15000, channel: 'instagram' });

  it.each(['Djajan', 'djajan', '#djajan', 'DJAJIN', 'DJAJINya', 'DJAJEL', '#DJajanan'])('rejects "%s"', (brand) => {
    const errors = checkCaptionText(`Classic Mac dari ${brand} cuma Rp15.000!`, classic).join(' ');

    expect(errors).toContain('nama brand harus ditulis DJAJAN');
  });

  it('accepts DJAJAN, #DJAJAN, DJAJANnya, and words like Njajan', () => {
    expect(findMisspelledBrand('DJAJAN #DJAJAN DJAJANnya Konco Njajan, njajanlah, jajanan')).toEqual([]);
  });

  it.each([
    ['Classic Mac dari Djajan, #djajan', 'Classic Mac dari DJAJAN, #DJAJAN'],
    ['Classic Mac DJAJINya enak', 'Classic Mac DJAJANnya enak'],
    ['#DJajanan #MacAndCheese', '#DJAJAN #MacAndCheese'],
  ])('fixes "%s"', (text, fixed) => {
    expect(fixBrandSpelling(text)).toBe(fixed);
  });
});

describe('crispy claims', () => {
  const deluxe = buildCaptionContext({
    name: 'Deluxe Mac',
    price: 30000,
    channel: 'instagram',
    description: 'Mac & cheese dengan chicken dan lettuce, perpaduan creamy, gurih, dan segar dalam satu sajian.',
  });

  it('allows crunchy lettuce on a menu with lettuce, but not crispy chicken', () => {
    expect(findInventedVariants('Deluxe Mac pakai lettuce crunchy dan crunchy lettuce segar', deluxe)).toEqual([]);
    expect(findInventedVariants('Deluxe Mac pakai chicken crispy', deluxe)).toEqual(['crispy']);
  });

  it('repair drops the sentence with an invented claim and keeps the caption', () => {
    const text = 'Deluxe Mac dari DJAJAN cuma Rp30.000! Chicken-nya crispy banget. Gas pesan!';

    const repaired = repairCaptionText(text, deluxe);

    expect(repaired).toBe('Deluxe Mac dari DJAJAN cuma Rp30.000! Gas pesan!');
    expect(checkCaptionText(repaired, deluxe)).toEqual([]);
  });
});

describe('Jakarta pronouns', () => {
  it.each([
    ['Royale Mac siap temani hari lo!', 'Royale Mac siap temani hari kamu!'],
    ['Lo tim mana? Pilih tim lu, gue tunggu!', 'Kamu tim mana? Pilih tim kamu, aku tunggu!'],
    ['Gua udah coba, elo kapan?', 'Aku udah coba, kamu kapan?'],
  ])('replaces "%s"', (text, fixed) => {
    expect(fixJakartaPronouns(text)).toBe(fixed);
  });

  it('leaves words that only contain the letters, and hashtags', () => {
    const text = 'Halo Konco Njajan, lucu kan? Lokasi? Guest? #lo';

    expect(fixJakartaPronouns(text)).toBe(text);
  });

  it('normalizeCaptionText fixes the brand and the pronouns together', () => {
    expect(normalizeCaptionText('Djajan siap temenin lo! #djajan')).toBe('DJAJAN siap temenin kamu! #DJAJAN');
  });
});
