import { useMemo, useState } from 'react';
import { Edit, Plus, Save, X } from 'lucide-react';
import Swal from 'sweetalert2';
import { Category } from '../../types';
import { useApp } from '../../context/SupabaseAppContext';
import { categoriesService, normalizeCategoryName } from '../../lib/services';

interface CategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CategoryModal({ isOpen, onClose }: CategoryModalProps) {
  const { state, dispatch } = useApp();
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editingName, setEditingName] = useState('');
  const [saving, setSaving] = useState(false);

  const usageByCategory = useMemo(() => {
    return state.products.reduce<Record<string, number>>((usage, product) => {
      usage[product.category] = (usage[product.category] || 0) + 1;
      return usage;
    }, {});
  }, [state.products]);

  if (!isOpen) return null;

  const findDuplicate = (name: string, ignoredId?: string) => {
    const normalizedName = normalizeCategoryName(name);
    return state.categories.find(category =>
      category.id !== ignoredId && normalizeCategoryName(category.name) === normalizedName
    );
  };

  const getErrorMessage = (error: unknown, fallback: string) => {
    return error instanceof Error ? error.message : fallback;
  };

  const handleAddCategory = async () => {
    const trimmedName = newCategoryName.trim();
    if (!trimmedName) {
      await Swal.fire('Error!', 'Please enter a category name.', 'error');
      return;
    }

    const duplicate = findDuplicate(trimmedName);
    if (duplicate) {
      await Swal.fire('Error!', `Category "${duplicate.name}" already exists.`, 'error');
      return;
    }

    try {
      setSaving(true);
      const category = await categoriesService.create({
        name: trimmedName,
        description: '',
        active: true,
      });
      dispatch({ type: 'ADD_CATEGORY', payload: category });
      setNewCategoryName('');
      await Swal.fire('Success!', 'Category added successfully.', 'success');
    } catch (error) {
      console.error('Error adding category:', error);
      await Swal.fire('Error!', getErrorMessage(error, 'Failed to add category.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (category: Category) => {
    setEditingCategory(category);
    setEditingName(category.name);
  };

  const cancelEditing = () => {
    setEditingCategory(null);
    setEditingName('');
  };

  const handleSaveEdit = async () => {
    if (!editingCategory) return;

    const trimmedName = editingName.trim();
    if (!trimmedName) {
      await Swal.fire('Error!', 'Please enter a category name.', 'error');
      return;
    }

    if (trimmedName === editingCategory.name) {
      cancelEditing();
      return;
    }

    const duplicate = findDuplicate(trimmedName, editingCategory.id);
    if (duplicate) {
      const result = await Swal.fire({
        title: 'Merge categories?',
        text: `Products in "${editingCategory.name}" will move to "${duplicate.name}".`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Merge',
        cancelButtonText: 'Cancel',
      });

      if (!result.isConfirmed) return;
    }

    try {
      setSaving(true);
      const { categories, products } = await categoriesService.renameAndUpdateProducts(editingCategory, trimmedName);
      dispatch({ type: 'SET_PRODUCTS', payload: products });
      dispatch({ type: 'SET_CATEGORIES', payload: categories });
      cancelEditing();
      await Swal.fire('Success!', duplicate ? 'Categories merged successfully.' : 'Category updated successfully.', 'success');
    } catch (error) {
      console.error('Error updating category:', error);
      await Swal.fire('Error!', getErrorMessage(error, 'Failed to update category.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal max-w-2xl">
        <div className="modal-header">
          <h2 className="text-xl font-bold text-gray-900">Add/Edit Category</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-2 rounded-xl hover:bg-gray-100 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="modal-body space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              New Category
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                className="input flex-1"
                placeholder="Enter category name"
              />
              <button
                type="button"
                onClick={handleAddCategory}
                disabled={saving}
                className="btn btn-primary btn-md"
              >
                <Plus className="h-4 w-4" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Existing Categories</h3>
            {state.categories.length === 0 ? (
              <div className="border border-dashed border-gray-300 rounded-lg p-6 text-center text-sm text-gray-500">
                No categories have been created yet.
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {state.categories.map(category => {
                  const isEditing = editingCategory?.id === category.id;
                  const usageCount = usageByCategory[category.name] || 0;

                  return (
                    <div key={category.id} className="border border-gray-200 rounded-lg p-4 bg-white">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex-1 min-w-0">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editingName}
                              onChange={(event) => setEditingName(event.target.value)}
                              className="input"
                            />
                          ) : (
                            <>
                              <p className="font-semibold text-gray-900 truncate">{category.name}</p>
                              <p className="text-sm text-gray-500">
                                {usageCount} {usageCount === 1 ? 'product' : 'products'}
                              </p>
                            </>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={handleSaveEdit}
                              disabled={saving}
                              className="btn btn-primary btn-sm"
                            >
                              <Save className="h-4 w-4" />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditing}
                              disabled={saving}
                              className="btn btn-secondary btn-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditing(category)}
                            className="btn btn-secondary btn-sm"
                          >
                            <Edit className="h-4 w-4" />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary btn-md"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
