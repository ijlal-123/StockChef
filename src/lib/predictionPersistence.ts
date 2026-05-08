import { ParsedInventoryReport, PredictionResult } from './xgboostDemandModel';

const STORAGE_KEY = 'stockchef-prediction-state-v1';
const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredPredictionState {
  parsedReport: ParsedInventoryReport;
  predictions: PredictionResult[];
  generatedAt: string;
  sourcePeriodPreset: string;
  sourcePeriodCustom: string;
  forecastPeriodPreset: string;
  forecastPeriodCustom: string;
  source: 'upload' | 'pos_inventory';
}

export function loadStoredPredictionState(): StoredPredictionState | null {
  try {
    const rawValue = localStorage.getItem(STORAGE_KEY);
    if (!rawValue) return null;

    const parsed = JSON.parse(rawValue) as StoredPredictionState;
    if (!parsed.parsedReport || !Array.isArray(parsed.predictions) || !parsed.generatedAt) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredPredictionState(state: StoredPredictionState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function clearStoredPredictionState() {
  localStorage.removeItem(STORAGE_KEY);
}

export function isPredictionStateStale(state: StoredPredictionState | null) {
  if (!state) return false;
  const generatedTime = new Date(state.generatedAt).getTime();
  if (Number.isNaN(generatedTime)) return true;
  return Date.now() - generatedTime > STALE_AFTER_MS;
}
