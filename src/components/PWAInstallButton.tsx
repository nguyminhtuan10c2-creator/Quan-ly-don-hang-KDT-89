import React, { useState } from 'react';
import { MonitorDown, Smartphone, X, CheckCircle2, WifiOff, Laptop, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Tự ẩn nút khi đang mở dưới dạng App đã cài đặt (standalone)
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Cài đặt KDT-89 thành ứng dụng máy tính / điện thoại (Chạy Offline)"
        className="flex items-center space-x-1 sm:space-x-1.5 text-[11px] sm:text-xs font-bold text-emerald-300 hover:text-white bg-emerald-950/80 hover:bg-emerald-800/90 px-1.5 sm:px-2.5 py-1 sm:py-1.5 rounded-xl border border-emerald-700/60 transition-all shadow-xs shrink-0 cursor-pointer"
      >
        <MonitorDown className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="hidden lg:inline">Cài App Offline</span>
        <span className="hidden sm:inline lg:hidden text-[11px]">Cài App</span>
        <span className="sm:hidden text-[10px]">App</span>
      </button>

      {showGuideModal && (
        <div
          onClick={() => setShowGuideModal(false)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-emerald-950 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-0.5 rounded uppercase tracking-wider">
                  Ứng Dụng Offline (PWA)
                </span>
                <h3 className="font-extrabold text-base mt-1 flex items-center space-x-2">
                  <MonitorDown className="w-4 h-4 text-emerald-400" />
                  <span>Cài Đặt KDT-89 Lên Máy Tính & Điện Thoại</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-emerald-900 space-y-1">
                <div className="font-extrabold flex items-center space-x-1.5 text-emerald-800">
                  <WifiOff className="w-4 h-4 text-emerald-600" />
                  <span>Hoạt động mượt mà ngay cả khi mất mạng!</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Sau khi cài đặt, KDT-89 sẽ có biểu tượng riêng ngoài màn hình Desktop/điện thoại như phần mềm thật, tự động lưu dữ liệu tại máy khi mất Wifi và đồng bộ lên Cloud ngay khi có mạng trở lại.
                </p>
              </div>

              {isInIframe && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 text-[11px] leading-relaxed">
                  <strong>Lưu ý:</strong> Bạn đang xem ứng dụng bên trong khung xem trước. Để cài đặt trực tiếp lên máy tính/điện thoại, hãy mở đường dẫn web chính thức ở tab trình duyệt riêng (hoặc dùng bản deploy Vercel/Shared URL).
                </div>
              )}

              {isIOS ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <h4 className="font-extrabold text-slate-900 flex items-center space-x-1.5">
                    <Smartphone className="w-4 h-4 text-blue-600" />
                    <span>Hướng dẫn cài trên iPhone / iPad (Safari):</span>
                  </h4>
                  <ol className="list-decimal list-inside space-y-1.5 text-slate-700">
                    <li>
                      Nhấn nút <strong>Chia sẻ</strong> (<Share className="w-3.5 h-3.5 inline text-blue-600" />) ở thanh công cụ phía dưới trình duyệt Safari.
                    </li>
                    <li>
                      Cuộn xuống và chọn <strong>Thêm vào Màn hình chính (Add to Home Screen)</strong>.
                    </li>
                    <li>
                      Nhấn <strong>Thêm (Add)</strong> ở góc trên bên phải để hoàn tất.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                    <h4 className="font-extrabold text-slate-900 flex items-center space-x-1.5">
                      <Laptop className="w-4 h-4 text-blue-600" />
                      <span>Cài thành App trên Máy Tính (Chrome / Edge):</span>
                    </h4>
                    <ol className="list-decimal list-inside space-y-1.5 text-slate-700">
                      <li>Mở trang web KDT-89 trực tiếp trên Chrome hoặc Microsoft Edge.</li>
                      <li>
                        Nhìn góc phải thanh địa chỉ (gần nút Đánh dấu sao), bấm vào biểu tượng <strong>Cài đặt (Install / Màn hình có mũi tên)</strong>.
                      </li>
                      <li>
                        Hoặc bấm dấu <strong>⋮</strong> (góc trên phải) → <strong>Truyền, lưu và chia sẻ</strong> → <strong>Cài đặt KDT-89 OrderManager...</strong>
                      </li>
                    </ol>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                    <h4 className="font-extrabold text-slate-900 flex items-center space-x-1.5">
                      <Smartphone className="w-4 h-4 text-emerald-600" />
                      <span>Cài trên Điện Thoại Android / iPhone:</span>
                    </h4>
                    <p className="text-slate-700">
                      Trên Chrome Android: Bấm menu <strong>⋮</strong> → <strong>Cài đặt ứng dụng (Install app)</strong>. Trên Safari iPhone: Bấm <strong>Chia sẻ</strong> → <strong>Thêm vào Màn hình chính</strong>.
                    </p>
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="px-4 py-2 font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs flex items-center space-x-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Đã hiểu</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
