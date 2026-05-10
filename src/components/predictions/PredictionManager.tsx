import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Database,
  DollarSign,
  FileText,
  PackageCheck,
  RefreshCw,
  Trash2,
  TrendingUp,
  Upload,
  X,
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
import { format } from 'date-fns';
import { useApp } from '../../context/SupabaseAppContext';
import {
  ParsedInventoryReport,
  PredictionResult,
  StoredDemandModel,
  buildDemandTrainingDatasetRows,
  buildTrainingRowsFromSales,
  exportDemandTrainingDataset,
  fallbackHeuristic,
  loadStoredModel,
  parseInventoryReport,
  parseTrainingDatasetCsv,
  predictDemand,
  resetStoredModel,
  trainDemandModel,
} from '../../lib/xgboostDemandModel';
import {
  isPredictionStateStale,
  loadStoredPredictionState,
  saveStoredPredictionState,
} from '../../lib/predictionPersistence';

const PERIOD_PRESETS = [7, 14, 30, 60, 90];
const COLORS = ['#4F7D5A', '#2F8A4C', '#D99A2B', '#C2412D', '#C86B4A', '#A73657'];
const PREDICTION_STEPS = [
  'Reading inventory report',
  'Loading local XGBoost model',
  'Preparing forecast features',
  'Running on-device prediction',
  'Calculating stock risk',
];

type PieLabelProps = {
  cx?: number | string;
  cy?: number | string;
  midAngle?: number;
  outerRadius?: number | string;
  percent?: number;
  name?: string;
  value?: number;
};

const RADIAN = Math.PI / 180;

function renderPieLabel({ cx, cy, midAngle = 0, outerRadius = 0, percent = 0, name = '', value = 0 }: PieLabelProps) {
  if (!value || percent < 0.01) return null;

  const centerX = Number(cx);
  const centerY = Number(cy);
  const radius = Number(outerRadius) + 24;
  const x = centerX + radius * Math.cos(-midAngle * RADIAN);
  const y = centerY + radius * Math.sin(-midAngle * RADIAN);
  const anchor = x >= centerX ? 'start' : 'end';
  const label = name.length > 18 ? `${name.slice(0, 16)}...` : name;

  return (
    <text x={x} y={y} fill="currentColor" textAnchor={anchor} dominantBaseline="central" fontSize={12}>
      {`${label} ${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

function getAllowedForecastPeriods(detectedPeriodDays?: number) {
  if (!detectedPeriodDays) return PERIOD_PRESETS;
  if (detectedPeriodDays >= 90) return [7, 30, 90];
  if (detectedPeriodDays >= 30) return [7, 30];
  return [7];
}

function getForecastLimitDays(detectedPeriodDays?: number) {
  if (!detectedPeriodDays) return 90;
  if (detectedPeriodDays >= 90) return 90;
  if (detectedPeriodDays >= 30) return 30;
  return 7;
}

function clampForecastDays(value: number, maxDays: number) {
  return Math.max(1, Math.min(maxDays, Number.isFinite(value) ? value : maxDays));
}

export function PredictionManager() {
  const { state } = useApp();
  const inventoryInputRef = useRef<HTMLInputElement | null>(null);
  const trainingInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedReport, setParsedReport] = useState<ParsedInventoryReport | null>(null);
  const [storedModel, setStoredModel] = useState<StoredDemandModel | null>(null);
  const [predictions, setPredictions] = useState<PredictionResult[]>([]);
  const [predictionGeneratedAt, setPredictionGeneratedAt] = useState<string | null>(null);
  const [predictionSource, setPredictionSource] = useState<'upload' | 'pos_inventory'>('upload');
  const [sourcePeriodPreset, setSourcePeriodPreset] = useState('30');
  const [sourcePeriodCustom, setSourcePeriodCustom] = useState('30');
  const [forecastPeriodPreset, setForecastPeriodPreset] = useState('30');
  const [forecastPeriodCustom, setForecastPeriodCustom] = useState('30');
  const [isDraggingInventory, setIsDraggingInventory] = useState(false);
  const [isTraining, setIsTraining] = useState(false);
  const [isPredicting, setIsPredicting] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [trainingMessage, setTrainingMessage] = useState<string | null>(null);
  const [trainingWarnings, setTrainingWarnings] = useState<string[]>([]);
  const [dismissedModelBanner, setDismissedModelBanner] = useState(false);
  const [dismissedSavedPredictionBanner, setDismissedSavedPredictionBanner] = useState(false);
  const [dismissedLoadedReportBanner, setDismissedLoadedReportBanner] = useState(false);
  const [dismissedDetectedPeriodBanner, setDismissedDetectedPeriodBanner] = useState(false);

  const detectedPeriodDays = parsedReport?.detectedPeriodDays;
  const sourceReportPeriodDays = detectedPeriodDays || (
    sourcePeriodPreset === 'custom'
      ? Math.max(1, parseInt(sourcePeriodCustom, 10) || 30)
      : parseInt(sourcePeriodPreset, 10)
  );
  const forecastPeriodDays = forecastPeriodPreset === 'custom'
    ? clampForecastDays(parseInt(forecastPeriodCustom, 10) || 30, getForecastLimitDays(detectedPeriodDays))
    : parseInt(forecastPeriodPreset, 10);
  const allowedForecastPeriods = getAllowedForecastPeriods(detectedPeriodDays);
  const forecastLimitDays = getForecastLimitDays(detectedPeriodDays);
  const canUseCustomForecast = Boolean(detectedPeriodDays && detectedPeriodDays >= 90);
  const canReplaceInventoryReport = state.currentUser?.role === 'admin' || state.currentUser?.role === 'manager';
  const persistedPredictionState = parsedReport && predictionGeneratedAt ? {
    parsedReport,
    predictions,
    generatedAt: predictionGeneratedAt,
    sourcePeriodPreset,
    sourcePeriodCustom,
    forecastPeriodPreset,
    forecastPeriodCustom,
    source: predictionSource,
  } : null;
  const isStoredPredictionStale = isPredictionStateStale(persistedPredictionState);
  const hasSavedPredictions = Boolean(parsedReport && predictions.length > 0 && predictionGeneratedAt);
  const settingsLocked = hasSavedPredictions && !isStoredPredictionStale;

  useEffect(() => {
    let active = true;
    loadStoredModel()
      .then(model => {
        if (active) setStoredModel(model);
      })
      .catch(() => {
        if (active) setStoredModel(null);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const storedPrediction = loadStoredPredictionState();
    if (!storedPrediction) return;

    setParsedReport(storedPrediction.parsedReport);
    setPredictions(storedPrediction.predictions);
    setPredictionGeneratedAt(storedPrediction.generatedAt);
    setSourcePeriodPreset(storedPrediction.sourcePeriodPreset);
    setSourcePeriodCustom(storedPrediction.sourcePeriodCustom);
    setForecastPeriodPreset(storedPrediction.forecastPeriodPreset);
    setForecastPeriodCustom(storedPrediction.forecastPeriodCustom);
    setPredictionSource(storedPrediction.source);
  }, []);

  const summary = useMemo(() => ({
    totalForecastDemand: predictions.reduce((sum, item) => sum + item.forecastDemand, 0),
    itemsNeedingRestock: predictions.filter(item => item.recommendedRestock > 0).length,
    criticalRisks: predictions.filter(item => item.risk === 'Critical').length,
    estimatedRevenue: predictions.reduce((sum, item) => sum + item.estimatedRevenue, 0),
    xgboostItems: predictions.filter(item => item.modelSource === 'xgboost').length,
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

  const trainFromRows = async (rows: ReturnType<typeof buildTrainingRowsFromSales>, sourceLabel: string) => {
    setError(null);
    setTrainingMessage(null);
    setTrainingWarnings([]);
    setIsTraining(true);

    try {
      const result = await trainDemandModel(rows);
      if (!result.model) {
        setTrainingWarnings(result.warnings);
        setTrainingMessage(`More ${sourceLabel} data is needed before XGBoost can train a reliable model.`);
        return;
      }

      setStoredModel(result.model);
      setTrainingMessage(`XGBoost model trained from ${sourceLabel} and saved on this device.`);
      setTrainingWarnings([]);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'The XGBoost model could not be trained.');
    } finally {
      setIsTraining(false);
    }
  };

  const handleTrainFromSales = () => {
    const rows = buildTrainingRowsFromSales(state.sales);
    void trainFromRows(rows, 'StockChef sales history');
  };

  const handleTrainingDatasetChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    setTrainingMessage(null);
    setTrainingWarnings([]);
    setIsTraining(true);

    try {
      const rows = await parseTrainingDatasetCsv(file);
      setIsTraining(false);
      await trainFromRows(rows, file.name);
    } catch (caughtError) {
      setIsTraining(false);
      setError(caughtError instanceof Error ? caughtError.message : 'The training dataset could not be processed.');
    }
  };

  const handleResetModel = async () => {
    await resetStoredModel();
    setStoredModel(null);
    setTrainingMessage('Local XGBoost model reset. You can train a fresh model whenever you are ready.');
  };

  const handleExportTrainingDataset = () => {
    const rows = buildDemandTrainingDatasetRows(state.sales);
    if (rows.length === 0) {
      setTrainingMessage('No product-level sales rows are available to export yet.');
      return;
    }

    const csv = exportDemandTrainingDataset(rows);
    const dataUri = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', `stockchef-demand-training-dataset-${format(new Date(), 'yyyy-MM-dd')}.csv`);
    linkElement.click();
  };

  const runPrediction = async (
    report: ParsedInventoryReport,
    source: 'upload' | 'pos_inventory',
    options?: {
      forecastPreset?: string;
      forecastCustom?: string;
    }
  ) => {
    setError(null);
    setIsPredicting(true);
    const effectiveSourceReportPeriodDays = report.detectedPeriodDays || sourceReportPeriodDays;
    const nextForecastPreset = options?.forecastPreset ?? forecastPeriodPreset;
    const nextForecastCustom = options?.forecastCustom ?? forecastPeriodCustom;
    const nextForecastPeriodDays = nextForecastPreset === 'custom'
      ? clampForecastDays(parseInt(nextForecastCustom, 10) || forecastLimitDays, getForecastLimitDays(report.detectedPeriodDays))
      : parseInt(nextForecastPreset, 10);

    try {
      setLoadingStep(PREDICTION_STEPS[1]);
      await wait(150);
      setLoadingStep(PREDICTION_STEPS[2]);
      await wait(150);
      setLoadingStep(PREDICTION_STEPS[3]);
      const nextPredictions = storedModel
        ? await predictDemand(storedModel, report, nextForecastPeriodDays, effectiveSourceReportPeriodDays)
        : fallbackHeuristic(report.items, effectiveSourceReportPeriodDays, nextForecastPeriodDays);
      await wait(150);
      setLoadingStep(PREDICTION_STEPS[4]);
      await wait(150);

      const generatedAt = new Date().toISOString();
      setParsedReport(report);
      setPredictions(nextPredictions);
      setPredictionGeneratedAt(generatedAt);
      setPredictionSource(source);
      setDismissedSavedPredictionBanner(false);
      setDismissedLoadedReportBanner(false);
      setDismissedDetectedPeriodBanner(false);
      saveStoredPredictionState({
        parsedReport: report,
        predictions: nextPredictions,
        generatedAt,
        sourcePeriodPreset,
        sourcePeriodCustom,
        forecastPeriodPreset: nextForecastPreset,
        forecastPeriodCustom: nextForecastCustom,
        source,
      });
    } catch (caughtError) {
      const fallbackPredictions = fallbackHeuristic(report.items, effectiveSourceReportPeriodDays, nextForecastPeriodDays);
      const generatedAt = new Date().toISOString();
      setError(caughtError instanceof Error ? caughtError.message : 'The local model could not generate predictions.');
      setParsedReport(report);
      setPredictions(fallbackPredictions);
      setPredictionGeneratedAt(generatedAt);
      setPredictionSource(source);
      setDismissedSavedPredictionBanner(false);
      setDismissedLoadedReportBanner(false);
      setDismissedDetectedPeriodBanner(false);
      saveStoredPredictionState({
        parsedReport: report,
        predictions: fallbackPredictions,
        generatedAt,
        sourcePeriodPreset,
        sourcePeriodCustom,
        forecastPeriodPreset: nextForecastPreset,
        forecastPeriodCustom: nextForecastCustom,
        source,
      });
    } finally {
      setIsPredicting(false);
      setLoadingStep('');
    }
  };

  const buildReportFromCurrentInventory = (): ParsedInventoryReport => {
    const reportPeriodDays = 30;
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - reportPeriodDays);

    return {
      fileName: 'current-pos-inventory-context.csv',
      detectedPeriodDays: reportPeriodDays,
      items: state.products.map(product => {
        const matchingItems = state.sales
          .filter(sale => {
            const saleDate = new Date(sale.timestamp);
            return (sale.status === 'completed' || sale.status === 'credit') && saleDate >= start && saleDate <= end;
          })
          .flatMap(sale => sale.items.filter(item => item.product.id === product.id));
        const soldQuantity = matchingItems.reduce((sum, item) => sum + item.quantity, 0);
        const revenue = matchingItems.reduce((sum, item) => sum + item.subtotal, 0);
        const sellingPrice = product.isWeightBased ? (product.pricePerUnit || product.price) : product.price;
        const profitMargin = sellingPrice > 0 ? ((sellingPrice - (product.cost || 0)) / sellingPrice) * 100 : 0;

        return {
          productName: product.name,
          sku: product.sku,
          category: product.category,
          currentStock: product.stock,
          minStock: product.minStock,
          soldQuantity,
          revenue,
          turnoverRatio: product.stock > 0 ? soldQuantity / product.stock : 0,
          profitMargin,
          active: product.active,
          reportPeriodDays,
        };
      }),
    };
  };

  const handleRefreshFromCurrentInventory = () => {
    const report = buildReportFromCurrentInventory();
    void runPrediction(report, 'pos_inventory');
  };

  const handleForecastPresetChange = (nextPreset: string) => {
    setForecastPeriodPreset(nextPreset);
    if (nextPreset !== 'custom' && parsedReport) {
      void runPrediction(parsedReport, predictionSource, { forecastPreset: nextPreset });
    }
  };

  const handleForecastCustomCommit = () => {
    if (!parsedReport || forecastPeriodPreset !== 'custom') return;
    const clampedCustom = String(clampForecastDays(parseInt(forecastPeriodCustom, 10) || forecastLimitDays, forecastLimitDays));
    setForecastPeriodCustom(clampedCustom);
    void runPrediction(parsedReport, predictionSource, {
      forecastPreset: 'custom',
      forecastCustom: clampedCustom,
    });
  };

  useEffect(() => {
    if (!parsedReport || !detectedPeriodDays) return;
    const allowed = getAllowedForecastPeriods(detectedPeriodDays).map(String);
    const customAllowed = detectedPeriodDays >= 90;
    const presetAllowed = forecastPeriodPreset === 'custom'
      ? customAllowed
      : allowed.includes(forecastPeriodPreset);

    if (presetAllowed) return;

    const nextPreset = String(Math.max(...getAllowedForecastPeriods(detectedPeriodDays)));
    setForecastPeriodPreset(nextPreset);
    void runPrediction(parsedReport, predictionSource, { forecastPreset: nextPreset });
  }, [detectedPeriodDays]);

  const processInventoryFile = async (file: File) => {
    if (!canReplaceInventoryReport) {
      setError('Only admins and managers can upload inventory reports.');
      return;
    }

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please upload a CSV inventory report.');
      return;
    }

    setError(null);
    setIsPredicting(true);

    try {
      setLoadingStep(PREDICTION_STEPS[0]);
      const fileText = await file.text();
      await wait(250);
      const report = parseInventoryReport(fileText, file.name);
      await runPrediction(report, 'upload');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'The uploaded report could not be processed.');
      setIsPredicting(false);
      setLoadingStep('');
    }
  };

  const handleInventoryFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void processInventoryFile(file);
    }
    event.target.value = '';
  };

  const handleInventoryDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingInventory(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processInventoryFile(file);
    }
  };

  const riskBadgeClass = (risk: PredictionResult['risk']) => {
    if (risk === 'Critical') return 'badge-danger';
    if (risk === 'Watch') return 'badge-warning';
    return 'badge-success';
  };

  const confidenceBadgeClass = (confidence: PredictionResult['confidence']) => {
    if (confidence === 'High') return 'badge-success';
    if (confidence === 'Medium') return 'badge-info';
    return 'badge-warning';
  };

  const modelSourceBadgeClass = (source: PredictionResult['modelSource']) => (
    source === 'xgboost' ? 'badge-purple' : 'badge-warning'
  );

  return (
    <div className="p-4 lg:p-6 space-y-6 bg-gray-50 min-h-full overflow-y-auto">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">Demand Predictions</h1>
          <p className="text-gray-600 mt-1">Train XGBoost on-device, then upload inventory reports for current-stock forecasts.</p>
        </div>

        <button
          type="button"
          onClick={() => inventoryInputRef.current?.click()}
          disabled={!canReplaceInventoryReport}
          className="btn btn-primary btn-lg"
        >
          <Upload className="h-5 w-5" />
          <span>Upload Report</span>
        </button>
      </div>

      <input
        ref={inventoryInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleInventoryFileChange}
      />
      <input
        ref={trainingInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleTrainingDatasetChange}
      />

      <div className="card p-4 lg:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900 flex items-center">
              <Database className="h-5 w-5 mr-2 text-blue-600" />
              Model Training
            </h2>
            <p className="text-sm text-gray-600 mt-1">Train once from sales history or a product-level StockChef training dataset. The model is stored locally on this device.</p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button type="button" onClick={handleTrainFromSales} disabled={isTraining} className="btn btn-primary btn-md">
              <TrendingUp className="h-4 w-4" />
              <span>{isTraining ? 'Training...' : 'Train / Refresh Model'}</span>
            </button>
            <button type="button" onClick={() => trainingInputRef.current?.click()} disabled={isTraining} className="btn btn-secondary btn-md">
              <Upload className="h-4 w-4" />
              <span>Train From Dataset</span>
            </button>
            <button type="button" onClick={handleExportTrainingDataset} className="btn btn-secondary btn-md">
              <FileText className="h-4 w-4" />
              <span>Export Dataset</span>
            </button>
            <button type="button" onClick={() => void handleResetModel()} disabled={!storedModel || isTraining} className="btn btn-danger btn-md">
              <Trash2 className="h-4 w-4" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="rounded-xl bg-gray-50 px-4 py-3">
            <p className="text-xs font-medium text-gray-500">Status</p>
            <p className="font-semibold text-gray-900">{storedModel ? 'Trained' : 'No model yet'}</p>
          </div>
          <div className="rounded-xl bg-gray-50 px-4 py-3">
            <p className="text-xs font-medium text-gray-500">Training Rows</p>
            <p className="font-semibold text-gray-900">{storedModel?.trainingSampleCount || 0}</p>
          </div>
          <div className="rounded-xl bg-gray-50 px-4 py-3">
            <p className="text-xs font-medium text-gray-500">Products</p>
            <p className="font-semibold text-gray-900">{storedModel?.productCount || 0}</p>
          </div>
          <div className="rounded-xl bg-gray-50 px-4 py-3">
            <p className="text-xs font-medium text-gray-500">Trained At</p>
            <p className="font-semibold text-gray-900">{storedModel ? format(new Date(storedModel.trainedAt), 'MMM dd, yyyy HH:mm') : 'Not trained'}</p>
          </div>
        </div>

        {storedModel && !dismissedModelBanner && (
          <div className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            <span>Using local XGBoost model trained on {storedModel.salesDateRange.start} to {storedModel.salesDateRange.end}.</span>
            <button
              type="button"
              onClick={() => setDismissedModelBanner(true)}
              className="ml-auto rounded-lg p-1 text-green-700 hover:bg-green-100 hover:text-green-900"
              aria-label="Dismiss model message"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!storedModel && (
          <div className="rounded-xl bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
            Train from current StockChef sales first. If there is not enough local history, upload a product-level training dataset with the exported StockChef format.
          </div>
        )}

        {trainingMessage && (
          <div className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">{trainingMessage}</div>
        )}

        {trainingWarnings.length > 0 && (
          <div className="rounded-xl bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
            <p className="font-semibold mb-1">More training data needed</p>
            <ul className="list-disc list-inside space-y-1">
              {trainingWarnings.map(warning => <li key={warning}>{warning}</li>)}
            </ul>
          </div>
        )}
      </div>

      {parsedReport && predictionGeneratedAt && !(dismissedSavedPredictionBanner && !isStoredPredictionStale) && (
        <div className={`card p-5 border ${isStoredPredictionStale ? 'border-yellow-200 bg-yellow-50' : 'border-green-200 bg-green-50'}`}>
          <div className="flex flex-col lg:flex-row gap-4 lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              {isStoredPredictionStale ? (
                <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-green-600 mt-0.5" />
              )}
              <div>
                <p className={`font-semibold ${isStoredPredictionStale ? 'text-yellow-800' : 'text-green-800'}`}>
                  {isStoredPredictionStale ? 'Predictions are older than 7 days' : 'Predictions are saved on this device'}
                </p>
                <p className={`text-sm mt-1 ${isStoredPredictionStale ? 'text-yellow-700' : 'text-green-700'}`}>
                  Showing {parsedReport.fileName} from {format(new Date(predictionGeneratedAt), 'MMM dd, yyyy HH:mm')}.
                  {' '}Source: {predictionSource === 'upload' ? 'uploaded inventory report' : 'current POS inventory'}.
                </p>
              </div>
            </div>

            {isStoredPredictionStale && canReplaceInventoryReport && (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => inventoryInputRef.current?.click()}
                  className="btn btn-secondary btn-md"
                >
                  <Upload className="h-4 w-4" />
                  <span>Upload Fresh Report</span>
                </button>
                <button
                  type="button"
                  onClick={handleRefreshFromCurrentInventory}
                  className="btn btn-primary btn-md"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Refresh From POS</span>
                </button>
              </div>
            )}
            {!isStoredPredictionStale && (
              <button
                type="button"
                onClick={() => setDismissedSavedPredictionBanner(true)}
                className="self-start rounded-lg p-1 text-green-700 hover:bg-green-100 hover:text-green-900 lg:self-center"
                aria-label="Dismiss saved predictions message"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] gap-6">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setIsDraggingInventory(true);
          }}
          onDragLeave={() => setIsDraggingInventory(false)}
          onDrop={handleInventoryDrop}
          className={`card p-6 border-2 border-dashed transition-all duration-200 ${
            isDraggingInventory ? 'border-blue-500 bg-blue-50' : 'border-gray-200'
          }`}
        >
          <div className="flex flex-col items-center justify-center text-center min-h-64">
            <div className="h-16 w-16 rounded-2xl bg-blue-50 flex items-center justify-center mb-4">
              <FileText className="h-8 w-8 text-blue-600" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Drop inventory report here</h2>
            <p className="text-gray-600 mt-2 max-w-xl">
              Use the Inventory Report CSV exported from Reports & Analytics. XGBoost uses it as current stock and recent report context.
            </p>
            <button
              type="button"
              onClick={() => inventoryInputRef.current?.click()}
              disabled={!canReplaceInventoryReport}
              className="btn btn-secondary btn-md mt-5"
            >
              <Upload className="h-4 w-4" />
              <span>Choose CSV</span>
            </button>
            {parsedReport && !dismissedLoadedReportBanner && (
              <div className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-green-700 bg-green-50 px-4 py-2 rounded-xl">
                <CheckCircle2 className="h-4 w-4" />
                <span>{parsedReport.fileName} loaded</span>
                <button
                  type="button"
                  onClick={() => setDismissedLoadedReportBanner(true)}
                  className="rounded-lg p-1 text-green-700 hover:bg-green-100 hover:text-green-900"
                  aria-label="Dismiss loaded report message"
                >
                  <X className="h-4 w-4" />
                </button>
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
              onChange={(event) => handleForecastPresetChange(event.target.value)}
              disabled={isPredicting}
              className="select"
            >
              {allowedForecastPeriods.map(days => (
                <option key={days} value={days}>{days} days</option>
              ))}
              {canUseCustomForecast && <option value="custom">Custom days</option>}
            </select>
            {forecastPeriodPreset === 'custom' && (
              <div className="space-y-1">
                <input
                  type="number"
                  min="1"
                  max={forecastLimitDays}
                  value={forecastPeriodCustom}
                  onChange={(event) => setForecastPeriodCustom(event.target.value)}
                  onBlur={handleForecastCustomCommit}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') handleForecastCustomCommit();
                  }}
                  disabled={isPredicting}
                  className="input input-sm"
                />
                <p className="text-xs text-gray-500">Custom forecast can be any value from 1 to {forecastLimitDays} days.</p>
              </div>
            )}
            {detectedPeriodDays && !settingsLocked && (
              <p className="text-xs text-gray-500">
                Forecast options are limited by the detected {detectedPeriodDays}-day inventory report.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-semibold text-gray-700">Fallback source report period</label>
            {detectedPeriodDays ? (
              !dismissedDetectedPeriodBanner && (
                <div className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
                  <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                  <span>Detected from report: {detectedPeriodDays} days</span>
                  <button
                    type="button"
                    onClick={() => setDismissedDetectedPeriodBanner(true)}
                    className="ml-auto rounded-lg p-1 text-green-700 hover:bg-green-100 hover:text-green-900"
                    aria-label="Dismiss detected period message"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )
            ) : (
              <>
                <select
                  value={sourcePeriodPreset}
                  onChange={(event) => setSourcePeriodPreset(event.target.value)}
                  disabled={settingsLocked}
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
                    disabled={settingsLocked}
                    className="input input-sm"
                  />
                )}
                <p className="text-xs text-gray-500">
                  {settingsLocked
                    ? 'Saved predictions keep these settings locked until a fresh upload or POS refresh replaces them.'
                    : 'Used only when the model is missing or a product is unseen by XGBoost.'}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {(isPredicting || isTraining) && (
        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
            <div>
              <p className="font-semibold text-gray-900">{isTraining ? 'Training local XGBoost model' : loadingStep}</p>
              <p className="text-sm text-gray-600">{isTraining ? 'Building demand features and fitting trees in the browser.' : 'Preparing your demand forecast on this device.'}</p>
            </div>
          </div>
          {!isTraining && (
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
              {PREDICTION_STEPS.map(step => (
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
          )}
        </div>
      )}

      {error && (
        <div className="card p-5 border-red-200 bg-red-50">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
            <div>
              <p className="font-semibold text-red-800">Action could not be completed</p>
              <p className="text-sm text-red-700 mt-1">{error}</p>
            </div>
          </div>
        </div>
      )}

      {!parsedReport && !isPredicting && !error && (
        <div className="card p-6 text-center">
          <PackageCheck className="h-10 w-10 text-gray-300 mx-auto mb-3" />
          <p className="font-semibold text-gray-900">No prediction report loaded yet</p>
          <p className="text-sm text-gray-600 mt-1">Upload an inventory CSV to see XGBoost forecasts, stockout risk, and restock recommendations.</p>
        </div>
      )}

      {parsedReport && predictions.length === 0 && !isPredicting && (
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
                  <p className="text-green-100 text-xs">{summary.xgboostItems} XGBoost item{summary.xgboostItems === 1 ? '' : 's'}</p>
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8DED1" />
                  <XAxis dataKey="name" stroke="#6F655C" fontSize={12} />
                  <YAxis stroke="#6F655C" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: '#FFFDF8', border: '1px solid #E8DED1', borderRadius: '12px' }} />
                  <Legend />
                  <Bar dataKey="demand" fill="#4F7D5A" name="Forecast Demand" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="restock" fill="#D99A2B" name="Restock Needed" radius={[6, 6, 0, 0]} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8DED1" />
                  <XAxis dataKey="name" stroke="#6F655C" fontSize={12} />
                  <YAxis stroke="#6F655C" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: '#FFFDF8', border: '1px solid #E8DED1', borderRadius: '12px' }} />
                  <Legend />
                  <Bar dataKey="current" fill="#2F8A4C" name="Current Stock" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="projected" fill="#C2412D" name="Projected Stock" radius={[6, 6, 0, 0]} />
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
                    label={renderPieLabel}
                    outerRadius={110}
                    fill="#C86B4A"
                    dataKey="value"
                  >
                    {categoryDemandData.map((_, index) => (
                      <Cell key={`category-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => [value, 'Forecast Demand']}
                    contentStyle={{ backgroundColor: '#FFFDF8', border: '1px solid #E8DED1', borderRadius: '12px' }}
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
                Forecasting {forecastPeriodDays} days with {storedModel ? 'local XGBoost and heuristic fallback' : 'heuristic fallback only'}.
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
                    <th className="table-header-cell">Predicted Demand</th>
                    <th className="table-header-cell">Projected Stock</th>
                    <th className="table-header-cell">Restock</th>
                    <th className="table-header-cell">Stockout</th>
                    <th className="table-header-cell">Risk</th>
                    <th className="table-header-cell">Confidence</th>
                    <th className="table-header-cell">Source</th>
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
                      <td className="table-cell">
                        <span className={`badge ${modelSourceBadgeClass(item.modelSource)}`}>
                          {item.modelSource === 'xgboost' ? 'XGBoost' : 'Fallback'}
                        </span>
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

function wait(duration: number) {
  return new Promise(resolve => {
    window.setTimeout(resolve, duration);
  });
}
