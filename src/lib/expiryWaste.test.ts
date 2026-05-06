import { describe, expect, it } from 'vitest';
import { Product, ProductBatch } from '../types';
import {
  calculateExpiryRisk,
  classifyBatch,
  estimateWasteLoss,
  getDaysUntilExpiry,
} from './expiryWaste';

const today = new Date('2026-05-07T10:00:00');

function batch(overrides: Partial<ProductBatch>): ProductBatch {
  return {
    id: 'batch-1',
    batchNumber: 'B-001',
    manufacturingDate: new Date('2026-01-01'),
    expiryDate: new Date('2026-05-07'),
    quantity: 5,
    costPrice: 10,
    ...overrides,
  };
}

function product(batches: ProductBatch[]): Product {
  return {
    id: 'product-1',
    name: 'Milk',
    sku: 'MILK',
    price: 20,
    cost: 8,
    stock: 10,
    minStock: 2,
    category: 'Dairy',
    description: '',
    taxable: true,
    active: true,
    createdAt: today,
    updatedAt: today,
    batches,
    trackInventory: true,
  };
}

describe('expiryWaste utilities', () => {
  it('classifies expired, today, near-expiry, watchlist, and healthy batches', () => {
    expect(classifyBatch(batch({ expiryDate: new Date('2026-05-06') }), today)).toBe('expired');
    expect(classifyBatch(batch({ expiryDate: new Date('2026-05-07') }), today)).toBe('expires_today');
    expect(classifyBatch(batch({ expiryDate: new Date('2026-05-12') }), today)).toBe('near_expiry');
    expect(classifyBatch(batch({ expiryDate: new Date('2026-05-20') }), today)).toBe('watchlist');
    expect(classifyBatch(batch({ expiryDate: new Date('2026-06-20') }), today)).toBe('healthy');
  });

  it('ignores zero-quantity and invalid expiry batches', () => {
    expect(classifyBatch(batch({ quantity: 0 }), today)).toBe('not_tracked');
    expect(classifyBatch(batch({ expiryDate: new Date('invalid') }), today)).toBe('not_tracked');
  });

  it('calculates days until expiry by calendar day', () => {
    expect(getDaysUntilExpiry(new Date('2026-05-10T23:59:00'), today)).toBe(3);
  });

  it('chooses the earliest tracked batch and calculates at-risk value', () => {
    const risk = calculateExpiryRisk(product([
      batch({ id: 'later', batchNumber: 'B-002', expiryDate: new Date('2026-05-20'), quantity: 4, costPrice: 12 }),
      batch({ id: 'soon', batchNumber: 'B-001', expiryDate: new Date('2026-05-08'), quantity: 3, costPrice: 9 }),
      batch({ id: 'empty', batchNumber: 'B-000', expiryDate: new Date('2026-05-06'), quantity: 0 }),
    ]), today);

    expect(risk.earliestBatch?.id).toBe('soon');
    expect(risk.status).toBe('near_expiry');
    expect(risk.atRiskQuantity).toBe(7);
    expect(risk.atRiskValue).toBe(75);
  });

  it('falls back to product cost when batch cost is missing', () => {
    expect(estimateWasteLoss(product([]), 3, batch({ costPrice: 0 }))).toBe(24);
  });
});
