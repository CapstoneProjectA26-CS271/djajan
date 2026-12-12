const samples = {
  'classic-mac': { rating: 5, comment: 'Saus kejunya creamy dan rasanya pas. Porsinya cocok buat camilan.' },
  'deluxe-mac': { rating: 5, comment: 'Suka perpaduan saus keju dan seladanya. Rasanya jadi lebih segar.' },
  'royale-mac': { rating: 4, comment: 'Tambahan ayamnya bikin lebih mengenyangkan. Kejunya terasa.' },
  'signature-mac': { rating: 5, comment: 'Porsinya pas buat makan siang. Ayam dan saus kejunya cocok.' },
}

const storageKey = slug => `djajan:local-reviews:${slug}`

export function readReviewPreview(slug) {
  let local = []
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey(slug)) ?? '[]')
    if (Array.isArray(stored)) local = stored.filter(review =>
      typeof review?.id === 'string' && typeof review.comment === 'string' &&
      Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5)
  } catch {
    // Preview data is still available if browser storage is blocked or unreadable.
  }
  const sample = Object.hasOwn(samples, slug) ? samples[slug] : null
  const example = sample ? { ...sample, id: `sample-${slug}`, sample: true } : null
  const reviews = example ? [...local, example] : local
  return {
    reviews,
    review_count: reviews.length,
    average_rating: reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null,
    latest_comment: reviews[0]?.comment,
    sample: reviews[0]?.sample,
  }
}

export function saveReviewPreview(slug, { rating, comment }) {
  const { reviews } = readReviewPreview(slug)
  const local = reviews.filter(review => !review.sample)
  const review = { id: crypto.randomUUID(), rating, comment, created_at: new Date().toISOString() }
  localStorage.setItem(storageKey(slug), JSON.stringify([review, ...local].slice(0, 20)))
  return readReviewPreview(slug)
}
