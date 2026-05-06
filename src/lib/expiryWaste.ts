import { Product, ProductBatch, ExpiryRiskSummary, ExpiryStatus, WasteReductionSuggestion, WasteReason } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export const EXPIRY_THRESHOLDS = {
  nearExpiryDays: 7,
  watchlistDays: 30,
};

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

export function getDaysUntilExpiry(expiryDate: Date, today = new Date()) {
  if (!isValidDate(expiryDate)) return null;
  return Math.ceil((startOfLocalDay(expiryDate).getTime() - startOfLocalDay(today).getTime()) / DAY_MS);
}

export function classifyBatch(batch: ProductBatch, today = new Date()): ExpiryStatus {
  if (!batch || batch.quantity <= 0 || !isValidDate(batch.expiryDate)) return 'not_tracked';

  const daysUntilExpiry = getDaysUntilExpiry(batch.expiryDate, today);
  if (daysUntilExpiry === null) return 'not_tracked';
  if (daysUntilExpiry < 0) return 'expired';
  if (daysUntilExpiry === 0) return 'expires_today';
  if (daysUntilExpiry <= EXPIRY_THRESHOLDS.nearExpiryDays) return 'near_expiry';
  if (daysUntilExpiry <= EXPIRY_THRESHOLDS.watchlistDays) return 'watchlist';
  return 'healthy';
}

export function getStatusLabel(status: ExpiryStatus) {
  const labels: Record<ExpiryStatus, string> = {
    expired: 'Expired',
    expires_today: 'Expires Today',
    near_expiry: 'Near Expiry',
    watchlist: 'Watchlist',
    healthy: 'Healthy',
    not_tracked: 'Not Tracked',
  };
  return labels[status];
}

export function getTrackableBatches(product: Product) {
  return (product.batches || []).filter(batch => batch.quantity > 0 && isValidDate(batch.expiryDate));
}

export function getEarliestBatch(product: Product, today = new Date()) {
  return getTrackableBatches(product)
    .map(batch => ({
      batch,
      daysUntilExpiry: getDaysUntilExpiry(batch.expiryDate, today),
      status: classifyBatch(batch, today),
    }))
    .filter(item => item.daysUntilExpiry !== null)
    .sort((a, b) => (a.daysUntilExpiry ?? 99999) - (b.daysUntilExpiry ?? 99999))[0];
}

export function getBatchAtRiskValue(product: Product, batch: ProductBatch) {
  return batch.quantity * (batch.costPrice || product.cost || 0);
}

export function calculateExpiryRisk(product: Product, today = new Date()): ExpiryRiskSummary {
  const earliest = getEarliestBatch(product, today);

  if (!earliest) {
    return {
      product,
      status: 'not_tracked',
      daysUntilExpiry: null,
      atRiskQuantity: 0,
      atRiskValue: 0,
      urgency: 'none',
      suggestedAction: 'No expiry-tracked stock available.',
      fefoRecommendation: 'No batch expiry order is available.',
    };
  }

  const status = earliest.status;
  const riskBatches = getTrackableBatches(product).filter(batch => {
    const batchStatus = classifyBatch(batch, today);
    return ['expired', 'expires_today', 'near_expiry', 'watchlist'].includes(batchStatus);
  });
  const atRiskQuantity = riskBatches.reduce((sum, batch) => sum + batch.quantity, 0);
  const atRiskValue = riskBatches.reduce((sum, batch) => sum + getBatchAtRiskValue(product, batch), 0);

  const urgencyByStatus: Record<ExpiryStatus, ExpiryRiskSummary['urgency']> = {
    expired: 'critical',
    expires_today: 'critical',
    near_expiry: 'high',
    watchlist: 'medium',
    healthy: 'low',
    not_tracked: 'none',
  };

  const suggestedActionByStatus: Record<ExpiryStatus, string> = {
    expired: 'Record waste or remove from saleable stock.',
    expires_today: 'Prioritize immediate use, discount, or waste review.',
    near_expiry: 'Promote, bundle, or use this stock first.',
    watchlist: 'Monitor and plan demand before it becomes urgent.',
    healthy: 'No immediate action needed.',
    not_tracked: 'No expiry-tracked stock available.',
  };

  return {
    product,
    status,
    daysUntilExpiry: earliest.daysUntilExpiry,
    earliestBatch: earliest.batch,
    atRiskQuantity,
    atRiskValue,
    urgency: urgencyByStatus[status],
    suggestedAction: suggestedActionByStatus[status],
    fefoRecommendation: `Use or sell batch ${earliest.batch.batchNumber} before newer stock.`,
  };
}

export function summarizeExpiryRisks(products: Product[], today = new Date()) {
  const risks = products.map(product => calculateExpiryRisk(product, today));
  const activeRiskStatuses: ExpiryStatus[] = ['expired', 'expires_today', 'near_expiry', 'watchlist'];

  return {
    risks,
    expiredBatches: products.flatMap(product => getTrackableBatches(product).filter(batch => classifyBatch(batch, today) === 'expired')),
    expiresTodayBatches: products.flatMap(product => getTrackableBatches(product).filter(batch => classifyBatch(batch, today) === 'expires_today')),
    nearExpiryBatches: products.flatMap(product => getTrackableBatches(product).filter(batch => classifyBatch(batch, today) === 'near_expiry')),
    watchlistBatches: products.flatMap(product => getTrackableBatches(product).filter(batch => classifyBatch(batch, today) === 'watchlist')),
    atRiskQuantity: risks.reduce((sum, risk) => sum + risk.atRiskQuantity, 0),
    atRiskValue: risks.reduce((sum, risk) => sum + risk.atRiskValue, 0),
    riskyProducts: risks.filter(risk => activeRiskStatuses.includes(risk.status)),
  };
}

export function buildWasteSuggestions(risks: ExpiryRiskSummary[]): WasteReductionSuggestion[] {
  return risks
    .filter(risk => risk.status !== 'healthy' && risk.status !== 'not_tracked')
    .slice(0, 6)
    .flatMap((risk): WasteReductionSuggestion[] => {
      const batch = risk.earliestBatch;
      const base = {
        productId: risk.product.id,
        productName: risk.product.name,
        batchId: batch?.id,
        batchNumber: batch?.batchNumber,
        urgency: risk.urgency === 'none' ? 'low' : risk.urgency,
      };

      if (risk.status === 'expired') {
        return [{
          ...base,
          id: `record-${risk.product.id}`,
          type: 'record_waste' as const,
          title: `Review expired stock for ${risk.product.name}`,
          description: `${risk.atRiskQuantity} units should be checked and recorded as waste if unsellable.`,
        }];
      }

      return [
        {
          ...base,
          id: `fefo-${risk.product.id}`,
          type: 'fefo' as const,
          title: `Use ${risk.product.name} first`,
          description: risk.fefoRecommendation,
        },
        {
          ...base,
          id: `discount-${risk.product.id}`,
          type: 'discount' as const,
          title: `Draft discount for ${risk.product.name}`,
          description: `Suggested discount: ${risk.status === 'expires_today' ? '25%' : risk.status === 'near_expiry' ? '15%' : '10%'} until expiry.`,
        },
        {
          ...base,
          id: `recipe-${risk.product.id}`,
          type: 'recipe' as const,
          title: `Use ${risk.product.name} in prepared items`,
          description: `Prioritize this ${risk.product.category.toLowerCase()} item in specials, staff meals, or substitutions before expiry.`,
        },
      ];
    });
}

export function estimateWasteLoss(product: Product, quantity: number, batch?: ProductBatch) {
  return quantity * (batch?.costPrice || product.cost || 0);
}

export function getWasteReasonLabel(reason: WasteReason) {
  const labels: Record<WasteReason, string> = {
    expired: 'Expired',
    spoiled: 'Spoiled',
    damaged: 'Damaged',
    returned: 'Returned',
    overproduction: 'Overproduction',
    other: 'Other',
  };
  return labels[reason];
}
