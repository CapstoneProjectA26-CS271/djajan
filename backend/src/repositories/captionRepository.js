import { pool } from '../db/pool.js';

/** The owner's newest liked captions for a channel: few-shot examples for the next request (docs/AI_SPEC.md). */
export async function listLikedCaptions(channel, limit) {
  const { rows } = await pool.query(
    `SELECT style, content FROM captions
     WHERE channel = $1 AND feedback = 'like'
     ORDER BY created_at DESC
     LIMIT $2`,
    [channel, limit],
  );
  return rows;
}

/** Saves the variants of one request in a single statement, so a group is never half stored. */
export async function insertCaptions(captions) {
  const params = [];
  const tuples = captions.map((caption) => {
    params.push(
      caption.menuId,
      caption.channel,
      caption.variant,
      caption.style,
      caption.content,
      caption.promoPrice,
      caption.provider,
      caption.utmUrl,
      caption.utmContent,
      caption.groupId,
    );
    const first = params.length - 9;
    return `(${Array.from({ length: 10 }, (_, index) => `$${first + index}`).join(', ')})`;
  });
  const { rows } = await pool.query(
    `INSERT INTO captions
       (menu_id, channel, variant, style, content, promo_price, provider, utm_url, utm_content, group_id)
     VALUES ${tuples.join(', ')}
     RETURNING id, variant, style, content, provider, utm_url`,
    params,
  );
  return rows;
}
