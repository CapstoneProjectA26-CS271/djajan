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
import { OWNER_EXAMPLES, PUBLISHED_EXAMPLES } from '../src/services/ai/captionExamples.js';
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
    expect(grounding.channel_rule).toContain('sekitar 150 karakter, MAKSIMAL 300 karakter');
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
    for (const example of [...OWNER_EXAMPLES, ...PUBLISHED_EXAMPLES].filter((e) => !e.offer)) {
      expect(findUnauthorizedOffers(example.text)).toEqual([]);
    }
  });

  // findUnauthorizedOffers misses softer claims, and the model copies them as promises or price claims.
  it('keeps treats and price claims out of the non-offer published captions', () => {
    for (const example of PUBLISHED_EXAMPLES.filter((e) => !e.offer)) {
      expect(example.text).not.toMatch(/traktir|murah|hemat|tunjungan/i);
    }
  });

  it('shows only the published captions for the requested channel', () => {
    const threadsOnly = PUBLISHED_EXAMPLES.find((e) => e.channels.includes('threads')).text;
    const instagramOnly = PUBLISHED_EXAMPLES.find((e) => !e.channels.includes('threads')).text;

    expect(buildExamplesBlock({ channel: 'threads' })).toContain(threadsOnly);
    expect(buildExamplesBlock({ channel: 'threads' })).not.toContain(instagramOnly);
    expect(buildExamplesBlock({ channel: 'instagram' })).toContain(instagramOnly);
    expect(buildExamplesBlock({ channel: 'instagram' })).not.toContain(threadsOnly);
  });

  it('gives every channel at least one published caption', () => {
    for (const channel of Object.keys(CHANNEL_GUIDE)) {
      expect(PUBLISHED_EXAMPLES.some((e) => e.channels.includes(channel) && !e.offer)).toBe(true);
    }
  });

  it('leaves out the published offer caption without a promo price', () => {
    const offer = PUBLISHED_EXAMPLES.find((e) => e.offer).text;

    expect(buildExamplesBlock({ channel: 'instagram' })).not.toContain(offer);
    expect(buildExamplesBlock({ channel: 'instagram', promoActive: true })).toContain(offer);
  });

  // The model copies whatever the examples contain, so they must hold no facts of their own.
  it.each(PUBLISHED_EXAMPLES.map((e) => [e.text.split('\n')[0], e]))('keeps facts out of "%s"', (_, example) => {
    expect(example.text).not.toMatch(/mijan|mijo|mimin/i);
    expect(example.text).not.toMatch(/\d/);
    expect(example.text).not.toContain('#');
    expect(example.text).not.toMatch(/📍|https?:/);
    expect(example.text).not.toMatch(/\bdjajan\b/);
    for (const channel of example.channels) {
      expect(example.text.length).toBeLessThanOrEqual(CHANNEL_GUIDE[channel].maxLength);
    }
  });
});

describe('buildUserPrompt', () => {
  it('ends with the grounding JSON', () => {
    const prompt = buildUserPrompt(MENU, { channel: 'instagram', extraNote: 'promo akhir pekan' });

    expect(prompt).toContain('"name": "Signature Mac"');
    expect(prompt).toContain('"catatan_owner": "promo akhir pekan"');
  });

  it('shows the published captions of the requested channel', () => {
    const threadsOnly = PUBLISHED_EXAMPLES.find((e) => e.channels.includes('threads')).text;

    expect(buildUserPrompt(MENU, { channel: 'threads' })).toContain(threadsOnly);
    expect(buildUserPrompt(MENU, { channel: 'whatsapp' })).not.toContain(threadsOnly);
  });
});

describe('buildRetryPrompt', () => {
  it('lists only the variants that failed', () => {
    const prompt = buildRetryPrompt([[], ['harga Rp25.000 tidak disebut'], []]);

    expect(prompt).toContain('Varian 2: harga Rp25.000 tidak disebut');
    expect(prompt).not.toContain('Varian 1');
  });
});
