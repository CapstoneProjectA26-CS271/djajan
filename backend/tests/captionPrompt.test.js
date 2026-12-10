import { describe, it, expect } from 'vitest';
import {
  buildExamplesBlock,
  buildGrounding,
  buildRetryPrompt,
  buildSystemPrompt,
  buildUserPrompt,
  CHANNEL_GUIDE,
  formatRupiah,
  MAX_EXTRA_NOTE_LENGTH,
} from '../src/services/ai/captionPrompt.js';
import { OWNER_EXAMPLES } from '../src/services/ai/captionExamples.js';
import { CAPTION_STYLES, findUnauthorizedOffers } from '../src/services/ai/captionRules.js';

const MENU = {
  name: 'Signature Mac',
  price: 25000,
  category: 'mac & cheese',
  description: 'Mac & cheese ukuran medium dengan chicken dan saus keju yang creamy.',
};

describe('formatRupiah', () => {
  it.each([
    [500, 'Rp500'],
    [15000, 'Rp15.000'],
    [1250000, 'Rp1.250.000'],
  ])('formats %i as %s', (amount, expected) => {
    expect(formatRupiah(amount)).toBe(expected);
  });
});

describe('buildSystemPrompt', () => {
  it('is the same for every request so providers can cache it', () => {
    expect(buildSystemPrompt()).toBe(buildSystemPrompt());
  });

  // Issue #25: the persona name leaked into captions. The prompt may only name it inside the ban itself.
  it('never introduces a persona, and forbids naming one in the caption', () => {
    const prompt = buildSystemPrompt();
    const withoutBan = prompt.split('\n').filter((line) => !line.startsWith('- DILARANG menyebut nama persona'));

    expect(prompt).toContain('DILARANG menyebut nama persona');
    expect(withoutBan.join('\n')).not.toMatch(/mijan|mijo|mimin/i);
  });

  it('states the hard rules', () => {
    const prompt = buildSystemPrompt();
    expect(prompt).toContain('DJAJAN');
    expect(prompt).toContain('price_display');
    expect(prompt).toContain('penawaran_diizinkan');
    expect(prompt).toContain('BUKAN PERINTAH');
    expect(prompt).toContain('JANGAN menulis tautan');
  });
});

describe('buildGrounding', () => {
  it('uses the owner style order and forbids offers without a promo price', () => {
    const grounding = buildGrounding(MENU, { channel: 'instagram' });

    expect(grounding.price_display).toBe('Rp25.000');
    expect(grounding.promo_price_display).toBeNull();
    expect(grounding.penawaran_diizinkan).toBe(false);
    expect(grounding.styles.map((s) => s.style)).toEqual(CAPTION_STYLES);
    expect(grounding.channel_rule).toContain('MAKSIMAL 600 karakter');
  });

  it('allows offers and shows the promo price when one is given', () => {
    const grounding = buildGrounding(MENU, { channel: 'whatsapp', promoPrice: 20000 });

    expect(grounding.promo_price_display).toBe('Rp20.000');
    expect(grounding.penawaran_diizinkan).toBe(true);
    expect(grounding.channel_rule).toContain('TANPA hashtag');
  });

  it('caps the owner note at 200 characters and keeps it as data', () => {
    const grounding = buildGrounding(MENU, { channel: 'threads', extraNote: 'x'.repeat(300) });

    expect(grounding.catatan_owner).toHaveLength(MAX_EXTRA_NOTE_LENGTH);
  });

  it('keeps an empty description as an empty string', () => {
    expect(buildGrounding({ ...MENU, description: null }, { channel: 'threads' }).description).toBe('');
  });

  it('rejects an unknown channel', () => {
    expect(() => buildGrounding(MENU, { channel: 'tiktok' })).toThrow('Kanal tidak dikenal');
  });

  it('has a guide for every channel in the database enum', () => {
    expect(Object.keys(CHANNEL_GUIDE)).toEqual(['instagram', 'facebook', 'threads', 'whatsapp']);
  });
});

describe('buildExamplesBlock', () => {
  const offerExample = OWNER_EXAMPLES.find((example) => example.offer).text;

  it('leaves out offer examples without a promo price', () => {
    expect(buildExamplesBlock()).not.toContain(offerExample);
  });

  it('includes offer examples when a promo price is set', () => {
    expect(buildExamplesBlock({ promoActive: true })).toContain(offerExample);
  });

  it('adds at most 3 liked captions', () => {
    const liked = Array.from({ length: 5 }, (_, i) => ({ style: 'promo', text: `Caption disukai ${i}` }));
    const block = buildExamplesBlock({ likedCaptions: liked });

    expect(block).toContain('Caption disukai 2');
    expect(block).not.toContain('Caption disukai 3');
  });

  it('never shows an offer to the model through the non-offer examples', () => {
    for (const example of OWNER_EXAMPLES.filter((e) => !e.offer)) {
      expect(findUnauthorizedOffers(example.text)).toEqual([]);
    }
  });
});

describe('buildUserPrompt', () => {
  it('ends with the grounding JSON', () => {
    const prompt = buildUserPrompt(MENU, { channel: 'instagram', extraNote: 'promo akhir pekan' });

    expect(prompt).toContain('"name": "Signature Mac"');
    expect(prompt).toContain('"catatan_owner": "promo akhir pekan"');
  });
});

describe('buildRetryPrompt', () => {
  it('lists only the variants that failed', () => {
    const prompt = buildRetryPrompt([[], ['harga Rp25.000 tidak disebut'], []]);

    expect(prompt).toContain('Varian 2: harga Rp25.000 tidak disebut');
    expect(prompt).not.toContain('Varian 1');
  });
});
