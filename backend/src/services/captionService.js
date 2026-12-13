import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { insertCaptions, listLikedCaptions } from '../repositories/captionRepository.js';
import { findMenuById } from '../repositories/menuRepository.js';
import { draftCaptions } from './ai/captionPipeline.js';
import { formatRupiah } from './ai/captionPrompt.js';
import { readTrendHint } from './recommendationService.js';
import { ClientError } from '../utils/errors.js';

const MAX_LIKED_EXAMPLES = 3;

// docs/DATA_MODEL.md "Konvensi UTM". The link opens the menu's detail page, so the visitor lands on what the
// caption promotes; the catalog tracker reads UTM on any page.
function buildUtmUrl(slug, channel, utmContent) {
  const url = new URL(`/menu/${encodeURIComponent(slug)}`, env.PUBLIC_SITE_URL);
  url.searchParams.set('utm_source', channel);
  url.searchParams.set('utm_medium', 'social');
  url.searchParams.set('utm_campaign', slug);
  url.searchParams.set('utm_content', utmContent);
  return url.toString();
}

/** POST /api/admin/ai/captions: drafts three variants, stores them with their UTM links, and returns them. */
export async function createCaptions({ menuId, channel, style, promoPrice, extraNote, trendHint: wantsTrendHint = false }) {
  const menu = await findMenuById(menuId);
  if (!menu) throw new ClientError('Menu tidak ditemukan', 404);
  if (promoPrice !== null && promoPrice >= menu.price) {
    throw new ClientError(`Harga promo harus lebih kecil dari harga normal ${formatRupiah(menu.price)}`, 400);
  }

  const [likedCaptions, trendHint] = await Promise.all([
    listLikedCaptions(channel, MAX_LIKED_EXAMPLES),
    wantsTrendHint ? readTrendHint(menuId) : null,
  ]);
  const startedAt = Date.now();
  const drafted = await draftCaptions({ menu, channel, style, promoPrice, extraNote, trendHint, likedCaptions });
  const latencyMs = Date.now() - startedAt;

  const groupId = randomUUID();
  const saved = await insertCaptions(
    drafted.variants.map((variant) => {
      const utmContent = `${groupId.slice(0, 8)}-${variant.variant}`;
      return {
        menuId,
        channel,
        variant: variant.variant,
        style: variant.style,
        content: variant.content,
        promoPrice,
        provider: variant.provider,
        utmUrl: buildUtmUrl(menu.slug, channel, utmContent),
        utmContent,
        groupId,
      };
    }),
  );

  // The captions table has no latency column yet, so source and timing go to the log (Render keeps it).
  console.log(
    JSON.stringify({
      event: 'caption_generated',
      group_id: groupId,
      menu_id: menuId,
      channel,
      trend_hint: trendHint !== null,
      provider: drafted.provider,
      variant_providers: drafted.variants.map((variant) => variant.provider),
      latency_ms: latencyMs,
      calls: drafted.calls,
    }),
  );

  return {
    group_id: groupId,
    provider: drafted.provider,
    variants: saved
      .map(({ id, variant, style: variantStyle, content, provider, utm_url: utmUrl }) => ({
        id,
        variant,
        style: variantStyle,
        content,
        provider,
        utm_url: utmUrl,
      }))
      .sort((left, right) => left.variant.localeCompare(right.variant)),
  };
}
