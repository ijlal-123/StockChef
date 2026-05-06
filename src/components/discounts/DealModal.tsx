import { useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import { Deal, DealInitialData, DealItem } from '../../types';
import { useApp } from '../../context/SupabaseAppContext';
import { dealsService } from '../../lib/services';
import { swalConfig } from '../../lib/sweetAlert';

interface DealModalProps {
  isOpen: boolean;
  onClose: () => void;
  deal: Deal | null;
  initialData?: DealInitialData | null;
}

export function DealModal({ isOpen, onClose, deal, initialData }: DealModalProps) {
  const { state, dispatch } = useApp();
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    validFrom: '',
    validTo: '',
    active: true,
  });
  const [items, setItems] = useState<DealItem[]>([]);

  const eligibleProducts = useMemo(
    () => state.products.filter(product => product.active && !product.isWeightBased),
    [state.products]
  );

  useEffect(() => {
    if (deal) {
      setFormData({
        name: deal.name,
        description: deal.description,
        price: deal.price.toString(),
        validFrom: deal.validFrom.toISOString().split('T')[0],
        validTo: deal.validTo.toISOString().split('T')[0],
        active: deal.active,
      });
      setItems(deal.items.length > 0 ? deal.items : []);
    } else if (initialData) {
      setFormData({
        name: initialData.name || '',
        description: initialData.description || '',
        price: initialData.price || '',
        validFrom: initialData.validFrom || new Date().toISOString().split('T')[0],
        validTo: initialData.validTo || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        active: initialData.active ?? true,
      });
      setItems(initialData.items || []);
    } else {
      setFormData({
        name: '',
        description: '',
        price: '',
        validFrom: new Date().toISOString().split('T')[0],
        validTo: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        active: true,
      });
      setItems([]);
    }
  }, [deal, initialData, isOpen]);

  if (!isOpen) return null;

  const addItem = () => {
    const firstAvailable = eligibleProducts.find(product => !items.some(item => item.productId === product.id));
    if (!firstAvailable) {
      swalConfig.warning('No more standard inventory products are available to add');
      return;
    }
    setItems(prev => [...prev, { productId: firstAvailable.id, quantity: 1 }]);
  };

  const updateItem = (index: number, updates: Partial<DealItem>) => {
    setItems(prev => prev.map((item, itemIndex) => (
      itemIndex === index ? { ...item, ...updates } : item
    )));
  };

  const removeItem = (index: number) => {
    setItems(prev => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const handleSubmit = async () => {
    const trimmedName = formData.name.trim();
    const price = parseFloat(formData.price);
    const validFrom = new Date(formData.validFrom);
    const validTo = new Date(formData.validTo);

    if (!trimmedName) {
      swalConfig.warning('Please enter a deal name');
      return;
    }
    if (!price || price <= 0) {
      swalConfig.warning('Please enter a valid deal price');
      return;
    }
    if (!formData.validFrom || !formData.validTo || validTo <= validFrom) {
      swalConfig.warning('Please select a valid date range');
      return;
    }
    if (items.length === 0) {
      swalConfig.warning('Please add at least one product to the deal');
      return;
    }
    if (items.some(item => !item.productId || item.quantity < 1)) {
      swalConfig.warning('Every deal product needs a quantity of at least 1');
      return;
    }
    if (new Set(items.map(item => item.productId)).size !== items.length) {
      swalConfig.warning('Each product can only be added to a deal once');
      return;
    }

    const dealData: Omit<Deal, 'id' | 'createdAt' | 'updatedAt'> = {
      name: trimmedName,
      description: formData.description.trim(),
      price,
      items,
      validFrom,
      validTo,
      active: formData.active,
    };

    try {
      swalConfig.loading(`${deal ? 'Updating' : 'Creating'} deal...`);
      if (deal) {
        const updatedDeal = await dealsService.update(deal.id, dealData);
        dispatch({ type: 'UPDATE_DEAL', payload: updatedDeal });
        swalConfig.success('Deal updated successfully!');
      } else {
        const newDeal = await dealsService.create(dealData);
        dispatch({ type: 'ADD_DEAL', payload: newDeal });
        swalConfig.success('Deal created successfully!');
      }
      onClose();
    } catch (error) {
      console.error('Error saving deal:', error);
      swalConfig.error('Failed to save deal. Please try again.');
    }
  };

  const selectedIds = new Set(items.map(item => item.productId));

  return (
    <div className="modal-overlay">
      <div className="modal max-w-4xl">
        <div className="modal-header">
          <h2 className="text-xl font-bold text-gray-900">
            {deal ? 'Edit Deal' : 'Create Deal'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-2 rounded-xl hover:bg-gray-100 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="modal-body space-y-6">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Deal Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Deal Name *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(event) => setFormData(prev => ({ ...prev, name: event.target.value }))}
                  className="input"
                  placeholder="Family combo"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Deal Price ({state.settings.currency}) *</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.price}
                  onChange={(event) => setFormData(prev => ({ ...prev, price: event.target.value }))}
                  className="input"
                  placeholder="999"
                />
              </div>
            </div>
            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">Description</label>
              <textarea
                value={formData.description}
                onChange={(event) => setFormData(prev => ({ ...prev, description: event.target.value }))}
                className="textarea"
                rows={3}
                placeholder="Short description shown to staff"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Products</h3>
                <p className="text-sm text-gray-600">Standard inventory products only. Stock is deducted when the deal is sold.</p>
              </div>
              <button type="button" onClick={addItem} className="btn btn-primary btn-sm">
                <Plus className="h-4 w-4" />
                Add Product
              </button>
            </div>

            <div className="space-y-3">
              {items.map((item, index) => (
                <div key={`${item.productId}-${index}`} className="grid grid-cols-1 md:grid-cols-[1fr_140px_auto] gap-3 items-end card p-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Product</label>
                    <select
                      value={item.productId}
                      onChange={(event) => updateItem(index, { productId: event.target.value })}
                      className="select"
                    >
                      {eligibleProducts.map(product => (
                        <option
                          key={product.id}
                          value={product.id}
                          disabled={selectedIds.has(product.id) && product.id !== item.productId}
                        >
                          {product.name} (Stock: {product.trackInventory === false ? 'Unlimited' : product.stock})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={item.quantity}
                      onChange={(event) => updateItem(index, { quantity: Math.max(1, parseInt(event.target.value, 10) || 1) })}
                      className="input"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(index)}
                    className="btn btn-danger btn-md"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {items.length === 0 && (
                <div className="border border-dashed border-gray-300 rounded-xl p-6 text-center text-gray-500">
                  Add products to build this deal.
                </div>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Validity Period</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Valid From *</label>
                <input
                  type="date"
                  value={formData.validFrom}
                  onChange={(event) => setFormData(prev => ({ ...prev, validFrom: event.target.value }))}
                  className="input"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Valid To *</label>
                <input
                  type="date"
                  value={formData.validTo}
                  onChange={(event) => setFormData(prev => ({ ...prev, validTo: event.target.value }))}
                  className="input"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-200 pt-6">
            <label className="flex items-center space-x-3">
              <input
                type="checkbox"
                checked={formData.active}
                onChange={(event) => setFormData(prev => ({ ...prev, active: event.target.checked }))}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 h-5 w-5"
              />
              <div>
                <span className="text-sm font-medium text-gray-700">Active</span>
                <p className="text-xs text-gray-500">Active deals appear in POS during their valid date range.</p>
              </div>
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" onClick={onClose} className="btn btn-secondary btn-md">
            Cancel
          </button>
          <button type="button" onClick={handleSubmit} className="btn btn-primary btn-md">
            {deal ? 'Update Deal' : 'Create Deal'}
          </button>
        </div>
      </div>
    </div>
  );
}
