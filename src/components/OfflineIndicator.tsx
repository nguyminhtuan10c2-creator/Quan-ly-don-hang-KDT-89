import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [justRestored, setJustRestored] = useState(false);
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      setWasOffline(true);
    } else if (wasOffline) {
      setJustRestored(true);
      const t = setTimeout(() => {
        setJustRestored(false);
        setWasOffline(false);
      }, 3500);
      return () => clearTimeout(t);
    }
  }, [isOnline, wasOffline]);

  if (isOnline && !justRestored) return null;

  if (!isOnline) {
    return (
      <div className="fixed bottom-20 md:bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xl border border-amber-400/50 animate-in fade-in slide-in-from-bottom-2 no-print">
        <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>Chế độ Offline — Dữ liệu lưu tại máy, tự đồng bộ khi có mạng</span>
      </div>
    );
  }

  return (
    <div className="fixed bottom-20 md:bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xl border border-emerald-400/50 animate-in fade-in slide-in-from-bottom-2 no-print">
      <Wifi className="w-3.5 h-3.5 shrink-0" />
      <span>Đã kết nối lại mạng — Đang đồng bộ dữ liệu!</span>
    </div>
  );
};
