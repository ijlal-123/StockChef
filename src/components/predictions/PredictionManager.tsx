import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  PackageCheck,
  RefreshCw,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/SupabaseAppContext';

type RiskLabel = 'Critical' | 'Watch' | 'Stable';
type ConfidenceLabel = 'High' | 'Medium' | 'Low';

interface InventoryReportItem {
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

interface ParsedInventoryReport {
  fileName: string;
  items: InventoryReportItem[];
  detectedPeriodDays?: number;
}

interface PredictionResult extends InventoryReportItem {
  dailyDemand: number;
  forecastDemand: number;
  projectedStock: number;
  recommendedRestock: number;
  stockoutDays: number | null;
  estimatedRevenue: number;
  risk: RiskLabel;
  confidence: ConfidenceLabel;
}

const REQUIRED_COLUMNS = [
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

const PERIOD_PRESETS = [7, 14, 30, 60, 90];
const COLORS = ['#2563EB', '#059669', '#D97706', '#DC2626', '#7C3AED', '#EC4899'];
const LOADING_STEPS = [
  'Reading inventory report',
  'Validating report columns',
  'Calculating demand velocity',
  'Preparing prediction charts',
];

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

function parseInventoryReport(text: string, fileName: string): ParsedInventoryReport {
  const rows = parseCsv(text);
  if (rows.length < 2) {
    throw new Error('The report is empty. Export an inventory report from Reports & Analytics and try again.');
  }

  const headers = rows[0].map(header => header.trim());
  const headerMap = new Map(headers.map((header, index) => [normalizeHeader(header), index]));
  const missingColumns = REQUIRED_COLUMNS.filter(column => !headerMap.has(normalizeHeader(column)));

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

function calculatePredictions(
  items: InventoryReportItem[],
  sourceReportPeriodDays: number,
  forecastPeriodDays: number
): PredictionResult[] {
  return items.filter(item => item.active).map(item => {
    const dailyDemand = sourceReportPeriodDays > 0 ? item.soldQuantity / sourceReportPeriodDays : 0;
    const forecastDemand = Math.ceil(dailyDemand * forecastPeriodDays);
    const projectedStock = item.currentStock - forecastDemand;
    const recommendedRestock = Math.max(0, forecastDemand + item.minStock - item.currentStock);
    const stockoutDays = dailyDemand > 0 ? item.currentStock / dailyDemand : null;
    const averageSellingPrice = item.soldQuantity > 0 ? item.revenue / item.soldQuantity : 0;
    const estimatedRevenue = forecastDemand * averageSellingPrice;
    const risk: RiskLabel = projectedStock < 0 ? 'Critical' : projectedStock <= item.minStock ? 'Watch' : 'Stable';
    const confidence: ConfidenceLabel = item.soldQuantity <= 0 || sourceReportPeriodDays < 7
      ? 'Low'
      : sourceReportPeriodDays >= 30 && item.turnoverRatio > 0
        ? 'High'
        : sourceReportPeriodDays >= 14
          ? 'Medium'
          : 'Low';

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
    };
  }).sort((a, b) => {
    const riskOrder: Record<RiskLabel, number> = { Critical: 0, Watch: 1, Stable: 2 };
    return riskOrder[a.risk] - riskOrder[b.risk] || b.forecastDemand - a.forecastDemand;
  });
}

export function PredictionManager() {
  const { state } = useApp();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [parsedReport, setParsedReport] = useState<ParsedInventoryReport | null>(null);
  const [sourcePeriodPreset, setSourcePeriodPreset] = useState('30');
  const [sourcePeriodCustom, setSourcePeriodCustom] = useState('30');
  const [forecastPeriodPreset, setForecastPeriodPreset] = useState('30');
  const [forecastPeriodCustom, setForecastPeriodCustom] = useState('30');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [error, setError] = useState<string | null>(null);

  const detectedPeriodDays = parsedReport?.detectedPeriodDays;
  const sourceReportPeriodDays = detectedPeriodDays || (
    sourcePeriodPreset === 'custom'
      ? Math.max(1, parseInt(sourcePeriodCustom, 10) || 30)
      : parseInt(sourcePeriodPreset, 10)
  );
  const forecastPeriodDays = forecastPeriodPreset === 'custom'
    ? Math.max(1, parseInt(forecastPeriodCustom, 10) || 30)
    : parseInt(forecastPeriodPreset, 10);

  const predictions = useMemo(() => {
    if (!parsedReport) return [];
    return calculatePredictions(parsedReport.items, sourceReportPeriodDays, forecastPeriodDays);
  }, [forecastPeriodDays, parsedReport, sourceReportPeriodDays]);

  const summary = useMemo(() => ({
    totalForecastDemand: predictions.reduce((sum, item) => sum + item.forecastDemand, 0),
    itemsNeedingRestock: predictions.filter(item => item.recommendedRestock > 0).length,
    criticalRisks: predictions.filter(item => item.risk === 'Critical').length,
    estimatedRevenue: predictions.reduce((sum, item) => sum + item.estimatedRevenue, 0),
  }), [predictions]);

  const topForecastItems = predictions
    .slice()
    .sort((a, b) => b.forecastDemand - a.forecastDemand)
    .slice(0, 8)
    .map(item => ({
      name: item.productName.length > 16 ? `${item.productName.slice(0, 16)}...` : item.productName,
      demand: item.forecastDemand,
      restock: item.recommendedRestock,
    }));

  const stockRiskData = predictions.slice(0, 8).map(item => ({
    name: item.productName.length > 16 ? `${item.productName.slice(0, 16)}...` : item.productName,
    current: item.currentStock,
    projected: item.projectedStock,
  }));

  const categoryDemandData = Object.entries(
    predictions.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + item.forecastDemand;
      return acc;
    }, {} as Record<string, number>)
  ).map(([category, value]) => ({ name: category, value }));

  const readFileText = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read this file. Please try exporting the report again.'));
    reader.readAsText(file);
  });

  const wait = (duration: number) => new Promise(resolve => {
    window.setTimeout(resolve, duration);
  });

  const processFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please upload a CSV inventory report.');
      return;
    }

    setError(null);
    setParsedReport(null);
    setIsProcessing(true);

    try {
      setLoadingStep(LOADING_STEPS[0]);
      const fileText = await readFileText(file);
      await wait(350);

      setLoadingStep(LOADING_STEPS[1]);
      const report = parseInventoryReport(fileText, file.name);
      await wait(350);

      setLoadingStep(LOADING_STEPS[2]);
      await wait(350);

      setLoadingStep(LOADING_STEPS[3]);
      setParsedReport(report);
      await wait(350);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'The uploaded report could not be processed.');
    } finally {
      setIsProcessing(false);
      setLoadingStep('');
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const riskBadgeClass = (risk: RiskLabel) => {
    if (risk === 'Critical') return 'badge-danger';
    if (risk === 'Watch') return 'badge-warning';
    return 'badge-success';
  };

  const confidenceBadgeClass = (confidence: ConfidenceLabel) => {
    if (confidence === 'High') return 'badge-success';
    if (confidence === 'Medium') return 'badge-info';
    return 'badge-warning';
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 bg-gray-50 min-h-full overflow-y-auto">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">Demand Predictions</h1>
          <p className="text-gray-600 mt-1">Upload an inventory report to forecast future demand and restock needs.</p>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="btn btn-primary btn-lg"
        >
          <Upload className="h-5 w-5" />
          <span>Upload Report</span>
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] gap-6">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`card p-6 border-2 border-dashed transition-all duration-200 ${
            isDragging ? 'border-blue-500 bg-blue-50' : 'border-gray-200'
          }`}
        >
          <div className="flex flex-col items-center justify-center text-center min-h-64">
            <div className="h-16 w-16 rounded-2xl bg-blue-50 flex items-center justify-center mb-4">
              <FileText className="h-8 w-8 text-blue-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Drop inventory report here</h2>
            <p className="text-gray-600 mt-2 max-w-xl">
              Use the Inventory Report CSV exported from Reports & Analytics. New exports include the report period automatically.
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="btn btn-secondary btn-md mt-5"
            >
              <Upload className="h-4 w-4" />
              <span>Choose CSV</span>
            </button>
            {parsedReport && (
              <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-green-700 bg-green-50 px-4 py-2 rounded-xl">
                <CheckCircle2 className="h-4 w-4" />
                <span>{parsedReport.fileName} loaded</span>
              </div>
            )}
          </div>
        </div>

        <div className="card p-4 lg:p-6 space-y-4">
          <div className="flex items-center space-x-2">
            <BarChart3 className="h-5 w-5 text-gray-400" />
            <span className="font-medium text-gray-700">Prediction Settings</span>
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-semibold text-gray-700">Forecast period</label>
            <select
              value={forecastPeriodPreset}
              onChange={(event) => setForecastPeriodPreset(event.target.value)}
              className="select"
            >
              {PERIOD_PRESETS.map(days => (
                <option key={days} value={days}>{days} days</option>
              ))}
              <option value="custom">Custom days</option>
            </select>
            {forecastPeriodPreset === 'custom' && (
              <input
                type="number"
                min="1"
                value={forecastPeriodCustom}
                onChange={(event) => setForecastPeriodCustom(event.target.value)}
                className="input input-sm"
              />
            )}
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-semibold text-gray-700">Source report period</label>
            {detectedPeriodDays ? (
              <div className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>Detected from report: {detectedPeriodDays} days</span>
              </div>
            ) : (
              <>
                <select
                  value={sourcePeriodPreset}
                  onChange={(event) => setSourcePeriodPreset(event.target.value)}
                  className="select"
                >
                  {PERIOD_PRESETS.map(days => (
                    <option key={days} value={days}>{days} days</option>
                  ))}
                  <option value="custom">Custom days</option>
                </select>
                {sourcePeriodPreset === 'custom' && (
                  <input
                    type="number"
                    min="1"
                    value={sourcePeriodCustom}
                    onChange={(event) => setSourcePeriodCustom(event.target.value)}
                    className="input input-sm"
                  />
                )}
                <p className="text-xs text-gray-500">
                  Legacy reports do not include their original date range, so this is used to calculate daily demand.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {isProcessing && (
        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
            <div>
              <p className="font-semibold text-gray-900">{loadingStep}</p>
              <p className="text-sm text-gray-600">Preparing your demand forecast from the uploaded inventory data.</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
            {LOADING_STEPS.map(step => (
              <div
                key={step}
                className={`rounded-xl px-3 py-2 text-xs font-medium ${
                  step === loadingStep ? 'bg-blue-50 text-blue-700' : 'bg-gray-50 text-gray-500'
                }`}
              >
                {step}
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="card p-5 border-red-200 bg-red-50">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
            <div>
              <p className="font-semibold text-red-800">Report could not be processed</p>
              <p className="text-sm text-red-700 mt-1">{error}</p>
            </div>
          </div>
        </div>
      )}

      {!parsedReport && !isProcessing && !error && (
        <div className="card p-6 text-center">
          <PackageCheck className="h-10 w-10 text-gray-300 mx-auto mb-3" />
          <p className="font-semibold text-gray-900">No prediction report loaded yet</p>
          <p className="text-sm text-gray-600 mt-1">Upload an inventory CSV to see demand forecasts, stockout risk, and restock recommendations.</p>
        </div>
      )}

      {parsedReport && predictions.length === 0 && (
        <div className="card p-6 text-center">
          <AlertTriangle className="h-10 w-10 text-yellow-500 mx-auto mb-3" />
          <p className="font-semibold text-gray-900">No active products found</p>
          <p className="text-sm text-gray-600 mt-1">The report loaded successfully, but every product is marked inactive.</p>
        </div>
      )}

      {predictions.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
            <div className="stat-card bg-gradient-to-br from-blue-500 to-blue-600">
              <div className="flex items-center justify-between relative z-10">
                <div>
                  <p className="text-blue-100 text-sm font-medium">Forecast Demand</p>
                  <p className="text-2xl lg:text-3xl font-bold">{summary.totalForecastDemand}</p>
                </div>
                <TrendingUp className="h-7 w-7 lg:h-8 lg:w-8 text-blue-100" />
              </div>
            </div>

            <div className="stat-card bg-gradient-to-br from-orange-500 to-orange-600">
              <div className="flex items-center justify-between relative z-10">
                <div>
                  <p className="text-orange-100 text-sm font-medium">Need Restock</p>
                  <p className="text-2xl lg:text-3xl font-bold">{summary.itemsNeedingRestock}</p>
                </div>
                <RefreshCw className="h-7 w-7 lg:h-8 lg:w-8 text-orange-100" />
              </div>
            </div>

            <div className="stat-card bg-gradient-to-br from-red-500 to-red-600">
              <div className="flex items-center justify-between relative z-10">
                <div>
                  <p className="text-red-100 text-sm font-medium">Critical Risks</p>
                  <p className="text-2xl lg:text-3xl font-bold">{summary.criticalRisks}</p>
                </div>
                <AlertTriangle className="h-7 w-7 lg:h-8 lg:w-8 text-red-100" />
              </div>
            </div>

            <div className="stat-card bg-gradient-to-br from-green-500 to-green-600">
              <div className="flex items-center justify-between relative z-10">
                <div>
                  <p className="text-green-100 text-sm font-medium">Forecast Revenue</p>
                  <p className="text-xl lg:text-2xl font-bold">{state.settings.currency} {summary.estimatedRevenue.toFixed(2)}</p>
                </div>
                <DollarSign className="h-7 w-7 lg:h-8 lg:w-8 text-green-100" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="card p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center">
                <TrendingUp className="h-5 w-5 mr-2 text-blue-600" />
                Top Forecasted Items
              </h3>
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={topForecastItems}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" stroke="#6b7280" fontSize={12} />
                  <YAxis stroke="#6b7280" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '12px' }} />
                  <Legend />
                  <Bar dataKey="demand" fill="#2563EB" name="Forecast Demand" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="restock" fill="#D97706" name="Restock Needed" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="card p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center">
                <AlertTriangle className="h-5 w-5 mr-2 text-orange-600" />
                Projected Stock Risk
              </h3>
              <ResponsiveContainer width="100%" height={320}>
                <BarChart data={stockRiskData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" stroke="#6b7280" fontSize={12} />
                  <YAxis stroke="#6b7280" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '12px' }} />
                  <Legend />
                  <Bar dataKey="current" fill="#059669" name="Current Stock" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="projected" fill="#DC2626" name="Projected Stock" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="card p-6 xl:col-span-2">
              <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center">
                <BarChart3 className="h-5 w-5 mr-2 text-purple-600" />
                Forecast Demand by Category
              </h3>
              <ResponsiveContainer width="100%" height={320}>
                <PieChart>
                  <Pie
                    data={categoryDemandData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    outerRadius={110}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    {categoryDemandData.map((_, index) => (
                      <Cell key={`category-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => [value, 'Forecast Demand']}
                    contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900 flex items-center">
                <Clock className="h-5 w-5 mr-2 text-blue-600" />
                Prediction Results
              </h3>
              <p className="text-sm text-gray-600 mt-1">
                Forecasting {forecastPeriodDays} days from a {sourceReportPeriodDays}-day source report.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="table">
                <thead className="table-header">
                  <tr>
                    <th className="table-header-cell">Product</th>
                    <th className="table-header-cell">SKU</th>
                    <th className="table-header-cell">Category</th>
                    <th className="table-header-cell">Stock</th>
                    <th className="table-header-cell">Forecast Demand</th>
                    <th className="table-header-cell">Projected Stock</th>
                    <th className="table-header-cell">Restock</th>
                    <th className="table-header-cell">Stockout</th>
                    <th className="table-header-cell">Risk</th>
                    <th className="table-header-cell">Confidence</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {predictions.map(item => (
                    <tr key={`${item.sku}-${item.productName}`} className="table-row">
                      <td className="table-cell font-semibold text-gray-900">{item.productName}</td>
                      <td className="table-cell font-mono text-sm text-gray-600">{item.sku}</td>
                      <td className="table-cell">
                        <span className="badge badge-secondary">{item.category}</span>
                      </td>
                      <td className="table-cell font-semibold">{item.currentStock}</td>
                      <td className="table-cell">
                        <span className="badge badge-info">{item.forecastDemand}</span>
                      </td>
                      <td className={`table-cell font-semibold ${item.projectedStock < 0 ? 'text-red-600' : 'text-gray-900'}`}>
                        {item.projectedStock}
                      </td>
                      <td className="table-cell font-semibold text-orange-600">{item.recommendedRestock}</td>
                      <td className="table-cell text-gray-600">
                        {item.stockoutDays === null ? 'No demand' : `${Math.max(0, item.stockoutDays).toFixed(1)} days`}
                      </td>
                      <td className="table-cell">
                        <span className={`badge ${riskBadgeClass(item.risk)}`}>{item.risk}</span>
                      </td>
                      <td className="table-cell">
                        <span className={`badge ${confidenceBadgeClass(item.confidence)}`}>{item.confidence}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
