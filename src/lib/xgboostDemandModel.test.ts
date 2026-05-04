import { describe, expect, it } from 'vitest';
import { addDays, format } from 'date-fns';
import {
  DemandTrainingRow,
  ParsedInventoryReport,
  fallbackHeuristic,
  parseTrainingDatasetCsvText,
  predictDemand,
  trainDemandModel,
} from './xgboostDemandModel';

function makeTrainingRows(days = 45): DemandTrainingRow[] {
  const startDate = new Date('2026-01-01T00:00:00');
  const products = [
    {
      sku: 'SKU-A',
      productName: 'Alpha Burger',
      category: 'Fast Foods',
      unitPrice: 500,
      costPrice: 300,
      currentStock: 120,
      minStock: 10,
      baseQuantity: 3,
    },
    {
      sku: 'SKU-B',
      productName: 'Beta Wrap',
      category: 'Wraps',
      unitPrice: 350,
      costPrice: 180,
      currentStock: 80,
      minStock: 8,
      baseQuantity: 2,
    },
  ];

  return products.flatMap(product => Array.from({ length: days }, (_, index) => {
    const quantity = product.baseQuantity + (index % 3);
    return {
      date: format(addDays(startDate, index), 'yyyy-MM-dd'),
      invoiceNumber: `INV-${product.sku}-${index}`,
      productName: product.productName,
      sku: product.sku,
      category: product.category,
      quantity,
      unitPrice: product.unitPrice,
      revenue: quantity * product.unitPrice,
      costPrice: product.costPrice,
      currentStock: product.currentStock,
      minStock: product.minStock,
      active: true,
    };
  }));
}

describe('xgboost demand model guardrails', () => {
  it('returns friendly warnings when training data is insufficient', async () => {
    const result = await trainDemandModel(makeTrainingRows(3), { persist: false });

    expect(result.model).toBeNull();
    expect(result.warnings.join(' ')).toContain('Need at least');
  });

  it('rejects missing and invalid training dataset columns/values', () => {
    expect(() => parseTrainingDatasetCsvText('Date,SKU\n2026-01-01,SKU-A')).toThrow(/missing/i);

    const invalidCsv = [
      'Date,Invoice Number,Product Name,SKU,Category,Quantity,Unit Price,Revenue,Cost Price,Current Stock,Min Stock,Active',
      'not-a-date,INV-1,Alpha Burger,SKU-A,Fast Foods,2,500,1000,300,20,5,Yes',
    ].join('\n');

    expect(() => parseTrainingDatasetCsvText(invalidCsv)).toThrow(/invalid values/i);
  });

  it('marks unseen products as heuristic fallback while preserving result shape', async () => {
    const training = await trainDemandModel(makeTrainingRows(), { persist: false });
    expect(training.model).not.toBeNull();

    const report: ParsedInventoryReport = {
      fileName: 'unit-test-inventory.csv',
      detectedPeriodDays: 30,
      items: [
        {
          productName: 'Alpha Burger',
          sku: 'SKU-A',
          category: 'Fast Foods',
          currentStock: 20,
          minStock: 5,
          soldQuantity: 90,
          revenue: 45000,
          turnoverRatio: 3,
          profitMargin: 40,
          active: true,
          reportPeriodDays: 30,
        },
        {
          productName: 'Unseen Item',
          sku: 'SKU-Z',
          category: 'Other',
          currentStock: 10,
          minStock: 4,
          soldQuantity: 15,
          revenue: 1500,
          turnoverRatio: 0.5,
          profitMargin: 25,
          active: true,
          reportPeriodDays: 30,
        },
      ],
    };

    const predictions = await predictDemand(training.model!, report, 7, 30);
    const seen = predictions.find(prediction => prediction.sku === 'SKU-A');
    const unseen = predictions.find(prediction => prediction.sku === 'SKU-Z');

    expect(seen).toMatchObject({
      sku: 'SKU-A',
      modelSource: 'xgboost',
    });
    expect(seen?.forecastDemand).toBeGreaterThanOrEqual(0);
    expect(seen?.recommendedRestock).toBeGreaterThanOrEqual(0);
    expect(['Critical', 'Watch', 'Stable']).toContain(seen?.risk);
    expect(['High', 'Medium', 'Low']).toContain(seen?.confidence);

    expect(unseen).toMatchObject({
      sku: 'SKU-Z',
      modelSource: 'heuristic',
      forecastDemand: 4,
    });
  });

  it('keeps heuristic fallback risk and stock math deterministic', () => {
    const [prediction] = fallbackHeuristic([
      {
        productName: 'Low Stock Item',
        sku: 'LOW-1',
        category: 'Retail',
        currentStock: 3,
        minStock: 2,
        soldQuantity: 14,
        revenue: 1400,
        turnoverRatio: 1,
        profitMargin: 30,
        active: true,
      },
    ], 7, 7);

    expect(prediction.forecastDemand).toBe(14);
    expect(prediction.projectedStock).toBe(-11);
    expect(prediction.recommendedRestock).toBe(13);
    expect(prediction.risk).toBe('Critical');
    expect(prediction.modelSource).toBe('heuristic');
  });
});
