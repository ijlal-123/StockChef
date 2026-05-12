import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/SupabaseAppContext';
import { LoginPage } from './components/auth/LoginPage';
import { LandingPage } from './components/landing/LandingPage';
import { Header } from './components/layout/Header';
import { DashboardManager } from './components/dashboard/DashboardManager';
import { POSTerminal } from './components/pos/POSTerminal';
import { TransactionsManager } from './components/transactions/TransactionsManager';
import { InventoryManager } from './components/inventory/InventoryManager';
import { CustomerManager } from './components/customers/CustomerManager';
import { ReportsManager } from './components/reports/ReportsManager';
import { PredictionManager } from './components/predictions/PredictionManager';
import { Settings } from './components/settings/Settings';
import { DiscountManager } from './components/discounts/DiscountManager';
import { UserManager } from './components/users/UserManager';

function AppContent() {
  const { user, loading } = useAuth();
  const { state } = useApp();
  const [currentView, setCurrentView] = useState('pos');
  const [defaultViewUserId, setDefaultViewUserId] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'landing' | 'signin' | 'signup'>('landing');
  const canAccessInventoryAndCustomers = (role?: string) => (
    role === 'admin' || role === 'manager' || role === 'cashier'
  );

  useEffect(() => {
    const root = document.documentElement;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const selectedTheme = state.settings.theme || 'light';
      const activeTheme = selectedTheme === 'auto' && prefersDark.matches ? 'dark' : selectedTheme;

      root.dataset.theme = activeTheme;
      root.style.colorScheme = activeTheme;
    };

    applyTheme();
    prefersDark.addEventListener('change', applyTheme);

    return () => prefersDark.removeEventListener('change', applyTheme);
  }, [state.settings.theme]);

  useEffect(() => {
    if (!state.currentUser) {
      if (defaultViewUserId) {
        setDefaultViewUserId(null);
        setCurrentView('pos');
      }
      return;
    }

    if (defaultViewUserId === state.currentUser.id) return;

    setCurrentView(state.currentUser.role === 'cashier' ? 'pos' : 'dashboard');
    setDefaultViewUserId(state.currentUser.id);
  }, [defaultViewUserId, state.currentUser]);

  // Show loading spinner while auth is loading
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  // Show login page if no user is authenticated
  if (!user || !state.currentUser) {
    if (authMode === 'landing') {
      return (
        <LandingPage
          onSignIn={() => setAuthMode('signin')}
          onSignUp={() => setAuthMode('signup')}
        />
      );
    }

    return (
      <LoginPage
        initialMode={authMode === 'signup' ? 'signup' : 'signin'}
        onBack={() => setAuthMode('landing')}
      />
    );
  }

  const renderCurrentView = () => {
    const userRole = state.currentUser?.role;
    
    // Restrict cashiers to POS, Inventory, and Customers only
    if (
      userRole === 'cashier'
      && currentView !== 'pos'
      && currentView !== 'inventory'
      && currentView !== 'customers'
    ) {
      setCurrentView('pos');
      return <POSTerminal />;
    }
    
    switch (currentView) {
      case 'dashboard':
        if (userRole === 'admin' || userRole === 'manager') {
          return <DashboardManager onViewChange={setCurrentView} />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'pos':
        return <POSTerminal />;
      case 'transactions':
        // Only allow admin and manager to access transactions
        if (userRole === 'admin' || userRole === 'manager') {
          return <TransactionsManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'inventory':
        // Allow admin, manager, and cashier to access inventory
        if (canAccessInventoryAndCustomers(userRole)) {
          return <InventoryManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'customers':
        // Allow admin, manager, and cashier to access customers
        if (canAccessInventoryAndCustomers(userRole)) {
          return <CustomerManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'reports':
        // Only allow admin and manager to access reports
        if (userRole === 'admin' || userRole === 'manager') {
          return <ReportsManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'predictions':
        // Only allow admin and manager to access predictions
        if (userRole === 'admin' || userRole === 'manager') {
          return <PredictionManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'discounts':
        // Only allow admin and manager to access discounts
        if (userRole === 'admin' || userRole === 'manager') {
          return <DiscountManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'users':
        // Only allow admin to access users
        if (userRole === 'admin') {
          return <UserManager />;
        }
        setCurrentView('pos');
        return <POSTerminal />;
      case 'settings':
        return <Settings />;
      default:
        return <POSTerminal />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <Header currentView={currentView} onViewChange={setCurrentView} />
      <main className="flex-1 overflow-hidden">
        {state.loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>
        ) : (
          renderCurrentView()
        )}
      </main>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
