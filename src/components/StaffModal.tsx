import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  UserCheck,
  Plus,
  Check,
  Edit3,
  Trash2,
  Search,
  Cloud,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { Staff } from '../types';
import {
  getStaff,
  getActiveStaff,
  setActiveStaff,
  saveStaff,
  deleteStaff,
  subscribeToStorage,
} from '../services/storageService';
import { pullFromFirebase, syncAllToFirebase } from '../services/firebaseService';

interface StaffModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StaffModal: React.FC<StaffModalProps> = ({ isOpen, onClose }) => {
  const [staffList, setStaffList] = useState<Staff[]>(() => getStaff());
  const [activeStaff, setActiveStaffState] = useState<Staff>(() => getActiveStaff());
  const [searchQuery, setSearchQuery] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Staff form state
  const [employeeId, setEmployeeId] = useState('');
  const [employeeName, setEmployeeName] = useState('');
  const [role, setRole] = useState<'Sales' | 'Admin' | 'Delivery'>('Sales');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const refresh = () => {
      setStaffList(getStaff());
      setActiveStaffState(getActiveStaff());
    };
    refresh();
    const unsub = subscribeToStorage(refresh);
    return unsub;
  }, [isOpen]);

  const sortedFilteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = staffList.filter(
      (s) =>
        !q ||
        s.employeeId.toLowerCase().includes(q) ||
        s.employeeName.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q)) ||
        s.role.toLowerCase().includes(q)
    );
    // Keep active staff pinned at top, then sort by employeeId descending/ascending cleanly
    return [...filtered].sort((a, b) => {
      if (a.id === activeStaff.id) return -1;
      if (b.id === activeStaff.id) return 1;
      return a.employeeId.localeCompare(b.employeeId);
    });
  }, [staffList, searchQuery, activeStaff.id]);

  if (!isOpen) return null;

  const resetForm = () => {
    setEditingStaffId(null);
    setEmployeeId('');
    setEmployeeName('');
    setRole('Sales');
    setPhone('');
    setIsFormOpen(false);
  };

  const handleOpenAdd = () => {
    setFeedback(null);
    setEditingStaffId(null);
    setEmployeeId('');
    setEmployeeName('');
    setRole('Sales');
    setPhone('');
    setIsFormOpen(true);
  };

  const handleOpenEdit = (e: React.MouseEvent, staff: Staff) => {
    e.stopPropagation();
    setFeedback(null);
    setEditingStaffId(staff.id);
    setEmployeeId(staff.employeeId);
    setEmployeeName(staff.employeeName);
    setRole(staff.role);
    setPhone(staff.phone || '');
    setIsFormOpen(true);
  };

  const handleSelectStaff = (staff: Staff) => {
    setActiveStaff(staff.id);
    onClose();
  };

  const handleSaveStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanId = employeeId.trim().toUpperCase();
    const cleanName = employeeName.trim();

    if (!cleanId || !cleanName) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập đầy đủ Mã nhân viên và Họ tên!' });
      return;
    }

    // Check duplicate employeeId against other records
    const exists = staffList.some(
      (s) => s.id !== editingStaffId && s.employeeId.toLowerCase() === cleanId.toLowerCase()
    );
    if (exists) {
      setFeedback({ type: 'error', text: `Mã nhân viên ${cleanId} đã tồn tại trong hệ thống!` });
      return;
    }

    const saved = saveStaff({
      id: editingStaffId || undefined,
      employeeId: cleanId,
      employeeName: cleanName,
      role,
      email: `${cleanId.toLowerCase()}@ordermanager.vn`,
      phone: phone.trim() || '0900000000',
    });

    setStaffList(getStaff());
    if (!editingStaffId || activeStaff.id === saved.id) {
      setActiveStaff(saved.id);
      setActiveStaffState(saved);
    }
    setFeedback({
      type: 'success',
      text: editingStaffId
        ? `Đã cập nhật nhân viên ${saved.employeeId} - ${saved.employeeName} và đồng bộ Cloud!`
        : `Đã tạo nhân viên ${saved.employeeId} - ${saved.employeeName} và đồng bộ Cloud!`,
    });
    resetForm();
  };

  const handleDeleteStaff = (id: string) => {
    setFeedback(null);
    if (staffList.length <= 1) {
      setFeedback({ type: 'error', text: 'Không thể xóa nhân viên cuối cùng trong hệ thống!' });
      setConfirmDeleteId(null);
      return;
    }
    const ok = deleteStaff(id);
    if (ok) {
      setStaffList(getStaff());
      setActiveStaffState(getActiveStaff());
      setFeedback({ type: 'success', text: 'Đã xóa nhân viên và cập nhật đồng bộ Cloud.' });
    }
    setConfirmDeleteId(null);
  };

  const handleCloudSyncStaff = async () => {
    setIsSyncingCloud(true);
    setFeedback(null);
    try {
      await pullFromFirebase();
      await syncAllToFirebase();
      const updatedList = getStaff();
      setStaffList(updatedList);
      setActiveStaffState(getActiveStaff());
      setFeedback({
        type: 'success',
        text: `Đã đồng bộ thành công ${updatedList.length} nhân viên hai chiều với Cloud Firebase!`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Không thể kết nối Cloud Firebase lúc này. Vui lòng thử lại sau.',
      });
    } finally {
      setIsSyncingCloud(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-4">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-5 sm:px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <UserCheck className="w-5 h-5 text-blue-400" />
            <h3 className="font-bold text-base">Tài khoản & Nhân viên bán hàng</h3>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleCloudSyncStaff}
              disabled={isSyncingCloud}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/30 hover:bg-amber-500/30 transition-colors cursor-pointer disabled:opacity-60"
              title="Đồng bộ danh sách nhân viên hai chiều với Firebase Cloud"
            >
              {isSyncingCloud ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Cloud className="w-3.5 h-3.5" />
              )}
              <span>Đồng bộ Cloud</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Content */}
        <div className="p-5 sm:p-6 space-y-5">
          {/* Active Account Banner */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center justify-between gap-2">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-xs shadow-xs shrink-0">
                {activeStaff.employeeId}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-blue-600 font-bold uppercase tracking-wider">
                  Tài khoản đang đăng nhập
                </p>
                <p className="text-sm font-extrabold text-slate-900 flex items-center space-x-2 truncate">
                  <span className="truncate">{activeStaff.employeeName}</span>
                  <span className="text-xs font-normal text-slate-500 shrink-0">
                    ({activeStaff.role})
                  </span>
                </p>
              </div>
            </div>
            <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2.5 py-1 rounded-lg border border-emerald-300 shrink-0">
              Hoạt động
            </span>
          </div>

          {/* Feedback banner */}
          {feedback && (
            <div
              className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                feedback.type === 'error'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* List of Available Staff */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Chọn nhân viên tạo đơn ({staffList.length})
              </h4>
              <button
                type="button"
                onClick={isFormOpen ? resetForm : handleOpenAdd}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center space-x-1 cursor-pointer"
              >
                {isFormOpen ? (
                  <span>Hủy</span>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm NV mới</span>
                  </>
                )}
              </button>
            </div>

            {/* Add / Edit Staff Form */}
            {isFormOpen ? (
              <form
                onSubmit={handleSaveStaffSubmit}
                className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 mb-4"
              >
                <p className="text-xs font-bold text-slate-700">
                  {editingStaffId ? 'Chỉnh sửa thông tin Nhân viên' : 'Tạo thông tin Nhân viên mới'}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Mã nhân viên (Mã NV) *
                    </label>
                    <input
                      type="text"
                      placeholder="VD: NV007"
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none uppercase bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Họ và tên *
                    </label>
                    <input
                      type="text"
                      placeholder="VD: Võ Bạch Cúc"
                      value={employeeName}
                      onChange={(e) => setEmployeeName(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Chức vụ
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as 'Sales' | 'Admin' | 'Delivery')}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                    >
                      <option value="Sales">Sales (Bán hàng)</option>
                      <option value="Admin">Admin (Quản lý)</option>
                      <option value="Delivery">Delivery (Giao hàng)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Số điện thoại
                    </label>
                    <input
                      type="text"
                      placeholder="0901234567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full bg-blue-600 text-white text-xs font-bold py-2.5 rounded-lg hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
                >
                  {editingStaffId ? 'Lưu cập nhật & Đồng bộ Cloud' : 'Lưu, Đăng nhập & Đồng bộ Cloud'}
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                {staffList.length > 4 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm nhân viên theo mã (VD: NV007) hoặc tên..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}

                <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
                  {sortedFilteredStaff.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-400 bg-slate-50 rounded-xl">
                      Không tìm thấy nhân viên phù hợp.
                    </div>
                  ) : (
                    sortedFilteredStaff.map((staff) => {
                      const isCurrent = staff.id === activeStaff.id;
                      const isConfirmingDel = confirmDeleteId === staff.id;
                      return (
                        <div
                          key={staff.id}
                          onClick={() => !isConfirmingDel && handleSelectStaff(staff)}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                            isCurrent
                              ? 'bg-blue-50/90 border-blue-300 shadow-xs ring-1 ring-blue-400'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-full font-bold flex items-center justify-center text-[11px] shrink-0 ${
                                isCurrent
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-700 border border-slate-300'
                              }`}
                            >
                              {staff.employeeId}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center space-x-2 flex-wrap">
                                <span className="font-extrabold text-sm text-slate-900 truncate">
                                  {staff.employeeName}
                                </span>
                                <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 shrink-0">
                                  Mã: {staff.employeeId}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 truncate">
                                {staff.role} • {staff.phone || 'Chưa có SĐT'}
                              </p>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isConfirmingDel ? (
                              <div className="flex items-center gap-1 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStaff(staff.id)}
                                  className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                                >
                                  Xóa
                                </button>
                                <span className="text-slate-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-[11px] font-semibold text-slate-600 hover:underline cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => handleOpenEdit(e, staff)}
                                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                  title="Sửa thông tin nhân viên"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {staffList.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setConfirmDeleteId(staff.id);
                                    }}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                    title="Xóa nhân viên"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {isCurrent ? (
                                  <div className="bg-blue-600 text-white p-1 rounded-full ml-1">
                                    <Check className="w-4 h-4" />
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleSelectStaff(staff)}
                                    className="text-xs text-blue-600 font-semibold hover:underline ml-1 cursor-pointer"
                                  >
                                    Chọn
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-between items-center">
          <span className="text-[11px] text-slate-500">
            Tự động đồng bộ danh sách NV giữa Web & App cài đặt.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold px-4 py-2 bg-slate-200 text-slate-800 rounded-lg hover:bg-slate-300 transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
