import { describe, it, expect } from 'vitest';
import { parsePriceText, parseVisionResponse, VisionFormatError } from '../src/services/ai/visionOutput.js';

describe('parsePriceText', () => {
  it.each([
    ['25k', 25000],
    ['25K', 25000],
    ['25rb', 25000],
    ['25 ribu', 25000],
    ['25.000', 25000],
    ['Rp 25.000', 25000],
    ['Rp25.000', 25000],
    ['25,000', 25000],
    ['Rp25.000,-', 25000],
    ['Rp 25.000,00', 25000],
    ['IDR 25000', 25000],
    ['25000', 25000],
    ['25,5k', 25500],
    ['12.5rb', 12500],
    ['1.250.000', 1250000],
    ['1,5jt', 1500000],
    [25000, 25000],
  ])('reads %j as %i', (text, price) => {
    expect(parsePriceText(text)).toEqual({ price, assumed: false });
  });

  it('reads a bare number under 100 as thousands, marked as assumed', () => {
    expect(parsePriceText('25')).toEqual({ price: 25000, assumed: true });
  });

  it('keeps a bare 100–999 as written, marked as assumed', () => {
    expect(parsePriceText('500')).toEqual({ price: 500, assumed: true });
  });

  it.each([null, undefined, '', 'habis', '20-25k', '5k/7k', '1.250,000', '25,5', '25.5.5k', '0', '20jt', 'Rp'])(
    'gives no price for %j',
    (text) => {
      expect(parsePriceText(text)).toEqual({ price: null, assumed: false });
    },
  );
});

describe('parseVisionResponse', () => {
  it('normalizes items and marks the ones to check', () => {
    const raw = JSON.stringify({
      items: [
        { name: '  Dimsum   Mentai ', price_text: '25k', confidence: 0.92 },
        { name: 'Es Teh', price_text: '5', confidence: 0.95 },
        { name: 'Ayam Geprek', price_text: null, confidence: 0.4 },
        { name: 'Mac Cheese', price_text: 'Rp 20.000', confidence: 0.55 },
        { name: '', price_text: '10k', confidence: 1 },
      ],
      warnings: ['Bagian bawah foto agak buram'],
    });

    const { items, warnings } = parseVisionResponse(raw);

    expect(items).toEqual([
      { name: 'Dimsum Mentai', price: 25000, price_text: '25k', confidence: 0.92, needs_review: false },
      { name: 'Es Teh', price: 5000, price_text: '5', confidence: 0.95, needs_review: true },
      { name: 'Ayam Geprek', price: null, price_text: null, confidence: 0.4, needs_review: true },
      { name: 'Mac Cheese', price: 20000, price_text: 'Rp 20.000', confidence: 0.55, needs_review: true },
    ]);
    expect(warnings).toEqual([
      'Bagian bawah foto agak buram',
      'Harga Es Teh tertulis "5", dibaca sebagai Rp5.000. Cek lagi.',
      'Harga Ayam Geprek tidak terbaca, isi manual.',
    ]);
  });

  it('accepts a fenced answer and clamps confidence', () => {
    const raw = '```json\n{"items":[{"name":"Tahu","price_text":"3rb","confidence":1.7}]}\n```';

    expect(parseVisionResponse(raw)).toEqual({
      items: [{ name: 'Tahu', price: 3000, price_text: '3rb', confidence: 1, needs_review: false }],
      warnings: [],
    });
  });

  it('treats a missing confidence as 0, so the item is checked', () => {
    const { items } = parseVisionResponse('{"items":[{"name":"Tahu","price_text":"3k"}]}');

    expect(items[0]).toMatchObject({ confidence: 0, needs_review: true });
  });

  it('warns about a price it cannot read', () => {
    const { items, warnings } = parseVisionResponse('{"items":[{"name":"Es Teh","price_text":"5k/7k","confidence":0.9}]}');

    expect(items[0]).toMatchObject({ price: null, needs_review: true });
    expect(warnings).toEqual(['Harga Es Teh ("5k/7k") tidak bisa dibaca otomatis, isi manual.']);
  });

  it('keeps at most 50 items', () => {
    const many = Array.from({ length: 55 }, (_, i) => ({ name: `Menu ${i}`, price_text: '10k', confidence: 0.9 }));

    const { items, warnings } = parseVisionResponse(JSON.stringify({ items: many }));

    expect(items).toHaveLength(50);
    expect(warnings).toEqual(['Hanya 50 menu pertama yang diambil; sisanya tambahkan manual.']);
  });

  it('returns an empty draft for a photo that is not a menu', () => {
    const raw = '{"items":[],"warnings":["Foto ini bukan daftar menu"]}';

    expect(parseVisionResponse(raw)).toEqual({ items: [], warnings: ['Foto ini bukan daftar menu'] });
  });

  it.each(['bukan json', '{"items":"x"}', '{"warnings":[]}', 'null'])('rejects %j', (raw) => {
    expect(() => parseVisionResponse(raw)).toThrow(VisionFormatError);
  });
});
