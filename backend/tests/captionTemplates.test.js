import { describe, it, expect } from 'vitest';
import { buildCaptionContext, checkCaptionText } from '../src/services/ai/captionOutputValidator.js';
import { CHANNEL_GUIDE } from '../src/services/ai/captionPrompt.js';
import { CAPTION_STYLES } from '../src/services/ai/captionRules.js';
import { buildTemplateCaption } from '../src/services/ai/captionTemplates.js';

const MENUS = [
  { name: 'Classic Mac', price: 15000 },
  { name: 'Deluxe Mac', price: 30000 },
  { name: 'M'.repeat(100), price: 9_999_000 },
];
const cases = [];
for (const menu of MENUS) {
  for (const channel of Object.keys(CHANNEL_GUIDE)) {
    for (const style of CAPTION_STYLES) {
      for (const promoPrice of [null, menu.price - 1000]) {
        for (const variantIndex of [0, 1, 2]) cases.push({ ...menu, channel, style, promoPrice, variantIndex });
      }
    }
  }
}

describe('buildTemplateCaption', () => {
  it.each(cases)('passes the validator: $channel $style promo=$promoPrice variant $variantIndex ($name.length chars)', (input) => {
    const text = buildTemplateCaption(input);
    const context = buildCaptionContext(input);

    expect(checkCaptionText(text, context)).toEqual([]);
  });

  // Issue #25: one style for all three variants used to give three identical captions.
  it.each(CAPTION_STYLES.flatMap((style) => [null, 12000].map((promoPrice) => ({ style, promoPrice }))))(
    'gives three different captions for one style: $style promo=$promoPrice',
    ({ style, promoPrice }) => {
      const texts = [0, 1, 2].map((variantIndex) =>
        buildTemplateCaption({ style, channel: 'instagram', name: 'Classic Mac', price: 15000, promoPrice, variantIndex }),
      );
      expect(new Set(texts).size).toBe(3);
    },
  );

  it('mentions the normal price as comparison during a promo', () => {
    const text = buildTemplateCaption({ style: 'promo', channel: 'threads', name: 'Classic Mac', price: 15000, promoPrice: 12000 });
    expect(text).toContain('Rp12.000 (biasanya Rp15.000)');
  });
});
