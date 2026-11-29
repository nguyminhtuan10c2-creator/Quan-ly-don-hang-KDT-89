import React, { useState, useEffect } from 'react';
import { Product, Order, EmployeeBonusSummary, CategoryItem, BrandItem } from './types';
import {
  getProducts,
  getOrders,
  getEmployeeBonusSummaries,
  getCategories,
  getBrands,
  getStaff,
  subscribeToStorage,
} from './services/storageService';
import { Header } from './components/Header';
import { Navigation } from './components/Navigation';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Dashboard } from './components/Dashboard';
import { Inventory } from './components/Inventory';
import { CategoryBrandManager } from './components/CategoryBrandManager';
import { OrderForm } from './components/OrderForm';
import { OrderList } from './components/OrderList';
import { BonusReport } from './components/BonusReport';
import { RevenueReport } from './components/RevenueReport';
import { DebtManagement } from './components/DebtManagement';
import { DeliverySlip } from './components/DeliverySlip';
import { OrderDetailModal } from './components/OrderDetailModal';
import { DataManagementModal } from './components/DataManagementModal';
import { DeliverySchedule } from './components/DeliverySchedule';
import { PriceLookup } from './components/PriceLookup';
import { KdtPriceHub } from './components/pricehub/KdtPriceHub';
import { OfflineIndicator } from './components/OfflineIndicator';
import { initRealtimeFirestoreSync } from './services/firebaseService';
import { ChevronLeft } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [tabHistory, setTabHistory] = useState<string[]>(['dashboard']);

  const handleNavigate = (tab: string) => {
    if (tab === activeTab) return;
    setTabHistory((prev) => [...prev, tab]);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    if (selectedOrderForDetail) {
      setSelectedOrderForDetail(null);
      return;
    }
    if (selectedOrderForSlip) {
      setSelectedOrderForSlip(null);
      return;
    }
    if (isDataModalOpen) {
      setIsDataModalOpen(false);
      return;
    }
    if (editingOrder) {
      setEditingOrder(null);
      setActiveTab('orders');
      return;
    }

    if (tabHistory.length > 1) {
      const newHistory = [...tabHistory];
      newHistory.pop();
      const prevTab = newHistory[newHistory.length - 1];
      setTabHistory(newHistory);
      setActiveTab(prevTab);
    } else {
      setActiveTab('dashboard');
      setTabHistory(['dashboard']);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [products, setProducts] = useState<Product[]>(getProducts());
  const [orders, setOrders] = useState<Order[]>(getOrders());
  const [bonusSummaries, setBonusSummaries] = useState<EmployeeBonusSummary[]>(getEmployeeBonusSummaries());
  const [categories, setCategories] = useState<CategoryItem[]>(getCategories());
  const [brands, setBrands] = useState<BrandItem[]>(getBrands());

  // Modals & Editing State
  const [selectedOrderForSlip, setSelectedOrderForSlip] = useState<Order | null>(null);
  const [selectedOrderForDetail, setSelectedOrderForDetail] = useState<Order | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [isDataModalOpen, setIsDataModalOpen] = useState<boolean>(false);

  // Sync state with local storage updates & Realtime Firestore sync (Mobile <-> Desktop)
  useEffect(() => {
    const refreshData = () => {
      setProducts(getProducts());
      setOrders(getOrders());
      setBonusSummaries(getEmployeeBonusSummaries());
      setCategories(getCategories());
      setBrands(getBrands());
    };

    // Initial refresh
    refreshData();

    // Subscribe to storage changes
    const unsubscribe = subscribeToStorage(refreshData);

    // Subscribe to real-time Firestore synchronization between all devices
    const unsubRealtime = initRealtimeFirestoreSync(refreshData);

    return () => {
      unsubscribe();
      if (unsubRealtime) unsubRealtime();
    };
  }, []);


  const pendingCount = orders.filter((o) => o.status === 'pending' || o.status === 'delivering').length;
  const lowStockCount = products.filter((p) => p.stock <= (p.minStockAlert || 5)).length;
  const unpaidDebtCount = orders.filter((o) => (o.remainingAmount || 0) > 0).length;

  const handleOrderCreatedFromForm = (newOrder: Order) => {
    // Clear edit state after saving
    setEditingOrder(null);
    // Show slip or remain on creation screen
    setSelectedOrderForSlip(newOrder);
  };

  const handleStartEditOrder = (order: Order) => {
    setEditingOrder(order);
    setSelectedOrderForDetail(null);
    handleNavigate('create-order');
  };

  const handleCancelEdit = () => {
    setEditingOrder(null);
    handleNavigate('orders');
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans flex flex-col selection:bg-blue-500 selection:text-white overflow-x-hidden w-full max-w-full">
      {/* Top Header with Back Navigation */}
      <Header
        onNavigate={handleNavigate}
        onOpenDataManagement={() => setIsDataModalOpen(true)}
        canGoBack={activeTab !== 'dashboard' || tabHistory.length > 1}
        onBack={handleBack}
        activeTab={activeTab}
      />

      {/* Main Tab Navigation (Desktop only) */}
      <Navigation
        activeTab={activeTab}
        onSelectTab={handleNavigate}
        pendingCount={pendingCount}
        lowStockCount={lowStockCount}
        unpaidDebtCount={unpaidDebtCount}
      />

      {/* Main Content View (Padded bottom for mobile navigation bar) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 md:pb-6 overflow-x-hidden">
        {activeTab === 'dashboard' && (
          <Dashboard
            products={products}
            orders={orders}
            bonusSummaries={bonusSummaries}
            onNavigate={handleNavigate}
            onViewOrder={(order) => setSelectedOrderForDetail(order)}
            onPrintSlip={(order) => setSelectedOrderForSlip(order)}
          />
        )}

        {activeTab === 'revenue-report' && (
          <RevenueReport
            orders={orders}
            products={products}
            staffList={getStaff()}
            onNavigateToDebt={() => handleNavigate('debt-management')}
            onViewOrderDetail={(order) => setSelectedOrderForDetail(order)}
          />
        )}

        {activeTab === 'debt-management' && (
          <DebtManagement
            orders={orders}
            onNavigateToRevenue={() => handleNavigate('revenue-report')}
            onViewOrderDetail={(order) => setSelectedOrderForDetail(order)}
          />
        )}

        {activeTab === 'inventory' && (
          <Inventory
            products={products}
            categories={categories}
            brands={brands}
            onNavigateToMasterData={() => handleNavigate('master-data')}
            onNavigateBack={handleBack}
          />
        )}

        {activeTab === 'kdt-price-hub' && (
          <KdtPriceHub
            inventoryProducts={products}
            onNavigateToInventory={() => handleNavigate('inventory')}
            onNavigateToCreateOrder={(prodName) => {
              handleNavigate('create-order');
            }}
            onNavigateBack={handleBack}
          />
        )}

        {activeTab === 'price-lookup' && (
          <PriceLookup
            products={products}
            onNavigateToInventory={() => handleNavigate('inventory')}
            onNavigateToCreateOrder={(prod) => {
              handleNavigate('create-order');
            }}
            onNavigateBack={handleBack}
          />
        )}

        {activeTab === 'master-data' && (
          <CategoryBrandManager
            categories={categories}
            brands={brands}
            products={products}
          />
        )}

        {activeTab === 'create-order' && (
          <OrderForm
            products={products}
            onOrderCreated={handleOrderCreatedFromForm}
            onNavigateToOrders={() => {
              setEditingOrder(null);
              handleNavigate('orders');
            }}
            editingOrder={editingOrder}
            onCancelEdit={handleCancelEdit}
          />
        )}

        {activeTab === 'orders' && (
          <OrderList
            orders={orders}
            onSelectOrderForSlip={(order) => setSelectedOrderForSlip(order)}
            onSelectOrderForDetail={(order) => setSelectedOrderForDetail(order)}
            onEditOrder={handleStartEditOrder}
            onOpenDataManagement={() => setIsDataModalOpen(true)}
            onNavigateToDeliverySchedule={() => handleNavigate('delivery-schedule')}
          />
        )}

        {activeTab === 'delivery-schedule' && (
          <DeliverySchedule
            orders={orders}
            onSelectOrderForSlip={(order) => setSelectedOrderForSlip(order)}
            onSelectOrderForDetail={(order) => setSelectedOrderForDetail(order)}
          />
        )}

        {activeTab === 'bonus-report' && <BonusReport bonusSummaries={bonusSummaries} />}
      </main>

      {/* Printable Delivery Slip Modal */}
      {selectedOrderForSlip && (
        <DeliverySlip order={selectedOrderForSlip} onClose={() => setSelectedOrderForSlip(null)} />
      )}

      {/* Order Detail View Modal */}
      {selectedOrderForDetail && (
        <OrderDetailModal
          order={selectedOrderForDetail}
          onClose={() => setSelectedOrderForDetail(null)}
          onOpenPrintSlip={(order) => setSelectedOrderForSlip(order)}
          onEditOrder={handleStartEditOrder}
        />
      )}

      {/* Data Management & Import Modal */}
      {isDataModalOpen && (
        <DataManagementModal
          isOpen={isDataModalOpen}
          onClose={() => setIsDataModalOpen(false)}
          onDataChanged={() => {
            setOrders(getOrders());
            setBonusSummaries(getEmployeeBonusSummaries());
          }}
        />
      )}

      {/* Mobile Floating Back Button - Quick one-thumb back navigation on phone */}
      {activeTab !== 'dashboard' && (
        <button
          type="button"
          onClick={handleBack}
          className="md:hidden fixed bottom-20 left-3 z-30 flex items-center space-x-1.5 px-3.5 py-2.5 bg-slate-900/95 hover:bg-slate-800 text-white text-xs font-black rounded-full shadow-2xl border border-blue-500/50 backdrop-blur-md active:scale-90 transition-transform cursor-pointer ring-2 ring-blue-500/20"
          style={{ boxShadow: '0 8px 24px -4px rgba(0, 0, 0, 0.6)' }}
          aria-label="Quay lại"
        >
          <ChevronLeft className="w-4 h-4 text-blue-400 stroke-[3]" />
          <span>Quay lại</span>
        </button>
      )}

      {/* Mobile Sticky Bottom Navigation (Mobile screens < 768px: 360px-430px) */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={handleNavigate}
        pendingCount={pendingCount}
        lowStockCount={lowStockCount}
        unpaidDebtCount={unpaidDebtCount}
        onOpenDataManagement={() => setIsDataModalOpen(true)}
      />

      {/* Simple Footer (Desktop only) */}
      <footer className="hidden md:block bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500 no-print">
        <p>© 2026 OrderManager - Hệ thống Quản lý Đơn hàng, Tồn kho & Thưởng Kích hoạt Bảo hành KDT-89</p>
      </footer>

      {/* Offline / Connectivity Status Toast */}
      <OfflineIndicator />
    </div>
  );
}
