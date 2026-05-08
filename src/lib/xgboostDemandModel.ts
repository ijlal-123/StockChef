import { differenceInCalendarDays, format, addDays, startOfDay, parseISO } from 'date-fns';
import { XGBModel } from '@wlearn/xgboost';
import { CartItem, Sale } from '../types';

export type RiskLabel = 'Critical' | 'Watch' | 'Stable';
export type ConfidenceLabel = 'High' | 'Medium' | 'Low';
export type ModelSource = 'xgboost' | 'heuristic';

export interface InventoryReportItem {
  productName: string;
  sku: string;
  category: string;
  currentStock: number;
  minStock: number;
  soldQuantity: number;
  revenue: number;
  turnoverRatio: number;
  profitMargin: number;
  active: boolean;
  reportPeriodDays?: number;
}

export interface ParsedInventoryReport {
  fileName: string;
  items: InventoryReportItem[];
  detectedPeriodDays?: number;
}

export interface DemandTrainingRow {
  date: string;
  invoiceNumber: string;
  productName: string;
  sku: string;
  category: string;
  quantity: number;
  unitPrice: number;
  revenue: number;
  costPrice: number;
  currentStock: number;
  minStock: number;
  active: boolean;
}

export interface PredictionResult extends InventoryReportItem {
  dailyDemand: number;
  forecastDemand: number;
  projectedStock: number;
  recommendedRestock: number;
  stockoutDays: number | null;
  estimatedRevenue: number;
  risk: RiskLabel;
  confidence: ConfidenceLabel;
  modelSource: ModelSource;
}

interface ProductHistory {
  sku: string;
  productName: string;
  category: string;
  dates: string[];
  quantities: number[];
  lastSaleDate?: string;
  averageUnitPrice: number;
}

interface FeatureSchema {
  version: string;
  featureNames: string[];
  categoryMap: Record<string, number>;
}

export interface StoredDemandModel {
  version: string;
  modelArtifact: ArrayBuffer;
  featureSchema: FeatureSchema;
  histories: Record<string, ProductHistory>;
  trainedAt: string;
  trainingSampleCount: number;
  nonZeroSampleCount: number;
  productCount: number;
  salesDateRange: {
    start: string;
    end: string;
  };
}

interface TrainingMatrix {
  X: number[][];
  y: number[];
  featureSchema: FeatureSchema;
  histories: Record<string, ProductHistory>;
  sampleCount: number;
  nonZeroSampleCount: number;
  productCount: number;
  salesDateRange: {
    start: string;
    end: string;
  };
}

interface FeatureContext {
  category: string;
  unitPrice: number;
  costPrice: number;
  currentStock: number;
  minStock: number;
  soldQuantity: number;
  turnoverRatio: number;
  reportPeriodDays: number;
}

export interface TrainDemandModelResult {
  model: StoredDemandModel | null;
  warnings: string[];
}

export interface TrainDemandModelOptions {
  persist?: boolean;
}

const DB_NAME = 'stockchef-demand-model-db';
const DB_VERSION = 1;
const STORE_NAME = 'models';
const MODEL_KEY = 'stockchef-xgb-demand-model';
const MODEL_VERSION = 'xgb-demand-v1';
const FEATURE_NAMES = [
  'categoryCode',
  'unitPrice',
  'costPrice',
  'margin',
  'currentStock',
  'minStock',
  'reportSoldQuantity',
  'turnoverRatio',
  'reportPeriodDays',
  'lag1',
  'lag7',
  'rolling7',
  'rolling14',
  'rolling30',
  'daysSinceSale',
  'dayOfWeek',
  'isWeekend',
  'month',
  'dayOfMonth',
];
const REQUIRED_TRAINING_COLUMNS = [
  'Date',
  'Invoice Number',
  'Product Name',
  'SKU',
  'Category',
  'Quantity',
  'Unit Price',
  'Revenue',
  'Cost Price',
  'Current Stock',
  'Min Stock',
  'Active',
];
const REQUIRED_INVENTORY_COLUMNS = [
  'Product Name',
  'SKU',
  'Category',
  'Current Stock',
  'Min Stock',
  'Sold Quantity',
  'Revenue',
  'Turnover Ratio',
  'Profit Margin %',
  'Active',
];
const MIN_TRAINING_ROWS = 20;
const MIN_NON_ZERO_ROWS = 6;
const MIN_PRODUCTS = 2;

function openModelDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idbRequest<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadStoredModel(): Promise<StoredDemandModel | null> {
  const db = await openModelDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const stored = await idbRequest<StoredDemandModel | undefined>(tx.objectStore(STORE_NAME).get(MODEL_KEY));
    if (!stored || stored.version !== MODEL_VERSION || stored.featureSchema.version !== MODEL_VERSION) {
      return null;
    }
    return stored;
  } finally {
    db.close();
  }
}

export async function saveStoredModel(model: StoredDemandModel): Promise<void> {
  const db = await openModelDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await idbRequest(tx.objectStore(STORE_NAME).put(model, MODEL_KEY));
  } finally {
    db.close();
  }
}

export async function resetStoredModel(): Promise<void> {
  const db = await openModelDb();
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await idbRequest(tx.objectStore(STORE_NAME).delete(MODEL_KEY));
  } finally {
    db.close();
  }
}

function normalizeHeader(header: string) {
  return header.trim().toLowerCase();
}

function parseNumber(value: string | undefined) {
  if (!value) return 0;
  const parsed = Number(value.replace(/[%\s,]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseActive(value: string | undefined) {
  return (value || '').trim().toLowerCase() !== 'no';
}

function normalizeDate(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return format(startOfDay(date), 'yyyy-MM-dd');
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"') {
      if (inQuotes && nextCharacter === '"') {
        field += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === ',' && !inQuotes) {
      row.push(field);
      field = '';
    } else if ((character === '\n' || character === '\r') && !inQuotes) {
      if (character === '\r' && nextCharacter === '\n') {
        index += 1;
      }
      row.push(field);
      if (row.some(cell => cell.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += character;
    }
  }

  row.push(field);
  if (row.some(cell => cell.trim() !== '')) {
    rows.push(row);
  }

  return rows;
}

function buildHeaderMap(headers: string[]) {
  return new Map(headers.map((header, index) => [normalizeHeader(header), index]));
}

function requireColumns(headerMap: Map<string, number>, requiredColumns: string[]) {
  return requiredColumns.filter(column => !headerMap.has(normalizeHeader(column)));
}

export function parseInventoryReport(text: string, fileName: string): ParsedInventoryReport {
  const rows = parseCsv(text);
  if (rows.length < 2) {
    throw new Error('The report is empty. Export an inventory report from Reports & Analytics and try again.');
  }

  const headers = rows[0].map(header => header.trim());
  const headerMap = buildHeaderMap(headers);
  const missingColumns = requireColumns(headerMap, REQUIRED_INVENTORY_COLUMNS);

  if (missingColumns.length > 0) {
    throw new Error(`Missing required column${missingColumns.length > 1 ? 's' : ''}: ${missingColumns.join(', ')}`);
  }

  const getValue = (row: string[], column: string) => row[headerMap.get(normalizeHeader(column)) ?? -1]?.trim() || '';
  const parsedItems = rows.slice(1).map(row => {
    const reportPeriodDays = parseNumber(getValue(row, 'Report Period Days')) || undefined;

    return {
      productName: getValue(row, 'Product Name'),
      sku: getValue(row, 'SKU'),
      category: getValue(row, 'Category'),
      currentStock: parseNumber(getValue(row, 'Current Stock')),
      minStock: parseNumber(getValue(row, 'Min Stock')),
      soldQuantity: parseNumber(getValue(row, 'Sold Quantity')),
      revenue: parseNumber(getValue(row, 'Revenue')),
      turnoverRatio: parseNumber(getValue(row, 'Turnover Ratio')),
      profitMargin: parseNumber(getValue(row, 'Profit Margin %')),
      active: parseActive(getValue(row, 'Active')),
      reportPeriodDays,
    };
  }).filter(item => item.productName && item.sku);

  if (parsedItems.length === 0) {
    throw new Error('No inventory items were found in this report.');
  }

  const detectedPeriodDays = parsedItems.find(item => item.reportPeriodDays)?.reportPeriodDays;

  return {
    fileName,
    items: parsedItems,
    detectedPeriodDays,
  };
}

export function parseTrainingDatasetCsvText(text: string): DemandTrainingRow[] {
  const rows = parseCsv(text);
  if (rows.length < 2) {
    throw new Error('The training dataset is empty.');
  }

  const headerMap = buildHeaderMap(rows[0].map(header => header.trim()));
  const missingColumns = requireColumns(headerMap, REQUIRED_TRAINING_COLUMNS);
  if (missingColumns.length > 0) {
    throw new Error(`Training dataset is missing: ${missingColumns.join(', ')}`);
  }

  const getValue = (row: string[], column: string) => row[headerMap.get(normalizeHeader(column)) ?? -1]?.trim() || '';
  const invalidRows: number[] = [];
  const trainingRows = rows.slice(1).map((row, rowIndex) => {
    const quantity = parseNumber(getValue(row, 'Quantity'));
    const dateValue = getValue(row, 'Date');
    const date = new Date(dateValue);
    const hasInvalidRequiredValue = Number.isNaN(date.getTime()) || !getValue(row, 'SKU') || !getValue(row, 'Product Name') || quantity < 0;
    if (hasInvalidRequiredValue) {
      invalidRows.push(rowIndex + 2);
    }

    return {
      date: Number.isNaN(date.getTime()) ? dateValue : normalizeDate(date),
      invoiceNumber: getValue(row, 'Invoice Number'),
      productName: getValue(row, 'Product Name'),
      sku: getValue(row, 'SKU'),
      category: getValue(row, 'Category'),
      quantity,
      unitPrice: parseNumber(getValue(row, 'Unit Price')),
      revenue: parseNumber(getValue(row, 'Revenue')),
      costPrice: parseNumber(getValue(row, 'Cost Price')),
      currentStock: parseNumber(getValue(row, 'Current Stock')),
      minStock: parseNumber(getValue(row, 'Min Stock')),
      active: parseActive(getValue(row, 'Active')),
    };
  }).filter(row => row.productName && row.sku);

  if (invalidRows.length > 0) {
    throw new Error(`Training dataset has invalid values on row${invalidRows.length > 1 ? 's' : ''}: ${invalidRows.slice(0, 8).join(', ')}`);
  }

  if (trainingRows.length === 0) {
    throw new Error('No usable product-level training rows were found.');
  }

  return trainingRows;
}

export async function parseTrainingDatasetCsv(file: File): Promise<DemandTrainingRow[]> {
  return parseTrainingDatasetCsvText(await file.text());
}

function getCartItemTrainingRows(sale: Sale, item: CartItem): DemandTrainingRow[] {
  if (item.isDeal && item.dealItems) {
    return item.dealItems.map(component => {
      const quantity = component.quantity * item.quantity;
      return {
        date: normalizeDate(sale.timestamp),
        invoiceNumber: sale.invoiceNumber,
        productName: component.product.name,
        sku: component.product.sku,
        category: component.product.category,
        quantity,
        unitPrice: component.product.isWeightBased ? (component.product.pricePerUnit || component.product.price) : component.product.price,
        revenue: quantity * (component.product.isWeightBased ? (component.product.pricePerUnit || component.product.price) : component.product.price),
        costPrice: component.product.cost || 0,
        currentStock: component.product.stock,
        minStock: component.product.minStock,
        active: component.product.active,
      };
    });
  }

  const unitPrice = item.quantity > 0 ? item.subtotal / item.quantity : item.product.price;
  return [{
    date: normalizeDate(sale.timestamp),
    invoiceNumber: sale.invoiceNumber,
    productName: item.product.name,
    sku: item.product.sku,
    category: item.product.category,
    quantity: item.quantity,
    unitPrice,
    revenue: item.subtotal,
    costPrice: item.product.cost || 0,
    currentStock: item.product.stock,
    minStock: item.product.minStock,
    active: item.product.active,
  }];
}

export function buildTrainingRowsFromSales(sales: Sale[]): DemandTrainingRow[] {
  return sales
    .filter(sale => sale.status === 'completed' || sale.status === 'credit')
    .flatMap(sale => sale.items.flatMap(item => getCartItemTrainingRows(sale, item)))
    .filter(row => row.active && row.quantity >= 0 && row.sku);
}

function groupBySku(rows: DemandTrainingRow[]) {
  return rows.reduce((acc, row) => {
    if (!acc[row.sku]) acc[row.sku] = [];
    acc[row.sku].push(row);
    return acc;
  }, {} as Record<string, DemandTrainingRow[]>);
}

function rollingAverage(values: number[], endExclusive: number, windowSize: number) {
  const start = Math.max(0, endExclusive - windowSize);
  const slice = values.slice(start, endExclusive);
  return slice.length > 0 ? slice.reduce((sum, value) => sum + value, 0) / slice.length : 0;
}

function valueAt(values: number[], index: number) {
  return index >= 0 && index < values.length ? values[index] : 0;
}

function getDaysSinceLastSale(values: number[], index: number) {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (values[cursor] > 0) {
      return index - cursor;
    }
  }
  return 999;
}

function getCategoryCode(categoryMap: Record<string, number>, category: string) {
  return categoryMap[category] ?? 0;
}

function makeFeatures(
  featureSchema: FeatureSchema,
  index: number,
  date: Date,
  values: number[],
  context: FeatureContext
) {
  const margin = context.unitPrice > 0 ? ((context.unitPrice - context.costPrice) / context.unitPrice) * 100 : 0;
  return [
    getCategoryCode(featureSchema.categoryMap, context.category),
    context.unitPrice,
    context.costPrice,
    margin,
    context.currentStock,
    context.minStock,
    context.soldQuantity,
    context.turnoverRatio,
    context.reportPeriodDays,
    valueAt(values, index - 1),
    valueAt(values, index - 7),
    rollingAverage(values, index, 7),
    rollingAverage(values, index, 14),
    rollingAverage(values, index, 30),
    getDaysSinceLastSale(values, index),
    date.getDay(),
    date.getDay() === 0 || date.getDay() === 6 ? 1 : 0,
    date.getMonth() + 1,
    date.getDate(),
  ];
}

function buildTrainingMatrix(rows: DemandTrainingRow[]): TrainingMatrix {
  const activeRows = rows.filter(row => row.active && row.sku && row.quantity >= 0);
  const bySku = groupBySku(activeRows);
  const categories = Array.from(new Set(activeRows.map(row => row.category || 'Uncategorized'))).sort();
  const categoryMap = categories.reduce((acc, category, index) => {
    acc[category] = index + 1;
    return acc;
  }, {} as Record<string, number>);
  const featureSchema: FeatureSchema = {
    version: MODEL_VERSION,
    featureNames: FEATURE_NAMES,
    categoryMap,
  };
  const allDates = activeRows.map(row => parseISO(row.date)).filter(date => !Number.isNaN(date.getTime()));

  if (!activeRows.length || !allDates.length) {
    return {
      X: [],
      y: [],
      featureSchema,
      histories: {},
      sampleCount: 0,
      nonZeroSampleCount: 0,
      productCount: 0,
      salesDateRange: {
        start: 'No sales',
        end: 'No sales',
      },
    };
  }

  const startDate = startOfDay(new Date(Math.min(...allDates.map(date => date.getTime()))));
  const endDate = startOfDay(new Date(Math.max(...allDates.map(date => date.getTime()))));
  const dayCount = Math.max(1, differenceInCalendarDays(endDate, startDate) + 1);

  const X: number[][] = [];
  const y: number[] = [];
  const histories: Record<string, ProductHistory> = {};

  Object.entries(bySku).forEach(([sku, productRows]) => {
    const latestRow = productRows.slice().sort((a, b) => a.date.localeCompare(b.date))[productRows.length - 1];
    const quantitiesByDate = productRows.reduce((acc, row) => {
      acc[row.date] = (acc[row.date] || 0) + row.quantity;
      return acc;
    }, {} as Record<string, number>);
    const revenue = productRows.reduce((sum, row) => sum + row.revenue, 0);
    const quantity = productRows.reduce((sum, row) => sum + row.quantity, 0);
    const values = Array.from({ length: dayCount }, (_, index) => quantitiesByDate[format(addDays(startDate, index), 'yyyy-MM-dd')] || 0);
    const dates = Array.from({ length: dayCount }, (_, index) => format(addDays(startDate, index), 'yyyy-MM-dd'));
    const lastSaleDate = dates.slice().reverse().find((_, reverseIndex) => values[values.length - 1 - reverseIndex] > 0);
    const history: ProductHistory = {
      sku,
      productName: latestRow.productName,
      category: latestRow.category || 'Uncategorized',
      dates,
      quantities: values,
      lastSaleDate,
      averageUnitPrice: quantity > 0 ? revenue / quantity : latestRow.unitPrice,
    };
    histories[sku] = history;

    const context: FeatureContext = {
      category: latestRow.category || 'Uncategorized',
      unitPrice: history.averageUnitPrice,
      costPrice: latestRow.costPrice,
      currentStock: latestRow.currentStock,
      minStock: latestRow.minStock,
      soldQuantity: 0,
      turnoverRatio: 0,
      reportPeriodDays: 0,
    };

    values.forEach((target, index) => {
      if (index < 7) return;
      X.push(makeFeatures(featureSchema, index, parseISO(dates[index]), values, context));
      y.push(target);
    });
  });

  return {
    X,
    y,
    featureSchema,
    histories,
    sampleCount: X.length,
    nonZeroSampleCount: y.filter(value => value > 0).length,
    productCount: Object.keys(histories).length,
    salesDateRange: {
      start: format(startDate, 'yyyy-MM-dd'),
      end: format(endDate, 'yyyy-MM-dd'),
    },
  };
}

function validateTrainingMatrix(matrix: TrainingMatrix) {
  const warnings: string[] = [];
  if (matrix.sampleCount < MIN_TRAINING_ROWS) {
    warnings.push(`Need at least ${MIN_TRAINING_ROWS} product-day samples; found ${matrix.sampleCount}.`);
  }
  if (matrix.nonZeroSampleCount < MIN_NON_ZERO_ROWS) {
    warnings.push(`Need at least ${MIN_NON_ZERO_ROWS} days with sales demand; found ${matrix.nonZeroSampleCount}.`);
  }
  if (matrix.productCount < MIN_PRODUCTS) {
    warnings.push(`Need sales history for at least ${MIN_PRODUCTS} products; found ${matrix.productCount}.`);
  }
  return warnings;
}

export async function trainDemandModel(
  trainingRows: DemandTrainingRow[],
  options: TrainDemandModelOptions = {}
): Promise<TrainDemandModelResult> {
  const matrix = buildTrainingMatrix(trainingRows);
  const warnings = validateTrainingMatrix(matrix);

  if (warnings.length > 0) {
    return {
      model: null,
      warnings,
    };
  }

  const model = await XGBModel.create({
    objective: 'count:poisson',
    max_depth: 4,
    eta: 0.12,
    numRound: 80,
    subsample: 0.9,
    colsample_bytree: 0.9,
    verbosity: 0,
  });

  try {
    model.fit(matrix.X, matrix.y);
    const artifact = model.save();
    const storedModel: StoredDemandModel = {
      version: MODEL_VERSION,
      modelArtifact: artifact.buffer.slice(artifact.byteOffset, artifact.byteOffset + artifact.byteLength),
      featureSchema: matrix.featureSchema,
      histories: matrix.histories,
      trainedAt: new Date().toISOString(),
      trainingSampleCount: matrix.sampleCount,
      nonZeroSampleCount: matrix.nonZeroSampleCount,
      productCount: matrix.productCount,
      salesDateRange: matrix.salesDateRange,
    };
    if (options.persist !== false) {
      await saveStoredModel(storedModel);
    }
    return {
      model: storedModel,
      warnings: [],
    };
  } finally {
    model.dispose();
  }
}

function getInventoryContext(item: InventoryReportItem, sourceReportPeriodDays: number): FeatureContext {
  const unitPrice = item.soldQuantity > 0 ? item.revenue / item.soldQuantity : 0;
  const costPrice = unitPrice > 0 ? unitPrice * (1 - item.profitMargin / 100) : 0;
  return {
    category: item.category || 'Uncategorized',
    unitPrice,
    costPrice,
    currentStock: item.currentStock,
    minStock: item.minStock,
    soldQuantity: item.soldQuantity,
    turnoverRatio: item.turnoverRatio,
    reportPeriodDays: sourceReportPeriodDays,
  };
}

function completePrediction(
  item: InventoryReportItem,
  forecastDemand: number,
  dailyDemand: number,
  confidence: ConfidenceLabel,
  modelSource: ModelSource
): PredictionResult {
  const projectedStock = item.currentStock - forecastDemand;
  const recommendedRestock = Math.max(0, forecastDemand + item.minStock - item.currentStock);
  const stockoutDays = dailyDemand > 0 ? item.currentStock / dailyDemand : null;
  const averageSellingPrice = item.soldQuantity > 0 ? item.revenue / item.soldQuantity : 0;
  const estimatedRevenue = forecastDemand * averageSellingPrice;
  const risk: RiskLabel = projectedStock < 0 ? 'Critical' : projectedStock <= item.minStock ? 'Watch' : 'Stable';

  return {
    ...item,
    dailyDemand,
    forecastDemand,
    projectedStock,
    recommendedRestock,
    stockoutDays,
    estimatedRevenue,
    risk,
    confidence,
    modelSource,
  };
}

export function fallbackHeuristic(
  items: InventoryReportItem[],
  sourceReportPeriodDays: number,
  forecastPeriodDays: number
): PredictionResult[] {
  return items.filter(item => item.active).map(item => {
    const dailyDemand = sourceReportPeriodDays > 0 ? item.soldQuantity / sourceReportPeriodDays : 0;
    const forecastDemand = Math.ceil(dailyDemand * forecastPeriodDays);
    const confidence: ConfidenceLabel = item.soldQuantity <= 0 || sourceReportPeriodDays < 7
      ? 'Low'
      : sourceReportPeriodDays >= 30 && item.turnoverRatio > 0
        ? 'Medium'
        : 'Low';

    return completePrediction(item, forecastDemand, dailyDemand, confidence, 'heuristic');
  }).sort(sortPredictions);
}

function sortPredictions(a: PredictionResult, b: PredictionResult) {
  const riskOrder: Record<RiskLabel, number> = { Critical: 0, Watch: 1, Stable: 2 };
  return riskOrder[a.risk] - riskOrder[b.risk] || b.forecastDemand - a.forecastDemand;
}

function confidenceForHistory(history: ProductHistory, forecastDays: number): ConfidenceLabel {
  const nonZeroDays = history.quantities.filter(value => value > 0).length;
  if (history.quantities.length >= 60 && nonZeroDays >= 10 && forecastDays <= 30) return 'High';
  if (history.quantities.length >= 30 && nonZeroDays >= 4) return 'Medium';
  return 'Low';
}

export async function predictDemand(
  storedModel: StoredDemandModel,
  inventoryReport: ParsedInventoryReport,
  forecastPeriodDays: number,
  sourceReportPeriodDays: number
): Promise<PredictionResult[]> {
  const model = await XGBModel.load(new Uint8Array(storedModel.modelArtifact));

  try {
    const predictions: PredictionResult[] = [];

    for (const item of inventoryReport.items.filter(reportItem => reportItem.active)) {
      const history = storedModel.histories[item.sku];

      if (!history) {
        predictions.push(...fallbackHeuristic([item], sourceReportPeriodDays, forecastPeriodDays));
        continue;
      }

      const values = history.quantities.slice();
      const lastKnownDate = history.dates.length > 0 ? parseISO(history.dates[history.dates.length - 1]) : new Date();
      const context = getInventoryContext(item, sourceReportPeriodDays);
      const dailyPredictions: number[] = [];

      for (let dayOffset = 1; dayOffset <= forecastPeriodDays; dayOffset += 1) {
        const forecastDate = addDays(lastKnownDate, dayOffset);
        const featureRow = makeFeatures(storedModel.featureSchema, values.length, forecastDate, values, {
          ...context,
          unitPrice: context.unitPrice || history.averageUnitPrice,
        });
        const rawPrediction = model.predict([featureRow])[0] || 0;
        const dailyPrediction = Math.max(0, rawPrediction);
        dailyPredictions.push(dailyPrediction);
        values.push(dailyPrediction);
      }

      const forecastDemand = Math.ceil(dailyPredictions.reduce((sum, value) => sum + value, 0));
      const dailyDemand = forecastPeriodDays > 0 ? forecastDemand / forecastPeriodDays : 0;
      predictions.push(completePrediction(item, forecastDemand, dailyDemand, confidenceForHistory(history, forecastPeriodDays), 'xgboost'));
    }

    return predictions.sort(sortPredictions);
  } finally {
    model.dispose();
  }
}

export function buildDemandTrainingDatasetRows(sales: Sale[]) {
  return buildTrainingRowsFromSales(sales);
}

export function exportDemandTrainingDataset(rows: DemandTrainingRow[]) {
  const escapeCsvValue = (value: string | number | boolean) => {
    const stringValue = String(value);
    return /[",\n\r]/.test(stringValue) ? `"${stringValue.replace(/"/g, '""')}"` : stringValue;
  };
  const buildCsvRow = (values: Array<string | number | boolean>) => values.map(escapeCsvValue).join(',');
  const header = REQUIRED_TRAINING_COLUMNS.join(',');
  const body = rows.map(row => buildCsvRow([
    row.date,
    row.invoiceNumber,
    row.productName,
    row.sku,
    row.category,
    row.quantity,
    row.unitPrice.toFixed(2),
    row.revenue.toFixed(2),
    row.costPrice.toFixed(2),
    row.currentStock,
    row.minStock,
    row.active ? 'Yes' : 'No',
  ])).join('\n');

  return `${header}\n${body}`;
}
