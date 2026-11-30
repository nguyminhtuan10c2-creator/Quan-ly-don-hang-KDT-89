import React, { useState, useEffect } from 'react';
import {
  Zap,
  LayoutDashboard,
  Package,
  Building2,
  FileText,
  FileSpreadsheet,
  TrendingDown,
  History,
  RefreshCw,
  Coins,
  ChevronLeft,
  Calculator,
} from 'lucide-react';
import {
  PriceProduct,
  Supplier,
  SupplierQuotation,
  Product,
} from '../../types';
import {
  getPriceProducts,
  getSuppliers,
  getSupplierQuotations,
  subscribeToPriceHub,
  syncInventoryToPriceHub,
} from '../../services/priceHubService';
import { subscribeToStorage } from '../../services/storageService';

import { PriceHubDashboard } from './PriceHubDashboard';
import { PriceHubFastSearch } from './PriceHubFastSearch';
import { PriceHubProductsCatalog } from './PriceHubProductsCatalog';
import { PriceHubSuppliers } from './PriceHubSuppliers';
import { PriceHubQuoteEntry } from './PriceHubQuoteEntry';
import { PriceHubImport } from './PriceHubImport';
import { PriceHubHistory } from './PriceHubHistory';
import { PriceHubComparison } from './PriceHubComparison';
import { PriceLookup } from '../PriceLookup';

interface KdtPriceHubProps {
  inventoryProducts: Product[];
  initialSubTab?: PriceHubSubTab;
  onNavigateToInventory?: () => void;
  onNavigateToCreateOrder?: (productName?: string) => void;
  onNavigateBack?: () => void;
}

export type PriceHubSubTab =
  | 'fast-search'
  | 'quote-entry'
  | 'products'
  | 'net-lookup'
  | 'comparison'
  | 'suppliers'
  | 'import'
  | 'history'
  | 'dashboard';

export const KdtPriceHub: React.FC<KdtPriceHubProps> = ({
  inventoryProducts,
  initialSubTab = 'fast-search',
  onNavigateToInventory,
  onNavigateToCreateOrder,
  onNavigateBack,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<PriceHubSubTab>(initialSubTab);

  // Core Price Hub State
  const [priceProducts, setPriceProducts] = useState<PriceProduct[]>(() => getPriceProducts());
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => getSuppliers());
  const [quotations, setQuotations] = useState<SupplierQuotation[]>(() => getSupplierQuotations());

  // Cross-navigation context
  const [targetProductId, setTargetProductId] = useState<string | undefined>(undefined);
  const [targetSupplierId, setTargetSupplierId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  const refreshAllData = () => {
    setPriceProducts(getPriceProducts());
    setSuppliers(getSuppliers());
    setQuotations(getSupplierQuotations());
  };

  // Tự động đồng bộ danh sách sản phẩm đang có trong Kho hàng sang Kho Báo Giá
  useEffect(() => {
    if (inventoryProducts && inventoryProducts.length > 0) {
      syncInventoryToPriceHub(inventoryProducts);
    }
    refreshAllData();
  }, [inventoryProducts]);

  useEffect(() => {
    const unsubPH = subscribeToPriceHub(refreshAllData);
    const unsubStorage = subscribeToStorage(refreshAllData);
    return () => {
      unsubPH();
      unsubStorage();
    };
  }, []);

  // Subtabs organized clearly by Sales / Purchasing workflow
  const subTabs = [
    {
      id: 'fast-search' as PriceHubSubTab,
      label: 'Tra cứu nhanh',
      icon: Zap,
      badge: '3s',
      badgeColor: 'bg-amber-400 text-slate-900',
    },
    {
      id: 'quote-entry' as PriceHubSubTab,
      label: 'Nhập báo giá NPP',
      icon: FileText,
      badge: '+ Mới',
      badgeColor: 'bg-blue-100 text-blue-800 border border-blue-300',
    },
    {
      id: 'products' as PriceHubSubTab,
      label: 'Kho báo giá',
      icon: Package,
      badge: `${priceProducts.length}`,
      badgeColor: 'bg-slate-100 text-slate-700',
    },
    {
      id: 'net-lookup' as PriceHubSubTab,
      label: 'Bảng giá Kho & Net',
      icon: Calculator,
      badge: null,
    },
    {
      id: 'comparison' as PriceHubSubTab,
      label: 'So sánh giá NPP',
      icon: TrendingDown,
      badge: null,
    },
    {
      id: 'suppliers' as PriceHubSubTab,
      label: 'Nhà phân phối',
      icon: Building2,
      badge: `${suppliers.length}`,
      badgeColor: 'bg-slate-100 text-slate-700',
    },
    {
      id: 'import' as PriceHubSubTab,
      label: 'Import file',
      icon: FileSpreadsheet,
      badge: null,
    },
    {
      id: 'history' as PriceHubSubTab,
      label: 'Lịch sử',
      icon: History,
      badge: `${quotations.length}`,
      badgeColor: 'bg-slate-100 text-slate-700',
    },
    {
      id: 'dashboard' as PriceHubSubTab,
      label: 'Phân tích giá',
      icon: LayoutDashboard,
      badge: null,
    },
  ];

  // Navigation handlers
  const handleNavigateToComparison = (productId: string) => {
    setTargetProductId(productId);
    setActiveSubTab('comparison');
  };

  const handleNavigateToProductDetail = (productId: string) => {
    setTargetProductId(productId);
    setActiveSubTab('comparison');
  };

  const handleNavigateToNewQuote = (productId?: string) => {
    setTargetProductId(productId);
    setTargetSupplierId(undefined);
    setActiveSubTab('quote-entry');
  };

  const handleNavigateToNewQuoteWithSupplier = (supplierId: string) => {
    setTargetSupplierId(supplierId);
    setTargetProductId(undefined);
    setActiveSubTab('quote-entry');
  };

  const handleQuoteSavedSuccess = () => {
    refreshAllData();
    setActiveSubTab('history');
  };

  return (
    <div className="space-y-5">
      {/* Top Banner Navigation */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                  BÁO GIÁ NPP & GIÁ NET KDT
                </h1>
                <span className="text-[10px] font-extrabold bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full">
                  ĐỒNG BỘ KHO HÀNG
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sản phẩm có ở kho tự động đồng bộ sang Báo giá NPP để Sale cập nhật giá nhanh; hàng mới tạo riêng và kiểm tra tập trung tại Kho báo giá.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start md:self-center shrink-0">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold rounded-xl transition-all cursor-pointer active:scale-95 shadow-xs"
                title="Quay lại trang trước"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Quay lại</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                syncInventoryToPriceHub(inventoryProducts);
                refreshAllData();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-all cursor-pointer"
              title="Đồng bộ lại sản phẩm từ Kho hàng"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Đồng bộ kho</span>
            </button>
          </div>
        </div>

        {/* Wrapped Sub-Tabs Bar (No clipped scroll!) */}
        <div className="pt-3 flex flex-wrap items-center gap-1.5">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                    : 'text-slate-600 hover:text-slate-900 bg-slate-50/70 hover:bg-slate-100 border border-slate-200/70'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-500'
                  }`}
                />
                <span>{tab.label}</span>

                {tab.badge && (
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded-full ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : tab.badgeColor || 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main SubTab Content View */}
      <div>
        {activeSubTab === 'fast-search' && (
          <PriceHubFastSearch
            products={priceProducts}
            suppliers={suppliers}
            quotations={quotations}
            inventoryProducts={inventoryProducts}
            onNavigateToComparison={handleNavigateToComparison}
            onNavigateToProductDetail={handleNavigateToProductDetail}
            onNavigateToNewQuote={handleNavigateToNewQuote}
          />
        )}

        {activeSubTab === 'quote-entry' && (
          <PriceHubQuoteEntry
            products={priceProducts}
            suppliers={suppliers}
            inventoryProducts={inventoryProducts}
            initialProductId={targetProductId}
            initialSupplierId={targetSupplierId}
            onRefresh={refreshAllData}
            onSuccess={handleQuoteSavedSuccess}
          />
        )}

        {activeSubTab === 'products' && (
          <PriceHubProductsCatalog
            products={priceProducts}
            suppliers={suppliers}
            quotations={quotations}
            inventoryProducts={inventoryProducts}
            onRefresh={refreshAllData}
            onNavigateToComparison={handleNavigateToComparison}
            onNavigateToNewQuote={handleNavigateToNewQuote}
          />
        )}

        {activeSubTab === 'net-lookup' && (
          <PriceLookup
            products={inventoryProducts}
            embeddedMode
            onNavigateToInventory={onNavigateToInventory}
            onNavigateToCreateOrder={(prod) => {
              if (onNavigateToCreateOrder) {
                onNavigateToCreateOrder(prod?.name);
              }
            }}
          />
        )}

        {activeSubTab === 'dashboard' && (
          <PriceHubDashboard
            products={priceProducts}
            suppliers={suppliers}
            quotations={quotations}
            onNavigateTab={(tab, targetId) => {
              if (tab === 'new-quote') {
                handleNavigateToNewQuote(targetId);
                return;
              }
              if (tab === 'comparison' && targetId) {
                setTargetProductId(targetId);
              }
              setActiveSubTab(tab as PriceHubSubTab);
            }}
            onSelectProductForCompare={(prodId) => setTargetProductId(prodId)}
          />
        )}

        {activeSubTab === 'comparison' && (
          <PriceHubComparison
            products={priceProducts}
            suppliers={suppliers}
            quotations={quotations}
            initialProductId={targetProductId}
            onNavigateToNewQuote={handleNavigateToNewQuote}
            onNavigateToProductCatalog={() => setActiveSubTab('products')}
          />
        )}

        {activeSubTab === 'import' && (
          <PriceHubImport
            products={priceProducts}
            suppliers={suppliers}
            onRefresh={refreshAllData}
            onSuccess={handleQuoteSavedSuccess}
          />
        )}

        {activeSubTab === 'suppliers' && (
          <PriceHubSuppliers
            suppliers={suppliers}
            products={priceProducts}
            quotations={quotations}
            onRefresh={refreshAllData}
            onNavigateToNewQuoteWithSupplier={handleNavigateToNewQuoteWithSupplier}
          />
        )}

        {activeSubTab === 'history' && (
          <PriceHubHistory
            quotations={quotations}
            suppliers={suppliers}
            products={priceProducts}
            onRefresh={refreshAllData}
            onNavigateToComparison={handleNavigateToComparison}
          />
        )}
      </div>
    </div>
  );
};
