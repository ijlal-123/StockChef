import { addDays, format, parseISO, startOfDay } from 'date-fns';
import {
  DemandTrainingRow,
  InventoryReportItem,
  ModelSource,
  ParsedInventoryReport,
  predictDemand,
  trainDemandModel,
} from './xgboostDemandModel';

export interface DemandEvaluationOptions {
  holdoutDays?: number;
  wmapeThreshold?: number;
}

export interface DemandEvaluationSkuResult {
  sku: string;
  productName: string;
  actualDemand: number;
  predictedDemand: number;
  absoluteError: number;
  modelSource: ModelSource;
}

export interface DemandEvaluationResult {
  rowCount: number;
  trainRowCount: number;
  holdoutRowCount: number;
  trainDateRange: {
    start: string;
    end: string;
  };
  holdoutDateRange: {
    start: string;
    end: string;
  };
  evaluatedSkuCount: number;
  skippedSkuCount: number;
  mae: number;
  rmse: number;
  wmape: number;
  bias: number;
  threshold: number;
  skuResults: DemandEvaluationSkuResult[];
}

const DEFAULT_HOLDOUT_DAYS = 30;
const DEFAULT_WMAPE_THRESHOLD = 0.85;

function toDate(value: string) {
  return startOfDay(parseISO(value));
}

function formatDate(date: Date) {
  return format(startOfDay(date), 'yyyy-MM-dd');
}

function sumBySku(rows: DemandTrainingRow[]) {
  return rows.reduce((acc, row) => {
    acc[row.sku] = (acc[row.sku] || 0) + row.quantity;
    return acc;
  }, {} as Record<string, number>);
}

function latestRowBySku(rows: DemandTrainingRow[]) {
  return rows.reduce((acc, row) => {
    const existing = acc[row.sku];
    if (!existing || row.date.localeCompare(existing.date) > 0) {
      acc[row.sku] = row;
    }
    return acc;
  }, {} as Record<string, DemandTrainingRow>);
}

function buildInventoryItemFromTrainingRows(
  latestRow: DemandTrainingRow,
  recentRows: DemandTrainingRow[],
  sourceReportPeriodDays: number
): InventoryReportItem {
  const soldQuantity = recentRows.reduce((sum, row) => sum + row.quantity, 0);
  const revenue = recentRows.reduce((sum, row) => sum + row.revenue, 0);
  const unitPrice = soldQuantity > 0 ? revenue / soldQuantity : latestRow.unitPrice;
  const profitMargin = unitPrice > 0 ? ((unitPrice - latestRow.costPrice) / unitPrice) * 100 : 0;

  return {
    productName: latestRow.productName,
    sku: latestRow.sku,
    category: latestRow.category,
    currentStock: latestRow.currentStock,
    minStock: latestRow.minStock,
    soldQuantity,
    revenue,
    turnoverRatio: sourceReportPeriodDays > 0 ? soldQuantity / sourceReportPeriodDays : 0,
    profitMargin,
    active: latestRow.active,
    reportPeriodDays: sourceReportPeriodDays,
  };
}

function buildEvaluationInventoryReport(
  trainRows: DemandTrainingRow[],
  holdoutRows: DemandTrainingRow[],
  holdoutStart: Date,
  sourceReportPeriodDays: number
): ParsedInventoryReport {
  const latestBySku = latestRowBySku(trainRows);
  const holdoutSkus = new Set(holdoutRows.map(row => row.sku));
  const sourceStart = formatDate(addDays(holdoutStart, -sourceReportPeriodDays));
  const sourceEnd = formatDate(addDays(holdoutStart, -1));
  const recentRowsBySku = trainRows.reduce((acc, row) => {
    if (row.date >= sourceStart && row.date <= sourceEnd) {
      if (!acc[row.sku]) acc[row.sku] = [];
      acc[row.sku].push(row);
    }
    return acc;
  }, {} as Record<string, DemandTrainingRow[]>);

  return {
    fileName: 'holdout-evaluation-inventory-context.csv',
    detectedPeriodDays: sourceReportPeriodDays,
    items: Array.from(holdoutSkus)
      .map(sku => latestBySku[sku])
      .filter((row): row is DemandTrainingRow => Boolean(row))
      .map(row => buildInventoryItemFromTrainingRows(row, recentRowsBySku[row.sku] || [], sourceReportPeriodDays)),
  };
}

function requireFiniteMetric(name: string, value: number) {
  if (!Number.isFinite(value)) {
    throw new Error(`Model evaluation produced an invalid ${name} metric.`);
  }
}

export async function evaluateDemandModel(
  rows: DemandTrainingRow[],
  options: DemandEvaluationOptions = {}
): Promise<DemandEvaluationResult> {
  const activeRows = rows
    .filter(row => row.active && row.sku && row.quantity >= 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (activeRows.length === 0) {
    throw new Error('Model evaluation needs at least one active training row.');
  }

  const dates = activeRows.map(row => toDate(row.date));
  const minDate = new Date(Math.min(...dates.map(date => date.getTime())));
  const maxDate = new Date(Math.max(...dates.map(date => date.getTime())));
  const holdoutDays = options.holdoutDays ?? DEFAULT_HOLDOUT_DAYS;
  const threshold = options.wmapeThreshold ?? DEFAULT_WMAPE_THRESHOLD;
  const holdoutStart = addDays(maxDate, -(holdoutDays - 1));
  const holdoutStartKey = formatDate(holdoutStart);
  const holdoutEndKey = formatDate(maxDate);
  const trainRows = activeRows.filter(row => row.date < holdoutStartKey);
  const holdoutRows = activeRows.filter(row => row.date >= holdoutStartKey && row.date <= holdoutEndKey);

  const training = await trainDemandModel(trainRows, { persist: false });
  if (!training.model) {
    throw new Error(`Model evaluation could not train a model: ${training.warnings.join(' ')}`);
  }

  const actualBySku = sumBySku(holdoutRows);
  const report = buildEvaluationInventoryReport(trainRows, holdoutRows, holdoutStart, holdoutDays);
  const predictions = await predictDemand(training.model, report, holdoutDays, holdoutDays);
  const predictionBySku = new Map(predictions.map(prediction => [prediction.sku, prediction]));
  const skuResults = Object.entries(actualBySku)
    .reduce<DemandEvaluationSkuResult[]>((acc, [sku, actualDemand]) => {
      const prediction = predictionBySku.get(sku);
      if (!prediction) return acc;
      acc.push({
        sku,
        productName: prediction.productName,
        actualDemand,
        predictedDemand: prediction.forecastDemand,
        absoluteError: Math.abs(prediction.forecastDemand - actualDemand),
        modelSource: prediction.modelSource,
      });
      return acc;
    }, []);

  if (skuResults.length === 0) {
    throw new Error('Model evaluation did not find any SKUs with both training history and holdout demand.');
  }

  const totalAbsoluteError = skuResults.reduce((sum, result) => sum + result.absoluteError, 0);
  const totalSquaredError = skuResults.reduce((sum, result) => sum + result.absoluteError ** 2, 0);
  const totalActualDemand = skuResults.reduce((sum, result) => sum + result.actualDemand, 0);
  const totalPredictedDemand = skuResults.reduce((sum, result) => sum + result.predictedDemand, 0);
  const mae = totalAbsoluteError / skuResults.length;
  const rmse = Math.sqrt(totalSquaredError / skuResults.length);
  const wmape = totalActualDemand > 0 ? totalAbsoluteError / totalActualDemand : 0;
  const bias = totalPredictedDemand - totalActualDemand;
  const skippedSkuCount = Math.max(0, Object.keys(actualBySku).length - skuResults.length);

  requireFiniteMetric('MAE', mae);
  requireFiniteMetric('RMSE', rmse);
  requireFiniteMetric('WMAPE', wmape);
  requireFiniteMetric('bias', bias);

  if (wmape > threshold) {
    throw new Error(`Model WMAPE ${wmape.toFixed(4)} exceeded threshold ${threshold.toFixed(4)}.`);
  }

  return {
    rowCount: activeRows.length,
    trainRowCount: trainRows.length,
    holdoutRowCount: holdoutRows.length,
    trainDateRange: {
      start: formatDate(minDate),
      end: formatDate(addDays(holdoutStart, -1)),
    },
    holdoutDateRange: {
      start: holdoutStartKey,
      end: holdoutEndKey,
    },
    evaluatedSkuCount: skuResults.length,
    skippedSkuCount,
    mae,
    rmse,
    wmape,
    bias,
    threshold,
    skuResults,
  };
}

export function formatDemandEvaluationSummary(result: DemandEvaluationResult) {
  return [
    `Rows: ${result.rowCount} (${result.trainRowCount} train, ${result.holdoutRowCount} holdout)`,
    `Train range: ${result.trainDateRange.start} to ${result.trainDateRange.end}`,
    `Holdout range: ${result.holdoutDateRange.start} to ${result.holdoutDateRange.end}`,
    `SKUs: ${result.evaluatedSkuCount} evaluated, ${result.skippedSkuCount} skipped`,
    `MAE: ${result.mae.toFixed(4)}`,
    `RMSE: ${result.rmse.toFixed(4)}`,
    `WMAPE: ${result.wmape.toFixed(4)} (threshold ${result.threshold.toFixed(4)})`,
    `Bias: ${result.bias.toFixed(4)}`,
  ].join('\n');
}
