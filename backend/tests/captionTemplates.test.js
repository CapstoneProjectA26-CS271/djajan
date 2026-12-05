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
      for (const promoPrice of [null, menu.price - 1000]) cases.push({ ...menu, channel, style, promoPrice });
    }
  }
}

describe('buildTemplateCaption', () => {
  it.each(cases)('passes the validator: $channel $style promo=$promoPrice ($name.length chars)', (input) => {
    const text = buildTemplateCaption(input);
    const context = buildCaptionContext(input);

    expect(checkCaptionText(text, context)).toEqual([]);
  });

  it('mentions the normal price as comparison during a promo', () => {
    const text = buildTemplateCaption({ style: 'promo', channel: 'threads', name: 'Classic Mac', price: 15000, promoPrice: 12000 });
    expect(text).toContain('Rp12.000 (biasanya Rp15.000)');
  });
});
