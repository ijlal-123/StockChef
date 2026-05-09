import { DealInitialData, Product, ProductBatch, ExpiryRiskSummary, ExpiryStatus, WasteReductionSuggestion, WasteReason } from '../types';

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

function toDateInputValue(date: Date) {
  return date.toISOString().split('T')[0];
}

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function isSaleableDealProduct(product: Product) {
  return product.active && !product.isWeightBased && (product.trackInventory === false || product.stock > 0);
}

function normalizeCategory(category: string) {
  const normalized = category.trim().toLowerCase();
  if (['main', 'mains', 'fast food', 'fast foods'].includes(normalized)) return 'fast foods';
  return normalized;
}

function getCategoryAffinity(selectedCategory: string, companionCategory: string) {
  const selected = normalizeCategory(selectedCategory);
  const companion = normalizeCategory(companionCategory);
  const pairings: Record<string, Record<string, number>> = {
    'fast foods': { sides: 70, beverages: 55, desserts: 35 },
    sides: { 'fast foods': 70, beverages: 40, desserts: 25 },
    beverages: { 'fast foods': 65, sides: 45, desserts: 30 },
    desserts: { beverages: 55, 'fast foods': 35, sides: 25 },
  };

  return pairings[selected]?.[companion] ?? 20;
}

function isComboFillerProduct(product: Product) {
  const name = product.name.toLowerCase();
  return (
    name.includes('water') ||
    name.includes('dip') ||
    name.includes('addon') ||
    name.includes('add-on') ||
    name.includes('extra ') ||
    name.includes('cheese slice')
  );
}

function buildProductListText(products: Product[]) {
  if (products.length === 1) return products[0].name;
  if (products.length === 2) return `${products[0].name} with ${products[1].name}`;
  return `${products[0].name} with ${products.slice(1, -1).map(product => product.name).join(', ')} and ${products[products.length - 1].name}`;
}

function chooseTemplate<T>(templates: T[], random: () => number) {
  return templates[Math.floor(random() * templates.length) % templates.length];
}

function chooseWeighted<T>(items: T[], getWeight: (item: T) => number, random: () => number) {
  const totalWeight = items.reduce((sum, item) => sum + Math.max(1, getWeight(item)), 0);
  let target = random() * totalWeight;

  for (const item of items) {
    target -= Math.max(1, getWeight(item));
    if (target <= 0) return item;
  }

  return items[items.length - 1];
}

export function buildWasteComboDealInitialData(
  products: Product[],
  risks: ExpiryRiskSummary[],
  selectedRisk: ExpiryRiskSummary,
  today = new Date(),
  random = Math.random
): DealInitialData {
  const riskByProductId = new Map(risks.map(risk => [risk.product.id, risk]));
  const selectedProduct = products.find(product => product.id === selectedRisk.product.id) || selectedRisk.product;
  const selectedCategory = selectedProduct.category;
  const riskyStatuses: ExpiryStatus[] = ['expired', 'expires_today', 'near_expiry', 'watchlist'];
  const companionMaxPrice = Math.max(...products.filter(product => product.id !== selectedProduct.id).map(product => product.price), 1);
  const scoreCompanion = (product: Product) => (
    getCategoryAffinity(selectedCategory, product.category) +
    Math.min(30, (product.price / companionMaxPrice) * 30)
  );

  const companions = products
    .filter(product => product.id !== selectedProduct.id)
    .filter(isSaleableDealProduct)
    .filter(product => product.category !== selectedCategory)
    .filter(product => !['combos', 'deals'].includes(normalizeCategory(product.category)))
    .filter(product => !isComboFillerProduct(product))
    .sort((a, b) => {
      const aRisk = riskByProductId.get(a.id);
      const bRisk = riskByProductId.get(b.id);
      const aIsRisky = aRisk ? riskyStatuses.includes(aRisk.status) : false;
      const bIsRisky = bRisk ? riskyStatuses.includes(bRisk.status) : false;
      if (aIsRisky !== bIsRisky) return aIsRisky ? 1 : -1;

      const scoreDifference = scoreCompanion(b) - scoreCompanion(a);
      return scoreDifference || b.price - a.price;
    });

  const selectedCompanions: Product[] = [];
  const selectedCategories = new Set<string>();
  const companionCategories = Array.from(new Set(companions.map(product => normalizeCategory(product.category))));

  while (selectedCompanions.length < 2 && companionCategories.length > 0) {
    const category = chooseWeighted(
      companionCategories,
      item => Math.max(...companions.filter(product => normalizeCategory(product.category) === item).map(scoreCompanion)),
      random
    );
    const categoryCompanions = companions
      .filter(product => normalizeCategory(product.category) === category)
      .filter(product => !selectedCategories.has(normalizeCategory(product.category)))
      .slice(0, 4);
    const selectedCompanion = chooseWeighted(categoryCompanions, scoreCompanion, random);

    if (selectedCompanion) {
      selectedCompanions.push(selectedCompanion);
      selectedCategories.add(normalizeCategory(selectedCompanion.category));
    }

    companionCategories.splice(companionCategories.indexOf(category), 1);
  }

  const comboProducts = [selectedProduct, ...selectedCompanions];
  const bundleValue = comboProducts.reduce((sum, product) => sum + product.price, 0);
  const dealPrice = Math.max(0.01, bundleValue * 0.9).toFixed(2);
  const validTo = selectedRisk.earliestBatch?.expiryDate || addDays(today, 7);
  const productList = buildProductListText(comboProducts);
  const nameTemplate = chooseTemplate([
    `${selectedProduct.name} Combo Deal`,
    `Limited Combo - ${selectedProduct.name}`,
    `${selectedProduct.name} Value Set`,
    `${selectedProduct.name} Pairing Deal`,
    `Fresh Pick Combo - ${selectedProduct.name}`,
  ], random);
  const descriptionTemplate = comboProducts.length > 1
    ? chooseTemplate([
      `Limited-time combo: ${productList} at a better price. Available while stock lasts.`,
      `Grab ${productList} together in this value combo for a limited time.`,
      `A ready-to-go combo featuring ${productList}, priced for quick checkout.`,
      `Special combo offer with ${productList}. Perfect for customers looking for a complete pick.`,
      `Save on this limited combo featuring ${productList}.`,
    ], random)
    : chooseTemplate([
      `Limited-time offer for ${selectedProduct.name} while stock lasts.`,
      `Special price on ${selectedProduct.name} for a quick customer pick.`,
      `Feature ${selectedProduct.name} with this simple limited-time deal.`,
      `A quick-value offer for customers choosing ${selectedProduct.name}.`,
    ], random);

  return {
    name: nameTemplate,
    description: descriptionTemplate,
    price: dealPrice,
    validFrom: toDateInputValue(today),
    validTo: toDateInputValue(validTo),
    items: comboProducts.map(product => ({ productId: product.id, quantity: 1 })),
    active: true,
  };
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
