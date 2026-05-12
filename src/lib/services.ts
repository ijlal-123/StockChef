import { supabase } from './supabase'
import { Product, Customer, Sale, Discount, User, AppSettings, SalesTab, Deal, DealItem, WasteRecord, Category } from '../types'

const db = supabase as any
let activeBusinessId: string | null = null

export function setActiveBusinessId(businessId: string | null) {
  activeBusinessId = businessId
}

export function getActiveBusinessId() {
  return activeBusinessId
}

function requireBusinessId() {
  if (!activeBusinessId) {
    throw new Error('No business is selected for the current user.')
  }

  return activeBusinessId
}

function withBusinessId<T extends Record<string, any>>(values: T): T & { business_id: string } {
  return {
    ...values,
    business_id: requireBusinessId()
  }
}

function mapUser(user: any): User {
  return {
    id: user.id,
    businessId: user.business_id || undefined,
    username: user.username,
    name: user.name,
    email: user.email,
    role: user.role as any,
    permissions: user.permissions || [],
    active: user.active ?? true,
    lastLogin: user.last_login ? new Date(user.last_login) : undefined,
    avatar: user.avatar || undefined
  }
}

type CategoryRow = {
  id: string
  business_id?: string | null
  name: string
  description: string | null
  active: boolean | null
  created_at: string
  updated_at: string
}

export function normalizeCategoryName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

const mapCategory = (category: CategoryRow): Category => ({
  id: category.id,
  name: category.name,
  description: category.description || '',
  active: category.active ?? true,
  createdAt: new Date(category.created_at),
  updatedAt: new Date(category.updated_at)
})

// Categories Service
export const categoriesService = {
  async getAll(): Promise<Category[]> {
    const { data, error } = await db
      .from('categories')
      .select('*')
      .eq('business_id', requireBusinessId())
      .eq('active', true)
      .order('name')

    if (error) throw error

    return (data || []).map(mapCategory)
  },

  async create(category: Omit<Category, 'id' | 'createdAt' | 'updatedAt'>): Promise<Category> {
    const categories = await this.getAll()
    const normalizedName = normalizeCategoryName(category.name)
    const duplicate = categories.find(item => normalizeCategoryName(item.name) === normalizedName)

    if (duplicate) {
      throw new Error(`Category "${duplicate.name}" already exists.`)
    }

    const { data, error } = await db
      .from('categories')
      .insert(withBusinessId({
        name: category.name.trim(),
        description: category.description,
        active: category.active
      }))
      .select()
      .single()

    if (error) throw error

    return mapCategory(data)
  },

  async update(id: string, category: Partial<Category>): Promise<Category> {
    const { data, error } = await db
      .from('categories')
      .update({
        name: category.name?.trim(),
        description: category.description,
        active: category.active,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return mapCategory(data)
  },

  async renameAndUpdateProducts(category: Category, newName: string): Promise<{ categories: Category[]; products: Product[] }> {
    const trimmedName = newName.trim()
    if (!trimmedName) {
      throw new Error('Please enter a category name.')
    }

    const categories = await this.getAll()
    const normalizedName = normalizeCategoryName(trimmedName)
    const existingCategory = categories.find(item =>
      item.id !== category.id && normalizeCategoryName(item.name) === normalizedName
    )

    const targetName = existingCategory?.name || trimmedName

    const { error: productsError } = await db
      .from('products')
      .update({ category: targetName, updated_at: new Date().toISOString() })
      .eq('category', category.name)
      .eq('business_id', requireBusinessId())

    if (productsError) throw productsError

    if (existingCategory) {
      await this.update(category.id, { active: false })
    } else {
      await this.update(category.id, { name: trimmedName })
    }

    const [updatedCategories, updatedProducts] = await Promise.all([
      this.getAll(),
      productsService.getAll()
    ])

    return { categories: updatedCategories, products: updatedProducts }
  },

  async seedFromProducts(products: Product[], categories: Category[] = []): Promise<Category[]> {
    const currentCategories = categories.length > 0 ? categories : await this.getAll()
    const existingNames = new Set(currentCategories.map(category => category.name.trim()))
    const categoriesToCreate = Array.from(
      new Map(
        products
          .map(product => product.category.trim())
          .filter(Boolean)
          .map(name => [name, name])
      ).values()
    ).filter(name => !existingNames.has(name))

    if (categoriesToCreate.length > 0) {
      const { error } = await db
        .from('categories')
        .insert(categoriesToCreate.map(name => withBusinessId({ name, active: true })))

      if (error) throw error
    }

    return this.getAll()
  }
}

// Products Service
export const productsService = {
  async getAll(): Promise<Product[]> {
    const { data, error } = await db
      .from('products')
      .select(`
        *,
        product_batches (*)
      `)
      .eq('business_id', requireBusinessId())
      .eq('active', true)
      .order('name')

    if (error) throw error

    return data.map(product => ({
      id: product.id,
      name: product.name,
      sku: product.sku,
      barcode: product.barcode || undefined,
      price: product.price || 0,
      cost: product.cost || 0,
      stock: product.stock || 0,
      minStock: product.min_stock || 0,
      category: product.category,
      description: product.description || '',
      image: product.image || undefined,
      taxable: product.taxable ?? true,
      active: product.active ?? true,
      isWeightBased: product.is_weight_based ?? false,
      pricePerUnit: product.price_per_unit || undefined,
      unit: product.unit || undefined,
      trackInventory: product.track_inventory ?? true,
      batches: product.product_batches?.map((batch: any) => ({
        id: batch.id,
        batchNumber: batch.batch_number,
        manufacturingDate: new Date(batch.manufacturing_date),
        expiryDate: new Date(batch.expiry_date),
        quantity: batch.quantity || 0,
        costPrice: batch.cost_price || 0,
        supplierInfo: batch.supplier_info || ''
      })) || [],
      createdAt: new Date(product.created_at),
      updatedAt: new Date(product.updated_at)
    }))
  },

  async create(product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Promise<Product> {
    const { data, error } = await db
      .from('products')
      .insert(withBusinessId({
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        price: product.price,
        cost: product.cost,
        stock: product.stock,
        min_stock: product.minStock,
        category: product.category,
        description: product.description,
        image: product.image,
        taxable: product.taxable,
        active: product.active,
        is_weight_based: product.isWeightBased,
        price_per_unit: product.pricePerUnit,
        unit: product.unit,
        track_inventory: product.trackInventory
      }))
      .select()
      .single()

    if (error) throw error

    // Insert batches if any
    if (product.batches && product.batches.length > 0) {
      const batchesData = product.batches.map(batch => ({
        product_id: data.id,
        batch_number: batch.batchNumber,
        manufacturing_date: batch.manufacturingDate.toISOString().split('T')[0],
        expiry_date: batch.expiryDate.toISOString().split('T')[0],
        quantity: batch.quantity,
        cost_price: batch.costPrice,
        supplier_info: batch.supplierInfo
      }))

      await db.from('product_batches').insert(batchesData.map(batch => withBusinessId(batch)))
    }

    return this.getById(data.id)
  },

  async update(id: string, product: Partial<Product>): Promise<Product> {
    const { data, error } = await db
      .from('products')
      .update({
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        price: product.price,
        cost: product.cost,
        stock: product.stock,
        min_stock: product.minStock,
        category: product.category,
        description: product.description,
        image: product.image,
        taxable: product.taxable,
        active: product.active,
        is_weight_based: product.isWeightBased,
        price_per_unit: product.pricePerUnit,
        unit: product.unit,
        track_inventory: product.trackInventory
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    // Update batches if provided
    if (product.batches) {
      // Delete existing batches
      await db.from('product_batches').delete().eq('product_id', id).eq('business_id', requireBusinessId())
      
      // Insert new batches
      if (product.batches.length > 0) {
        const batchesData = product.batches.map(batch => ({
          product_id: id,
          batch_number: batch.batchNumber,
          manufacturing_date: batch.manufacturingDate.toISOString().split('T')[0],
          expiry_date: batch.expiryDate.toISOString().split('T')[0],
          quantity: batch.quantity,
          cost_price: batch.costPrice,
          supplier_info: batch.supplierInfo
        }))

        await db.from('product_batches').insert(batchesData.map(batch => withBusinessId(batch)))
      }
    }

    return this.getById(id)
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('products')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  },

  async getById(id: string): Promise<Product> {
    const { data, error } = await db
      .from('products')
      .select(`
        *,
        product_batches (*)
      `)
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      sku: data.sku,
      barcode: data.barcode || undefined,
      price: data.price || 0,
      cost: data.cost || 0,
      stock: data.stock || 0,
      minStock: data.min_stock || 0,
      category: data.category,
      description: data.description || '',
      image: data.image || undefined,
      taxable: data.taxable ?? true,
      active: data.active ?? true,
      isWeightBased: data.is_weight_based ?? false,
      pricePerUnit: data.price_per_unit || undefined,
      unit: data.unit || undefined,
      trackInventory: data.track_inventory ?? true,
      batches: data.product_batches?.map((batch: any) => ({
        id: batch.id,
        batchNumber: batch.batch_number,
        manufacturingDate: new Date(batch.manufacturing_date),
        expiryDate: new Date(batch.expiry_date),
        quantity: batch.quantity || 0,
        costPrice: batch.cost_price || 0,
        supplierInfo: batch.supplier_info || ''
      })) || [],
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at)
    }
  }
}

// Customers Service
export const customersService = {
  async getAll(): Promise<Customer[]> {
    const { data, error } = await db
      .from('customers')
      .select('*')
      .eq('business_id', requireBusinessId())
      .order('name')

    if (error) throw error

    return data.map(customer => ({
      id: customer.id,
      name: customer.name,
      email: customer.email || '',
      phone: customer.phone || '',
      address: customer.address || '',
      creditLimit: customer.credit_limit || 0,
      creditUsed: customer.credit_used || 0,
      priceTier: customer.price_tier || 'Standard',
      totalPurchases: customer.total_purchases || 0,
      lastPurchase: customer.last_purchase ? new Date(customer.last_purchase) : undefined,
      createdAt: new Date(customer.created_at)
    }))
  },

  async create(customer: Omit<Customer, 'id' | 'createdAt'>): Promise<Customer> {
    const { data, error } = await db
      .from('customers')
      .insert(withBusinessId({
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        address: customer.address,
        credit_limit: customer.creditLimit,
        credit_used: customer.creditUsed,
        price_tier: customer.priceTier,
        total_purchases: customer.totalPurchases,
        last_purchase: customer.lastPurchase?.toISOString()
      }))
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      email: data.email || '',
      phone: data.phone || '',
      address: data.address || '',
      creditLimit: data.credit_limit || 0,
      creditUsed: data.credit_used || 0,
      priceTier: data.price_tier || 'Standard',
      totalPurchases: data.total_purchases || 0,
      lastPurchase: data.last_purchase ? new Date(data.last_purchase) : undefined,
      createdAt: new Date(data.created_at)
    }
  },

  async update(id: string, customer: Partial<Customer>): Promise<Customer> {
    // Only include fields that are actually provided
    const updateData: any = {};
    
    if (customer.name !== undefined) updateData.name = customer.name;
    if (customer.email !== undefined) updateData.email = customer.email;
    if (customer.phone !== undefined) updateData.phone = customer.phone;
    if (customer.address !== undefined) updateData.address = customer.address;
    if (customer.creditLimit !== undefined) updateData.credit_limit = customer.creditLimit;
    if (customer.creditUsed !== undefined) updateData.credit_used = customer.creditUsed;
    if (customer.priceTier !== undefined) updateData.price_tier = customer.priceTier;
    if (customer.totalPurchases !== undefined) updateData.total_purchases = customer.totalPurchases;
    if (customer.lastPurchase !== undefined) updateData.last_purchase = customer.lastPurchase?.toISOString();

    const { data, error } = await db
      .from('customers')
      .update(updateData)
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      email: data.email || '',
      phone: data.phone || '',
      address: data.address || '',
      creditLimit: data.credit_limit || 0,
      creditUsed: data.credit_used || 0,
      priceTier: data.price_tier || 'Standard',
      totalPurchases: data.total_purchases || 0,
      lastPurchase: data.last_purchase ? new Date(data.last_purchase) : undefined,
      createdAt: new Date(data.created_at)
    }
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('customers')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}

// Sales Service
export const salesService = {
  async getAll(): Promise<Sale[]> {
    const { data, error } = await db
      .from('sales')
      .select('*')
      .eq('business_id', requireBusinessId())
      .order('created_at', { ascending: false })

    if (error) throw error

    return data.map(sale => ({
      id: sale.id,
      invoiceNumber: sale.invoice_number,
      customerId: sale.customer_id || undefined,
      customerName: sale.customer_name || undefined,
      items: sale.items as any[],
      subtotal: sale.subtotal || 0,
      discountAmount: sale.discount_amount || 0,
      taxAmount: sale.tax_amount || 0,
      total: sale.total || 0,
      paymentMethod: sale.payment_method as any,
      cardDetails: sale.card_details as any,
      status: sale.status as any,
      cashier: sale.cashier || '',
      timestamp: new Date(sale.created_at),
      receiptNumber: sale.receipt_number || undefined,
      notes: sale.notes || undefined,
      appliedDiscounts: sale.applied_discounts as any,
      freeGifts: sale.free_gifts as any
    }))
  },

  async create(sale: Omit<Sale, 'id'>): Promise<Sale> {
    const { data, error } = await db
      .from('sales')
      .insert(withBusinessId({
        invoice_number: sale.invoiceNumber,
        customer_id: sale.customerId,
        customer_name: sale.customerName,
        items: sale.items,
        subtotal: sale.subtotal,
        discount_amount: sale.discountAmount,
        tax_amount: sale.taxAmount,
        total: sale.total,
        payment_method: sale.paymentMethod,
        card_details: sale.cardDetails,
        status: sale.status,
        cashier: sale.cashier,
        receipt_number: sale.receiptNumber,
        notes: sale.notes,
        applied_discounts: sale.appliedDiscounts,
        free_gifts: sale.freeGifts
      }))
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      invoiceNumber: data.invoice_number,
      customerId: data.customer_id || undefined,
      customerName: data.customer_name || undefined,
      items: data.items as any[],
      subtotal: data.subtotal || 0,
      discountAmount: data.discount_amount || 0,
      taxAmount: data.tax_amount || 0,
      total: data.total || 0,
      paymentMethod: data.payment_method as any,
      cardDetails: data.card_details as any,
      status: data.status as any,
      cashier: data.cashier || '',
      timestamp: new Date(data.created_at),
      receiptNumber: data.receipt_number || undefined,
      notes: data.notes || undefined,
      appliedDiscounts: data.applied_discounts as any,
      freeGifts: data.free_gifts as any
    }
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('sales')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}

// Discounts Service
export const discountsService = {
  async getAll(): Promise<Discount[]> {
    const { data, error } = await db
      .from('discounts')
      .select('*')
      .eq('business_id', requireBusinessId())
      .order('name')

    if (error) throw error

    return data.map(discount => ({
      id: discount.id,
      name: discount.name,
      description: discount.description || '',
      type: discount.type as any,
      value: discount.value || 0,
      conditions: discount.conditions as any,
      freeGiftProducts: discount.free_gift_products || undefined,
      minAmount: discount.min_amount || undefined,
      maxDiscount: discount.max_discount || undefined,
      validFrom: new Date(discount.valid_from),
      validTo: new Date(discount.valid_to),
      validDays: discount.valid_days || undefined,
      active: discount.active ?? true,
      createdAt: new Date(discount.created_at)
    }))
  },

  async create(discount: Omit<Discount, 'id' | 'createdAt'>): Promise<Discount> {
    const { data, error } = await db
      .from('discounts')
      .insert(withBusinessId({
        name: discount.name,
        description: discount.description,
        type: discount.type,
        value: discount.value,
        conditions: discount.conditions,
        free_gift_products: discount.freeGiftProducts,
        min_amount: discount.minAmount,
        max_discount: discount.maxDiscount,
        valid_from: discount.validFrom.toISOString(),
        valid_to: discount.validTo.toISOString(),
        valid_days: discount.validDays,
        active: discount.active
      }))
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      description: data.description || '',
      type: data.type as any,
      value: data.value || 0,
      conditions: data.conditions as any,
      freeGiftProducts: data.free_gift_products || undefined,
      minAmount: data.min_amount || undefined,
      maxDiscount: data.max_discount || undefined,
      validFrom: new Date(data.valid_from),
      validTo: new Date(data.valid_to),
      validDays: data.valid_days || undefined,
      active: data.active ?? true,
      createdAt: new Date(data.created_at)
    }
  },

  async update(id: string, discount: Partial<Discount>): Promise<Discount> {
    const { data, error } = await db
      .from('discounts')
      .update({
        name: discount.name,
        description: discount.description,
        type: discount.type,
        value: discount.value,
        conditions: discount.conditions,
        free_gift_products: discount.freeGiftProducts,
        min_amount: discount.minAmount,
        max_discount: discount.maxDiscount,
        valid_from: discount.validFrom?.toISOString(),
        valid_to: discount.validTo?.toISOString(),
        valid_days: discount.validDays,
        active: discount.active
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      description: data.description || '',
      type: data.type as any,
      value: data.value || 0,
      conditions: data.conditions as any,
      freeGiftProducts: data.free_gift_products || undefined,
      minAmount: data.min_amount || undefined,
      maxDiscount: data.max_discount || undefined,
      validFrom: new Date(data.valid_from),
      validTo: new Date(data.valid_to),
      validDays: data.valid_days || undefined,
      active: data.active ?? true,
      createdAt: new Date(data.created_at)
    }
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('discounts')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}

const mapDeal = (deal: any): Deal => ({
  id: deal.id,
  name: deal.name,
  description: deal.description || '',
  price: deal.price || 0,
  items: (deal.items as DealItem[]) || [],
  validFrom: new Date(deal.valid_from),
  validTo: new Date(deal.valid_to),
  active: deal.active ?? true,
  createdAt: new Date(deal.created_at),
  updatedAt: deal.updated_at ? new Date(deal.updated_at) : undefined
})

// Deals Service
export const dealsService = {
  async getAll(): Promise<Deal[]> {
    const { data, error } = await db
      .from('deals')
      .select('*')
      .eq('business_id', requireBusinessId())
      .order('name')

    if (error) throw error

    return data.map(mapDeal)
  },

  async create(deal: Omit<Deal, 'id' | 'createdAt' | 'updatedAt'>): Promise<Deal> {
    const { data, error } = await db
      .from('deals')
      .insert(withBusinessId({
        name: deal.name,
        description: deal.description,
        price: deal.price,
        items: deal.items as any,
        valid_from: deal.validFrom.toISOString(),
        valid_to: deal.validTo.toISOString(),
        active: deal.active
      }))
      .select()
      .single()

    if (error) throw error

    return mapDeal(data)
  },

  async update(id: string, deal: Partial<Deal>): Promise<Deal> {
    const { data, error } = await db
      .from('deals')
      .update({
        name: deal.name,
        description: deal.description,
        price: deal.price,
        items: deal.items as any,
        valid_from: deal.validFrom?.toISOString(),
        valid_to: deal.validTo?.toISOString(),
        active: deal.active
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return mapDeal(data)
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('deals')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}

const mapWasteRecord = (record: any): WasteRecord => ({
  id: record.id,
  productId: record.product_id,
  productName: record.product_name || record.products?.name || '',
  batchId: record.batch_id || undefined,
  batchNumber: record.batch_number || record.product_batches?.batch_number || undefined,
  quantity: record.quantity || 0,
  reason: record.reason,
  estimatedLoss: record.estimated_loss || 0,
  note: record.note || undefined,
  recordedBy: record.recorded_by || undefined,
  recordedByName: record.recorded_by_name || record.users?.name || undefined,
  recordedAt: new Date(record.recorded_at || record.created_at),
  createdAt: new Date(record.created_at),
  updatedAt: record.updated_at ? new Date(record.updated_at) : undefined
})

export const wasteRecordsService = {
  async getAll(): Promise<WasteRecord[]> {
    const { data, error } = await db
      .from('waste_records')
      .select(`
        *,
        products (name),
        product_batches (batch_number),
        users (name)
      `)
      .eq('business_id', requireBusinessId())
      .order('recorded_at', { ascending: false })

    if (error) throw error

    return (data || []).map(mapWasteRecord)
  },

  async create(record: Omit<WasteRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<WasteRecord> {
    const { data, error } = await db
      .from('waste_records')
      .insert(withBusinessId({
        product_id: record.productId,
        product_name: record.productName,
        batch_id: record.batchId,
        batch_number: record.batchNumber,
        quantity: record.quantity,
        reason: record.reason,
        estimated_loss: record.estimatedLoss,
        note: record.note,
        recorded_by: record.recordedBy,
        recorded_by_name: record.recordedByName,
        recorded_at: record.recordedAt.toISOString()
      }))
      .select()
      .single()

    if (error) throw error

    return mapWasteRecord(data)
  },

  async update(id: string, record: Partial<WasteRecord>): Promise<WasteRecord> {
    const { data, error } = await db
      .from('waste_records')
      .update({
        quantity: record.quantity,
        reason: record.reason,
        estimated_loss: record.estimatedLoss,
        note: record.note,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return mapWasteRecord(data)
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('waste_records')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}

// Settings Service
export const settingsService = {
  async get(): Promise<AppSettings> {
    let { data, error } = await db
      .from('app_settings')
      .select('*')
      .eq('business_id', requireBusinessId())
      .limit(1)
      .maybeSingle()

    if (!data && !error) {
      const created = await db
        .from('app_settings')
        .insert(withBusinessId({
          store_name: 'StockChef POS Store',
          currency: 'PKR',
          tax_rate: 0.0875,
          interface_mode: 'touch',
          theme: 'light',
          invoice_prefix: 'INV',
          invoice_counter: 1000
        }))
        .select()
        .single()

      data = created.data
      error = created.error
    }

    if (error) throw error

    return {
      storeName: data.store_name || 'StockChef POS',
      storeAddress: data.store_address || '',
      storePhone: data.store_phone || '',
      storeEmail: data.store_email || '',
      storeLogo: data.store_logo || undefined,
      taxRate: data.tax_rate || 0,
      currency: data.currency || 'PKR',
      interfaceMode: data.interface_mode as any || 'touch',
      autoBackup: data.auto_backup ?? true,
      receiptPrinter: data.receipt_printer ?? true,
      theme: data.theme as any || 'light',
      invoicePrefix: data.invoice_prefix || 'INV',
      invoiceCounter: data.invoice_counter || 1000
    }
  },

  async update(settings: Partial<AppSettings>): Promise<AppSettings> {
    // First, get the existing settings record to get its ID
    const { data: existingData, error: fetchError } = await db
      .from('app_settings')
      .select('id')
      .eq('business_id', requireBusinessId())
      .limit(1)
      .maybeSingle()

    if (fetchError) throw fetchError
    if (!existingData) {
      await this.get()
      return this.update(settings)
    }

    const updateData: any = {};
    if (settings.storeName !== undefined) updateData.store_name = settings.storeName;
    if (settings.storeAddress !== undefined) updateData.store_address = settings.storeAddress;
    if (settings.storePhone !== undefined) updateData.store_phone = settings.storePhone;
    if (settings.storeEmail !== undefined) updateData.store_email = settings.storeEmail;
    if (settings.storeLogo !== undefined) updateData.store_logo = settings.storeLogo;
    if (settings.taxRate !== undefined) updateData.tax_rate = settings.taxRate;
    if (settings.currency !== undefined) updateData.currency = settings.currency;
    if (settings.interfaceMode !== undefined) updateData.interface_mode = settings.interfaceMode;
    if (settings.autoBackup !== undefined) updateData.auto_backup = settings.autoBackup;
    if (settings.receiptPrinter !== undefined) updateData.receipt_printer = settings.receiptPrinter;
    if (settings.theme !== undefined) updateData.theme = settings.theme;
    if (settings.invoicePrefix !== undefined) updateData.invoice_prefix = settings.invoicePrefix;
    if (settings.invoiceCounter !== undefined) updateData.invoice_counter = settings.invoiceCounter;

    // Update the existing record by ID
    const { data, error } = await db
      .from('app_settings')
      .update(updateData)
      .eq('id', existingData.id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return {
      storeName: data.store_name || 'StockChef POS',
      storeAddress: data.store_address || '',
      storePhone: data.store_phone || '',
      storeEmail: data.store_email || '',
      storeLogo: data.store_logo || undefined,
      taxRate: data.tax_rate || 0,
      currency: data.currency || 'PKR',
      interfaceMode: data.interface_mode as any || 'touch',
      autoBackup: data.auto_backup ?? true,
      receiptPrinter: data.receipt_printer ?? true,
      theme: data.theme as any || 'light',
      invoicePrefix: data.invoice_prefix || 'INV',
      invoiceCounter: data.invoice_counter || 1000
    }
  }
}

// Users Service
export const usersService = {
  async getAll(): Promise<User[]> {
    const { data, error } = await db
      .from('users')
      .select('*')
      .eq('business_id', requireBusinessId())
      .order('name')

    if (error) throw error

    return data.map(mapUser)
  },

  async create(user: Omit<User, 'id'>): Promise<User> {
    const { data, error } = await db
      .from('users')
      .insert(withBusinessId({
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        active: user.active,
        avatar: user.avatar
      }))
      .select()
      .single()

    if (error) throw error

    return mapUser(data)
  },

  async update(id: string, user: Partial<User>): Promise<User> {
    const { data, error } = await db
      .from('users')
      .update({
        username: user.username,
        name: user.name,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
        active: user.active,
        avatar: user.avatar,
        last_login: user.lastLogin?.toISOString()
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return mapUser(data)
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('users')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}

// Sales Tabs Service
export const salesTabsService = {
  async getByUserId(userId: string): Promise<SalesTab[]> {
    const { data, error } = await db
      .from('sales_tabs')
      .select(`
        *,
        selected_customer:customers(*)
      `)
      .eq('user_id', userId)
      .eq('business_id', requireBusinessId())
      .order('created_at')

    if (error) throw error

    return data.map(tab => ({
      id: tab.id,
      name: tab.name,
      cart: tab.cart as any[] || [],
      selectedCustomer: tab.selected_customer ? {
        id: tab.selected_customer.id,
        name: tab.selected_customer.name,
        email: tab.selected_customer.email || '',
        phone: tab.selected_customer.phone || '',
        address: tab.selected_customer.address || '',
        creditLimit: tab.selected_customer.credit_limit || 0,
        creditUsed: tab.selected_customer.credit_used || 0,
        priceTier: tab.selected_customer.price_tier || 'Standard',
        totalPurchases: tab.selected_customer.total_purchases || 0,
        lastPurchase: tab.selected_customer.last_purchase ? new Date(tab.selected_customer.last_purchase) : undefined,
        createdAt: new Date(tab.selected_customer.created_at)
      } : null,
      createdAt: new Date(tab.created_at)
    }))
  },

  async create(userId: string, tab: Omit<SalesTab, 'id' | 'createdAt'>): Promise<SalesTab> {
    const { data, error } = await db
      .from('sales_tabs')
      .insert(withBusinessId({
        user_id: userId,
        name: tab.name,
        cart: tab.cart,
        selected_customer_id: tab.selectedCustomer?.id
      }))
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      cart: data.cart as any[] || [],
      selectedCustomer: tab.selectedCustomer,
      createdAt: new Date(data.created_at)
    }
  },

  async update(id: string, tab: Partial<SalesTab>): Promise<SalesTab> {
    const { data, error } = await db
      .from('sales_tabs')
      .update({
        name: tab.name,
        cart: tab.cart,
        selected_customer_id: tab.selectedCustomer?.id
      })
      .eq('id', id)
      .eq('business_id', requireBusinessId())
      .select()
      .single()

    if (error) throw error

    return {
      id: data.id,
      name: data.name,
      cart: data.cart as any[] || [],
      selectedCustomer: tab.selectedCustomer || null,
      createdAt: new Date(data.created_at)
    }
  },

  async delete(id: string): Promise<void> {
    const { error } = await db
      .from('sales_tabs')
      .delete()
      .eq('id', id)
      .eq('business_id', requireBusinessId())

    if (error) throw error
  }
}
