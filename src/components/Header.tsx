import React, { useState, useEffect } from 'react';
import { PackageCheck, User, RefreshCw, Store, ShieldCheck, UserCheck, Database, HardDrive, Cloud, CheckCircle, Loader2, Calculator, ChevronLeft } from 'lucide-react';
import { getActiveStaff, getStoreInfo, resetToDemoData, subscribeToStorage } from '../services/storageService';
import { StaffModal } from './StaffModal';
import { PWAInstallButton } from './PWAInstallButton';
import { syncAllToFirebase, subscribeToSyncStatus, FirebaseSyncStatus } from '../services/firebaseService';

interface HeaderProps {
  onNavigate: (tab: string) => void;
  onOpenDataManagement?: () => void;
  canGoBack?: boolean;
  onBack?: () => void;
  activeTab?: string;
}

export const Header: React.FC<HeaderProps> = ({
  onNavigate,
  onOpenDataManagement,
  canGoBack,
  onBack,
  activeTab,
}) => {
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<FirebaseSyncStatus>({
    isConfigured: true,
    isConnected: true,
    isSyncing: false,
    lastSyncedAt: null,
    error: null,
    totalSyncedOrders: 0,
  });
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  const [activeStaff, setActiveStaffState] = useState(() => getActiveStaff());
  const [storeInfo, setStoreInfoState] = useState(() => getStoreInfo());

  useEffect(() => {
    const refreshHeader = () => {
      setActiveStaffState(getActiveStaff());
      setStoreInfoState(getStoreInfo());
    };
    const unsubSync = subscribeToSyncStatus((status) => {
      setSyncStatus(status);
    });
    const unsubStorage = subscribeToStorage(refreshHeader);
    return () => {
      unsubSync();
      unsubStorage();
    };
  }, []);

  const handleQuickCloudSync = async () => {
    try {
      setSyncMessage('Đang đồng bộ...');
      const res = await syncAllToFirebase();
      setSyncMessage(`Đã đồng bộ ${res.count} đơn lên Cloud!`);
      setTimeout(() => setSyncMessage(null), 3000);
    } catch (err: any) {
      setSyncMessage('Lỗi đồng bộ');
      setTimeout(() => setSyncMessage(null), 3500);
    }
  };

  const handleReset = () => {
    setIsResetConfirmOpen(true);
  };

  return (
    <>
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30 no-print h-14 sm:h-16 shrink-0 overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8 h-full">
          <div className="flex items-center justify-between h-full gap-1.5">
            {/* Logo & Store Title + Back Button */}
            <div className="flex items-center space-x-1.5 sm:space-x-3 min-w-0">
              {/* Prominent Back Button (Hidden on Tổng quan / dashboard) */}
              {activeTab && activeTab !== 'dashboard' && canGoBack && onBack && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBack();
                  }}
                  className="flex items-center space-x-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 active:scale-95 text-white font-extrabold text-[11px] sm:text-xs px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-xl shadow-md border border-blue-400/40 transition-all cursor-pointer shrink-0"
                  title="Quay lại trang trước"
                  aria-label="Quay lại"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                  <span className="font-black">Quay lại</span>
                </button>
              )}

              <div className="flex items-center space-x-1.5 sm:space-x-3 cursor-pointer min-w-0" onClick={() => onNavigate('dashboard')}>
                <div className="h-8 w-8 sm:h-10 sm:w-10 bg-white/10 p-1 rounded-xl border border-slate-700/60 shadow-lg flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src="/assets/aistudio/logo_Cty_KDT-10_d91b9dae.png"
                    alt="KDT-89 Logo"
                    className="h-6 w-6 sm:h-8 sm:w-8 object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center space-x-1.5">
                    <span className="font-extrabold text-xs sm:text-base lg:text-lg tracking-tight bg-gradient-to-r from-white via-slate-100 to-amber-200 bg-clip-text text-transparent truncate">
                      KDT-89 <span className="hidden sm:inline">Logistics</span>
                    </span>
                    <span className="hidden lg:inline bg-amber-500/20 text-amber-300 text-[10px] sm:text-xs px-2 py-0.5 rounded-full border border-amber-500/30 font-medium shrink-0">
                      dienmaykdt89.com
                    </span>
                  </div>
                  <p className="hidden xl:flex text-xs text-slate-400 items-center truncate">
                    <Store className="w-3 h-3 inline mr-1 text-slate-400 shrink-0" />
                    <span className="truncate">{storeInfo.name}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Actions & Staff Profile */}
            <div className="flex items-center space-x-1 sm:space-x-2 shrink-0">
              {/* Prominent Quick Price Hub Button */}
              <button
                type="button"
                onClick={() => onNavigate('kdt-price-hub')}
                className="flex items-center space-x-1 sm:space-x-1.5 text-[11px] sm:text-xs font-black text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 px-2 sm:px-3 py-1 sm:py-1.5 rounded-xl shadow-md shadow-indigo-900/40 border border-indigo-400/30 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                title="Báo giá NPP & Tra cứu giá Net"
              >
                <Calculator className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-black hidden sm:inline">Báo giá NPP</span>
                <span className="font-black sm:hidden">Báo giá</span>
              </button>

              {/* PWA Install App Offline Button */}
              <PWAInstallButton />

              {/* Firebase Cloud Sync Button */}
              <button
                type="button"
                onClick={handleQuickCloudSync}
                disabled={syncStatus.isSyncing}
                title={`Đồng bộ cơ sở dữ liệu Firebase Cloud${syncStatus.lastSyncedAt ? ' - Lần cuối: ' + syncStatus.lastSyncedAt : ''}`}
                className="flex items-center space-x-1 sm:space-x-1.5 text-[11px] sm:text-xs font-bold text-amber-300 hover:text-white bg-amber-950/70 hover:bg-amber-900/90 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border border-amber-700/60 transition-colors shadow-xs shrink-0 cursor-pointer"
              >
                {syncStatus.isSyncing ? (
                  <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {syncMessage || (syncStatus.isSyncing ? 'Đang lưu...' : 'Cloud Firebase')}
                </span>
                <span className="sm:hidden text-[10px]">
                  {syncStatus.isSyncing ? '...' : 'Sync'}
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-slate-900 shrink-0 animate-pulse" title="Đã kết nối Firebase" />
              </button>


              {/* Data & Storage Management Button */}
              {onOpenDataManagement && (
                <button
                  type="button"
                  onClick={onOpenDataManagement}
                  title="Nạp dữ liệu đơn hàng cũ & Quản lý dung lượng"
                  className="hidden md:flex items-center space-x-1.5 text-xs font-bold text-blue-300 hover:text-white bg-blue-950/80 hover:bg-blue-900 px-2.5 py-1.5 rounded-xl border border-blue-800/80 transition-colors shadow-xs shrink-0 cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5 text-blue-400" />
                  <span className="hidden xl:inline">Nạp & Quản lý Data</span>
                  <span className="xl:hidden">Data</span>
                </button>
              )}

              {/* Reset Data Button */}
              <button
                type="button"
                onClick={handleReset}
                title="Khôi phục dữ liệu thử nghiệm ban đầu"
                className="hidden xl:flex items-center space-x-1 text-xs text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-700/60 transition-colors shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reset</span>
              </button>

              {/* Active Staff Account Badge */}
              <button
                type="button"
                onClick={() => setIsStaffModalOpen(true)}
                className="flex items-center space-x-1.5 sm:space-x-2 bg-slate-800 hover:bg-slate-700/80 border border-slate-700 rounded-xl px-2 sm:px-2.5 py-1 transition-all text-left group shrink-0 cursor-pointer"
              >
                <div className="relative shrink-0">
                  {activeStaff.avatar ? (
                    <img
                      src={activeStaff.avatar}
                      alt={activeStaff.employeeName}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover ring-2 ring-blue-500/40"
                    />
                  ) : (
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-blue-600/30 text-blue-300 flex items-center justify-center font-bold text-[11px] sm:text-xs border border-blue-500/40">
                      {activeStaff.employeeId}
                    </div>
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 bg-emerald-500 rounded-full ring-2 ring-slate-900"></span>
                </div>

                <div className="hidden sm:block">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-bold text-blue-400 bg-blue-950/80 px-1 py-0.2 rounded border border-blue-800/60">
                      {activeStaff.employeeId}
                    </span>
                    <span className="text-xs font-semibold text-white group-hover:text-blue-200 transition-colors max-w-[100px] lg:max-w-[130px] truncate">
                      {activeStaff.employeeName}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 flex items-center space-x-1">
                    <UserCheck className="w-3 h-3 text-emerald-400 mr-0.5" />
                    <span>NV Bán hàng</span>
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Staff switcher modal */}
      {isStaffModalOpen && (
        <StaffModal isOpen={isStaffModalOpen} onClose={() => setIsStaffModalOpen(false)} />
      )}

      {/* In-app Reset Confirmation Modal */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
            <h3 className="text-sm font-black text-slate-900">Khôi phục dữ liệu mẫu?</h3>
            <p className="text-xs text-slate-600">
              Bạn có chắc chắn muốn khôi phục dữ liệu mẫu ban đầu không? Thao tác này sẽ đưa dữ liệu cục bộ về trạng thái mặc định.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  resetToDemoData();
                  setIsResetConfirmOpen(false);
                }}
                className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl cursor-pointer"
              >
                Khôi phục
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
