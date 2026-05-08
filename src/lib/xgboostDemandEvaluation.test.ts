import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateDemandModel, formatDemandEvaluationSummary } from './xgboostDemandEvaluation';
import { parseTrainingDatasetCsvText } from './xgboostDemandModel';

const DEFAULT_EVALUATION_CSV = 'stockchef-demand-training-dataset-2026-05-04.csv';

function getEvaluationCsvPath() {
  return process.env.DEMAND_EVAL_CSV
    ? resolve(process.env.DEMAND_EVAL_CSV)
    : resolve(DEFAULT_EVALUATION_CSV);
}

describe('real StockChef demand model evaluation', () => {
  it('trains on historical rows and stays within the initial holdout WMAPE guardrail', async () => {
    const csvPath = getEvaluationCsvPath();

    if (!existsSync(csvPath)) {
      throw new Error(`Demand evaluation CSV was not found at ${csvPath}. Set DEMAND_EVAL_CSV to a StockChef demand training export.`);
    }

    const rows = parseTrainingDatasetCsvText(readFileSync(csvPath, 'utf8'));
    const result = await evaluateDemandModel(rows, {
      holdoutDays: 30,
      wmapeThreshold: 0.85,
    });

    console.info(`\n${formatDemandEvaluationSummary(result)}\n`);

    expect(result.rowCount).toBeGreaterThan(0);
    expect(result.trainRowCount).toBeGreaterThan(0);
    expect(result.holdoutRowCount).toBeGreaterThan(0);
    expect(result.evaluatedSkuCount).toBeGreaterThan(0);
    expect(result.mae).toBeGreaterThanOrEqual(0);
    expect(result.rmse).toBeGreaterThanOrEqual(0);
    expect(result.wmape).toBeGreaterThanOrEqual(0);
    expect(result.wmape).toBeLessThanOrEqual(result.threshold);
    expect(Number.isFinite(result.bias)).toBe(true);
  });
});
