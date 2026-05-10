import { useState } from 'react';
import { 
  User, Settings, LogOut, ShoppingCart, Monitor, Smartphone, Bell, Menu, X, Percent,
  Receipt, Package, Users, BarChart3, TrendingUp, LayoutDashboard
} from 'lucide-react';
import { useApp } from '../../context/SupabaseAppContext';
import { useAuth } from '../../context/AuthContext';
import { swalConfig } from '../../lib/sweetAlert';
import { summarizeExpiryRisks } from '../../lib/expiryWaste';

interface HeaderProps {
  currentView: string;
  onViewChange: (view: string) => void;
}

export function Header({ currentView, onViewChange }: HeaderProps) {
  const { state, dispatch } = useApp();
  const { signOut } = useAuth();
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);

  const toggleInterfaceMode = () => {
    const newMode = state.settings.interfaceMode === 'touch' ? 'traditional' : 'touch';
    dispatch({ type: 'SET_SETTINGS', payload: { interfaceMode: newMode } });
  };

  const handleLogout = async () => {
    const result = await swalConfig.confirm(
      'Sign Out Confirmation',
      'Are you sure you want to sign out? You will be logged out of the system.',
      'Sign Out'
    );
    
    if (result.isConfirmed) {
      try {
        await signOut();
      } catch (error) {
        console.error('Error signing out:', error);
        swalConfig.error('Failed to sign out. Please try again.');
      }
    }
  };

  const cartItemCount = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const lowStockProducts = state.products.filter(
    product => product.trackInventory !== false && product.stock <= product.minStock
  );
  const expirySummary = summarizeExpiryRisks(state.products);
  const notifications = [
    ...expirySummary.riskyProducts
      .filter(risk => risk.status === 'expired' || risk.status === 'expires_today' || risk.status === 'near_expiry')
      .slice(0, 5)
      .map(risk => ({
        id: `expiry-${risk.product.id}`,
        title: risk.status === 'expired' ? 'Expired stock alert' : 'Expiry risk alert',
        message: `${risk.product.name}${risk.earliestBatch ? ` batch ${risk.earliestBatch.batchNumber}` : ''} ${risk.status === 'expired' ? 'has expired' : `expires in ${risk.daysUntilExpiry} day${risk.daysUntilExpiry === 1 ? '' : 's'}`}.`,
        tone: 'danger' as const,
      })),
    ...lowStockProducts.slice(0, 5).map(product => ({
      id: `low-stock-${product.id}`,
      title: 'Low stock alert',
      message: `${product.name} has ${product.stock} ${product.unit || 'items'} remaining.`,
      tone: 'danger' as const,
    })),
    ...(state.salesTabs.length > 1
      ? [{
          id: 'open-sales-tabs',
          title: 'Open sales tabs',
          message: `${state.salesTabs.length} sales tabs are currently open.`,
          tone: 'info' as const,
        }]
      : []),
  ];
  const hasUnreadNotifications = notifications.length > 0 && !notificationsRead;

  const handleNotificationsClick = () => {
    setShowNotifications(prev => !prev);
    setNotificationsRead(true);
  };

  // Role-based navigation with proper permissions
  const getNavigationItems = () => {
    const role = state.currentUser?.role;
    const canAccessInventoryAndCustomers = role === 'admin' || role === 'manager' || role === 'cashier';
    const items = [];

    if (role === 'admin' || role === 'manager') {
      items.push({ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, color: 'text-emerald-600' });
    }

    // POS - All roles can access
    items.push({ id: 'pos', label: 'POS', icon: ShoppingCart, color: 'text-blue-600' });

    // Sales/Transactions - Manager and Admin only (Cashiers should only have POS access)
    if (role === 'admin' || role === 'manager') {
      items.push({ id: 'transactions', label: 'Sales', icon: Receipt, color: 'text-green-600' });
    }

    // Inventory - Admin, manager, and cashier can access
    if (canAccessInventoryAndCustomers) {
      items.push({ id: 'inventory', label: 'Inventory', icon: Package, color: 'text-purple-600' });
    }

    // Customers - Admin, manager, and cashier can access
    if (canAccessInventoryAndCustomers) {
      items.push({ id: 'customers', label: 'Customers', icon: Users, color: 'text-orange-600' });
    }

    // Discounts - Manager and Admin can access
    if (role === 'admin' || role === 'manager') {
      items.push({ id: 'discounts', label: 'Deals', icon: Percent, color: 'text-pink-600' });
    }

    // Reports - Manager and Admin can access
    if (role === 'admin' || role === 'manager') {
      items.push({ id: 'reports', label: 'Reports', icon: BarChart3, color: 'text-red-600' });
    }

    // Predictions - Manager and Admin can access
    if (role === 'admin' || role === 'manager') {
      items.push({ id: 'predictions', label: 'Predictions', icon: TrendingUp, color: 'text-cyan-600' });
    }

    // Users - Admin only
    if (role === 'admin') {
      items.push({ id: 'users', label: 'Users', icon: User, color: 'text-indigo-600' });
    }

    return items;
  };

  const navigationItems = getNavigationItems();

  return (
    <header className="bg-white border-b border-gray-100 sticky top-0 z-40">
      <div className="px-4 lg:px-6">
        <div className="flex items-center justify-between h-16 lg:h-20">
          {/* Logo and Store Name */}
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-3">
              {state.settings.storeLogo ? (
                <img 
                  src={state.settings.storeLogo} 
                  alt="Store Logo" 
                  className="h-8 w-8 lg:h-10 lg:w-10 object-contain rounded-lg"
                />
              ) : (
                <div className="h-8 w-8 lg:h-10 lg:w-10 bg-gradient-to-br from-blue-600 to-blue-700 rounded-xl flex items-center justify-center">
                  <ShoppingCart className="h-4 w-4 lg:h-5 lg:w-5 text-white" />
                </div>
              )}
              <div className="hidden sm:block">
                <h1 className="text-lg lg:text-xl font-bold text-gray-900 truncate max-w-48">
                  {state.settings.storeName}
                </h1>
                <p className="text-xs text-gray-500 hidden lg:block">StockChef POS System</p>
              </div>
            </div>
            
            {/* Desktop Navigation */}
            <nav className="hidden xl:flex space-x-1 ml-8">
              {navigationItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => onViewChange(item.id)}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
                    currentView === item.id
                      ? 'bg-blue-50 text-blue-700 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  <item.icon className={`h-4 w-4 ${currentView === item.id ? 'text-blue-600' : item.color}`} />
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* Right Side Controls */}
          <div className="flex items-center space-x-2 lg:space-x-4">
            {/* Interface Mode Toggle - Hidden on mobile */}
            <button
              onClick={toggleInterfaceMode}
              className="hidden md:flex items-center space-x-2 px-3 py-2 rounded-xl bg-gray-50 hover:bg-gray-100 transition-colors text-sm"
              title={`Switch to ${state.settings.interfaceMode === 'touch' ? 'Traditional' : 'Touch'} Mode`}
            >
              {state.settings.interfaceMode === 'touch' ? (
                <Monitor className="h-4 w-4" />
              ) : (
                <Smartphone className="h-4 w-4" />
              )}
              <span className="hidden lg:block">
                {state.settings.interfaceMode === 'touch' ? 'Touch' : 'Traditional'}
              </span>
            </button>

            {/* Cart Indicator */}
            {currentView === 'pos' && cartItemCount > 0 && (
              <div className="flex items-center space-x-2 px-3 py-2 rounded-xl bg-blue-50 text-blue-700">
                <ShoppingCart className="h-4 w-4" />
                <span className="font-semibold text-sm">{cartItemCount}</span>
              </div>
            )}

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={handleNotificationsClick}
                className={`p-2 rounded-xl transition-colors relative ${
                  showNotifications
                    ? 'text-blue-700 bg-blue-50'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}
                aria-label="Notifications"
                aria-expanded={showNotifications}
              >
                <Bell className="h-5 w-5" />
                {hasUnreadNotifications && (
                  <span className="absolute -top-1 -right-1 h-3 w-3 bg-red-500 border-2 border-white rounded-full"></span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-3 w-80 max-w-[calc(100vw-2rem)] bg-white border border-gray-200 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100">
                    <h2 className="text-sm font-semibold text-gray-900">Notifications</h2>
                    <p className="text-xs text-gray-500">
                      {notifications.length > 0 ? `${notifications.length} item${notifications.length === 1 ? '' : 's'} need attention` : 'Everything looks clear'}
                    </p>
                  </div>

                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length > 0 ? (
                      notifications.map(notification => (
                        <div key={notification.id} className="px-4 py-3 border-b border-gray-100 last:border-b-0">
                          <div className="flex items-start space-x-3">
                            <span className={`mt-1 h-2 w-2 rounded-full flex-shrink-0 ${
                              notification.tone === 'danger' ? 'bg-red-500' : 'bg-blue-500'
                            }`}></span>
                            <div>
                              <p className="text-sm font-semibold text-gray-900">{notification.title}</p>
                              <p className="text-xs text-gray-600 mt-1">{notification.message}</p>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="px-4 py-6 text-center">
                        <Bell className="h-8 w-8 text-gray-300 mx-auto mb-2" />
                        <p className="text-sm font-medium text-gray-700">No notifications</p>
                        <p className="text-xs text-gray-500 mt-1">New alerts will appear here.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Menu */}
            <div className="flex items-center space-x-3">
              <div className="hidden lg:block text-right">
                <p className="text-sm font-semibold text-gray-900 truncate max-w-32">
                  {state.currentUser?.name}
                </p>
                <p className="text-xs text-gray-500 capitalize">
                  {state.currentUser?.role}
                </p>
              </div>
              
              <div className="flex items-center space-x-2">
                <div className="h-8 w-8 lg:h-9 lg:w-9 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                  <User className="h-4 w-4 lg:h-5 lg:w-5 text-white" />
                </div>
                
                <div className="hidden md:flex items-center space-x-1">
                  <button
                    onClick={() => onViewChange('settings')}
                    className="p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                  
                  <button
                    onClick={handleLogout}
                    className="p-2 rounded-xl text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setShowMobileMenu(!showMobileMenu)}
              className="xl:hidden p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-colors"
            >
              {showMobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Menu */}
        {showMobileMenu && (
          <div className="xl:hidden border-t border-gray-100 py-4 animate-fade-in">
            <nav className="space-y-2">
              {navigationItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    onViewChange(item.id);
                    setShowMobileMenu(false);
                  }}
                  className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200 ${
                    currentView === item.id
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  <item.icon className={`h-5 w-5 ${currentView === item.id ? 'text-blue-600' : item.color}`} />
                  <span>{item.label}</span>
                </button>
              ))}
              
              <div className="border-t border-gray-100 pt-4 mt-4 space-y-2">
                <button
                  onClick={() => {
                    onViewChange('settings');
                    setShowMobileMenu(false);
                  }}
                  className="w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition-all duration-200"
                >
                  <Settings className="h-5 w-5 text-gray-500" />
                  <span>Settings</span>
                </button>
                
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-all duration-200"
                >
                  <LogOut className="h-5 w-5" />
                  <span>Logout</span>
                </button>
              </div>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
