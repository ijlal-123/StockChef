import { useMemo, useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { Product, ProductBatch, WasteReason } from '../../types';
import { useApp } from '../../context/SupabaseAppContext';
import { estimateWasteLoss, getWasteReasonLabel, getTrackableBatches } from '../../lib/expiryWaste';
import { productsService, wasteRecordsService } from '../../lib/services';
import { swalConfig } from '../../lib/sweetAlert';

interface RecordWasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  batch?: ProductBatch;
}

const WASTE_REASONS: WasteReason[] = ['expired', 'spoiled', 'damaged', 'returned', 'overproduction', 'other'];

export function RecordWasteModal({ isOpen, onClose, product, batch }: RecordWasteModalProps) {
  const { state, dispatch } = useApp();
  const [batchId, setBatchId] = useState(batch?.id || '');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState<WasteReason>('expired');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const batches = useMemo(() => product ? getTrackableBatches(product) : [], [product]);
  const selectedBatch = batches.find(item => item.id === batchId);
  const maxQuantity = selectedBatch?.quantity ?? product?.stock ?? 0;
  const parsedQuantity = Math.max(0, Number(quantity) || 0);
  const estimatedLoss = product ? estimateWasteLoss(product, parsedQuantity, selectedBatch) : 0;

  if (!isOpen || !product) return null;

  const handleSubmit = async () => {
    if (parsedQuantity <= 0) {
      swalConfig.warning('Enter a valid waste quantity.');
      return;
    }
    if (parsedQuantity > maxQuantity) {
      swalConfig.warning(`Waste quantity cannot exceed available quantity (${maxQuantity}).`);
      return;
    }

    setIsSaving(true);
    try {
      const savedRecord = await wasteRecordsService.create({
        productId: product.id,
        productName: product.name,
        batchId: selectedBatch?.id,
        batchNumber: selectedBatch?.batchNumber,
        quantity: parsedQuantity,
        reason,
        estimatedLoss,
        note: note.trim() || undefined,
        recordedBy: state.currentUser?.id,
        recordedByName: state.currentUser?.name,
        recordedAt: new Date(),
      });

      const updatedProduct: Product = {
        ...product,
        stock: Math.max(0, product.stock - parsedQuantity),
        batches: product.batches?.map(item => (
          selectedBatch && item.id === selectedBatch.id
            ? { ...item, quantity: Math.max(0, item.quantity - parsedQuantity) }
            : item
        )),
      };
      await productsService.update(product.id, updatedProduct);
      dispatch({ type: 'ADD_WASTE_RECORD', payload: savedRecord });
      dispatch({ type: 'UPDATE_PRODUCT', payload: updatedProduct });
      swalConfig.success('Waste recorded successfully.');
      onClose();
    } catch (error) {
      console.error('Error recording waste:', error);
      swalConfig.error('Failed to record waste. Please check the Supabase waste_records migration has been applied.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Record Waste</h2>
            <p className="text-sm text-gray-600 mt-1">{product.name}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {batches.length > 0 && (
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Batch</label>
              <select value={batchId} onChange={(event) => setBatchId(event.target.value)} className="select">
                <option value="">Product-level waste</option>
                {batches.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.batchNumber} - {item.quantity} available
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Quantity</label>
              <input
                type="number"
                min="0.01"
                max={maxQuantity}
                step="0.01"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                className="input"
              />
              <p className="text-xs text-gray-500 mt-1">Available: {maxQuantity}</p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Reason</label>
              <select value={reason} onChange={(event) => setReason(event.target.value as WasteReason)} className="select">
                {WASTE_REASONS.map(item => (
                  <option key={item} value={item}>{getWasteReasonLabel(item)}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Note</label>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="input min-h-24"
              placeholder="Optional note"
            />
          </div>

          <div className="rounded-xl bg-red-50 border border-red-100 p-4">
            <p className="text-sm font-semibold text-red-800">Estimated Loss</p>
            <p className="text-xl font-bold text-red-700">{state.settings.currency} {estimatedLoss.toFixed(2)}</p>
          </div>
        </div>

        <div className="flex justify-end gap-3 p-6 border-t border-gray-200">
          <button onClick={onClose} className="btn btn-secondary btn-md" disabled={isSaving}>Cancel</button>
          <button onClick={handleSubmit} className="btn btn-primary btn-md" disabled={isSaving}>
            <Trash2 className="h-4 w-4" />
            <span>{isSaving ? 'Saving...' : 'Record Waste'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
