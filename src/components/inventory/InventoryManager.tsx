import { Fragment, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Edit, Trash2, Package, AlertTriangle, TrendingUp, TrendingDown, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Percent, Gift, ClipboardList, Tags } from 'lucide-react';
import { DealInitialData, DiscountInitialData, ExpiryStatus, Product, ProductBatch } from '../../types';
import { useApp } from '../../context/SupabaseAppContext';
import { ProductModal } from './ProductModal';
import { CategoryModal } from './CategoryModal';
import { RecordWasteModal } from './RecordWasteModal';
import { DiscountModal } from '../discounts/DiscountModal';
import { DealModal } from '../discounts/DealModal';
import { swalConfig } from '../../lib/sweetAlert';
import { calculateExpiryRisk, getStatusLabel, summarizeExpiryRisks } from '../../lib/expiryWaste';
import { format } from 'date-fns';

export function InventoryManager() {
  const { state } = useApp();
  const canEditInventory = state.currentUser?.role === 'admin' || state.currentUser?.role === 'manager';
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showProductModal, setShowProductModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [sortBy, setSortBy] = useState<'name' | 'stock' | 'price' | 'expiry'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [expiryFilter, setExpiryFilter] = useState<ExpiryStatus | 'all'>('all');
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);
  const [wasteProduct, setWasteProduct] = useState<Product | null>(null);
  const [wasteBatch, setWasteBatch] = useState<ProductBatch | undefined>();
  const [discountInitialData, setDiscountInitialData] = useState<DiscountInitialData | null>(null);
  const [dealInitialData, setDealInitialData] = useState<DealInitialData | null>(null);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [showDealModal, setShowDealModal] = useState(false);
  const [wasteActionIndex, setWasteActionIndex] = useState(0);

  const categories = useMemo(() => ['All', ...state.categories.map(category => category.name)], [state.categories]);

  useEffect(() => {
    if (selectedCategory !== 'All' && !categories.includes(selectedCategory)) {
      setSelectedCategory('All');
    }
  }, [categories, selectedCategory]);

  const expirySummary = useMemo(() => summarizeExpiryRisks(state.products), [state.products]);
  const riskByProductId = useMemo(() => new Map(
    expirySummary.risks.map(risk => [risk.product.id, risk])
  ), [expirySummary.risks]);
  const wasteActionItems = useMemo(
    () => [...expirySummary.riskyProducts].sort((a, b) => (a.daysUntilExpiry ?? 99999) - (b.daysUntilExpiry ?? 99999)),
    [expirySummary.riskyProducts]
  );
  const activeWasteAction = wasteActionItems[wasteActionIndex];

  useEffect(() => {
    if (wasteActionIndex >= wasteActionItems.length) {
      setWasteActionIndex(Math.max(0, wasteActionItems.length - 1));
    }
  }, [wasteActionIndex, wasteActionItems.length]);

  const filteredProducts = state.products
    .filter(product => {
      const matchesSearch = product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           product.sku.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = selectedCategory === 'All' || product.category === selectedCategory;
      const risk = riskByProductId.get(product.id) || calculateExpiryRisk(product);
      const matchesExpiry = expiryFilter === 'all' || risk.status === expiryFilter;
      return matchesSearch && matchesCategory && matchesExpiry;
    })
    .sort((a, b) => {
      let aValue: string | number;
      let bValue: string | number;
      const aRisk = riskByProductId.get(a.id) || calculateExpiryRisk(a);
      const bRisk = riskByProductId.get(b.id) || calculateExpiryRisk(b);

      switch (sortBy) {
        case 'name':
          aValue = a.name.toLowerCase();
          bValue = b.name.toLowerCase();
          break;
        case 'stock':
          aValue = a.stock;
          bValue = b.stock;
          break;
        case 'price':
          aValue = a.price;
          bValue = b.price;
          break;
        case 'expiry':
          aValue = aRisk.daysUntilExpiry ?? 99999;
          bValue = bRisk.daysUntilExpiry ?? 99999;
          break;
        default:
          aValue = a.name.toLowerCase();
          bValue = b.name.toLowerCase();
      }

      if (sortOrder === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
      }
    });

  const lowStockProducts = state.products.filter((p: Product) => p.trackInventory && p.stock <= p.minStock);
  const totalValue = state.products.reduce((sum: number, p: Product) => sum + (p.stock * p.cost), 0);
  const outOfStockProducts = state.products.filter((p: Product) => p.trackInventory && p.stock === 0);

  const handleEditProduct = (product: Product) => {
    if (!canEditInventory) return;
    setEditingProduct(product);
    setShowProductModal(true);
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!canEditInventory) return;
    const result = await swalConfig.deleteConfirm('product');
    if (result.isConfirmed) {
      try {
        swalConfig.loading('Deleting product...');
        const { productsService } = await import('../../lib/services');
        await productsService.delete(productId);
        // Re-fetch products or update state
        window.location.reload(); // Simple approach for now
        swalConfig.success('Product deleted successfully!');
      } catch (error) {
        console.error('Error deleting product:', error);
        swalConfig.error('Failed to delete product. Please try again.');
      }
    }
  };

  const handleAddProduct = () => {
    if (!canEditInventory) return;
    setEditingProduct(null);
    setShowProductModal(true);
  };

  const handleManageCategories = () => {
    if (!canEditInventory) return;
    setShowCategoryModal(true);
  };

  const handleRecordWaste = (product: Product, batch?: ProductBatch) => {
    if (!canEditInventory) return;
    setWasteProduct(product);
    setWasteBatch(batch);
  };

  const handleDraftDiscount = (product: Product) => {
    if (!canEditInventory) return;
    const risk = riskByProductId.get(product.id) || calculateExpiryRisk(product);
    const discountValue = risk.status === 'expires_today' ? '25' : risk.status === 'near_expiry' ? '15' : '10';
    setDiscountInitialData({
      name: `Waste Saver - ${product.name}`,
      description: `Expiry-risk discount for ${product.name}${risk.earliestBatch ? ` batch ${risk.earliestBatch.batchNumber}` : ''}.`,
      type: 'percentage',
      value: discountValue,
      validFrom: new Date().toISOString().split('T')[0],
      validTo: (risk.earliestBatch?.expiryDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)).toISOString().split('T')[0],
      conditions: [{ type: 'specific_products', value: [product.id], operator: 'in_array', minQuantity: 1 }],
      active: true,
    });
    setShowDiscountModal(true);
  };

  const handleDraftDeal = (product: Product) => {
    if (!canEditInventory) return;
    const risk = riskByProductId.get(product.id) || calculateExpiryRisk(product);
    const dealPrice = Math.max(0.01, product.price * 0.85).toFixed(2);
    setDealInitialData({
      name: `Use First Bundle - ${product.name}`,
      description: `Draft bundle to move near-expiry stock for ${product.name}.`,
      price: dealPrice,
      validFrom: new Date().toISOString().split('T')[0],
      validTo: (risk.earliestBatch?.expiryDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)).toISOString().split('T')[0],
      items: [{ productId: product.id, quantity: 1 }],
      active: true,
    });
    setShowDealModal(true);
  };

  const moveWasteAction = (direction: 'previous' | 'next') => {
    if (wasteActionItems.length <= 1) return;
    setWasteActionIndex(current => {
      if (direction === 'previous') {
        return current === 0 ? wasteActionItems.length - 1 : current - 1;
      }
      return current === wasteActionItems.length - 1 ? 0 : current + 1;
    });
  };

  const getExpiryBadgeClass = (status: ExpiryStatus) => {
    switch (status) {
      case 'expired':
      case 'expires_today':
        return 'badge-danger';
      case 'near_expiry':
        return 'badge-warning';
      case 'watchlist':
        return 'badge-info';
      case 'healthy':
        return 'badge-success';
      default:
        return 'badge-secondary';
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 bg-gray-50 min-h-full">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center space-y-4 lg:space-y-0">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">Inventory Management</h1>
          <p className="text-gray-600 mt-1">
            {canEditInventory ? 'Manage your products and stock levels' : 'View products and stock levels'}
          </p>
        </div>
        
        {canEditInventory && (
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <button
              onClick={handleManageCategories}
              className="btn btn-secondary btn-lg"
            >
              <Tags className="h-5 w-5" />
              <span>Add/Edit Category</span>
            </button>
            <button
              onClick={handleAddProduct}
              className="btn btn-primary btn-lg"
            >
              <Plus className="h-5 w-5" />
              <span>Add Product</span>
            </button>
          </div>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
        <div className="stat-card bg-gradient-to-br from-blue-500 to-blue-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-blue-100 text-sm font-medium">Total Products</p>
              <p className="text-2xl lg:text-3xl font-bold">{state.products.length}</p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <Package className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-orange-500 to-orange-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-orange-100 text-sm font-medium">Low Stock Items</p>
              <p className="text-2xl lg:text-3xl font-bold">{lowStockProducts.length}</p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <AlertTriangle className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-green-500 to-green-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-green-100 text-sm font-medium">Inventory Value</p>
              <p className="text-xl lg:text-2xl font-bold">{state.settings.currency} {totalValue.toFixed(2)}</p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <TrendingUp className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-red-500 to-red-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-red-100 text-sm font-medium">Out of Stock</p>
              <p className="text-2xl lg:text-3xl font-bold">{outOfStockProducts.length}</p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <TrendingDown className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 lg:gap-6">
        <div className="stat-card bg-gradient-to-br from-red-500 to-red-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-red-100 text-sm font-medium">Expired Batches</p>
              <p className="text-2xl lg:text-3xl font-bold">{expirySummary.expiredBatches.length}</p>
            </div>
            <AlertTriangle className="h-7 w-7 lg:h-8 lg:w-8" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-amber-500 to-orange-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-orange-100 text-sm font-medium">Near Expiry</p>
              <p className="text-2xl lg:text-3xl font-bold">{expirySummary.nearExpiryBatches.length + expirySummary.expiresTodayBatches.length}</p>
            </div>
            <CalendarDays className="h-7 w-7 lg:h-8 lg:w-8" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-cyan-500 to-cyan-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-cyan-100 text-sm font-medium">Watchlist</p>
              <p className="text-2xl lg:text-3xl font-bold">{expirySummary.watchlistBatches.length}</p>
            </div>
            <ClipboardList className="h-7 w-7 lg:h-8 lg:w-8" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-violet-500 to-purple-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-purple-100 text-sm font-medium">At-Risk Quantity</p>
              <p className="text-2xl lg:text-3xl font-bold">{expirySummary.atRiskQuantity}</p>
            </div>
            <Package className="h-7 w-7 lg:h-8 lg:w-8" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-slate-600 to-slate-700">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-slate-100 text-sm font-medium">At-Risk Cost</p>
              <p className="text-xl lg:text-2xl font-bold">{state.settings.currency} {expirySummary.atRiskValue.toFixed(2)}</p>
            </div>
            <TrendingDown className="h-7 w-7 lg:h-8 lg:w-8" />
          </div>
        </div>
      </div>

      {/* Filters and Controls */}
      <div className="card p-4 lg:p-6">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center space-y-4 lg:space-y-0 gap-4">
          <div className="flex flex-col xl:flex-row gap-4 flex-1 w-full">
            <div className="relative w-full xl:min-w-[420px] xl:flex-[1.35]">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5" />
              <input
                type="text"
                placeholder="Search products..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input pl-10 h-12"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="select h-12 xl:w-56 xl:flex-none"
            >
              {categories.map(category => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>

            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split('-');
                setSortBy(field as 'name' | 'stock' | 'price' | 'expiry');
                setSortOrder(order as 'asc' | 'desc');
              }}
              className="select h-12 xl:w-56 xl:flex-none"
            >
              <option value="name-asc">Name A-Z</option>
              <option value="name-desc">Name Z-A</option>
              <option value="stock-asc">Stock Low-High</option>
              <option value="stock-desc">Stock High-Low</option>
              <option value="price-asc">Price Low-High</option>
              <option value="price-desc">Price High-Low</option>
              <option value="expiry-asc">Expiry Soonest</option>
              <option value="expiry-desc">Expiry Latest</option>
            </select>

            <select
              value={expiryFilter}
              onChange={(e) => setExpiryFilter(e.target.value as ExpiryStatus | 'all')}
              className="select h-12 xl:w-64 xl:flex-none"
            >
              <option value="all">All Expiry Statuses</option>
              <option value="expired">Expired</option>
              <option value="expires_today">Expires Today</option>
              <option value="near_expiry">Near Expiry</option>
              <option value="watchlist">Watchlist</option>
              <option value="healthy">Healthy</option>
              <option value="not_tracked">Not Tracked</option>
            </select>
          </div>
        </div>
      </div>

      {activeWasteAction && (
        <div className="card p-4 lg:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Waste Actions</h2>
              <p className="text-sm text-gray-600">Review one expiry-risk item at a time before creating discounts, deals, or waste records.</p>
            </div>
            {wasteActionItems.length > 1 && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => moveWasteAction('previous')}
                  aria-label="Previous waste action"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-sm font-medium text-gray-600">
                  {wasteActionIndex + 1} / {wasteActionItems.length}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => moveWasteAction('next')}
                  aria-label="Next waste action"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
          <div className="border border-gray-200 rounded-xl p-4 bg-white">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`badge ${activeWasteAction.urgency === 'critical' || activeWasteAction.urgency === 'high' ? 'badge-warning' : 'badge-info'}`}>
                    {activeWasteAction.urgency}
                  </span>
                  <span className={`badge ${getExpiryBadgeClass(activeWasteAction.status)}`}>
                    {getStatusLabel(activeWasteAction.status)}
                  </span>
                </div>
                <h3 className="font-semibold text-gray-900 mt-3">
                  {activeWasteAction.product.name} actions
                </h3>
                <p className="text-sm text-gray-600 mt-2">{activeWasteAction.suggestedAction}</p>
                {activeWasteAction.earliestBatch && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 text-sm">
                    <div>
                      <p className="text-gray-500">Batch</p>
                      <p className="font-medium text-gray-900">{activeWasteAction.earliestBatch.batchNumber}</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Expiry</p>
                      <p className="font-medium text-gray-900">
                        {format(activeWasteAction.earliestBatch.expiryDate, 'MMM dd, yyyy')} · {activeWasteAction.daysUntilExpiry}d
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">At-risk qty</p>
                      <p className="font-medium text-gray-900">{activeWasteAction.atRiskQuantity}</p>
                    </div>
                  </div>
                )}
              </div>
              {canEditInventory && (
                <div className="flex flex-wrap gap-2 lg:justify-end">
                  <button className="btn btn-secondary btn-sm" onClick={() => handleDraftDiscount(activeWasteAction.product)}>
                    <Percent className="h-4 w-4" />
                    <span>Draft Discount</span>
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => handleDraftDeal(activeWasteAction.product)}>
                    <Gift className="h-4 w-4" />
                    <span>Draft Deal</span>
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => handleRecordWaste(activeWasteAction.product, activeWasteAction.earliestBatch)}>
                    <Trash2 className="h-4 w-4" />
                    <span>Record Waste</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Products Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table">
            <thead className="table-header">
              <tr>
                <th className="table-header-cell">Product</th>
                <th className="table-header-cell">SKU</th>
                <th className="table-header-cell">Category</th>
                <th className="table-header-cell">Price</th>
                <th className="table-header-cell">Cost</th>
                <th className="table-header-cell">Stock</th>
                <th className="table-header-cell">Status</th>
                <th className="table-header-cell">Expiry</th>
                {canEditInventory && <th className="table-header-cell text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredProducts.map((product) => {
                const isLowStock = product.trackInventory && product.stock <= product.minStock;
                const isOutOfStock = product.trackInventory && product.stock === 0;
                const risk = riskByProductId.get(product.id) || calculateExpiryRisk(product);
                const isExpanded = expandedProductId === product.id;
                
                return (
                  <Fragment key={product.id}>
                  <tr className="table-row">
                    <td className="table-cell">
                      <div className="flex items-center">
                        <button
                          type="button"
                          onClick={() => setExpandedProductId(isExpanded ? null : product.id)}
                          className="mr-2 p-1 rounded-lg hover:bg-gray-100"
                          title="View batch details"
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                        <div className="h-10 w-10 bg-gray-100 rounded-xl flex items-center justify-center flex-shrink-0">
                          <Package className="h-5 w-5 text-gray-400" />
                        </div>
                        <div className="ml-4 min-w-0">
                          <div className="text-sm font-semibold text-gray-900 truncate">{product.name}</div>
                          <div className="text-xs text-gray-500 truncate">{product.description}</div>
                        </div>
                      </div>
                    </td>
                    <td className="table-cell font-mono text-sm">{product.sku}</td>
                    <td className="table-cell">
                      <span className="badge badge-info">{product.category}</span>
                    </td>
                    <td className="table-cell font-semibold">
                      {state.settings.currency} {product.price.toFixed(2)}
                    </td>
                    <td className="table-cell text-gray-600">
                      {state.settings.currency} {product.cost.toFixed(2)}
                    </td>
                    <td className="table-cell">
                      <div className="flex items-center space-x-2">
                        <span className={`font-medium ${
                          isOutOfStock ? 'text-red-600' : isLowStock ? 'text-orange-600' : 'text-gray-900'
                        }`}>
                          {product.stock}
                        </span>
                        {isLowStock && (
                          <AlertTriangle className="h-4 w-4 text-orange-500" />
                        )}
                      </div>
                    </td>
                    <td className="table-cell">
                      <span className={`badge ${
                        isOutOfStock
                          ? 'badge-danger'
                          : isLowStock
                          ? 'badge-warning'
                          : 'badge-success'
                      }`}>
                        {isOutOfStock ? 'Out of Stock' : isLowStock ? 'Low Stock' : 'In Stock'}
                      </span>
                    </td>
                    <td className="table-cell">
                      <div className="space-y-1">
                        <span className={`badge ${getExpiryBadgeClass(risk.status)}`}>
                          {getStatusLabel(risk.status)}
                        </span>
                        {risk.earliestBatch && (
                          <p className="text-xs text-gray-500">
                            {format(risk.earliestBatch.expiryDate, 'MMM dd, yyyy')} · {risk.daysUntilExpiry}d
                          </p>
                        )}
                      </div>
                    </td>
                    {canEditInventory && (
                      <td className="table-cell text-right">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            onClick={() => handleRecordWaste(product)}
                            className="text-amber-600 hover:text-amber-900 p-2 rounded-lg hover:bg-amber-50 transition-colors"
                            title="Record Waste"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDraftDiscount(product)}
                            className="text-pink-600 hover:text-pink-900 p-2 rounded-lg hover:bg-pink-50 transition-colors"
                            title="Draft Discount"
                          >
                            <Percent className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleEditProduct(product)}
                            className="text-blue-600 hover:text-blue-900 p-2 rounded-lg hover:bg-blue-50 transition-colors"
                          >
                            <Edit className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(product.id)}
                            className="text-red-600 hover:text-red-900 p-2 rounded-lg hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                  {isExpanded && (
                    <tr>
                      <td colSpan={canEditInventory ? 9 : 8} className="bg-gray-50 px-6 py-4">
                        {product.batches && product.batches.length > 0 ? (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {product.batches.map(batch => {
                              const batchStatus = calculateExpiryRisk({ ...product, batches: [batch] }).status;
                              return (
                                <div key={batch.id} className="rounded-xl border border-gray-200 bg-white p-4 flex items-center justify-between gap-4">
                                  <div>
                                    <p className="font-semibold text-gray-900">{batch.batchNumber}</p>
                                    <p className="text-sm text-gray-600">Expires {format(batch.expiryDate, 'MMM dd, yyyy')} · Qty {batch.quantity}</p>
                                    <p className="text-xs text-gray-500">Cost value: {state.settings.currency} {(batch.quantity * (batch.costPrice || product.cost || 0)).toFixed(2)}</p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className={`badge ${getExpiryBadgeClass(batchStatus)}`}>{getStatusLabel(batchStatus)}</span>
                                    {canEditInventory && (
                                      <button className="btn btn-secondary btn-sm" onClick={() => handleRecordWaste(product, batch)}>
                                        Record Waste
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-sm text-gray-500">No batch details available for this product.</p>
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {canEditInventory && (
        <ProductModal
          isOpen={showProductModal}
          onClose={() => setShowProductModal(false)}
          product={editingProduct}
        />
      )}
      {canEditInventory && (
        <CategoryModal
          isOpen={showCategoryModal}
          onClose={() => setShowCategoryModal(false)}
        />
      )}
      <RecordWasteModal
        isOpen={Boolean(wasteProduct)}
        onClose={() => {
          setWasteProduct(null);
          setWasteBatch(undefined);
        }}
        product={wasteProduct}
        batch={wasteBatch}
      />
      {canEditInventory && (
        <>
          <DiscountModal
            isOpen={showDiscountModal}
            onClose={() => {
              setShowDiscountModal(false);
              setDiscountInitialData(null);
            }}
            discount={null}
            initialData={discountInitialData}
          />
          <DealModal
            isOpen={showDealModal}
            onClose={() => {
              setShowDealModal(false);
              setDealInitialData(null);
            }}
            deal={null}
            initialData={dealInitialData}
          />
        </>
      )}
    </div>
  );
}
