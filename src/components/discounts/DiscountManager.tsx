import { useMemo, useState } from 'react';
import { Plus, Search, Edit, Trash2, Percent, Gift, Package, Wand2, X } from 'lucide-react';
import { Deal, DealInitialData, Discount, ExpiryStatus } from '../../types';
import { useApp } from '../../context/SupabaseAppContext';
import { DiscountModal } from './DiscountModal';
import { DealModal } from './DealModal';
import { format } from 'date-fns';
import { swalConfig } from '../../lib/sweetAlert';
import { buildWasteComboDealInitialData, summarizeExpiryRisks } from '../../lib/expiryWaste';

export function DiscountManager() {
  const { state, dispatch } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'discounts' | 'deals'>('discounts');
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);
  const [showDealModal, setShowDealModal] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [dealInitialData, setDealInitialData] = useState<DealInitialData | null>(null);
  const [showWasteDealBuilder, setShowWasteDealBuilder] = useState(false);
  const [wasteDealCondition, setWasteDealCondition] = useState<'expires_today' | 'near_expiry' | 'all_at_risk'>('all_at_risk');
  const [wasteDealCategory, setWasteDealCategory] = useState('All');

  const expirySummary = useMemo(() => summarizeExpiryRisks(state.products), [state.products]);
  const categories = useMemo(() => ['All', ...state.categories.map(category => category.name)], [state.categories]);

  const filteredDiscounts = state.discounts.filter(discount =>
    discount.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    discount.description.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const filteredDeals = state.deals.filter(deal =>
    deal.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    deal.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleEditDiscount = (discount: Discount) => {
    setEditingDiscount(discount);
    setShowDiscountModal(true);
  };

  const handleDeleteDiscount = async (discountId: string) => {
    const result = await swalConfig.deleteConfirm('discount');
    if (result.isConfirmed) {
      try {
        swalConfig.loading('Deleting discount...');
        const { discountsService } = await import('../../lib/services');
        await discountsService.delete(discountId);
        dispatch({ type: 'DELETE_DISCOUNT', payload: discountId });
        swalConfig.success('Discount deleted successfully!');
      } catch (error) {
        console.error('Error deleting discount:', error);
        swalConfig.error('Failed to delete discount. Please try again.');
      }
    }
  };

  const handleAddDiscount = () => {
    setEditingDiscount(null);
    setShowDiscountModal(true);
  };

  const handleEditDeal = (deal: Deal) => {
    setEditingDeal(deal);
    setDealInitialData(null);
    setShowDealModal(true);
  };

  const handleAddDeal = () => {
    setEditingDeal(null);
    setDealInitialData(null);
    setShowDealModal(true);
  };

  const getWasteDealRisks = () => {
    const conditionStatuses: Record<typeof wasteDealCondition, ExpiryStatus[]> = {
      expires_today: ['expires_today'],
      near_expiry: ['near_expiry'],
      all_at_risk: ['expires_today', 'near_expiry', 'watchlist'],
    };

    return expirySummary.riskyProducts
      .filter(risk => conditionStatuses[wasteDealCondition].includes(risk.status))
      .filter(risk => wasteDealCategory === 'All' || risk.product.category === wasteDealCategory)
      .sort((a, b) => (a.daysUntilExpiry ?? 99999) - (b.daysUntilExpiry ?? 99999));
  };

  const handleGenerateWasteDeal = () => {
    const [selectedRisk] = getWasteDealRisks();
    if (!selectedRisk) {
      swalConfig.warning('No matching expiry-risk products are available for a waste deal');
      return;
    }

    setEditingDeal(null);
    setDealInitialData(buildWasteComboDealInitialData(state.products, expirySummary.risks, selectedRisk));
    setShowWasteDealBuilder(false);
    setShowDealModal(true);
  };

  const handleDeleteDeal = async (dealId: string) => {
    const result = await swalConfig.deleteConfirm('deal');
    if (result.isConfirmed) {
      try {
        swalConfig.loading('Deleting deal...');
        const { dealsService } = await import('../../lib/services');
        await dealsService.delete(dealId);
        dispatch({ type: 'DELETE_DEAL', payload: dealId });
        swalConfig.success('Deal deleted successfully!');
      } catch (error) {
        console.error('Error deleting deal:', error);
        swalConfig.error('Failed to delete deal. Please try again.');
      }
    }
  };

  const toggleDiscountStatus = async (discount: Discount) => {
    try {
      swalConfig.loading(`${discount.active ? 'Deactivating' : 'Activating'} discount...`);
      const updatedDiscount = { ...discount, active: !discount.active };
      const { discountsService } = await import('../../lib/services');
      await discountsService.update(discount.id, updatedDiscount);
      dispatch({
        type: 'UPDATE_DISCOUNT',
        payload: updatedDiscount
      });
      swalConfig.success(`Discount ${discount.active ? 'deactivated' : 'activated'} successfully!`);
    } catch (error) {
      console.error('Error updating discount:', error);
      swalConfig.error('Failed to update discount. Please try again.');
    }
  };

  const toggleDealStatus = async (deal: Deal) => {
    try {
      swalConfig.loading(`${deal.active ? 'Deactivating' : 'Activating'} deal...`);
      const updatedDeal = { ...deal, active: !deal.active };
      const { dealsService } = await import('../../lib/services');
      const savedDeal = await dealsService.update(deal.id, updatedDeal);
      dispatch({ type: 'UPDATE_DEAL', payload: savedDeal });
      swalConfig.success(`Deal ${deal.active ? 'deactivated' : 'activated'} successfully!`);
    } catch (error) {
      console.error('Error updating deal:', error);
      swalConfig.error('Failed to update deal. Please try again.');
    }
  };

  const getDiscountTypeIcon = (type: string) => {
    switch (type) {
      case 'percentage':
      case 'fixed':
        return <Percent className="h-4 w-4" />;
      case 'free_gift':
        return <Gift className="h-4 w-4" />;
      default:
        return <Percent className="h-4 w-4" />;
    }
  };

  const getDiscountTypeColor = (type: string) => {
    switch (type) {
      case 'percentage':
        return 'bg-blue-100 text-blue-800';
      case 'fixed':
        return 'bg-green-100 text-green-800';
      case 'free_gift':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 bg-gray-50 min-h-full">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center space-y-4 lg:space-y-0">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">Discounts & Deals</h1>
          <p className="text-gray-600 mt-1">Manage automatic discounts, promotions, and fixed-price inventory deals</p>
        </div>
        
        <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          {activeTab === 'deals' && (
            <button
              onClick={() => setShowWasteDealBuilder(true)}
              className="btn btn-secondary btn-lg"
            >
              <Wand2 className="h-5 w-5" />
              <span>Waste Deal</span>
            </button>
          )}
          <button
            onClick={activeTab === 'discounts' ? handleAddDiscount : handleAddDeal}
            className="btn btn-primary btn-lg"
          >
            <Plus className="h-5 w-5" />
            <span>{activeTab === 'discounts' ? 'Add Discount' : 'Create Deal'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center space-x-2 bg-white border border-gray-100 rounded-xl p-1 w-fit">
        <button
          onClick={() => setActiveTab('discounts')}
          className={`btn btn-md ${activeTab === 'discounts' ? 'btn-primary' : 'btn-secondary'}`}
        >
          <Percent className="h-4 w-4" />
          <span>Discounts</span>
        </button>
        <button
          onClick={() => setActiveTab('deals')}
          className={`btn btn-md ${activeTab === 'deals' ? 'btn-primary' : 'btn-secondary'}`}
        >
          <Package className="h-4 w-4" />
          <span>Deals</span>
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
        <div className="stat-card bg-gradient-to-br from-blue-500 to-blue-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-blue-100 text-sm font-medium">Total Discounts</p>
              <p className="text-2xl lg:text-3xl font-bold">{state.discounts.length}</p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <Percent className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-green-500 to-green-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-green-100 text-sm font-medium">Active Discounts</p>
              <p className="text-2xl lg:text-3xl font-bold">
                {state.discounts.filter(d => d.active).length}
              </p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <Gift className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-purple-500 to-purple-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-purple-100 text-sm font-medium">Total Deals</p>
              <p className="text-2xl lg:text-3xl font-bold">
                {state.deals.length}
              </p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <Package className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-orange-500 to-orange-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-orange-100 text-sm font-medium">Active Deals</p>
              <p className="text-2xl lg:text-3xl font-bold">
                {state.deals.filter(d => d.active).length}
              </p>
            </div>
            <div className="bg-white/20 p-3 rounded-2xl">
              <Package className="h-6 w-6 lg:h-8 lg:w-8" />
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="card p-4 lg:p-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0 gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5" />
              <input
                type="text"
                placeholder={`Search ${activeTab}...`}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input pl-10"
            />
          </div>
        </div>
      </div>

      {/* Discounts and Deals Tables */}
      {activeTab === 'discounts' ? (
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table">
            <thead className="table-header">
              <tr>
                <th className="table-header-cell">Discount</th>
                <th className="table-header-cell">Type</th>
                <th className="table-header-cell">Value</th>
                <th className="table-header-cell">Conditions</th>
                <th className="table-header-cell">Valid Period</th>
                <th className="table-header-cell">Status</th>
                <th className="table-header-cell text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredDiscounts.map((discount) => (
                <tr key={discount.id} className="table-row">
                  <td className="table-cell">
                    <div>
                      <div className="text-sm font-semibold text-gray-900">{discount.name}</div>
                      <div className="text-xs text-gray-500">{discount.description}</div>
                    </div>
                  </td>
                  <td className="table-cell">
                    <span className={`badge ${getDiscountTypeColor(discount.type)} flex items-center space-x-1`}>
                      {getDiscountTypeIcon(discount.type)}
                      <span className="capitalize">{discount.type.replace('_', ' ')}</span>
                    </span>
                  </td>
                  <td className="table-cell font-semibold">
                    {discount.type === 'percentage' && `${discount.value}%`}
                    {discount.type === 'fixed' && `${state.settings.currency} ${discount.value}`}
                    {discount.type === 'free_gift' && 'Free Gift'}
                  </td>
                  <td className="table-cell">
                    <div className="text-xs text-gray-600">
                      {discount.conditions.length} condition(s)
                    </div>
                  </td>
                  <td className="table-cell">
                    <div className="text-xs">
                      <div>{format(new Date(discount.validFrom), 'MMM dd, yyyy')}</div>
                      <div className="text-gray-500">to {format(new Date(discount.validTo), 'MMM dd, yyyy')}</div>
                    </div>
                  </td>
                  <td className="table-cell">
                    <button
                      onClick={() => toggleDiscountStatus(discount)}
                      className={`badge ${
                        discount.active ? 'badge-success' : 'badge-danger'
                      } cursor-pointer hover:opacity-80`}
                    >
                      {discount.active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="table-cell text-right">
                    <div className="flex items-center justify-end space-x-2">
                      <button
                        onClick={() => handleEditDiscount(discount)}
                        className="text-blue-600 hover:text-blue-900 p-2 rounded-lg hover:bg-blue-50 transition-colors"
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteDiscount(discount.id)}
                        className="text-red-600 hover:text-red-900 p-2 rounded-lg hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      ) : (
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table">
            <thead className="table-header">
              <tr>
                <th className="table-header-cell">Deal</th>
                <th className="table-header-cell">Price</th>
                <th className="table-header-cell">Products</th>
                <th className="table-header-cell">Valid Period</th>
                <th className="table-header-cell">Status</th>
                <th className="table-header-cell text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredDeals.map((deal) => {
                const components = deal.items.map(item => {
                  const product = state.products.find(p => p.id === item.productId);
                  return product ? `${item.quantity} x ${product.name}` : `${item.quantity} x Unknown product`;
                });

                return (
                  <tr key={deal.id} className="table-row">
                    <td className="table-cell">
                      <div>
                        <div className="text-sm font-semibold text-gray-900">{deal.name}</div>
                        <div className="text-xs text-gray-500">{deal.description}</div>
                      </div>
                    </td>
                    <td className="table-cell font-semibold">
                      {state.settings.currency} {deal.price.toFixed(2)}
                    </td>
                    <td className="table-cell">
                      <div className="text-xs text-gray-600 max-w-xs truncate">
                        {components.join(', ')}
                      </div>
                    </td>
                    <td className="table-cell">
                      <div className="text-xs">
                        <div>{format(new Date(deal.validFrom), 'MMM dd, yyyy')}</div>
                        <div className="text-gray-500">to {format(new Date(deal.validTo), 'MMM dd, yyyy')}</div>
                      </div>
                    </td>
                    <td className="table-cell">
                      <button
                        onClick={() => toggleDealStatus(deal)}
                        className={`badge ${
                          deal.active ? 'badge-success' : 'badge-danger'
                        } cursor-pointer hover:opacity-80`}
                      >
                        {deal.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="table-cell text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => handleEditDeal(deal)}
                          className="text-blue-600 hover:text-blue-900 p-2 rounded-lg hover:bg-blue-50 transition-colors"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteDeal(deal.id)}
                          className="text-red-600 hover:text-red-900 p-2 rounded-lg hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      <DiscountModal
        isOpen={showDiscountModal}
        onClose={() => setShowDiscountModal(false)}
        discount={editingDiscount}
      />
      {showWasteDealBuilder && (
        <div className="modal-overlay">
          <div className="modal max-w-2xl">
            <div className="modal-header">
              <h2 className="text-xl font-bold text-gray-900">Generate Waste Deal</h2>
              <button
                onClick={() => setShowWasteDealBuilder(false)}
                className="text-gray-400 hover:text-gray-600 p-2 rounded-xl hover:bg-gray-100 transition-colors"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            <div className="modal-body space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Expiry Condition</label>
                <select
                  value={wasteDealCondition}
                  onChange={(event) => setWasteDealCondition(event.target.value as typeof wasteDealCondition)}
                  className="select"
                >
                  <option value="all_at_risk">All at-risk saleable items</option>
                  <option value="expires_today">Expiring today</option>
                  <option value="near_expiry">Near expiry</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Category Preference</label>
                <select
                  value={wasteDealCategory}
                  onChange={(event) => setWasteDealCategory(event.target.value)}
                  className="select"
                >
                  {categories.map(category => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-sm font-medium text-gray-900">{getWasteDealRisks().length} matching item(s)</p>
                <p className="text-sm text-gray-600 mt-1">
                  The generated draft will use the soonest matching item, add up to two companions from other categories, and open the deal form for review.
                </p>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" onClick={() => setShowWasteDealBuilder(false)} className="btn btn-secondary btn-md">
                Cancel
              </button>
              <button type="button" onClick={handleGenerateWasteDeal} className="btn btn-primary btn-md">
                <Wand2 className="h-4 w-4" />
                Generate Draft
              </button>
            </div>
          </div>
        </div>
      )}
      <DealModal
        isOpen={showDealModal}
        onClose={() => {
          setShowDealModal(false);
          setDealInitialData(null);
        }}
        deal={editingDeal}
        initialData={dealInitialData}
      />
    </div>
  );
}
