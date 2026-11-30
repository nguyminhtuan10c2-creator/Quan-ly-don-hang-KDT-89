import React, { useRef, useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Warehouse,
  ShoppingCart,
  ClipboardList,
  Award,
  FolderTree,
  TrendingUp,
  CreditCard,
  Truck,
  Coins,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';

interface NavigationProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  pendingCount: number;
  lowStockCount: number;
  unpaidDebtCount?: number;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  pendingCount,
  lowStockCount,
  unpaidDebtCount = 0,
}) => {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Streamlined primary operational tabs so all fit cleanly without clipping
  const primaryTabs = [
    {
      id: 'dashboard',
      label: 'Tổng quan',
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'orders',
      label: 'Đơn hàng',
      icon: ClipboardList,
      badge: pendingCount > 0 ? `${pendingCount}` : null,
      badgeBg: 'bg-blue-100 text-blue-800 border-blue-300',
      badgeTitle: `${pendingCount} đơn hàng cần xử lý/giao`,
    },
    {
      id: 'create-order',
      label: 'Lên đơn mới',
      icon: ShoppingCart,
      highlight: true,
    },
    {
      id: 'inventory',
      label: 'Kho hàng',
      icon: Warehouse,
      badge: lowStockCount > 0 ? `${lowStockCount}` : null,
      badgeBg: 'bg-rose-100 text-rose-800 border-rose-300',
      badgeTitle: `${lowStockCount} sản phẩm sắp hết hàng`,
    },
    {
      id: 'kdt-price-hub',
      label: 'Báo giá NPP',
      icon: Coins,
      badge: null,
      matchIds: ['kdt-price-hub', 'price-lookup'],
    },
    {
      id: 'delivery-schedule',
      label: 'Lịch giao',
      icon: Truck,
      badge: null,
    },
    {
      id: 'revenue-report',
      label: 'Doanh thu',
      icon: TrendingUp,
      badge: null,
    },
    {
      id: 'debt-management',
      label: 'Công nợ',
      icon: CreditCard,
      badge: unpaidDebtCount > 0 ? `${unpaidDebtCount}` : null,
      badgeBg: 'bg-amber-100 text-amber-800 border-amber-300',
      badgeTitle: `${unpaidDebtCount} đơn còn công nợ`,
    },
  ];

  const secondaryTabs = [
    {
      id: 'master-data',
      label: 'Danh mục & Hãng',
      icon: FolderTree,
      desc: 'Quản lý ngành hàng và thương hiệu sản phẩm',
    },
    {
      id: 'bonus-report',
      label: 'Thưởng kích hoạt',
      icon: Award,
      desc: 'Theo dõi tiền thưởng kích hoạt bảo hành',
    },
  ];

  const isSecondaryActive = secondaryTabs.some((t) => t.id === activeTab);

  return (
    <nav className="hidden md:block bg-white border-b border-slate-200 shadow-xs sticky top-14 sm:top-16 z-20 no-print">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-1.5 py-2">
          <div className="flex flex-wrap items-center gap-1 lg:gap-1.5">
            {primaryTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.matchIds
                ? tab.matchIds.includes(activeTab)
                : activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  title={tab.badgeTitle || tab.label}
                  className={`flex items-center space-x-1.5 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs xl:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    tab.highlight && !isActive
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20 hover:bg-blue-700'
                      : isActive
                      ? 'bg-blue-50 text-blue-700 border border-blue-200/90 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      tab.highlight && !isActive
                        ? 'text-white'
                        : isActive
                        ? 'text-blue-600'
                        : 'text-slate-500'
                    }`}
                  />
                  <span>{tab.label}</span>

                  {tab.badge && (
                    <span
                      title={tab.badgeTitle}
                      className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded-full border shrink-0 ${
                        tab.badgeBg || 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Compact Dropdown for Secondary Setup & Bonus Tabs */}
            <div className="relative" ref={moreRef}>
              <button
                type="button"
                onClick={() => setIsMoreOpen((prev) => !prev)}
                className={`flex items-center space-x-1 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs xl:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isSecondaryActive
                    ? 'bg-blue-50 text-blue-700 border border-blue-200/90 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <MoreHorizontal className="w-4 h-4 shrink-0" />
                <span>Mở rộng</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${isMoreOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {isMoreOpen && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5 z-40">
                  {secondaryTabs.map((sub) => {
                    const SubIcon = sub.icon;
                    const active = activeTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(sub.id);
                          setIsMoreOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                          active ? 'bg-blue-50 text-blue-700' : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <SubIcon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            active ? 'text-blue-600' : 'text-slate-500'
                          }`}
                        />
                        <div>
                          <div className="text-xs font-bold">{sub.label}</div>
                          <div className="text-[10px] text-slate-500">{sub.desc}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
};
