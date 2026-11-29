import React, { useState, useMemo } from 'react';
import {
  CreditCard,
  AlertTriangle,
  Clock,
  CheckCircle2,
  DollarSign,
  Search,
  Filter,
  Download,
  Printer,
  Calendar,
  Send,
  Phone,
  MessageSquare,
  Copy,
  Check,
  X,
  FileSpreadsheet,
  ArrowRight,
  TrendingUp,
  Truck,
  UserCheck,
  ChevronRight,
  Receipt,
  Layers,
  History,
  Users,
  PlusCircle,
  Eye,
  ArrowDownRight,
  Share2,
  Banknote,
  CheckCircle,
  ImagePlus,
  Trash2,
  ZoomIn,
  FileCheck2,
  Smartphone,
  Loader2,
  Paperclip,
} from 'lucide-react';
import { Order, Staff, StoreInfo, PaymentLog, CustomerDebtSummary, CustomerPaymentRecord } from '../types';
import {
  formatVND,
  formatDateVI,
  formatDateTimeVI,
  getOrderStatusLabel,
  recordDebtPayment,
  settleShipperCod,
  batchSettleShipperCod,
  updateOrderDebtDueDate,
  exportDebtListAsCsv,
  getStoreInfo,
  getStaff,
  getCustomerDebtSummaries,
  recordCustomerDebtPayment,
  getCustomerPayments,
  exportCustomerDebtStatementAsText,
  exportCustomerDebtListAsCsv,
} from '../services/storageService';
import { compressImageFile, formatFileSize } from '../services/imageCompression';

interface DebtManagementProps {
  orders: Order[];
  onNavigateToRevenue?: () => void;
  onViewOrderDetail?: (order: Order) => void;
}

type DebtTabType = 'all_debt' | 'overdue' | 'shipper_pending' | 'customer_debt' | 'fully_paid';

export const DebtManagement: React.FC<DebtManagementProps> = ({
  orders,
  onNavigateToRevenue,
  onViewOrderDetail,
}) => {
  const storeInfo = useMemo(() => getStoreInfo(), []);
  const staffList = useMemo(() => getStaff(), []);

  // Filter States
  const [activeTab, setActiveTab] = useState<DebtTabType>('all_debt');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedShipperFilter, setSelectedShipperFilter] = useState<string>('all');
  const [selectedStaffFilter, setSelectedStaffFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'debt_desc' | 'due_date_asc' | 'date_desc'>('debt_desc');

  // Modals state
  const [paymentModalOrder, setPaymentModalOrder] = useState<Order | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank_transfer' | 'card' | 'momo_vnpay'>('cash');
  const [paymentNote, setPaymentNote] = useState<string>('');
  const [paymentReceivedBy, setPaymentReceivedBy] = useState<string>('Kế toán bán hàng');
  const [paymentReceiptCode, setPaymentReceiptCode] = useState<string>('');
  const [paymentTxCode, setPaymentTxCode] = useState<string>('');
  const [paymentBankNotice, setPaymentBankNotice] = useState<string>('');
  const [paymentProofImages, setPaymentProofImages] = useState<Array<{ dataUrl: string; sizeText: string }>>([]);
  const [isCompressingOrderProof, setIsCompressingOrderProof] = useState<boolean>(false);

  // Reminder Modal
  const [reminderOrder, setReminderOrder] = useState<Order | null>(null);
  const [copiedReminder, setCopiedReminder] = useState<boolean>(false);

  // Due Date Change Modal
  const [dueDateOrder, setDueDateOrder] = useState<Order | null>(null);
  const [newDueDate, setNewDueDate] = useState<string>('');

  // Payment Logs Modal
  const [historyOrder, setHistoryOrder] = useState<Order | null>(null);

  // Batch Selection for Shipper COD settlement
  const [selectedCodIds, setSelectedCodIds] = useState<string[]>([]);
  const [batchSettling, setBatchSettling] = useState<boolean>(false);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Compute stats across all orders
  const stats = useMemo(() => {
    let totalReceivables = 0; // Total remainingAmount > 0
    let overdueAmount = 0;
    let overdueCount = 0;
    let shipperCodAmount = 0;
    let shipperCodCount = 0;
    let totalCollected = 0;
    let fullyPaidCount = 0;

    orders.forEach((o) => {
      const remaining = o.remainingAmount || 0;
      const prepaid = o.prepaidAmount || 0;
      const isDelivered = o.status === 'delivered' || o.status === 'completed';

      totalCollected += prepaid;

      if (remaining > 0) {
        totalReceivables += remaining;

        // Check overdue
        if (o.debtDueDate && o.debtDueDate < todayStr) {
          overdueAmount += remaining;
          overdueCount++;
        }

        // Check shipper holding COD: delivered but not settled
        if (isDelivered && !o.codSettledToShop) {
          shipperCodAmount += remaining;
          shipperCodCount++;
        }
      } else {
        fullyPaidCount++;
      }
    });

    return {
      totalReceivables,
      overdueAmount,
      overdueCount,
      shipperCodAmount,
      shipperCodCount,
      totalCollected,
      fullyPaidCount,
    };
  }, [orders, todayStr]);

  // Filtered orders according to tab and inputs
  const filteredOrders = useMemo(() => {
    return orders
      .filter((order) => {
        const remaining = order.remainingAmount || 0;
        const isDelivered = order.status === 'delivered' || order.status === 'completed';
        const isOverdue = remaining > 0 && !!order.debtDueDate && order.debtDueDate < todayStr;
        const isShipperPending = remaining > 0 && isDelivered && !order.codSettledToShop;

        // Tab Filter
        if (activeTab === 'all_debt') {
          if (remaining <= 0) return false;
        } else if (activeTab === 'overdue') {
          if (!isOverdue) return false;
        } else if (activeTab === 'shipper_pending') {
          if (!isShipperPending) return false;
        } else if (activeTab === 'customer_debt') {
          if (remaining <= 0) return false;
        } else if (activeTab === 'fully_paid') {
          if (remaining > 0) return false;
        }

        // Shipper filter
        if (selectedShipperFilter !== 'all') {
          if (order.deliveryStaffId !== selectedShipperFilter) return false;
        }

        // Staff filter
        if (selectedStaffFilter !== 'all') {
          if ((order.employeeId || '').toUpperCase() !== selectedStaffFilter.toUpperCase()) return false;
        }

        // Search Query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchCode = (order.orderCode || '').toLowerCase().includes(q);
          const matchCust = (order.customerName || '').toLowerCase().includes(q);
          const matchPhone = (order.customerPhone || '').includes(q);
          const matchShipper = (order.deliveryStaffName || '').toLowerCase().includes(q);
          if (!matchCode && !matchCust && !matchPhone && !matchShipper) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'debt_desc') {
          return (b.remainingAmount || 0) - (a.remainingAmount || 0);
        } else if (sortBy === 'due_date_asc') {
          const dueA = a.debtDueDate || '9999-99-99';
          const dueB = b.debtDueDate || '9999-99-99';
          return dueA.localeCompare(dueB);
        } else {
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        }
      });
  }, [
    orders,
    activeTab,
    selectedShipperFilter,
    selectedStaffFilter,
    searchQuery,
    sortBy,
    todayStr,
  ]);

  // Handle open payment modal
  const handleOpenPayment = (order: Order) => {
    setPaymentModalOrder(order);
    const remaining = order.remainingAmount || Math.max(0, order.totalAmount - (order.prepaidAmount || 0));
    setPaymentAmount(remaining);
    setPaymentMethod('bank_transfer');
    setPaymentNote(`Thu hồi nợ đơn hàng ${order.orderCode}`);
    setPaymentReceivedBy('Kế toán bán hàng');
    setPaymentReceiptCode(`PT-${order.orderCode.replace(/[^0-9A-Z]/g, '')}-${Date.now().toString().slice(-4)}`);
    setPaymentTxCode('');
    setPaymentBankNotice('');
    setPaymentProofImages([]);
  };

  // Submit payment
  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalOrder) return;

    if (paymentAmount <= 0) {
      alert('Vui lòng nhập số tiền thu lớn hơn 0!');
      return;
    }

    const updated = recordDebtPayment(paymentModalOrder.id, {
      amount: paymentAmount,
      method: paymentMethod,
      note: paymentNote,
      receivedBy: paymentReceivedBy,
      receiptCode: paymentReceiptCode,
      bankTransactionCode: paymentTxCode.trim() || undefined,
      bankTransferNotice: paymentBankNotice.trim() || undefined,
      bankProofImages: paymentProofImages.length > 0 ? paymentProofImages.map((i) => i.dataUrl) : undefined,
    });

    if (updated) {
      setPaymentModalOrder(null);
    }
  };

  // Handle Settle Single Shipper COD
  const handleSettleCod = (order: Order) => {
    if (window.confirm(`Xác nhận Shipper ${order.deliveryStaffName || ''} đã bàn giao đủ ${formatVND(order.remainingAmount || 0)} tiền COD của đơn ${order.orderCode} về cho cửa hàng?`)) {
      settleShipperCod(order.id, 'Kế toán cửa hàng', `Đã nhận bàn giao tiền COD từ Shipper`);
    }
  };

  // Handle Batch Settle Shipper COD
  const handleBatchSettleCod = () => {
    if (selectedCodIds.length === 0) return;
    if (window.confirm(`Xác nhận quyết toán nộp tiền COD cho ${selectedCodIds.length} đơn hàng đã chọn?`)) {
      setBatchSettling(true);
      batchSettleShipperCod(selectedCodIds, 'Kế toán cửa hàng');
      setSelectedCodIds([]);
      setBatchSettling(false);
    }
  };

  // Open Due Date Modal
  const handleOpenDueDateModal = (order: Order) => {
    setDueDateOrder(order);
    setNewDueDate(order.debtDueDate || todayStr);
  };

  // Save new due date
  const handleSaveDueDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueDateOrder || !newDueDate) return;
    updateOrderDebtDueDate(dueDateOrder.id, newDueDate);
    setDueDateOrder(null);
  };

  // Generate Reminder Message
  const getReminderMessage = (order: Order) => {
    const remaining = formatVND(order.remainingAmount || 0);
    const dueDateFormatted = order.debtDueDate ? formatDateVI(order.debtDueDate) : 'hôm nay';
    return `Kính chào Anh/Chị ${order.customerName},\n\nCửa hàng ${storeInfo.name} xin gửi lời cảm ơn Quý khách đã mua sắm.\nBộ phận Kế toán xin phép nhắc lịch thanh toán cho đơn hàng ${order.orderCode}.\n\n- Số tiền cần thanh toán: ${remaining}\n- Hạn thanh toán: ${dueDateFormatted}\n\nQuý khách có thể chuyển khoản thanh toán theo thông tin:\n- Đơn vị thụ hưởng: ${storeInfo.name}\n- Số tài khoản: 0312345678 (MB Bank / Vietcombank)\n- Nội dung chuyển khoản: TT ${order.orderCode} - ${order.customerPhone}\n\nMọi thắc mắc xin vui lòng liên hệ hotline: ${storeInfo.phone}.\nXin chân thành cảm ơn Quý khách!`;
  };

  const handleCopyReminder = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedReminder(true);
    setTimeout(() => setCopiedReminder(false), 2000);
  };

  // --- CUSTOMER DEBT (SỔ NỢ THEO KHÁCH HÀNG & THU NỢ LẮC NHẮC) ---
  const [viewMode, setViewMode] = useState<'by_customer' | 'by_order'>('by_customer');
  const [customerFilter, setCustomerFilter] = useState<'with_debt' | 'all' | 'overdue' | 'settled'>('with_debt');
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [customerSort, setCustomerSort] = useState<'debt_desc' | 'due_date_asc' | 'orders_desc' | 'name_asc'>('debt_desc');

  // Customer Payment Modal
  const [customerPaymentModalOpen, setCustomerPaymentModalOpen] = useState<boolean>(false);
  const [selectedCustomerForPayment, setSelectedCustomerForPayment] = useState<CustomerDebtSummary | null>(null);
  const [customerPaymentAmount, setCustomerPaymentAmount] = useState<number>(0);
  const [customerPaymentMethod, setCustomerPaymentMethod] = useState<'bank_transfer' | 'cash' | 'card' | 'momo_vnpay'>('bank_transfer');
  const [customerPaymentNote, setCustomerPaymentNote] = useState<string>('');
  const [customerPaymentReceivedBy, setCustomerPaymentReceivedBy] = useState<string>('Kế toán bán hàng');
  const [customerPaymentDate, setCustomerPaymentDate] = useState<string>(todayStr);
  const [customerPaymentReceiptCode, setCustomerPaymentReceiptCode] = useState<string>('');
  const [custTxCode, setCustTxCode] = useState<string>('');
  const [custBankNotice, setCustBankNotice] = useState<string>('');
  const [custProofImages, setCustProofImages] = useState<Array<{ dataUrl: string; sizeText: string }>>([]);
  const [isCompressingCustProof, setIsCompressingCustProof] = useState<boolean>(false);
  const [customerPaymentSuccess, setCustomerPaymentSuccess] = useState<string | null>(null);
  const [previewProofImage, setPreviewProofImage] = useState<string | null>(null);

  // Customer Detail Modal
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<CustomerDebtSummary | null>(null);
  const [customerDetailTab, setCustomerDetailTab] = useState<'payments' | 'orders'>('payments');
  const [copiedZaloId, setCopiedZaloId] = useState<string | null>(null);

  // Computed Customer summaries
  const customerSummaries = useMemo(() => {
    return getCustomerDebtSummaries(orders);
  }, [orders]);

  // Customer stats
  const customerStats = useMemo(() => {
    let totalDebt = 0;
    let customersWithDebt = 0;
    let overdueAmount = 0;
    let overdueCustomers = 0;
    let totalCollected = 0;
    let fullySettledCount = 0;

    customerSummaries.forEach((c) => {
      totalDebt += c.totalRemainingDebt;
      totalCollected += c.totalPaid;
      if (c.totalRemainingDebt > 0) {
        customersWithDebt++;
        if (c.isOverdue) {
          overdueAmount += c.overdueAmount;
          overdueCustomers++;
        }
      } else {
        fullySettledCount++;
      }
    });

    return {
      totalDebt,
      customersWithDebt,
      overdueAmount,
      overdueCustomers,
      totalCollected,
      fullySettledCount,
      totalCustomers: customerSummaries.length,
    };
  }, [customerSummaries]);

  // Filtered & sorted customers
  const filteredCustomers = useMemo(() => {
    return customerSummaries
      .filter((c) => {
        if (customerFilter === 'with_debt' && c.totalRemainingDebt <= 0) return false;
        if (customerFilter === 'overdue' && !c.isOverdue) return false;
        if (customerFilter === 'settled' && c.totalRemainingDebt > 0) return false;

        if (customerSearch.trim()) {
          const q = customerSearch.toLowerCase();
          const matchName = (c.customerName || '').toLowerCase().includes(q);
          const matchPhone = (c.customerPhone || '').includes(q);
          const matchAddr = (c.customerAddress || '').toLowerCase().includes(q);
          if (!matchName && !matchPhone && !matchAddr) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (customerSort === 'debt_desc') {
          return b.totalRemainingDebt - a.totalRemainingDebt;
        } else if (customerSort === 'due_date_asc') {
          const dueA = a.earliestDueDate || '9999-99-99';
          const dueB = b.earliestDueDate || '9999-99-99';
          return dueA.localeCompare(dueB);
        } else if (customerSort === 'orders_desc') {
          return b.totalOrdersCount - a.totalOrdersCount;
        } else {
          return a.customerName.localeCompare(b.customerName);
        }
      });
  }, [customerSummaries, customerFilter, customerSearch, customerSort]);

  // FIFO Allocation preview for Customer Payment Modal
  const customerPaymentAllocationPreview = useMemo(() => {
    if (!selectedCustomerForPayment || customerPaymentAmount <= 0) return [];
    let unallocated = customerPaymentAmount;
    const unpaid = selectedCustomerForPayment.orders.filter((o) => (o.remainingAmount || 0) > 0);
    return unpaid.map((order) => {
      const remaining = order.remainingAmount || 0;
      const payForThis = Math.min(unallocated, remaining);
      unallocated -= payForThis;
      return {
        order,
        allocated: payForThis,
        remainingAfter: remaining - payForThis,
      };
    });
  }, [selectedCustomerForPayment, customerPaymentAmount]);

  const customerPaymentExcess = useMemo(() => {
    if (!selectedCustomerForPayment || customerPaymentAmount <= 0) return 0;
    return Math.max(0, customerPaymentAmount - selectedCustomerForPayment.totalRemainingDebt);
  }, [selectedCustomerForPayment, customerPaymentAmount]);

  // Open Customer Payment Modal
  const handleOpenCustomerPayment = (customer?: CustomerDebtSummary) => {
    const target = customer || filteredCustomers.find((c) => c.totalRemainingDebt > 0) || customerSummaries[0] || null;
    setSelectedCustomerForPayment(target);
    if (target) {
      const rem = target.totalRemainingDebt;
      setCustomerPaymentAmount(rem > 0 ? rem : 5000000);
      setCustomerPaymentNote(`Khách hàng ${target.customerName} thanh toán công nợ`);
      const sanitizedPhone = (target.customerPhone || 'KH').replace(/[^0-9]/g, '').slice(-4);
      setCustomerPaymentReceiptCode(`PT-KH${sanitizedPhone}-${Date.now().toString().slice(-4)}`);
    } else {
      setCustomerPaymentAmount(5000000);
      setCustomerPaymentNote('Thanh toán công nợ khách hàng');
      setCustomerPaymentReceiptCode(`PT-KH-${Date.now().toString().slice(-4)}`);
    }
    setCustomerPaymentDate(todayStr);
    setCustomerPaymentMethod('bank_transfer');
    setCustomerPaymentReceivedBy('Kế toán bán hàng');
    setCustTxCode('');
    setCustBankNotice('');
    setCustProofImages([]);
    setCustomerPaymentSuccess(null);
    setCustomerPaymentModalOpen(true);
  };

  // Compress & attach proof images (max 3 per receipt)
  const handleAttachProofFiles = async (files: FileList | File[] | null, target: 'order' | 'customer') => {
    if (!files || files.length === 0) return;
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;

    const currentList = target === 'order' ? paymentProofImages : custProofImages;
    const remainingSlots = 3 - currentList.length;
    if (remainingSlots <= 0) return;

    const selected = fileArr.slice(0, remainingSlots);
    if (target === 'order') setIsCompressingOrderProof(true);
    else setIsCompressingCustProof(true);

    try {
      const compressedItems: Array<{ dataUrl: string; sizeText: string }> = [];
      for (const file of selected) {
        const res = await compressImageFile(file, 1000, 1000, 0.72);
        compressedItems.push({
          dataUrl: res.dataUrl,
          sizeText: `${formatFileSize(res.compressedSize)} (giảm ${res.compressionRatio}%)`,
        });
      }

      if (target === 'order') {
        setPaymentProofImages((prev) => [...prev, ...compressedItems].slice(0, 3));
      } else {
        setCustProofImages((prev) => [...prev, ...compressedItems].slice(0, 3));
      }
    } catch (err) {
      console.error('Lỗi nén ảnh chứng từ:', err);
    } finally {
      if (target === 'order') setIsCompressingOrderProof(false);
      else setIsCompressingCustProof(false);
    }
  };

  // Support Ctrl+V pasting screenshots directly into payment modal
  const handlePasteProof = (e: React.ClipboardEvent, target: 'order' | 'customer') => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      handleAttachProofFiles(imageFiles, target);
    }
  };

  // Submit Customer Payment
  const handleConfirmCustomerPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerForPayment) return;
    if (customerPaymentAmount <= 0) {
      alert('Vui lòng nhập số tiền thanh toán lớn hơn 0!');
      return;
    }

    const record = recordCustomerDebtPayment({
      customerName: selectedCustomerForPayment.customerName,
      customerPhone: selectedCustomerForPayment.customerPhone,
      customerAddress: selectedCustomerForPayment.customerAddress,
      amount: customerPaymentAmount,
      paymentMethod: customerPaymentMethod,
      receivedBy: customerPaymentReceivedBy,
      note: customerPaymentNote,
      date: customerPaymentDate || todayStr,
      receiptCode: customerPaymentReceiptCode,
      bankTransactionCode: custTxCode.trim() || undefined,
      bankTransferNotice: custBankNotice.trim() || undefined,
      bankProofImages: custProofImages.length > 0 ? custProofImages.map((i) => i.dataUrl) : undefined,
    });

    if (record) {
      setCustomerPaymentSuccess(
        `Đã ghi nhận thu ${formatVND(customerPaymentAmount)} từ khách hàng ${selectedCustomerForPayment.customerName}. Hệ thống đã tự động cấn trừ ${record.paymentRecord.settledOrdersCount} đơn hàng!`
      );
      setTimeout(() => {
        setCustomerPaymentModalOpen(false);
        setCustomerPaymentSuccess(null);
        if (selectedCustomerDetail && selectedCustomerDetail.customerKey === selectedCustomerForPayment.customerKey) {
          const updatedSummaries = getCustomerDebtSummaries(orders);
          const updatedDetail = updatedSummaries.find((c) => c.customerKey === selectedCustomerDetail.customerKey);
          if (updatedDetail) setSelectedCustomerDetail(updatedDetail);
        }
      }, 1500);
    }
  };

  // Copy Zalo statement
  const handleCopyZaloStatement = (customer: CustomerDebtSummary) => {
    const text = exportCustomerDebtStatementAsText(customer, storeInfo);
    navigator.clipboard.writeText(text);
    setCopiedZaloId(customer.customerKey);
    setTimeout(() => setCopiedZaloId(null), 2500);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-blue-950 rounded-2xl p-6 text-white shadow-xl border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="flex items-center space-x-2 text-amber-400 font-bold text-xs tracking-wider uppercase mb-1">
            <Receipt className="w-4 h-4" />
            <span>Kế Toán & Đối Soát Công Nợ</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white flex items-center space-x-3">
            <span>Sổ Theo Dõi Công Nợ & Thu Hộ COD</span>
          </h1>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
            Quản lý chi tiết công nợ phải thu từ khách hàng, theo dõi các khoản nợ quá hạn, đối soát quyết toán tiền thu hộ COD từ nhân viên giao hàng và ghi nhận phiếu thu.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          {onNavigateToRevenue && (
            <button
              onClick={onNavigateToRevenue}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center space-x-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <TrendingUp className="w-4 h-4" />
              <span>Báo cáo doanh thu</span>
            </button>
          )}

          <button
            onClick={() => {
              if (viewMode === 'by_customer') {
                exportCustomerDebtListAsCsv(filteredCustomers);
              } else {
                exportDebtListAsCsv(filteredOrders);
              }
            }}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center space-x-2 shadow-md shadow-emerald-600/20 transition-all"
            title="Xuất Sổ Công Nợ Excel CSV"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Xuất file Excel CSV</span>
          </button>

          <button
            onClick={() => window.print()}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs px-3.5 py-2.5 rounded-xl flex items-center space-x-1.5 transition-all"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">In sổ nợ</span>
          </button>
        </div>
      </div>

      {/* View Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-2.5 rounded-2xl border border-slate-200 shadow-xs no-print">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setViewMode('by_customer')}
            className={`flex-1 sm:flex-none flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg text-xs font-black transition-all ${
              viewMode === 'by_customer'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>SỔ NỢ THEO KHÁCH HÀNG</span>
            {customerStats.customersWithDebt > 0 && (
              <span
                className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${
                  viewMode === 'by_customer'
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {customerStats.customersWithDebt}
              </span>
            )}
          </button>

          <button
            onClick={() => setViewMode('by_order')}
            className={`flex-1 sm:flex-none flex items-center justify-center space-x-2 px-4 py-2.5 rounded-lg text-xs font-black transition-all ${
              viewMode === 'by_order'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>CHI TIẾT TỪNG ĐƠN & COD SHIPPER</span>
          </button>
        </div>

        {viewMode === 'by_customer' && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleOpenCustomerPayment()}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center justify-center space-x-2 shadow-md shadow-emerald-600/25 transition-all hover:scale-[1.01] active:scale-[0.98]"
            >
              <PlusCircle className="w-4 h-4" />
              <span>+ Thu nợ khách hàng (Lắc nhắc / Gộp đơn)</span>
            </button>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* MODE 1: SỔ NỢ THEO KHÁCH HÀNG (CUSTOMER DEBT LEDGER)        */}
      {/* ============================================================ */}
      {viewMode === 'by_customer' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {/* Customer KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Debt */}
            <div
              onClick={() => setCustomerFilter('with_debt')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                customerFilter === 'with_debt'
                  ? 'bg-blue-50/70 border-blue-400 shadow-sm'
                  : 'bg-white border-slate-200 shadow-xs hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Tổng dư nợ khách hàng
                </span>
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <CreditCard className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-2xl font-black text-slate-900 mt-2">
                {formatVND(customerStats.totalDebt)}
              </h3>
              <p className="mt-2 text-xs font-bold text-blue-700">
                {customerStats.customersWithDebt} khách hàng đang còn nợ
              </p>
            </div>

            {/* Overdue Debt */}
            <div
              onClick={() => setCustomerFilter('overdue')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                customerFilter === 'overdue'
                  ? 'bg-rose-50 border-rose-400 shadow-sm'
                  : 'bg-white border-slate-200 shadow-xs hover:border-rose-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider flex items-center space-x-1">
                  <span>Nợ quá hạn</span>
                  {customerStats.overdueCustomers > 0 && (
                    <span className="bg-rose-600 text-white text-[10px] px-1.5 py-0.2 rounded-full">
                      {customerStats.overdueCustomers}
                    </span>
                  )}
                </span>
                <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-2xl font-black text-rose-600 mt-2">
                {formatVND(customerStats.overdueAmount)}
              </h3>
              <p className="mt-2 text-xs font-bold text-rose-600">
                {customerStats.overdueCustomers > 0
                  ? `${customerStats.overdueCustomers} khách quá hạn cần thu hồi ngay`
                  : 'Không có nợ quá hạn'}
              </p>
            </div>

            {/* Total Collected */}
            <div
              onClick={() => setCustomerFilter('settled')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                customerFilter === 'settled'
                  ? 'bg-emerald-50 border-emerald-400 shadow-sm'
                  : 'bg-white border-slate-200 shadow-xs hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                  Tổng đã thanh toán
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-2xl font-black text-emerald-600 mt-2">
                {formatVND(customerStats.totalCollected)}
              </h3>
              <p className="mt-2 text-xs text-slate-500">
                {customerStats.fullySettledCount} khách đã hết nợ 100%
              </p>
            </div>

            {/* Total Customers */}
            <div
              onClick={() => setCustomerFilter('all')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                customerFilter === 'all'
                  ? 'bg-indigo-50 border-indigo-400 shadow-sm'
                  : 'bg-white border-slate-200 shadow-xs hover:border-indigo-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Tổng số khách mua hàng
                </span>
                <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <h3 className="text-2xl font-black text-slate-900 mt-2">
                {customerStats.totalCustomers} khách
              </h3>
              <p className="mt-2 text-xs text-slate-500">
                Bao gồm cả khách nợ và đã tất toán
              </p>
            </div>
          </div>

          {/* Customer Filter & Search Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'with_debt', label: 'Đang có nợ', count: customerStats.customersWithDebt },
                  { id: 'overdue', label: 'Nợ quá hạn', count: customerStats.overdueCustomers, isAlert: true },
                  { id: 'settled', label: 'Đã hết nợ (0đ)', count: customerStats.fullySettledCount },
                  { id: 'all', label: 'Tất cả khách hàng', count: customerStats.totalCustomers },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setCustomerFilter(t.id as any)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 ${
                      customerFilter === t.id
                        ? t.isAlert
                          ? 'bg-rose-600 text-white shadow-xs shadow-rose-500/20'
                          : 'bg-blue-600 text-white shadow-xs shadow-blue-500/20'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`ml-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full ${
                        customerFilter === t.id
                          ? 'bg-white/20 text-white'
                          : t.isAlert
                          ? 'bg-rose-200 text-rose-800'
                          : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="text-xs font-medium text-slate-500">
                Hiển thị <span className="font-bold text-slate-800">{filteredCustomers.length}</span> khách hàng
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Tìm kiếm khách hàng
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Tìm theo tên khách hàng, số điện thoại, địa chỉ giao hàng..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500"
                  />
                  {customerSearch && (
                    <button
                      onClick={() => setCustomerSearch('')}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Sắp xếp danh sách
                </label>
                <select
                  value={customerSort}
                  onChange={(e) => setCustomerSort(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500"
                >
                  <option value="debt_desc">Dư nợ còn lại nhiều nhất</option>
                  <option value="due_date_asc">Hạn thanh toán sớm nhất</option>
                  <option value="orders_desc">Tổng số đơn hàng nhiều nhất</option>
                  <option value="name_asc">Tên khách hàng (A - Z)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Desktop Table & Mobile Cards */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center space-x-2">
                  <Users className="w-5 h-5 text-blue-600" />
                  <span>Sổ Theo Dõi Công Nợ Khách Hàng ({filteredCustomers.length})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Theo dõi dư nợ tổng hợp, hỗ trợ khách chuyển tiền lắc nhắc 5tr, 10tr cấn trừ nhiều đơn hàng
                </p>
              </div>

              <button
                onClick={() => handleOpenCustomerPayment()}
                className="no-print bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center space-x-1.5 shadow-xs transition-all"
              >
                <PlusCircle className="w-4 h-4" />
                <span>+ Lập phiếu thu nợ</span>
              </button>
            </div>

            {/* Desktop Table (hidden on small mobile) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 text-[11px]">
                    <th className="py-3 px-4">Khách hàng & Liên hệ</th>
                    <th className="py-3 px-3 text-center">Số đơn</th>
                    <th className="py-3 px-3 text-right">Tổng mua hàng</th>
                    <th className="py-3 px-3 text-right">Đã thanh toán</th>
                    <th className="py-3 px-4 text-right">Dư nợ còn lại</th>
                    <th className="py-3 px-3 text-center">Hạn nợ</th>
                    <th className="py-3 px-3">Lần nộp gần nhất</th>
                    <th className="py-3 px-4 text-center no-print">Thao tác thu nợ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomers.length > 0 ? (
                    filteredCustomers.map((cust) => {
                      const hasDebt = cust.totalRemainingDebt > 0;
                      return (
                        <tr
                          key={cust.customerKey}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            cust.isOverdue ? 'bg-rose-50/30' : ''
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-slate-900 flex items-center space-x-1.5">
                              <span>{cust.customerName}</span>
                            </div>
                            <div className="flex items-center space-x-2 mt-0.5">
                              <a
                                href={`tel:${cust.customerPhone}`}
                                className="text-blue-600 hover:underline font-mono text-[11px] flex items-center space-x-1"
                              >
                                <Phone className="w-3 h-3 text-blue-500 inline" />
                                <span>{cust.customerPhone}</span>
                              </a>
                            </div>
                            {cust.customerAddress && (
                              <p className="text-[10px] text-slate-400 truncate max-w-xs mt-0.5">
                                {cust.customerAddress}
                              </p>
                            )}
                          </td>

                          <td className="py-3 px-3 text-center">
                            <span className="font-bold text-slate-800">
                              {cust.totalOrdersCount} đơn
                            </span>
                            {cust.unpaidOrdersCount > 0 ? (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-1.5 py-0.2 rounded block mt-0.5">
                                {cust.unpaidOrdersCount} đơn nợ
                              </span>
                            ) : (
                              <span className="text-[10px] text-emerald-600 block mt-0.5">
                                Hết nợ
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right font-medium text-slate-800">
                            {formatVND(cust.totalOrderValue)}
                          </td>

                          <td className="py-3 px-3 text-right font-bold text-emerald-600">
                            <div>{formatVND(cust.totalPaid)}</div>
                            {cust.payments.length > 0 && (
                              <button
                                onClick={() => {
                                  setSelectedCustomerDetail(cust);
                                  setCustomerDetailTab('payments');
                                }}
                                className="text-[10px] text-blue-600 hover:underline flex items-center justify-end gap-1 ml-auto mt-0.5"
                              >
                                {cust.payments.some(
                                  (p) => (p.bankProofImages && p.bankProofImages.length > 0) || !!p.bankTransferNotice || !!p.bankTransactionCode
                                ) && <Paperclip className="w-3 h-3 text-emerald-600" />}
                                <span>{cust.payments.length} lần nộp tiền</span>
                              </button>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            {hasDebt ? (
                              <div className="inline-block bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                                <span className="text-sm font-black text-amber-700 block">
                                  {formatVND(cust.totalRemainingDebt)}
                                </span>
                                {cust.isOverdue && (
                                  <span className="text-[10px] font-bold text-rose-600 block">
                                    Quá hạn: {formatVND(cust.overdueAmount)}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center text-emerald-600 font-extrabold text-xs">
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                Hết nợ
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-center">
                            {hasDebt && cust.earliestDueDate ? (
                              <div>
                                <span className="font-bold text-slate-700">
                                  {formatDateVI(cust.earliestDueDate)}
                                </span>
                                {cust.isOverdue && (
                                  <span className="bg-rose-100 text-rose-800 text-[10px] font-bold px-1.5 py-0.2 rounded border border-rose-200 block mt-0.5">
                                    Quá hạn!
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">—</span>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            {cust.lastPaymentDate ? (
                              <div>
                                <div className="font-bold text-emerald-700">
                                  +{formatVND(cust.lastPaymentAmount || 0)}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {formatDateVI(cust.lastPaymentDate.slice(0, 10))}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">Chưa có</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-center no-print whitespace-nowrap">
                            <div className="flex items-center justify-center space-x-1.5">
                              {/* Collect Debt Button */}
                              {hasDebt && (
                                <button
                                  onClick={() => handleOpenCustomerPayment(cust)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] shadow-xs flex items-center space-x-1 transition-colors"
                                  title="Ghi nhận khách trả nợ lắc nhắc / gộp đơn"
                                >
                                  <PlusCircle className="w-3.5 h-3.5" />
                                  <span>Thu nợ</span>
                                </button>
                              )}

                              {/* Detail & History Button */}
                              <button
                                onClick={() => {
                                  setSelectedCustomerDetail(cust);
                                  setCustomerDetailTab('payments');
                                }}
                                className="bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold px-2.5 py-1.5 rounded-lg text-[11px] flex items-center space-x-1 transition-colors"
                                title="Xem sổ nợ chi tiết & các lần nộp"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Chi tiết</span>
                              </button>

                              {/* Copy Zalo Statement */}
                              <button
                                onClick={() => handleCopyZaloStatement(cust)}
                                className={`font-bold px-2.5 py-1.5 rounded-lg text-[11px] flex items-center space-x-1 transition-colors ${
                                  copiedZaloId === cust.customerKey
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700'
                                }`}
                                title="Sao chép sao kê công nợ gửi Zalo"
                              >
                                {copiedZaloId === cust.customerKey ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Đã chép!</span>
                                  </>
                                ) : (
                                  <>
                                    <Share2 className="w-3.5 h-3.5" />
                                    <span>Zalo</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Không có khách hàng nào phù hợp với bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (Shown on mobile screens) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredCustomers.length > 0 ? (
                filteredCustomers.map((cust) => {
                  const hasDebt = cust.totalRemainingDebt > 0;
                  return (
                    <div
                      key={cust.customerKey}
                      className={`p-4 space-y-3 ${cust.isOverdue ? 'bg-rose-50/20' : ''}`}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-extrabold text-slate-900 text-sm">
                            {cust.customerName}
                          </h4>
                          <a
                            href={`tel:${cust.customerPhone}`}
                            className="text-blue-600 font-mono text-xs flex items-center space-x-1 mt-0.5"
                          >
                            <Phone className="w-3 h-3 inline text-blue-500" />
                            <span>{cust.customerPhone}</span>
                          </a>
                          {cust.customerAddress && (
                            <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                              {cust.customerAddress}
                            </p>
                          )}
                        </div>

                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block">DƯ NỢ CÒN LẠI</span>
                          <span
                            className={`text-base font-black ${
                              hasDebt ? 'text-amber-600' : 'text-emerald-600'
                            }`}
                          >
                            {hasDebt ? formatVND(cust.totalRemainingDebt) : 'Hết nợ'}
                          </span>
                        </div>
                      </div>

                      {/* Financial info pills */}
                      <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs">
                        <div>
                          <span className="text-slate-400 text-[10px] block">Tổng tiền mua ({cust.totalOrdersCount} đơn)</span>
                          <span className="font-bold text-slate-800">{formatVND(cust.totalOrderValue)}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 text-[10px] block">Đã thanh toán</span>
                          <span className="font-bold text-emerald-600">{formatVND(cust.totalPaid)}</span>
                        </div>
                      </div>

                      {/* Overdue alert if any */}
                      {cust.isOverdue && (
                        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-bold p-2 rounded-lg flex items-center justify-between">
                          <span>Quá hạn thanh toán!</span>
                          <span>{formatVND(cust.overdueAmount)}</span>
                        </div>
                      )}

                      {/* Action buttons */}
                      <div className="flex flex-wrap gap-2 pt-1 no-print">
                        {hasDebt && (
                          <button
                            onClick={() => handleOpenCustomerPayment(cust)}
                            className="flex-1 bg-emerald-600 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center space-x-1 shadow-xs"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>Thu nợ</span>
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setSelectedCustomerDetail(cust);
                            setCustomerDetailTab('payments');
                          }}
                          className="flex-1 bg-blue-50 text-blue-700 font-bold py-2 rounded-xl text-xs flex items-center justify-center space-x-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Sổ nợ</span>
                        </button>

                        <button
                          onClick={() => handleCopyZaloStatement(cust)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1 ${
                            copiedZaloId === cust.customerKey
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {copiedZaloId === cust.customerKey ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                          <span>Zalo</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-6 text-center text-slate-400 text-xs">
                  Không có khách hàng nào phù hợp với bộ lọc.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODE 2: CHI TIẾT THEO TỪNG ĐƠN HÀNG & COD SHIPPER           */}
      {/* ============================================================ */}
      {viewMode === 'by_order' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* KPI Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Receivables */}
        <div
          onClick={() => setActiveTab('all_debt')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'all_debt'
              ? 'bg-blue-50/70 border-blue-400 shadow-sm'
              : 'bg-white border-slate-200 shadow-xs hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Tổng công nợ phải thu
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-black text-slate-900 mt-2">
            {formatVND(stats.totalReceivables)}
          </h3>
          <p className="mt-2 text-xs text-slate-500">
            Từ tất cả đơn hàng đang còn nợ
          </p>
        </div>

        {/* Overdue Debt */}
        <div
          onClick={() => setActiveTab('overdue')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'overdue'
              ? 'bg-rose-50 border-rose-400 shadow-sm'
              : 'bg-white border-slate-200 shadow-xs hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider flex items-center space-x-1">
              <span>Công nợ quá hạn</span>
              {stats.overdueCount > 0 && (
                <span className="bg-rose-600 text-white text-[10px] px-1.5 py-0.2 rounded-full">
                  {stats.overdueCount}
                </span>
              )}
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-black text-rose-600 mt-2">
            {formatVND(stats.overdueAmount)}
          </h3>
          <p className="mt-2 text-xs font-bold text-rose-600">
            {stats.overdueCount > 0 ? `${stats.overdueCount} đơn quá hạn cần thu hồi ngay` : 'Không có nợ quá hạn'}
          </p>
        </div>

        {/* Shipper Holding COD */}
        <div
          onClick={() => setActiveTab('shipper_pending')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'shipper_pending'
              ? 'bg-amber-50 border-amber-400 shadow-sm'
              : 'bg-white border-slate-200 shadow-xs hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider flex items-center space-x-1">
              <span>COD Shipper giữ</span>
              {stats.shipperCodCount > 0 && (
                <span className="bg-amber-600 text-white text-[10px] px-1.5 py-0.2 rounded-full">
                  {stats.shipperCodCount}
                </span>
              )}
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-black text-amber-600 mt-2">
            {formatVND(stats.shipperCodAmount)}
          </h3>
          <p className="mt-2 text-xs text-amber-800 font-bold">
            {stats.shipperCodCount} đơn giao xong chưa nộp quỹ
          </p>
        </div>

        {/* Collected Total */}
        <div
          onClick={() => setActiveTab('fully_paid')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer ${
            activeTab === 'fully_paid'
              ? 'bg-emerald-50 border-emerald-400 shadow-sm'
              : 'bg-white border-slate-200 shadow-xs hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
              Đã thu & Tất toán
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl font-black text-emerald-600 mt-2">
            {formatVND(stats.totalCollected)}
          </h3>
          <p className="mt-2 text-xs text-slate-500">
            {stats.fullyPaidCount} đơn đã thanh toán đủ 100%
          </p>
        </div>
      </div>

      {/* Tabs and Filter Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 no-print">
        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all_debt', label: 'Tất cả công nợ', count: null },
              { id: 'overdue', label: 'Nợ quá hạn', count: stats.overdueCount, isAlert: true },
              { id: 'shipper_pending', label: 'Shipper giữ COD', count: stats.shipperCodCount, isWarn: true },
              { id: 'fully_paid', label: 'Đã tất toán đủ (100%)', count: stats.fullyPaidCount },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as DebtTabType)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 ${
                  activeTab === t.id
                    ? t.isAlert
                      ? 'bg-rose-600 text-white shadow-xs shadow-rose-500/20'
                      : t.isWarn
                      ? 'bg-amber-600 text-white shadow-xs shadow-amber-500/20'
                      : 'bg-blue-600 text-white shadow-xs shadow-blue-500/20'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{t.label}</span>
                {t.count !== null && t.count > 0 && (
                  <span
                    className={`ml-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full ${
                      activeTab === t.id
                        ? 'bg-white/20 text-white'
                        : t.isAlert
                        ? 'bg-rose-200 text-rose-800'
                        : t.isWarn
                        ? 'bg-amber-200 text-amber-800'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Batch Shipper COD Action */}
          {activeTab === 'shipper_pending' && selectedCodIds.length > 0 && (
            <button
              onClick={handleBatchSettleCod}
              disabled={batchSettling}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center space-x-1.5 shadow-md shadow-emerald-600/20 transition-all"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Quyết toán {selectedCodIds.length} đơn đã chọn</span>
            </button>
          )}
        </div>

        {/* Filter Controls Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search Box */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Tìm khách hàng / Mã đơn / SĐT
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Nhập tên, số điện thoại, mã đơn..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Shipper Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Shipper phụ trách
            </label>
            <select
              value={selectedShipperFilter}
              onChange={(e) => setSelectedShipperFilter(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tất cả nhân viên giao hàng</option>
              {staffList
                .filter((s) => s.role === 'Delivery')
                .map((s) => (
                  <option key={s.id} value={s.employeeId}>
                    {s.employeeId} - {s.employeeName}
                  </option>
                ))}
            </select>
          </div>

          {/* Staff Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Nhân viên bán hàng
            </label>
            <select
              value={selectedStaffFilter}
              onChange={(e) => setSelectedStaffFilter(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Tất cả nhân viên kinh doanh</option>
              {staffList
                .filter((s) => s.role === 'Sales' || s.role === 'Admin')
                .map((s) => (
                  <option key={s.id} value={s.employeeId}>
                    {s.employeeId} - {s.employeeName}
                  </option>
                ))}
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Sắp xếp theo
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500"
            >
              <option value="debt_desc">Số tiền nợ nhiều nhất</option>
              <option value="due_date_asc">Hạn thanh toán gần nhất</option>
              <option value="date_desc">Ngày lên đơn mới nhất</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Debt Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center space-x-2">
              <Receipt className="w-5 h-5 text-blue-600" />
              <span>Danh Sách Đối Soát & Theo Dõi Công Nợ ({filteredOrders.length} đơn)</span>
            </h3>
            <p className="text-xs text-slate-500">
              Ghi nhận các khoản thanh toán một phần, tất toán công nợ và quyết toán tiền mặt từ shipper
            </p>
          </div>

          {/* Quick select all for batch COD settlement */}
          {activeTab === 'shipper_pending' && filteredOrders.length > 0 && (
            <div className="flex items-center space-x-2 text-xs font-bold text-slate-600 no-print">
              <button
                onClick={() => {
                  if (selectedCodIds.length === filteredOrders.length) {
                    setSelectedCodIds([]);
                  } else {
                    setSelectedCodIds(filteredOrders.map((o) => o.id));
                  }
                }}
                className="hover:text-blue-600 underline"
              >
                {selectedCodIds.length === filteredOrders.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả đơn'}
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 text-[11px]">
                {activeTab === 'shipper_pending' && (
                  <th className="py-3 px-3 text-center no-print w-10">
                    <input
                      type="checkbox"
                      checked={filteredOrders.length > 0 && selectedCodIds.length === filteredOrders.length}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedCodIds(filteredOrders.map((o) => o.id));
                        else setSelectedCodIds([]);
                      }}
                      className="rounded text-blue-600"
                    />
                  </th>
                )}
                <th className="py-3 px-4">Mã đơn & Ngày</th>
                <th className="py-3 px-4">Khách hàng & SĐT</th>
                <th className="py-3 px-3">Shipper / NV Bán</th>
                <th className="py-3 px-3 text-right">Tổng giá trị</th>
                <th className="py-3 px-3 text-right">Đã thanh toán</th>
                <th className="py-3 px-4 text-right">Còn nợ (Phải thu)</th>
                <th className="py-3 px-3 text-center">Hạn trả nợ</th>
                <th className="py-3 px-3 text-center">Trạng thái COD</th>
                <th className="py-3 px-4 text-center no-print">Thao tác nghiệp vụ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length > 0 ? (
                filteredOrders.map((order) => {
                  const remaining = order.remainingAmount || 0;
                  const isDelivered = order.status === 'delivered' || order.status === 'completed';
                  const isOverdue = remaining > 0 && !!order.debtDueDate && order.debtDueDate < todayStr;
                  const isChecked = selectedCodIds.includes(order.id);

                  // Calculate days overdue or remaining
                  let dueDateBadge = null;
                  if (remaining > 0 && order.debtDueDate) {
                    const dueTime = new Date(order.debtDueDate).getTime();
                    const nowTime = new Date(todayStr).getTime();
                    const diffDays = Math.round((dueTime - nowTime) / (1000 * 3600 * 24));

                    if (diffDays < 0) {
                      dueDateBadge = (
                        <span className="bg-rose-100 text-rose-800 text-[10px] font-bold px-2 py-0.5 rounded border border-rose-200 block mt-1">
                          Quá hạn {Math.abs(diffDays)} ngày!
                        </span>
                      );
                    } else if (diffDays === 0) {
                      dueDateBadge = (
                        <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-200 block mt-1">
                          Hôm nay đến hạn
                        </span>
                      );
                    } else {
                      dueDateBadge = (
                        <span className="bg-slate-100 text-slate-600 text-[10px] px-2 py-0.5 rounded block mt-1">
                          Còn {diffDays} ngày
                        </span>
                      );
                    }
                  }

                  return (
                    <tr
                      key={order.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isOverdue ? 'bg-rose-50/30' : ''
                      }`}
                    >
                      {activeTab === 'shipper_pending' && (
                        <td className="py-3 px-3 text-center no-print">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedCodIds([...selectedCodIds, order.id]);
                              else setSelectedCodIds(selectedCodIds.filter((id) => id !== order.id));
                            }}
                            className="rounded text-blue-600"
                          />
                        </td>
                      )}

                      <td className="py-3 px-4">
                        <div className="font-extrabold text-blue-600 font-mono">
                          {order.orderCode}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatDateVI(order.createdAt)}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{order.customerName}</p>
                        <p className="text-[11px] text-slate-600 font-mono">{order.customerPhone}</p>
                        <p className="text-[10px] text-slate-400 truncate max-w-xs">{order.deliveryAddress}</p>
                      </td>

                      <td className="py-3 px-3">
                        <p className="font-bold text-slate-800">
                          {order.deliveryStaffName ? (
                            <span className="flex items-center space-x-1">
                              <Truck className="w-3 h-3 text-blue-600 inline" />
                              <span>{order.deliveryStaffName}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Chưa giao</span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          NV bán: <span className="font-mono font-bold text-slate-700">{order.employeeId}</span>
                        </p>
                      </td>

                      <td className="py-3 px-3 text-right font-medium text-slate-800">
                        {formatVND(order.totalAmount)}
                      </td>

                      <td className="py-3 px-3 text-right">
                        <span className="font-bold text-emerald-600">
                          {formatVND(order.prepaidAmount || 0)}
                        </span>
                        {order.paymentLogs && order.paymentLogs.length > 0 && (
                          <button
                            onClick={() => setHistoryOrder(order)}
                            className="block text-[10px] text-blue-600 underline text-right ml-auto"
                            title="Xem phiếu thu"
                          >
                            {order.paymentLogs.length} phiếu thu
                          </button>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {remaining > 0 ? (
                          <div className="inline-block bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                            <span className="text-sm font-black text-amber-700 block">
                              {formatVND(remaining)}
                            </span>
                            <span className="text-[10px] font-bold text-amber-600">
                              (Chưa thanh toán)
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center text-emerald-600 font-extrabold text-xs">
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                            Đã tất toán
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        {remaining > 0 ? (
                          <div>
                            <span className="font-bold text-slate-700">
                              {order.debtDueDate ? formatDateVI(order.debtDueDate) : 'Chưa đặt hẹn'}
                            </span>
                            {dueDateBadge}
                            <button
                              onClick={() => handleOpenDueDateModal(order)}
                              className="text-[10px] text-blue-600 hover:text-blue-800 underline block mt-0.5 no-print"
                            >
                              Đổi hạn
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        {isDelivered ? (
                          order.codSettledToShop ? (
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200 inline-block">
                              Đã nộp quỹ
                            </span>
                          ) : (
                            <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-amber-200 inline-block">
                              Shipper đang giữ
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400 text-[10px]">Chưa giao</span>
                        )}
                      </td>

                      {/* Operations / Actions */}
                      <td className="py-3 px-4 text-center no-print whitespace-nowrap">
                        <div className="flex items-center justify-center space-x-1.5">
                          {/* Record Payment Button */}
                          {remaining > 0 && (
                            <button
                              onClick={() => handleOpenPayment(order)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] shadow-xs flex items-center space-x-1 transition-colors"
                              title="Ghi nhận thanh toán / thu nợ"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                              <span>Thu nợ</span>
                            </button>
                          )}

                          {/* Shipper Settle COD Button */}
                          {isDelivered && !order.codSettledToShop && remaining > 0 && (
                            <button
                              onClick={() => handleSettleCod(order)}
                              className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] shadow-xs flex items-center space-x-1 transition-colors"
                              title="Quyết toán tiền Shipper nộp"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Nộp COD</span>
                            </button>
                          )}

                          {/* Reminder button */}
                          {remaining > 0 && (
                            <button
                              onClick={() => setReminderOrder(order)}
                              className="bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-700 font-bold px-2 py-1.5 rounded-lg text-[11px] transition-colors"
                              title="Soạn tin nhắc nợ"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Order Detail Button */}
                          {onViewOrderDetail && (
                            <button
                              onClick={() => onViewOrderDetail(order)}
                              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors"
                              title="Xem chi tiết đơn"
                            >
                              Chi tiết
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    Không có đơn hàng công nợ nào phù hợp với bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>
      )}

      {/* --- MODAL 1: GHI NHẬN THU NỢ (RECORD PAYMENT MODAL) --- */}
      {paymentModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-0.5 rounded tracking-wider uppercase">
                  Phiếu Thu Tiền / Thu Nợ
                </span>
                <h3 className="font-extrabold text-base mt-1">
                  Ghi Nhận Thanh Toán - Đơn: {paymentModalOrder.orderCode}
                </h3>
              </div>
              <button
                onClick={() => setPaymentModalOrder(null)}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleConfirmPayment} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Order Info Summary */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Khách hàng:</span>
                  <span className="font-bold text-slate-900">
                    {paymentModalOrder.customerName} ({paymentModalOrder.customerPhone})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Tổng giá trị đơn:</span>
                  <span className="font-bold text-slate-900">
                    {formatVND(paymentModalOrder.totalAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Đã thanh toán trước đó:</span>
                  <span className="font-bold text-emerald-600">
                    {formatVND(paymentModalOrder.prepaidAmount || 0)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                  <span className="text-amber-700">Số tiền còn nợ hiện tại:</span>
                  <span className="text-amber-700 text-sm font-extrabold">
                    {formatVND(paymentModalOrder.remainingAmount || 0)}
                  </span>
                </div>
              </div>

              {/* Amount Input with Quick Suggestion */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Số tiền thực thu đợt này (VNĐ) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  min="1000"
                  max={paymentModalOrder.remainingAmount || paymentModalOrder.totalAmount}
                  step="1000"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(Number(e.target.value) || 0)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-base font-black text-emerald-700 focus:ring-2 focus:ring-emerald-500"
                  required
                />

                {/* Quick button to pay full remaining */}
                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(paymentModalOrder.remainingAmount || 0)}
                    className="text-[11px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg"
                  >
                    Thu hết toàn bộ ({formatVND(paymentModalOrder.remainingAmount || 0)})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentAmount(Math.round((paymentModalOrder.remainingAmount || 0) / 2))
                    }
                    className="text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 px-2.5 py-1 rounded-lg"
                  >
                    Thu 50%
                  </button>
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Hình thức thanh toán
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500"
                >
                  <option value="cash">Tiền mặt tại quầy / Shipper nộp tiền mặt</option>
                  <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                  <option value="card">Quẹt thẻ POS</option>
                  <option value="momo_vnpay">Ví điện tử Momo / VNPay</option>
                </select>
              </div>

              {/* Receipt Code & Receiver */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mã phiếu thu</label>
                  <input
                    type="text"
                    value={paymentReceiptCode}
                    onChange={(e) => setPaymentReceiptCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Người thu tiền</label>
                  <input
                    type="text"
                    value={paymentReceivedBy}
                    onChange={(e) => setPaymentReceivedBy(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              {/* Note */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Ghi chú thu tiền</label>
                <textarea
                  rows={2}
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="Ghi chú thêm về lần thu nợ này..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:bg-white"
                />
              </div>

              {/* Chứng từ đối chiếu: Mã GD / Tin nhắn biến động số dư / Ảnh Ủy nhiệm chi */}
              <div
                onPaste={(e) => handlePasteProof(e, 'order')}
                className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-blue-900 flex items-center space-x-1.5">
                    <FileCheck2 className="w-4 h-4 text-blue-600" />
                    <span>Chứng từ làm chứng (Ảnh UNC / Tin nhắn báo có)</span>
                  </span>
                  <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded">
                    Tự nén ~45KB/ảnh
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Mã giao dịch ngân hàng (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={paymentTxCode}
                    onChange={(e) => setPaymentTxCode(e.target.value)}
                    placeholder="VD: FT26315892014 hoặc số tham chiếu..."
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Dán tin nhắn biến động số dư / Thông báo nhận tiền (SMS / App)
                  </label>
                  <textarea
                    rows={2}
                    value={paymentBankNotice}
                    onChange={(e) => setPaymentBankNotice(e.target.value)}
                    placeholder="Dán tin nhắn ngân hàng báo có tại đây (VD: TK 0312... +10,000,000 VND luc 14:20...)"
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Ảnh chụp Ủy nhiệm chi / Biên lai CK (tối đa 3 ảnh — hỗ trợ dán Ctrl+V)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {paymentProofImages.map((img, i) => (
                      <div key={i} className="relative group w-20 h-20 rounded-xl overflow-hidden border border-blue-300 bg-white shadow-2xs">
                        <img
                          src={img.dataUrl}
                          alt={`UNC ${i + 1}`}
                          onClick={() => setPreviewProofImage(img.dataUrl)}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => setPaymentProofImages((prev) => prev.filter((_, idx) => idx !== i))}
                          className="absolute top-1 right-1 bg-rose-600 text-white rounded-full p-0.5 shadow"
                          title="Xóa ảnh này"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[9px] text-center py-0.5 truncate px-1">
                          {img.sizeText.split(' ')[0]} {img.sizeText.split(' ')[1]}
                        </span>
                      </div>
                    ))}

                    {paymentProofImages.length < 3 && (
                      <label className="w-24 h-20 border-2 border-dashed border-blue-300 hover:border-blue-500 bg-white hover:bg-blue-50/50 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-colors text-center p-1">
                        {isCompressingOrderProof ? (
                          <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
                        ) : (
                          <>
                            <ImagePlus className="w-5 h-5 text-blue-600 mb-1" />
                            <span className="text-[10px] font-bold text-blue-700 leading-tight">
                              Thêm ảnh UNC
                            </span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            handleAttachProofFiles(e.target.files, 'order');
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-slate-200 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalOrder(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-md shadow-emerald-600/30 flex items-center space-x-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Xác nhận thu {formatVND(paymentAmount)}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL 2: SOẠN TIN NHẮN NHẮC NỢ (DEBT REMINDER MODAL) --- */}
      {reminderOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold bg-blue-600 text-white px-2 py-0.5 rounded tracking-wider uppercase">
                  Nhắc Nợ Khách Hàng
                </span>
                <h3 className="font-extrabold text-base mt-1">
                  Mẫu Tin Nhắn Nhắc Lịch Thanh Toán
                </h3>
              </div>
              <button
                onClick={() => setReminderOrder(null)}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="bg-blue-50 p-3 rounded-xl border border-blue-200 text-blue-900 font-medium">
                Mẫu tin nhắn nhắc nợ lịch sự, chuyên nghiệp kèm số tài khoản cửa hàng và thông tin đơn hàng đã được tạo sẵn bên dưới.
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nội dung tin nhắn:</label>
                <textarea
                  readOnly
                  rows={10}
                  value={getReminderMessage(reminderOrder)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-slate-800 text-xs leading-relaxed focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center space-x-2">
                  <a
                    href={`tel:${reminderOrder.customerPhone}`}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-2 rounded-xl flex items-center space-x-1.5 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Gọi {reminderOrder.customerPhone}</span>
                  </a>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleCopyReminder(getReminderMessage(reminderOrder))}
                    className={`font-bold px-4 py-2 rounded-xl flex items-center space-x-1.5 transition-all ${
                      copiedReminder
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-500/20'
                    }`}
                  >
                    {copiedReminder ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Đã sao chép!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Sao chép tin nhắn</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL 3: ĐỔI HẠN NỢ (DUE DATE MODAL) --- */}
      {dueDateOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-extrabold text-sm">Gia Hạn / Đổi Ngày Hẹn Trả Nợ</h3>
              <button onClick={() => setDueDateOrder(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDueDate} className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                Đơn hàng: <span className="font-bold text-slate-900">{dueDateOrder.orderCode}</span> ({dueDateOrder.customerName})
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Ngày hẹn thanh toán mới:</label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 font-bold text-slate-900"
                  required
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + 3);
                    setNewDueDate(d.toISOString().slice(0, 10));
                  }}
                  className="bg-slate-100 text-slate-700 px-2 py-1 rounded-lg font-bold"
                >
                  +3 ngày
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + 7);
                    setNewDueDate(d.toISOString().slice(0, 10));
                  }}
                  className="bg-slate-100 text-slate-700 px-2 py-1 rounded-lg font-bold"
                >
                  +7 ngày
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + 15);
                    setNewDueDate(d.toISOString().slice(0, 10));
                  }}
                  className="bg-slate-100 text-slate-700 px-2 py-1 rounded-lg font-bold"
                >
                  +15 ngày
                </button>
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setDueDateOrder(null)}
                  className="px-3 py-1.5 font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 font-bold bg-blue-600 hover:bg-blue-500 text-white rounded-lg shadow-xs"
                >
                  Lưu hạn nợ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL 4: LỊCH SỬ PHIẾU THU TIỀN (PAYMENT LOGS MODAL) --- */}
      {historyOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-0.5 rounded tracking-wider uppercase">
                  Lịch Sử Phiếu Thu
                </span>
                <h3 className="font-extrabold text-base mt-1">
                  Đơn Hàng: {historyOrder.orderCode}
                </h3>
              </div>
              <button onClick={() => setHistoryOrder(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="flex justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Khách hàng:</span>
                  <span className="font-extrabold text-slate-900">{historyOrder.customerName}</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block">Tổng đã thu:</span>
                  <span className="font-extrabold text-emerald-600 text-sm">
                    {formatVND(historyOrder.prepaidAmount || 0)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-extrabold text-slate-800">Danh sách các phiếu thu tiền:</h4>
                {historyOrder.paymentLogs && historyOrder.paymentLogs.length > 0 ? (
                  historyOrder.paymentLogs.map((log, idx) => (
                    <div
                      key={log.id || idx}
                      className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1"
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-blue-700 font-mono">
                          {log.receiptCode || `PT-00${idx + 1}`}
                        </span>
                        <span className="font-black text-emerald-700 text-xs">
                          +{formatVND(log.amount)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-500 text-[10px]">
                        <span>Hình thức: {log.method}</span>
                        <span>{formatDateTimeVI(log.date)}</span>
                      </div>
                      {log.note && <p className="text-slate-700 italic text-[11px] pt-1">"{log.note}"</p>}
                      {log.bankTransactionCode && (
                        <div className="text-[10px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded inline-block mt-1">
                          Mã GD: {log.bankTransactionCode}
                        </div>
                      )}
                      {log.bankTransferNotice && (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2 mt-1 text-[11px] text-emerald-900">
                          <span className="font-bold text-[10px] text-emerald-700 block uppercase mb-0.5">
                            Tin nhắn báo nhận tiền:
                          </span>
                          <p className="whitespace-pre-wrap font-mono text-[10px]">{log.bankTransferNotice}</p>
                        </div>
                      )}
                      {log.bankProofImages && log.bankProofImages.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-1.5">
                          {log.bankProofImages.map((imgUrl, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setPreviewProofImage(imgUrl)}
                              className="relative group w-16 h-16 rounded-lg overflow-hidden border border-slate-300 hover:border-blue-500 transition-all"
                              title="Bấm để phóng to ảnh chứng từ"
                            >
                              <img src={imgUrl} alt={`Chứng từ ${i + 1}`} className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                <ZoomIn className="w-4 h-4 text-white" />
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      <p className="text-[10px] text-slate-400">
                        Người lập phiếu: <span className="font-bold text-slate-600">{log.receivedBy}</span>
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-slate-400 italic">Chưa có phiếu thu chi tiết.</p>
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => setHistoryOrder(null)}
                  className="px-4 py-2 font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL 5: THU NỢ KHÁCH HÀNG (LẮC NHẮC / NHIỀU ĐƠN) --- */}
      {customerPaymentModalOpen && selectedCustomerForPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-6">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-0.5 rounded tracking-wider uppercase">
                  Phiếu Thu Nợ Khách Hàng
                </span>
                <h3 className="font-extrabold text-base mt-1 flex items-center space-x-2">
                  <Banknote className="w-5 h-5 text-emerald-400" />
                  <span>Thu Tiền Lắc Nhắc & Cấn Trừ Đơn Hàng</span>
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Tự động cấn trừ theo thứ tự các đơn cũ nhất đến mới nhất (FIFO)
                </p>
              </div>
              <button
                onClick={() => setCustomerPaymentModalOpen(false)}
                className="text-slate-400 hover:text-white transition-colors p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body / Form */}
            <form onSubmit={handleConfirmCustomerPayment} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Customer Selector if multiple customers */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Chọn khách hàng nộp tiền
                </label>
                <select
                  value={selectedCustomerForPayment.customerKey}
                  onChange={(e) => {
                    const found = customerSummaries.find((c) => c.customerKey === e.target.value);
                    if (found) {
                      setSelectedCustomerForPayment(found);
                      setCustomerPaymentAmount(found.totalRemainingDebt > 0 ? found.totalRemainingDebt : 5000000);
                      setCustomerPaymentNote(`Khách hàng ${found.customerName} thanh toán công nợ`);
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  {customerSummaries.map((c) => (
                    <option key={c.customerKey} value={c.customerKey}>
                      {c.customerName} - {c.customerPhone} ({c.totalRemainingDebt > 0 ? `Còn nợ: ${formatVND(c.totalRemainingDebt)}` : 'Hết nợ'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Customer Summary Card */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-sm">
                      {selectedCustomerForPayment.customerName}
                    </h4>
                    <p className="text-slate-500 font-mono text-[11px]">
                      {selectedCustomerForPayment.customerPhone}
                    </p>
                    {selectedCustomerForPayment.customerAddress && (
                      <p className="text-slate-400 text-[10px] truncate max-w-sm">
                        {selectedCustomerForPayment.customerAddress}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                      Dư nợ hiện tại
                    </span>
                    <span className="text-base font-black text-amber-700">
                      {formatVND(selectedCustomerForPayment.totalRemainingDebt)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <div>
                    <span className="text-slate-500 text-[10px] block">Tổng tiền hàng đã mua:</span>
                    <span className="font-bold text-slate-800">
                      {formatVND(selectedCustomerForPayment.totalOrderValue)} ({selectedCustomerForPayment.totalOrdersCount} đơn)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Tổng đã thanh toán trước đó:</span>
                    <span className="font-bold text-emerald-600">
                      {formatVND(selectedCustomerForPayment.totalPaid)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Amount Input & Quick Shortcuts */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Số tiền khách chuyển / nộp đợt này (VNĐ) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="1000"
                    step="1000"
                    value={customerPaymentAmount || ''}
                    onChange={(e) => setCustomerPaymentAmount(Number(e.target.value) || 0)}
                    placeholder="Nhập số tiền khách thanh toán (ví dụ: 5000000, 10000000)..."
                    className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-base font-black text-emerald-700 focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                  <div className="absolute right-3 top-2.5 text-xs font-extrabold text-slate-400">
                    VNĐ
                  </div>
                </div>

                {/* Quick Shortcuts */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => setCustomerPaymentAmount(5000000)}
                    className="text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    5.000.000đ
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerPaymentAmount(10000000)}
                    className="text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    10.000.000đ
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerPaymentAmount(20000000)}
                    className="text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    20.000.000đ
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerPaymentAmount(50000000)}
                    className="text-[11px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition-colors"
                  >
                    50.000.000đ
                  </button>
                  {selectedCustomerForPayment.totalRemainingDebt > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomerPaymentAmount(selectedCustomerForPayment.totalRemainingDebt)
                      }
                      className="text-[11px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg transition-colors"
                    >
                      Trả hết nợ ({formatVND(selectedCustomerForPayment.totalRemainingDebt)})
                    </button>
                  )}
                </div>
              </div>

              {/* FIFO Allocation Preview */}
              {customerPaymentAllocationPreview.length > 0 && (
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="font-extrabold text-slate-800 flex items-center space-x-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-600" />
                      <span>Dự kiến cấn trừ theo thứ tự đơn (FIFO):</span>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {customerPaymentAllocationPreview.filter((p) => p.allocated > 0).length} đơn được trừ
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {customerPaymentAllocationPreview.map((item) => (
                      <div
                        key={item.order.id}
                        className={`p-2 rounded-lg border text-[11px] flex items-center justify-between ${
                          item.allocated > 0
                            ? 'bg-white border-emerald-200 shadow-2xs'
                            : 'bg-slate-100/60 border-slate-200 text-slate-400'
                        }`}
                      >
                        <div>
                          <span className="font-bold font-mono text-blue-600">
                            {item.order.orderCode}
                          </span>
                          <span className="text-slate-400 text-[10px] ml-1.5">
                            ({formatDateVI(item.order.createdAt?.slice(0, 10))})
                          </span>
                          <div className="text-slate-500 text-[10px]">
                            Đang nợ: {formatVND(item.order.remainingAmount || 0)}
                          </div>
                        </div>

                        <div className="text-right">
                          {item.allocated > 0 ? (
                            <>
                              <span className="font-extrabold text-emerald-600 block">
                                Trừ: {formatVND(item.allocated)}
                              </span>
                              <span className="text-[10px] font-bold text-slate-600">
                                {item.remainingAfter === 0 ? (
                                  <span className="text-emerald-700 bg-emerald-50 px-1 py-0.2 rounded">
                                    Tất toán 100%!
                                  </span>
                                ) : (
                                  `Còn nợ: ${formatVND(item.remainingAfter)}`
                                )}
                              </span>
                            </>
                          ) : (
                            <span className="text-slate-400 italic text-[10px]">
                              Chưa đến lượt
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {customerPaymentExcess > 0 && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-2 rounded-lg text-xs font-bold flex items-center justify-between">
                      <span>Đã thanh toán đủ hết các đơn! Số tiền nộp dư:</span>
                      <span className="font-black text-emerald-700">+{formatVND(customerPaymentExcess)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Payment Method */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Hình thức thanh toán
                </label>
                <select
                  value={customerPaymentMethod}
                  onChange={(e) => setCustomerPaymentMethod(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="bank_transfer">Chuyển khoản ngân hàng (Khách chuyển qua App / MB / Vietcombank)</option>
                  <option value="cash">Tiền mặt (Khách nộp tại quầy hoặc nhân viên thu về)</option>
                  <option value="card">Quẹt thẻ ngân hàng (POS)</option>
                  <option value="momo_vnpay">Ví điện tử Momo / VNPay</option>
                </select>
              </div>

              {/* Date, Receiver & Receipt Code */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ngày thu tiền</label>
                  <input
                    type="date"
                    value={customerPaymentDate}
                    onChange={(e) => setCustomerPaymentDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mã phiếu thu</label>
                  <input
                    type="text"
                    value={customerPaymentReceiptCode}
                    onChange={(e) => setCustomerPaymentReceiptCode(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Người nhận tiền</label>
                  <input
                    type="text"
                    value={customerPaymentReceivedBy}
                    onChange={(e) => setCustomerPaymentReceivedBy(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              {/* Note */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi chú đợt thanh toán
                </label>
                <textarea
                  rows={2}
                  value={customerPaymentNote}
                  onChange={(e) => setCustomerPaymentNote(e.target.value)}
                  placeholder="Ghi chú thêm: Khách chuyển khoản 10tr đợt 1, thanh toán qua tài khoản nào..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:bg-white"
                />
              </div>

              {/* Chứng từ đối chiếu: Mã GD / Tin nhắn biến động số dư / Ảnh Ủy nhiệm chi */}
              <div
                onPaste={(e) => handlePasteProof(e, 'customer')}
                className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between flex-wrap gap-1">
                  <span className="text-xs font-extrabold text-blue-900 flex items-center space-x-1.5">
                    <FileCheck2 className="w-4 h-4 text-blue-600" />
                    <span>Chứng từ làm chứng (Ảnh Ủy nhiệm chi / Tin nhắn báo có)</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    Tự động nén siêu nhẹ ~45KB
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Mã giao dịch ngân hàng (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={custTxCode}
                    onChange={(e) => setCustTxCode(e.target.value)}
                    placeholder="VD: FT26315892014 hoặc mã tham chiếu chuyển khoản..."
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Tin nhắn biến động số dư / Thông báo nhận tiền (SMS / App ngân hàng / Zalo)
                  </label>
                  <textarea
                    rows={2}
                    value={custBankNotice}
                    onChange={(e) => setCustBankNotice(e.target.value)}
                    placeholder="Copy & dán tin nhắn báo nhận tiền vào đây để làm bằng chứng đối soát sau này..."
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Ảnh chụp Ủy nhiệm chi / Biên lai chuyển khoản (tối đa 3 ảnh — hỗ trợ dán Ctrl+V)
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {custProofImages.map((img, i) => (
                      <div key={i} className="relative group w-20 h-20 rounded-xl overflow-hidden border border-blue-300 bg-white shadow-2xs">
                        <img
                          src={img.dataUrl}
                          alt={`Chứng từ ${i + 1}`}
                          onClick={() => setPreviewProofImage(img.dataUrl)}
                          className="w-full h-full object-cover cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => setCustProofImages((prev) => prev.filter((_, idx) => idx !== i))}
                          className="absolute top-1 right-1 bg-rose-600 text-white rounded-full p-0.5 shadow"
                          title="Xóa ảnh"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <span className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[9px] text-center py-0.5 truncate px-1">
                          {img.sizeText.split(' ')[0]} {img.sizeText.split(' ')[1]}
                        </span>
                      </div>
                    ))}

                    {custProofImages.length < 3 && (
                      <label className="w-28 h-20 border-2 border-dashed border-blue-300 hover:border-blue-500 bg-white hover:bg-blue-50/50 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-colors text-center p-1.5">
                        {isCompressingCustProof ? (
                          <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
                        ) : (
                          <>
                            <ImagePlus className="w-5 h-5 text-blue-600 mb-1" />
                            <span className="text-[10px] font-bold text-blue-700 leading-tight">
                              Chọn ảnh / Chụp UNC
                            </span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            handleAttachProofFiles(e.target.files, 'customer');
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Success Notification */}
              {customerPaymentSuccess && (
                <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 p-3 rounded-xl text-xs font-bold flex items-center space-x-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>{customerPaymentSuccess}</span>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-3 border-t border-slate-200 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setCustomerPaymentModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-md shadow-emerald-600/30 flex items-center space-x-1.5 transition-all"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Xác nhận thu {formatVND(customerPaymentAmount)}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL 6: CHI TIẾT SỔ NỢ & LỊCH SỬ THANH TOÁN KHÁCH HÀNG --- */}
      {selectedCustomerDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 my-6">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold bg-blue-600 text-white px-2 py-0.5 rounded tracking-wider uppercase">
                  Sổ Nợ Khách Hàng
                </span>
                <h3 className="font-extrabold text-base mt-1">
                  {selectedCustomerDetail.customerName}
                </h3>
                <div className="flex items-center space-x-3 text-xs text-slate-300 mt-0.5">
                  <a
                    href={`tel:${selectedCustomerDetail.customerPhone}`}
                    className="hover:underline flex items-center space-x-1 font-mono"
                  >
                    <Phone className="w-3 h-3 inline text-emerald-400" />
                    <span>{selectedCustomerDetail.customerPhone}</span>
                  </a>
                  {selectedCustomerDetail.customerAddress && (
                    <span className="text-slate-400 truncate max-w-sm">
                      • {selectedCustomerDetail.customerAddress}
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => setSelectedCustomerDetail(null)}
                className="text-slate-400 hover:text-white transition-colors p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Top Stats Banner inside Modal */}
            <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 border-b border-slate-200 text-xs">
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <span className="text-slate-400 text-[10px] block">Tổng tiền mua ({selectedCustomerDetail.totalOrdersCount} đơn)</span>
                <span className="font-extrabold text-slate-900 text-sm">
                  {formatVND(selectedCustomerDetail.totalOrderValue)}
                </span>
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <span className="text-slate-400 text-[10px] block">Tổng đã thanh toán</span>
                <span className="font-extrabold text-emerald-600 text-sm">
                  {formatVND(selectedCustomerDetail.totalPaid)}
                </span>
              </div>
              <div className="bg-white p-3 rounded-xl border border-slate-200">
                <span className="text-slate-400 text-[10px] block">Dư nợ còn lại</span>
                <span className="font-black text-amber-700 text-sm">
                  {formatVND(selectedCustomerDetail.totalRemainingDebt)}
                </span>
              </div>
            </div>

            {/* Quick Actions Bar */}
            <div className="px-6 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  onClick={() => setCustomerDetailTab('payments')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    customerDetailTab === 'payments'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Lịch sử nộp tiền ({selectedCustomerDetail.payments.length})
                </button>
                <button
                  onClick={() => setCustomerDetailTab('orders')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    customerDetailTab === 'orders'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Danh sách đơn hàng ({selectedCustomerDetail.orders.length})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCopyZaloStatement(selectedCustomerDetail)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 transition-all ${
                    copiedZaloId === selectedCustomerDetail.customerKey
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-200 border border-slate-200'
                  }`}
                >
                  {copiedZaloId === selectedCustomerDetail.customerKey ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Đã chép tin Zalo!</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Sao chép Zalo</span>
                    </>
                  )}
                </button>

                {selectedCustomerDetail.totalRemainingDebt > 0 && (
                  <button
                    onClick={() => {
                      handleOpenCustomerPayment(selectedCustomerDetail);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-1.5 rounded-lg flex items-center space-x-1 shadow-xs"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>+ Thu nợ</span>
                  </button>
                )}
              </div>
            </div>

            {/* Content Tabs */}
            <div className="p-6 max-h-[55vh] overflow-y-auto space-y-3">
              {/* Tab 1: Payment history */}
              {customerDetailTab === 'payments' && (
                <div className="space-y-3">
                  {selectedCustomerDetail.payments && selectedCustomerDetail.payments.length > 0 ? (
                    selectedCustomerDetail.payments.map((p, idx) => (
                      <div
                        key={p.id || idx}
                        className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs"
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-extrabold text-blue-700 font-mono">
                            {p.receiptCode || `PT-00${idx + 1}`}
                          </span>
                          <span className="font-black text-emerald-700 text-sm">
                            +{formatVND(p.amount)}
                          </span>
                        </div>

                        <div className="flex flex-wrap justify-between text-slate-500 text-[11px]">
                          <span>
                            Hình thức:{' '}
                            <span className="font-bold text-slate-700">
                              {p.paymentMethod === 'bank_transfer'
                                ? 'Chuyển khoản'
                                : p.paymentMethod === 'cash'
                                ? 'Tiền mặt'
                                : p.paymentMethod}
                            </span>
                          </span>
                          <span>{formatDateTimeVI(p.date)}</span>
                        </div>

                        {p.note && (
                          <p className="text-slate-800 bg-white p-2 rounded-lg border border-slate-100 italic">
                            "{p.note}"
                          </p>
                        )}

                        {/* Chứng từ đối chiếu: Mã GD / Tin nhắn nhận tiền / Ảnh Ủy nhiệm chi */}
                        {(p.bankTransactionCode || p.bankTransferNotice || (p.bankProofImages && p.bankProofImages.length > 0)) && (
                          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between flex-wrap gap-1">
                              <span className="text-[11px] font-extrabold text-blue-900 flex items-center space-x-1">
                                <FileCheck2 className="w-3.5 h-3.5 text-blue-600" />
                                <span>Chứng từ xác nhận nhận tiền</span>
                              </span>
                              {p.bankTransactionCode && (
                                <span className="font-mono text-[10px] font-bold bg-white text-blue-800 px-2 py-0.5 rounded border border-blue-200">
                                  Mã GD: {p.bankTransactionCode}
                                </span>
                              )}
                            </div>

                            {p.bankTransferNotice && (
                              <div className="bg-white border border-emerald-200 rounded-lg p-2 text-[11px] text-slate-800">
                                <span className="text-[10px] font-bold text-emerald-700 uppercase block mb-0.5">
                                  Tin nhắn biến động số dư / Báo có:
                                </span>
                                <p className="whitespace-pre-wrap font-mono text-[10px] text-slate-700">
                                  {p.bankTransferNotice}
                                </p>
                              </div>
                            )}

                            {p.bankProofImages && p.bankProofImages.length > 0 && (
                              <div>
                                <span className="text-[10px] font-bold text-slate-500 block mb-1">
                                  Ảnh Ủy nhiệm chi / Biên lai ({p.bankProofImages.length} ảnh — bấm để phóng to):
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {p.bankProofImages.map((imgUrl, imgIdx) => (
                                    <button
                                      key={imgIdx}
                                      type="button"
                                      onClick={() => setPreviewProofImage(imgUrl)}
                                      className="relative group w-20 h-20 rounded-xl overflow-hidden border border-blue-300 bg-white shadow-2xs hover:ring-2 hover:ring-blue-500 transition-all"
                                    >
                                      <img
                                        src={imgUrl}
                                        alt={`Ủy nhiệm chi ${imgIdx + 1}`}
                                        className="w-full h-full object-cover"
                                      />
                                      <div className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                        <ZoomIn className="w-5 h-5 text-white" />
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Allocations breakdown */}
                        {p.allocations && p.allocations.length > 0 && (
                          <div className="pt-2 border-t border-slate-200">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                              Cấn trừ cho các đơn hàng ({p.settledOrdersCount} đơn):
                            </span>
                            <div className="space-y-1">
                              {p.allocations.map((a) => (
                                <div
                                  key={a.orderId}
                                  className="flex justify-between text-[11px] bg-emerald-50/60 px-2 py-1 rounded"
                                >
                                  <span className="font-mono font-bold text-blue-700">
                                    Đơn {a.orderCode}
                                  </span>
                                  <span className="font-bold text-emerald-700">
                                    -{formatVND(a.allocatedAmount)}
                                    {a.remainingAfter === 0 && (
                                      <span className="ml-1 text-[10px] text-emerald-800 font-extrabold">
                                        (Tất toán)
                                      </span>
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex justify-between text-[10px] text-slate-400 pt-1">
                          <span>
                            Người thu: <span className="font-bold text-slate-600">{p.receivedBy}</span>
                          </span>
                          {p.excessAmount && p.excessAmount > 0 ? (
                            <span className="text-emerald-700 font-bold">
                              Tiền nộp dư: +{formatVND(p.excessAmount)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-8 text-center text-slate-400 text-xs italic">
                      Chưa có phiếu thu nào được ghi nhận cho khách hàng này.
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Orders list */}
              {customerDetailTab === 'orders' && (
                <div className="space-y-2">
                  {selectedCustomerDetail.orders.map((o) => {
                    const remaining = o.remainingAmount || 0;
                    return (
                      <div
                        key={o.id}
                        className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          remaining > 0 ? 'bg-amber-50/30 border-amber-200' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-extrabold text-blue-600 font-mono">
                              {o.orderCode}
                            </span>
                            <span className="text-slate-400 text-[10px]">
                              {formatDateVI(o.createdAt?.slice(0, 10))}
                            </span>
                            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.2 rounded">
                              {getOrderStatusLabel(o.status)}
                            </span>
                          </div>
                          <div className="text-slate-500 text-[11px] mt-1">
                            Tổng giá trị: <span className="font-bold text-slate-800">{formatVND(o.totalAmount)}</span>
                            {' • '}
                            Đã trả: <span className="font-bold text-emerald-600">{formatVND(o.prepaidAmount || 0)}</span>
                          </div>
                        </div>

                        <div className="sm:text-right flex sm:flex-col justify-between items-center sm:items-end">
                          <div>
                            <span className="text-[10px] text-slate-400 sm:block">Còn nợ: </span>
                            <span
                              className={`font-black text-sm ${
                                remaining > 0 ? 'text-amber-700' : 'text-emerald-600'
                              }`}
                            >
                              {remaining > 0 ? formatVND(remaining) : 'Đã tất toán'}
                            </span>
                          </div>

                          {onViewOrderDetail && (
                            <button
                              onClick={() => onViewOrderDetail(o)}
                              className="text-[11px] text-blue-600 hover:underline font-bold mt-1"
                            >
                              Xem đơn
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setSelectedCustomerDetail(null)}
                className="px-4 py-2 font-bold bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs transition-colors"
              >
                Đóng sổ nợ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- LIGHTBOX XEM PHÓNG TO ẢNH ỦY NHIỆM CHI / CHỨNG TỪ --- */}
      {previewProofImage && (
        <div
          onClick={() => setPreviewProofImage(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/90 backdrop-blur-sm p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-700 flex flex-col"
          >
            <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold flex items-center space-x-2">
                <FileCheck2 className="w-4 h-4 text-emerald-400" />
                <span>Ảnh Chứng Từ / Ủy Nhiệm Chi Chuyển Khoản</span>
              </span>
              <button
                onClick={() => setPreviewProofImage(null)}
                className="text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 bg-slate-100 flex items-center justify-center overflow-auto max-h-[80vh]">
              <img
                src={previewProofImage}
                alt="Chi tiết chứng từ chuyển khoản"
                className="max-w-full max-h-[75vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
