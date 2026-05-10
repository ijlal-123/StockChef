import { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  DollarSign,
  Package,
  Receipt,
  ShoppingCart,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { endOfDay, format, isSameDay, startOfDay, startOfMonth, subDays } from 'date-fns';
import { useApp } from '../../context/SupabaseAppContext';
import { CartItem, Product, Sale, WasteReason } from '../../types';
import { getWasteReasonLabel, summarizeExpiryRisks } from '../../lib/expiryWaste';

interface DashboardManagerProps {
  onViewChange: (view: string) => void;
}

function isCountedSale(sale: Sale) {
  return sale.status === 'completed' || sale.status === 'credit';
}

function getItemProductQuantity(item: CartItem, productId: string): number {
  if (item.isDeal && item.dealItems) {
    return item.dealItems
      .filter(component => component.productId === productId)
      .reduce((sum, component) => sum + component.quantity * item.quantity, 0);
  }

  return item.product.id === productId ? item.quantity : 0;
}

function getSaleProductQuantity(sale: Sale, productId: string): number {
  return sale.items.reduce((sum, item) => sum + getItemProductQuantity(item, productId), 0);
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
      {message}
    </div>
  );
}

export function DashboardManager({ onViewChange }: DashboardManagerProps) {
  const { state } = useApp();
  const currency = state.settings.currency;

  const dashboardData = useMemo(() => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const weekStart = startOfDay(subDays(now, 6));
    const monthStart = startOfMonth(now);
    const countedSales = state.sales.filter(isCountedSale);
    const todaySales = countedSales.filter(sale => {
      const saleDate = new Date(sale.timestamp);
      return saleDate >= todayStart && saleDate <= todayEnd;
    });
    const weekSales = countedSales.filter(sale => new Date(sale.timestamp) >= weekStart);
    const monthWasteRecords = state.wasteRecords.filter(record => new Date(record.recordedAt) >= monthStart);
    const expirySummary = summarizeExpiryRisks(state.products);
    const lowStockProducts = state.products.filter(product => product.trackInventory !== false && product.stock <= product.minStock);
    const outOfStockProducts = state.products.filter(product => product.trackInventory !== false && product.stock === 0);

    const salesTrend = Array.from({ length: 7 }, (_, index) => {
      const day = subDays(now, 6 - index);
      const daySales = countedSales.filter(sale => isSameDay(new Date(sale.timestamp), day));
      return {
        date: format(day, 'MM/dd'),
        sales: daySales.reduce((sum, sale) => sum + sale.total, 0),
        orders: daySales.length,
      };
    });

    const topProducts = state.products
      .map((product: Product) => {
        const quantity = weekSales.reduce((sum, sale) => sum + getSaleProductQuantity(sale, product.id), 0);
        return {
          id: product.id,
          name: product.name,
          category: product.category,
          quantity,
        };
      })
      .filter(item => item.quantity > 0)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    const wasteByReason = monthWasteRecords.reduce((acc, record) => {
      acc[record.reason] = (acc[record.reason] || 0) + record.estimatedLoss;
      return acc;
    }, {} as Record<string, number>);
    const topWasteReason = Object.entries(wasteByReason).sort((a, b) => b[1] - a[1])[0];

    const attentionItems = [
      ...outOfStockProducts.slice(0, 3).map(product => ({
        id: `out-${product.id}`,
        title: product.name,
        detail: 'Out of stock',
        tone: 'danger' as const,
      })),
      ...lowStockProducts
        .filter(product => product.stock > 0)
        .slice(0, 3)
        .map(product => ({
          id: `low-${product.id}`,
          title: product.name,
          detail: `${product.stock} left, minimum ${product.minStock}`,
          tone: 'warning' as const,
        })),
      ...expirySummary.riskyProducts
        .filter(risk => risk.status === 'expired' || risk.status === 'expires_today' || risk.status === 'near_expiry')
        .slice(0, 4)
        .map(risk => ({
          id: `expiry-${risk.product.id}`,
          title: risk.product.name,
          detail: risk.status === 'expired'
            ? 'Expired batch'
            : `Expires in ${risk.daysUntilExpiry} day${risk.daysUntilExpiry === 1 ? '' : 's'}`,
          tone: risk.status === 'expired' ? 'danger' as const : 'warning' as const,
        })),
    ].slice(0, 8);

    const recentSales = countedSales
      .slice()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 5);

    const recentWaste = state.wasteRecords
      .slice()
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
      .slice(0, 4);

    const todayRevenue = todaySales.reduce((sum, sale) => sum + sale.total, 0);
    const todayOrders = todaySales.length;

    return {
      todayRevenue,
      todayOrders,
      averageOrderValue: todayOrders > 0 ? todayRevenue / todayOrders : 0,
      lowStockCount: lowStockProducts.length,
      expiryRiskCount: expirySummary.expiredBatches.length + expirySummary.expiresTodayBatches.length + expirySummary.nearExpiryBatches.length,
      monthWasteLoss: monthWasteRecords.reduce((sum, record) => sum + record.estimatedLoss, 0),
      monthWasteCount: monthWasteRecords.length,
      topWasteReason,
      salesTrend,
      attentionItems,
      topProducts,
      recentSales,
      recentWaste,
    };
  }, [state.products, state.sales, state.wasteRecords]);

  return (
    <div className="p-4 lg:p-6 space-y-6 bg-gray-50 min-h-full">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-600 mt-1">{format(new Date(), 'EEEE, MMM dd, yyyy')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary btn-md" onClick={() => onViewChange('inventory')}>
            <Package className="h-4 w-4" />
            <span>Inventory</span>
          </button>
          <button type="button" className="btn btn-secondary btn-md" onClick={() => onViewChange('reports')}>
            <BarChart3 className="h-4 w-4" />
            <span>Reports</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
        <div className="stat-card bg-gradient-to-br from-green-500 to-green-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-green-100 text-sm font-medium">Today's Sales</p>
              <p className="text-xl font-bold">{currency} {dashboardData.todayRevenue.toFixed(2)}</p>
            </div>
            <DollarSign className="h-7 w-7" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-blue-500 to-blue-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-blue-100 text-sm font-medium">Transactions</p>
              <p className="text-2xl font-bold">{dashboardData.todayOrders}</p>
            </div>
            <Receipt className="h-7 w-7" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-purple-500 to-purple-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-purple-100 text-sm font-medium">Avg Order</p>
              <p className="text-xl font-bold">{currency} {dashboardData.averageOrderValue.toFixed(2)}</p>
            </div>
            <ShoppingCart className="h-7 w-7" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-orange-500 to-orange-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-orange-100 text-sm font-medium">Low Stock</p>
              <p className="text-2xl font-bold">{dashboardData.lowStockCount}</p>
            </div>
            <Package className="h-7 w-7" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-red-500 to-red-600">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-red-100 text-sm font-medium">Expiry Risk</p>
              <p className="text-2xl font-bold">{dashboardData.expiryRiskCount}</p>
            </div>
            <AlertTriangle className="h-7 w-7" />
          </div>
        </div>
        <div className="stat-card bg-gradient-to-br from-slate-600 to-slate-700">
          <div className="flex items-center justify-between relative z-10">
            <div>
              <p className="text-slate-100 text-sm font-medium">Waste Loss</p>
              <p className="text-xl font-bold">{currency} {dashboardData.monthWasteLoss.toFixed(2)}</p>
            </div>
            <Trash2 className="h-7 w-7" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)] gap-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-green-600" />
              Last 7 Days
            </h2>
            <button type="button" className="text-sm font-semibold text-blue-600 hover:text-blue-800" onClick={() => onViewChange('reports')}>
              View reports
            </button>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={dashboardData.salesTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="date" stroke="#6b7280" fontSize={12} />
              <YAxis stroke="#6b7280" fontSize={12} />
              <Tooltip
                formatter={(value: unknown, name: string) => [
                  name === 'sales' ? `${currency} ${Number(value).toFixed(2)}` : Number(value),
                  name === 'sales' ? 'Sales' : 'Orders',
                ]}
                contentStyle={{
                  backgroundColor: 'white',
                  border: '1px solid #e5e7eb',
                  borderRadius: '12px',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                }}
              />
              <Line type="monotone" dataKey="sales" stroke="#059669" strokeWidth={3} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="orders" stroke="#2563EB" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-orange-600" />
              Needs Attention
            </h2>
            <button type="button" className="text-sm font-semibold text-blue-600 hover:text-blue-800" onClick={() => onViewChange('inventory')}>
              Inventory
            </button>
          </div>
          {dashboardData.attentionItems.length > 0 ? (
            <div className="space-y-3">
              {dashboardData.attentionItems.map(item => (
                <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{item.title}</p>
                    <p className="text-xs text-gray-500">{item.detail}</p>
                  </div>
                  <span className={`badge ${item.tone === 'danger' ? 'badge-danger' : 'badge-warning'}`}>
                    {item.tone === 'danger' ? 'Urgent' : 'Soon'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No items need attention." />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="card p-5">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-purple-600" />
            Top Selling Items
          </h2>
          {dashboardData.topProducts.length > 0 ? (
            <div className="space-y-3">
              {dashboardData.topProducts.map((product, index) => (
                <div key={product.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center text-sm font-bold text-gray-700">
                      {index + 1}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900 truncate">{product.name}</p>
                      <p className="text-xs text-gray-500">{product.category}</p>
                    </div>
                  </div>
                  <span className="badge badge-info">{product.quantity}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message="No sales in the last 7 days." />
          )}
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-blue-600" />
            Recent Activity
          </h2>
          <div className="space-y-3">
            {dashboardData.recentSales.slice(0, 3).map(sale => (
              <div key={sale.id} className="rounded-xl bg-gray-50 px-3 py-3">
                <p className="font-semibold text-gray-900">{sale.invoiceNumber}</p>
                <p className="text-xs text-gray-500">{format(new Date(sale.timestamp), 'MMM dd, HH:mm')} - {currency} {sale.total.toFixed(2)}</p>
              </div>
            ))}
            {dashboardData.recentWaste.slice(0, 2).map(record => (
              <div key={record.id} className="rounded-xl bg-red-50 px-3 py-3">
                <p className="font-semibold text-red-900">{record.productName}</p>
                <p className="text-xs text-red-700">{getWasteReasonLabel(record.reason)} - {currency} {record.estimatedLoss.toFixed(2)}</p>
              </div>
            ))}
            {dashboardData.recentSales.length === 0 && dashboardData.recentWaste.length === 0 && (
              <EmptyState message="No recent activity yet." />
            )}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-red-600" />
              Waste Snapshot
            </h2>
            <button type="button" className="text-sm font-semibold text-blue-600 hover:text-blue-800" onClick={() => onViewChange('reports')}>
              Details
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-gray-50 px-4 py-3">
              <p className="text-xs text-gray-500 font-medium">Records</p>
              <p className="text-2xl font-bold text-gray-900">{dashboardData.monthWasteCount}</p>
            </div>
            <div className="rounded-xl bg-gray-50 px-4 py-3">
              <p className="text-xs text-gray-500 font-medium">Loss</p>
              <p className="text-lg font-bold text-gray-900">{currency} {dashboardData.monthWasteLoss.toFixed(2)}</p>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-gray-100 bg-white px-4 py-3">
            <p className="text-xs text-gray-500 font-medium">Top Reason</p>
            <p className="font-semibold text-gray-900">
              {dashboardData.topWasteReason ? getWasteReasonLabel(dashboardData.topWasteReason[0] as WasteReason) : 'No waste recorded'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
