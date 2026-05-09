import { describe, expect, it } from 'vitest';
import { Product, ProductBatch } from '../types';
import {
  buildWasteComboDealInitialData,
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

function product(batches: ProductBatch[], overrides: Partial<Product> = {}): Product {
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
    ...overrides,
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

  it('builds a reviewed waste combo deal with healthy companions and 10% off the bundle total', () => {
    const pepsi = product([batch({ id: 'pepsi-batch', expiryDate: new Date('2026-05-07') })], {
      id: 'pepsi',
      name: 'Pepsi',
      sku: 'PEP',
      category: 'Beverages',
      price: 100,
    });
    const fries = product([], {
      id: 'fries',
      name: 'Fries',
      sku: 'FRI',
      category: 'Sides',
      price: 50,
      batches: [batch({ id: 'fries-batch', expiryDate: new Date('2026-06-20') })],
    });
    const burger = product([], {
      id: 'burger',
      name: 'Zinger Burger',
      sku: 'BRG',
      category: 'Mains',
      price: 200,
      batches: [batch({ id: 'burger-batch', expiryDate: new Date('2026-06-20') })],
    });
    const riskyDessert = product([], {
      id: 'dessert',
      name: 'Cake Slice',
      sku: 'CAK',
      category: 'Desserts',
      price: 30,
      batches: [batch({ id: 'cake-batch', expiryDate: new Date('2026-05-08') })],
    });

    const products = [pepsi, fries, burger, riskyDessert];
    const risks = products.map(item => calculateExpiryRisk(item, today));
    const deal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0);

    expect(deal.items).toEqual([
      { productId: 'pepsi', quantity: 1 },
      { productId: 'burger', quantity: 1 },
      { productId: 'fries', quantity: 1 },
    ]);
    expect(deal.price).toBe('315.00');
    expect(deal.validTo).toBe('2026-05-07');
    expect(deal.description).toContain('Pepsi with Zinger Burger and Fries');
    expect(`${deal.name} ${deal.description}`.toLowerCase()).not.toContain('waste');
  });

  it('rotates generated deal names and descriptions across templates', () => {
    const pepsi = product([batch({ id: 'pepsi-batch', expiryDate: new Date('2026-05-07') })], {
      id: 'pepsi',
      name: 'Pepsi',
      sku: 'PEP',
      category: 'Beverages',
      price: 100,
    });
    const fries = product([], {
      id: 'fries',
      name: 'Fries',
      sku: 'FRI',
      category: 'Sides',
      price: 50,
      batches: [batch({ id: 'fries-batch', expiryDate: new Date('2026-06-20') })],
    });
    const products = [pepsi, fries];
    const risks = products.map(item => calculateExpiryRisk(item, today));
    const firstDeal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0);
    const secondDeal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0.8);

    expect(firstDeal.name).not.toBe(secondDeal.name);
    expect(firstDeal.description).not.toBe(secondDeal.description);
    expect(`${secondDeal.name} ${secondDeal.description}`.toLowerCase()).not.toContain('waste');
  });

  it('excludes inactive, weight-based, out-of-stock, same-category, and duplicate companions', () => {
    const selected = product([batch({ expiryDate: new Date('2026-05-08') })], {
      id: 'selected',
      name: 'Sandwich',
      sku: 'SAN',
      category: 'Mains',
      price: 300,
    });
    const inactive = product([], { id: 'inactive', name: 'Inactive', sku: 'INA', category: 'Sides', active: false });
    const weightBased = product([], { id: 'weight', name: 'Weighted', sku: 'WEI', category: 'Sides', isWeightBased: true });
    const outOfStock = product([], { id: 'out', name: 'Out', sku: 'OUT', category: 'Sides', stock: 0 });
    const sameCategory = product([], { id: 'same', name: 'Same Category', sku: 'SAM', category: 'Mains' });
    const valid = product([], { id: 'drink', name: 'Drink', sku: 'DRI', category: 'Beverages', price: 100 });

    const products = [selected, inactive, weightBased, outOfStock, sameCategory, valid];
    const risks = products.map(item => calculateExpiryRisk(item, today));
    const deal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0);

    expect(deal.items).toEqual([
      { productId: 'selected', quantity: 1 },
      { productId: 'drink', quantity: 1 },
    ]);
    expect(deal.price).toBe('360.00');
  });

  it('prefers attractive category pairings over cheap filler products', () => {
    const selected = product([batch({ expiryDate: new Date('2026-05-08') })], {
      id: 'burger',
      name: 'Zinger Burger',
      sku: 'BRG',
      category: 'Fast Foods',
      price: 250,
    });
    const water = product([], {
      id: 'water',
      name: 'Water',
      sku: 'WTR',
      category: 'Beverages',
      price: 50,
    });
    const margarita = product([], {
      id: 'margarita',
      name: 'Mint Margarita',
      sku: 'MM',
      category: 'Beverages',
      price: 260,
    });
    const fries = product([], {
      id: 'fries',
      name: 'Pizza Fries',
      sku: 'FRI',
      category: 'Sides',
      price: 150,
    });
    const premadeCombo = product([], {
      id: 'combo',
      name: 'Burger Combo',
      sku: 'COM',
      category: 'Combos',
      price: 1150,
    });

    const products = [selected, water, margarita, fries, premadeCombo];
    const risks = products.map(item => calculateExpiryRisk(item, today));
    const deal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0);

    expect(deal.items).toEqual([
      { productId: 'burger', quantity: 1 },
      { productId: 'fries', quantity: 1 },
      { productId: 'margarita', quantity: 1 },
    ]);
    expect(deal.items?.some(item => item.productId === 'water')).toBe(false);
    expect(deal.items?.some(item => item.productId === 'combo')).toBe(false);
  });

  it('never auto-selects water even when it is the only beverage companion', () => {
    const selected = product([batch({ expiryDate: new Date('2026-05-08') })], {
      id: 'burger',
      name: 'Zinger Burger',
      sku: 'BRG',
      category: 'Fast Foods',
      price: 250,
    });
    const water = product([], {
      id: 'water',
      name: 'Water',
      sku: 'WTR',
      category: 'Beverages',
      price: 50,
    });
    const fries = product([], {
      id: 'fries',
      name: 'Pizza Fries',
      sku: 'FRI',
      category: 'Sides',
      price: 150,
    });

    const products = [selected, water, fries];
    const risks = products.map(item => calculateExpiryRisk(item, today));
    const deal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0.99);

    expect(deal.items).toEqual([
      { productId: 'burger', quantity: 1 },
      { productId: 'fries', quantity: 1 },
    ]);
    expect(deal.items?.some(item => item.productId === 'water')).toBe(false);
  });

  it('can choose different eligible companions for repeated generated drafts', () => {
    const selected = product([batch({ expiryDate: new Date('2026-05-08') })], {
      id: 'burger',
      name: 'Zinger Burger',
      sku: 'BRG',
      category: 'Fast Foods',
      price: 250,
    });
    const fries = product([], {
      id: 'fries',
      name: 'Pizza Fries',
      sku: 'FRI',
      category: 'Sides',
      price: 150,
    });
    const wings = product([], {
      id: 'wings',
      name: 'Spicy Wings',
      sku: 'WNG',
      category: 'Sides',
      price: 620,
    });
    const margarita = product([], {
      id: 'margarita',
      name: 'Mint Margarita',
      sku: 'MM',
      category: 'Beverages',
      price: 260,
    });
    const tea = product([], {
      id: 'tea',
      name: 'Iced Tea',
      sku: 'TEA',
      category: 'Beverages',
      price: 180,
    });

    const products = [selected, fries, wings, margarita, tea];
    const risks = products.map(item => calculateExpiryRisk(item, today));
    const firstDeal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0);
    const secondDeal = buildWasteComboDealInitialData(products, risks, risks[0], today, () => 0.9);

    expect(firstDeal.items).not.toEqual(secondDeal.items);
    expect(firstDeal.items?.[0]).toEqual({ productId: 'burger', quantity: 1 });
    expect(secondDeal.items?.[0]).toEqual({ productId: 'burger', quantity: 1 });
  });

  it('falls back to a single-item deal draft when no companions are eligible', () => {
    const selected = product([batch({ expiryDate: new Date('2026-05-08') })], {
      id: 'selected',
      name: 'Wrap',
      sku: 'WRP',
      category: 'Mains',
      price: 120,
    });
    const deal = buildWasteComboDealInitialData([selected], [calculateExpiryRisk(selected, today)], calculateExpiryRisk(selected, today), today, () => 0);

    expect(deal.items).toEqual([{ productId: 'selected', quantity: 1 }]);
    expect(deal.price).toBe('108.00');
    expect(deal.description).toContain('Wrap');
    expect(`${deal.name} ${deal.description}`.toLowerCase()).not.toContain('waste');
  });
});
