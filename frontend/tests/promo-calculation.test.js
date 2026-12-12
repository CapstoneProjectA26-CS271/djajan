import assert from 'node:assert/strict'
import test from 'node:test'
import { calculatePromo } from '../src/promo-calculation.js'

test('computes promo price, discount, profit, and gross margin', () => {
  assert.deepEqual(calculatePromo({ price: 25_000, cost: '12500', discount: '20' }), {
    promoPrice: 20_000,
    discountAmount: 5_000,
    grossProfit: 7_500,
    grossMargin: 0.375,
  })
})

test('rounds a fractional rupiah to the nearest rupiah', () => {
  const result = calculatePromo({ price: 15_001, cost: '8000', discount: '12.50' })
  assert.equal(result.promoPrice, 13_126)
  assert.equal(result.discountAmount, 1_875)
})

test('reports zero margin at break-even and negative margin below cost', () => {
  assert.equal(calculatePromo({ price: 20_000, cost: '15000', discount: '25' }).grossMargin, 0)
  assert.equal(calculatePromo({ price: 20_000, cost: '18000', discount: '25' }).grossMargin, -0.2)
})

test('distinguishes missing cost from an explicit zero cost', () => {
  assert.deepEqual(calculatePromo({ price: 20_000, cost: '', discount: '25' }), { promoPrice: 15_000, discountAmount: 5_000, grossProfit: null, grossMargin: null })
  assert.equal(calculatePromo({ price: 20_000, cost: '0', discount: '25' }).grossMargin, 1)
})

test('rejects invalid discounts and rounded prices outside the promo range', () => {
  assert.throws(() => calculatePromo({ price: 20_000, cost: '10000', discount: '100' }), /Masukkan diskon/)
  assert.throws(() => calculatePromo({ price: 20_000, cost: '10000', discount: '0.001' }), /Masukkan diskon/)
  assert.throws(() => calculatePromo({ price: 10, cost: '0', discount: '0.01' }), /Setelah pembulatan/)
  assert.throws(() => calculatePromo({ price: 10, cost: '0', discount: '99.99' }), /Setelah pembulatan/)
})
