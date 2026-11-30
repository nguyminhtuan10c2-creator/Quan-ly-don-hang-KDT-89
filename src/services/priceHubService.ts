import {
  PriceProduct,
  Product,
  Supplier,
  SupplierQuotation,
  QuotationItem,
  QuotationAuditLog,
  QuotationImportJob,
  QuotationImportPreviewRow,
} from '../types';
import * as XLSX from 'xlsx';
import { db } from '../firebase';
import {
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';

import {
  renameDistributorAcrossApp,
  getProducts as getWarehouseProducts,
  syncQuoteSnapshotToWarehouseProduct,
} from './storageService';

// Storage Keys
export const PRICE_HUB_KEYS = {
  PRODUCTS: 'kdt89_price_products',
  SUPPLIERS: 'kdt89_price_suppliers',
  QUOTATIONS: 'kdt89_price_quotations',
  AUDIT_LOGS: 'kdt89_price_audit_logs',
  IMPORT_JOBS: 'kdt89_price_import_jobs',
};

// Firestore helpers (strip undefined & sync silently)
const isValidFirestoreDocId = (id?: string): boolean => {
  return Boolean(id && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id));
};

const sanitizeForFirestore = <T,>(obj: T): T => {
  return JSON.parse(JSON.stringify(obj));
};

const syncDocToFirestore = (collectionName: string, id: string, data: any) => {
  if (!isValidFirestoreDocId(id)) return;
  try {
    const clean = sanitizeForFirestore(data);
    setDoc(doc(db, collectionName, id), clean).catch((err) => {
      console.warn(`Firestore sync warning (${collectionName}/${id}):`, err);
    });
  } catch (err) {
    console.warn(`Firestore serialize warning (${collectionName}/${id}):`, err);
  }
};

const deleteDocFromFirestore = (collectionName: string, id: string) => {
  if (!isValidFirestoreDocId(id)) return;
  try {
    deleteDoc(doc(db, collectionName, id)).catch((err) => {
      console.warn(`Firestore delete warning (${collectionName}/${id}):`, err);
    });
  } catch (err) {
    console.warn(`Firestore delete error (${collectionName}/${id}):`, err);
  }
};

const batchSyncDocsToFirestore = async (
  collectionName: string,
  records: Array<{ id: string } & Record<string, any>>
) => {
  const validRecords = records.filter((r) => isValidFirestoreDocId(r.id));
  if (validRecords.length === 0) return;

  const CHUNK_SIZE = 350;
  for (let i = 0; i < validRecords.length; i += CHUNK_SIZE) {
    const chunk = validRecords.slice(i, i + CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        batch.set(doc(db, collectionName, item.id), sanitizeForFirestore(item));
      });
      await batch.commit();
    } catch (err) {
      console.warn(`Firestore batch sync warning (${collectionName}):`, err);
    }
  }
};

// Event emitter / listener pattern for reactive state updates
type PriceHubListener = () => void;
const listeners = new Set<PriceHubListener>();

export const subscribeToPriceHub = (listener: PriceHubListener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const notifyPriceHubListeners = () => {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      console.error('Error in PriceHub listener: ', e);
    }
  });
};

const notifyListeners = notifyPriceHubListeners;

// Formatting Helpers
export const formatVNDCurrency = (amount: number): string => {
  if (isNaN(amount) || amount === null || amount === undefined) return '0 ₫';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
};

export const formatDateTimeVI = (dateInput?: string | Date): string => {
  if (!dateInput) return '-';
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  } catch (e) {
    return String(dateInput);
  }
};

// ========================================================
// 1. INITIAL SEED DATA (Thực tế, phong phú)
// ========================================================

const SEED_SUPPLIERS: Supplier[] = [
  {
    id: 'sup-1',
    code: 'NCC-DAIKIN-MN',
    name: 'NPP Daikin Miền Nam',
    contactPerson: 'Anh Trần Hữu Hải (Sale Trưởng)',
    phone: '0903112233',
    email: 'hai.tran@daikin-distributor.vn',
    address: 'KCN Tân Bình, Tây Thạnh, Tân Phú, TP.HCM',
    website: 'https://daikin.com.vn',
    productGroups: ['Máy lạnh', 'Điều hòa trung tâm', 'Linh kiện Daikin'],
    paymentTerms: 'Công nợ 30 ngày, chiết khấu 2% thanh toán ngay',
    notes: 'Đại lý phân phối cấp 1 Daikin chính hãng, hỗ trợ giao kho KDT miễn phí từ 5 bộ.',
    isActive: true,
    createdAt: '2026-08-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  },
  {
    id: 'sup-2',
    code: 'NCC-CASPER-MN',
    name: 'NPP Casper Miền Nam',
    contactPerson: 'Chị Lê Thị Bích Trâm',
    phone: '0908776655',
    email: 'tram.le@casper-electric.vn',
    address: 'Tòa nhà Landmark 81, Bình Thạnh, TP.HCM',
    website: 'https://casper-electric.com',
    productGroups: ['Máy lạnh', 'Tivi', 'Máy giặt', 'Tủ lạnh'],
    paymentTerms: 'Thanh toán trước 50%, 50% khi nhận hàng',
    notes: 'Chính sách bảo hành 1 đổi 1 trong 1 năm cho máy lạnh Casper, tặng kèm combo quà theo tháng.',
    isActive: true,
    createdAt: '2026-08-15T09:00:00.000Z',
    updatedAt: '2026-11-03T10:00:00.000Z',
  },
  {
    id: 'sup-3',
    code: 'NCC-TANVIENDONG',
    name: 'NPP Tân Viễn Đông (Điện Lạnh Tổng Hợp)',
    contactPerson: 'Anh Nguyễn Hoàng Long',
    phone: '0913998877',
    email: 'long.nh@tanviendong.com.vn',
    address: '345 Lý Thường Kiệt, Phường 6, Quận Tân Bình, TP.HCM',
    website: 'https://tanviendong.com.vn',
    productGroups: ['Máy lạnh', 'Tủ lạnh', 'Máy giặt', 'Gia dụng'],
    paymentTerms: 'Gối đầu 1 đơn hàng, hạn mức 200 triệu',
    notes: 'Nguồn hàng phong phú nhiều hãng Daikin, Panasonic, LG, Casper. Giá cạnh tranh cho đơn lấy số lượng lớn.',
    isActive: true,
    createdAt: '2026-09-01T08:30:00.000Z',
    updatedAt: '2026-11-04T14:00:00.000Z',
  },
  {
    id: 'sup-4',
    code: 'NCC-CHOLON-DL',
    name: 'NPP Chợ Lớn Sỉ',
    contactPerson: 'Anh Võ Văn Nam',
    phone: '0938223344',
    email: 'nam.vo@cholon-si.com',
    address: 'Quận 5, TP.HCM',
    website: 'https://dienmaycholon.vn',
    productGroups: ['Tivi', 'Tủ lạnh', 'Máy giặt', 'Quạt', 'Gia dụng'],
    paymentTerms: 'Thanh toán tiền mặt hoặc chuyển khoản trước khi lấy hàng',
    notes: 'Chuyên xả kho model mới và model tồn giá tốt.',
    isActive: true,
    createdAt: '2026-09-10T11:00:00.000Z',
    updatedAt: '2026-11-05T09:30:00.000Z',
  },
  {
    id: 'sup-5',
    code: 'NCC-FPT-SYNNEX',
    name: 'NPP Synnex FPT',
    contactPerson: 'Chị Đỗ Thu Hà',
    phone: '0909665544',
    email: 'hadt@synnexfpt.com.vn',
    address: 'Khu Công Nghệ Cao, TP. Thủ Đức, TP.HCM',
    website: 'https://synnexfpt.com',
    productGroups: ['Tivi', 'Gia dụng thông minh', 'Điện tử'],
    paymentTerms: 'Bảo lãnh ngân hàng, công nợ 45 ngày',
    notes: 'Nhà phân phối chính thức Xiaomi, Philips, Sharp.',
    isActive: true,
    createdAt: '2026-09-20T10:00:00.000Z',
    updatedAt: '2026-11-02T16:00:00.000Z',
  },
];

const SEED_PRICE_PRODUCTS: PriceProduct[] = [
  {
    id: 'pr-1',
    internalCode: 'KDT-PR-001',
    name: 'Máy lạnh Daikin Inverter 1.0 HP FTKF25XVMV',
    model: 'FTKF25XVMV',
    brand: 'Daikin',
    origin: 'Việt Nam',
    specifications: 'Công suất 1 HP - 9.200 BTU, Gas R32, Tiết kiệm điện Inverter, Lọc khí Streamer',
    packingSpec: 'Bộ (1 dàn lạnh + 1 dàn nóng)',
    unit: 'Bộ',
    category: 'Máy lạnh',
    notes: 'Model bán chạy mùa nóng, khách dự án và nhà phố hay hỏi.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-10-15T09:00:00.000Z',
    updatedAt: '2026-11-05T10:00:00.000Z',
    linkedInventoryProductId: 'prod-40',
    linkedInventoryProductName: 'Máy lạnh Daikin Inverter 1 HP FTKF25XVMV',
    linkedInventoryProductSku: 'DK-FTKF25',
  },
  {
    id: 'pr-2',
    internalCode: 'KDT-PR-002',
    name: 'Máy lạnh Daikin Inverter 1.5 HP FTKF35XVMV',
    model: 'FTKF35XVMV',
    brand: 'Daikin',
    origin: 'Việt Nam',
    specifications: 'Công suất 1.5 HP - 11.900 BTU, Gas R32, Inverter chuẩn A+++',
    packingSpec: 'Bộ',
    unit: 'Bộ',
    category: 'Máy lạnh',
    notes: 'Dành cho phòng ngủ lớn 15-20m2.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-10-18T10:00:00.000Z',
    updatedAt: '2026-11-06T09:00:00.000Z',
  },
  {
    id: 'pr-3',
    internalCode: 'KDT-PR-003',
    name: 'Máy lạnh Casper Inverter 1.0 HP TC-09IS36 (Model 2026)',
    model: 'TC-09IS36',
    brand: 'Casper',
    origin: 'Thái Lan',
    specifications: 'Công suất 1 HP, Inverter i-Saving, Dàn tản nhiệt đồng mạ vàng chống ăn mòn',
    packingSpec: 'Bộ',
    unit: 'Bộ',
    category: 'Máy lạnh',
    notes: 'Phân khúc giá rẻ cho phòng trọ, căn hộ cho thuê.',
    createdBy: 'Trần Thị Thu Thảo (Sales)',
    createdAt: '2026-10-20T14:00:00.000Z',
    updatedAt: '2026-11-06T11:00:00.000Z',
  },
  {
    id: 'pr-4',
    internalCode: 'KDT-PR-004',
    name: 'Smart Tivi Samsung 4K 65 inch Crystal UHD UA65DU8000',
    model: 'UA65DU8000KXXV',
    brand: 'Samsung',
    origin: 'Việt Nam',
    specifications: 'Màn hình 65 inch 4K, Bộ xử lý Crystal 4K, Thiết kế AirSlim thanh mảnh',
    packingSpec: 'Thùng 1 cái',
    unit: 'Cái',
    category: 'Tivi',
    notes: 'Mẫu Tivi phòng khách phổ biến nhất cuối năm.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-10-22T08:00:00.000Z',
    updatedAt: '2026-11-07T15:00:00.000Z',
  },
  {
    id: 'pr-5',
    internalCode: 'KDT-PR-005',
    name: 'Tủ lạnh LG Inverter 335 lít Linear GN-D332BL',
    model: 'GN-D332BL',
    brand: 'LG',
    origin: 'Indonesia',
    specifications: 'Dung tích 335L, DoorCooling+ làm lạnh từ cánh tủ, Inverter Linear tiết kiệm 32% điện',
    packingSpec: 'Thùng 1 cái',
    unit: 'Cái',
    category: 'Tủ lạnh',
    notes: 'Màu đen kim loại sang trọng, ngăn đá trên.',
    createdBy: 'Lê Hoàng Long (Quản lý)',
    createdAt: '2026-10-25T11:00:00.000Z',
    updatedAt: '2026-11-04T16:00:00.000Z',
  },
  {
    id: 'pr-6',
    internalCode: 'KDT-PR-006',
    name: 'Vòng bi công nghiệp SKF 6205-2RSH/C3',
    model: '6205-2RSH/C3',
    brand: 'SKF',
    origin: 'Pháp / Thụy Điển',
    specifications: 'Đường kính trong 25mm, ngoài 52mm, dày 15mm, nắp cao su chống bụi nước 2 bên, khe hở C3',
    packingSpec: 'Hộp 1 cái / Thùng 10 cái',
    unit: 'Cái',
    category: 'Thiết bị công nghiệp',
    notes: 'Sản phẩm hỏi giá chuyên biệt cho xưởng cơ khí đối tác KDT. Chưa từng tồn kho.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-06T09:30:00.000Z',
  },
];

const SEED_QUOTATIONS: SupplierQuotation[] = [
  // Báo giá 1: NPP Daikin Miền Nam báo máy lạnh Daikin ngày 01/11
  {
    id: 'quote-1',
    quotationCode: 'BG-2026-DK01',
    supplierId: 'sup-1',
    supplierName: 'NPP Daikin Miền Nam',
    supplierContact: 'Anh Trần Hữu Hải (Sale Trưởng)',
    supplierPhone: '0903112233',
    quoteDate: '2026-11-01',
    expiryDate: '2026-11-30',
    currency: 'VNĐ',
    paymentTerms: 'Công nợ 30 ngày',
    deliveryDays: 1,
    deliveryMethod: 'Giao tận kho KDT',
    status: 'valid',
    notes: 'Bảng giá đại lý đầu tháng 11/2026.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-11-01T08:30:00.000Z',
    updatedAt: '2026-11-01T08:30:00.000Z',
    items: [
      {
        id: 'qi-1',
        quotationId: 'quote-1',
        productId: 'pr-1',
        productName: 'Máy lạnh Daikin Inverter 1.0 HP FTKF25XVMV',
        productModel: 'FTKF25XVMV',
        unit: 'Bộ',
        quotedPrice: 9150000,
        discountPercent: 0,
        discountAmount: 150000,
        giftDescription: 'Tặng combo 2m ống đồng',
        giftValue: 250000,
        minQuantity: 5,
        netPricePerUnit: 8950000, // 9.150.000 - 150k - (250k / 5) = 8.950.000đ
        totalEstimatedCost: 8950000,
        deliveryDays: 1,
        stockStatus: 'in_stock',
        notes: 'Sẵn hàng kho Tân Bình, lấy từ 5 bộ bao ship.',
      },
      {
        id: 'qi-2',
        quotationId: 'quote-1',
        productId: 'pr-2',
        productName: 'Máy lạnh Daikin Inverter 1.5 HP FTKF35XVMV',
        productModel: 'FTKF35XVMV',
        unit: 'Bộ',
        quotedPrice: 11800000,
        discountPercent: 2,
        discountAmount: 0,
        giftDescription: 'Tặng lò vi sóng Sharp trị giá 1tr5 khi lấy 5 bộ',
        giftValue: 1500000,
        minQuantity: 5,
        netPricePerUnit: 11264000, // 11.800.000 * 0.98 - (1.500.000 / 5 = 300.000) = 11.264.000đ
        totalEstimatedCost: 11264000,
        deliveryDays: 1,
        stockStatus: 'in_stock',
        notes: 'Bậc 5 bộ chiết khấu tốt nhất.',
      },
    ],
  },

  // Báo giá 2: NPP Tân Viễn Đông báo giá máy lạnh Daikin & Casper ngày 05/11 (Cạnh tranh)
  {
    id: 'quote-2',
    quotationCode: 'BG-2026-TVD01',
    supplierId: 'sup-3',
    supplierName: 'NPP Tân Viễn Đông (Điện Lạnh Tổng Hợp)',
    supplierContact: 'Anh Nguyễn Hoàng Long',
    supplierPhone: '0913998877',
    quoteDate: '2026-11-05',
    expiryDate: '2026-11-25',
    currency: 'VNĐ',
    paymentTerms: 'Gối đầu 1 đơn',
    deliveryDays: 2,
    deliveryMethod: 'Giao tận nơi',
    status: 'valid',
    notes: 'Báo giá nhanh qua Zalo cho Sale Minh.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-11-05T10:15:00.000Z',
    updatedAt: '2026-11-05T10:15:00.000Z',
    items: [
      {
        id: 'qi-3',
        quotationId: 'quote-2',
        productId: 'pr-1',
        productName: 'Máy lạnh Daikin Inverter 1.0 HP FTKF25XVMV',
        productModel: 'FTKF25XVMV',
        unit: 'Bộ',
        quotedPrice: 9050000,
        discountPercent: 1.5,
        discountAmount: 0,
        minQuantity: 3,
        netPricePerUnit: 8914250, // 9.050.000 * 0.985 = 8.914.250đ
        totalEstimatedCost: 8914250,
        deliveryDays: 2,
        stockStatus: 'in_stock',
        notes: 'Giá tốt hơn NPP chính 35.000đ/con, MOQ 3 bộ.',
      },
      {
        id: 'qi-4',
        quotationId: 'quote-2',
        productId: 'pr-2',
        productName: 'Máy lạnh Daikin Inverter 1.5 HP FTKF35XVMV',
        productModel: 'FTKF35XVMV',
        unit: 'Bộ',
        quotedPrice: 11650000,
        discountPercent: 1,
        discountAmount: 0,
        minQuantity: 1,
        netPricePerUnit: 11533500, // 11.650.000 * 0.99
        totalEstimatedCost: 11533500,
        deliveryDays: 1,
        stockStatus: 'in_stock',
        notes: 'Không cần lấy combo quà, giá net trực tiếp cho 1 bộ.',
      },
      {
        id: 'qi-5',
        quotationId: 'quote-2',
        productId: 'pr-3',
        productName: 'Máy lạnh Casper Inverter 1.0 HP TC-09IS36 (Model 2026)',
        productModel: 'TC-09IS36',
        unit: 'Bộ',
        quotedPrice: 5200000,
        discountPercent: 0,
        discountAmount: 100000,
        minQuantity: 5,
        netPricePerUnit: 5100000,
        totalEstimatedCost: 5100000,
        deliveryDays: 2,
        stockStatus: 'in_stock',
      },
    ],
  },

  // Báo giá 3: NPP Casper Miền Nam báo Casper ngày 06/11
  {
    id: 'quote-3',
    quotationCode: 'BG-2026-CASPER02',
    supplierId: 'sup-2',
    supplierName: 'NPP Casper Miền Nam',
    supplierContact: 'Chị Lê Thị Bích Trâm',
    supplierPhone: '0908776655',
    quoteDate: '2026-11-06',
    expiryDate: '2026-12-05',
    currency: 'VNĐ',
    paymentTerms: 'CK 50% trước',
    deliveryDays: 1,
    deliveryMethod: 'Giao kho KDT',
    status: 'valid',
    notes: 'Chính sách kích cầu mùa đông của hãng Casper.',
    createdBy: 'Trần Thị Thu Thảo (Sales)',
    createdAt: '2026-11-06T11:30:00.000Z',
    updatedAt: '2026-11-06T11:30:00.000Z',
    items: [
      {
        id: 'qi-6',
        quotationId: 'quote-3',
        productId: 'pr-3',
        productName: 'Máy lạnh Casper Inverter 1.0 HP TC-09IS36 (Model 2026)',
        productModel: 'TC-09IS36',
        unit: 'Bộ',
        quotedPrice: 5150000,
        discountPercent: 0,
        discountAmount: 0,
        giftDescription: 'Tặng ấm đun siêu tốc Casper trị giá 250k khi mua từ 3 bộ',
        giftValue: 750000,
        minQuantity: 3,
        netPricePerUnit: 4900000, // 5.150.000 - (750.000 / 3 = 250.000) = 4.900.000đ
        totalEstimatedCost: 4900000,
        deliveryDays: 1,
        stockStatus: 'in_stock',
        notes: 'Giá Net rẻ nhất thị trường hiện nay.',
      },
    ],
  },

  // Báo giá 4: So sánh Vòng bi SKF 6205 giữa 2 nhà cung cấp chuyên phụ tùng
  {
    id: 'quote-4',
    quotationCode: 'BG-2026-SKF-A',
    supplierId: 'sup-3',
    supplierName: 'NPP Tân Viễn Đông (Điện Lạnh Tổng Hợp)',
    supplierContact: 'Anh Nguyễn Hoàng Long',
    quoteDate: '2026-11-06',
    expiryDate: '2026-11-20',
    currency: 'VNĐ',
    paymentTerms: 'Thanh toán tiền mặt',
    deliveryDays: 3,
    status: 'valid',
    notes: 'Hỏi giá theo yêu cầu khách cơ khí.',
    createdBy: 'Nguyễn Văn Minh (Sales)',
    createdAt: '2026-11-06T14:00:00.000Z',
    updatedAt: '2026-11-06T14:00:00.000Z',
    items: [
      {
        id: 'qi-7',
        quotationId: 'quote-4',
        productId: 'pr-6',
        productName: 'Vòng bi công nghiệp SKF 6205-2RSH/C3',
        productModel: '6205-2RSH/C3',
        unit: 'Cái',
        quotedPrice: 185000,
        discountPercent: 5,
        minQuantity: 10,
        netPricePerUnit: 175750, // 185.000 * 0.95 = 175.750đ
        totalEstimatedCost: 175750,
        deliveryDays: 3,
        stockStatus: 'order',
        notes: 'Hàng đặt 2-3 ngày có.',
      },
    ],
  },
];

const SEED_AUDIT_LOGS: QuotationAuditLog[] = [
  {
    id: 'log-1',
    quotationId: 'quote-1',
    action: 'create',
    description: 'Tạo mới báo giá BG-2026-DK01 từ NPP Daikin Miền Nam',
    changedBy: 'Nguyễn Văn Minh (Sales)',
    changedAt: '2026-11-01T08:30:00.000Z',
    reason: 'Nhập báo giá định kỳ đầu tháng',
  },
  {
    id: 'log-2',
    quotationId: 'quote-2',
    action: 'create',
    description: 'Tạo mới báo giá BG-2026-TVD01 từ NPP Tân Viễn Đông',
    changedBy: 'Nguyễn Văn Minh (Sales)',
    changedAt: '2026-11-05T10:15:00.000Z',
    reason: 'Khách hỏi giá máy lạnh 1.0HP & 1.5HP',
  },
  {
    id: 'log-3',
    quotationId: 'quote-3',
    action: 'create',
    description: 'Tạo mới báo giá BG-2026-CASPER02 từ NPP Casper Miền Nam',
    changedBy: 'Trần Thị Thu Thảo (Sales)',
    changedAt: '2026-11-06T11:30:00.000Z',
    reason: 'So sánh giá Casper với Tân Viễn Đông',
  },
];

// ========================================================
// 2. HELPER CALCULATORS & FORMATTERS
// ========================================================

/**
 * Tính toán giá Net sau khi trừ chiết khấu % và chiết khấu tiền / trừ quà
 */
export const calculateNetPrice = (params: {
  quotedPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  giftValue?: number;
  minQuantity?: number;
}): number => {
  const base = Math.max(0, params.quotedPrice || 0);
  const minQty = Math.max(1, params.minQuantity || 1);
  const giftDiscountPerUnit = params.giftValue ? Math.round(params.giftValue / minQty) : 0;
  const cashDiscount = params.discountAmount || 0;

  let priceAfterPercent = base;
  if (params.discountPercent && params.discountPercent > 0) {
    const pct = Math.min(100, Math.max(0, params.discountPercent));
    priceAfterPercent = Math.round(base * (1 - pct / 100));
  }

  const finalNet = priceAfterPercent - cashDiscount - giftDiscountPerUnit;
  return Math.max(0, finalNet);
};

/**
 * Tính tổng chi phí dự kiến gồm thuế VAT, vận chuyển và phụ phí
 */
export const calculateTotalEstimatedCost = (params: {
  netPricePerUnit: number;
  vatPercent?: number;
  shippingFee?: number;
  otherFees?: number;
}): number => {
  const net = Math.max(0, params.netPricePerUnit || 0);
  const vat = params.vatPercent ? Math.round((net * params.vatPercent) / 100) : 0;
  const ship = params.shippingFee || 0;
  const other = params.otherFees || 0;
  return net + vat + ship + other;
};

// ========================================================
// 3. STORAGE GETTERS & SETTERS (Local + Firestore Bridge)
// ========================================================

export const normalizePriceProduct = (p: PriceProduct): PriceProduct => {
  const internalCode = p.internalCode || p.code || 'KDT-PR-000';
  const specifications = p.specifications || p.specification || undefined;
  const image = p.image || p.imageUrl || undefined;
  const attachmentUrl = p.attachmentUrl || p.technicalDocUrl || undefined;
  return {
    ...p,
    internalCode,
    code: internalCode,
    name: p.name || '',
    model: p.model || '',
    brand: p.brand || 'Chính hãng',
    unit: p.unit || 'Cái',
    category: p.category || 'Khác',
    specifications,
    specification: specifications,
    image,
    imageUrl: image,
    attachmentUrl,
    technicalDocUrl: attachmentUrl,
  };
};

export const normalizeSupplier = (s: Supplier): Supplier => {
  const groups = Array.isArray(s.productGroups) && s.productGroups.length > 0
    ? s.productGroups
    : Array.isArray(s.categories)
    ? s.categories
    : [];
  return {
    ...s,
    code: s.code || 'NCC',
    name: s.name || '',
    productGroups: groups,
    categories: groups,
    isActive: s.isActive !== false,
  };
};

export const normalizeQuotationItem = (item: QuotationItem, quotationId?: string): QuotationItem => {
  const minQty = Math.max(1, item.minQuantity || 1);
  const net =
    item.netPricePerUnit !== undefined
      ? item.netPricePerUnit
      : item.netPrice !== undefined
      ? item.netPrice
      : calculateNetPrice({
          quotedPrice: item.quotedPrice || 0,
          discountPercent: item.discountPercent,
          discountAmount: item.discountAmount,
          giftValue: item.giftValue,
          minQuantity: minQty,
        });
  const shippingFee = item.shippingFee !== undefined ? item.shippingFee : item.freightCost;
  const otherFees = item.otherFees !== undefined ? item.otherFees : item.otherCost;
  const deliveryDays = item.deliveryDays !== undefined ? item.deliveryDays : item.leadTimeDays;
  const totalEst =
    item.totalEstimatedCost !== undefined
      ? item.totalEstimatedCost
      : item.estimatedTotalCost !== undefined
      ? item.estimatedTotalCost
      : calculateTotalEstimatedCost({
          netPricePerUnit: net,
          vatPercent: item.vatPercent,
          shippingFee,
          otherFees,
        });

  return {
    ...item,
    quotationId: item.quotationId || quotationId || '',
    productName: item.productName || '',
    unit: item.unit || 'Cái',
    minQuantity: minQty,
    shippingFee,
    freightCost: shippingFee,
    otherFees,
    otherCost: otherFees,
    deliveryDays,
    leadTimeDays: deliveryDays,
    netPricePerUnit: net,
    netPrice: net,
    totalEstimatedCost: totalEst,
    estimatedTotalCost: totalEst,
    stockStatus: item.stockStatus || 'in_stock',
  };
};

export const normalizeQuotation = (q: SupplierQuotation): SupplierQuotation => {
  const expiryDate = q.expiryDate || q.validUntil || undefined;
  const deliveryMethod = q.deliveryMethod || q.deliveryTerms || undefined;
  const items = Array.isArray(q.items)
    ? q.items.map((it) => normalizeQuotationItem(it, q.id))
    : [];
  return {
    ...q,
    quotationCode: q.quotationCode || `BG-${(q.id || '').slice(-6).toUpperCase()}`,
    expiryDate,
    validUntil: expiryDate,
    deliveryMethod,
    deliveryTerms: deliveryMethod,
    currency: q.currency || 'VNĐ',
    status: q.status || 'valid',
    createdBy: q.createdBy || 'Sale KDT',
    items,
  };
};

export const getPriceProducts = (): PriceProduct[] => {
  const stored = localStorage.getItem(PRICE_HUB_KEYS.PRODUCTS);
  if (!stored) {
    const normalized = SEED_PRICE_PRODUCTS.map(normalizePriceProduct);
    localStorage.setItem(PRICE_HUB_KEYS.PRODUCTS, JSON.stringify(normalized));
    return normalized;
  }
  try {
    const parsed = JSON.parse(stored);
    if (Array.isArray(parsed)) {
      return parsed.map(normalizePriceProduct);
    }
    return SEED_PRICE_PRODUCTS.map(normalizePriceProduct);
  } catch {
    return SEED_PRICE_PRODUCTS.map(normalizePriceProduct);
  }
};

export const savePriceProducts = (products: PriceProduct[]) => {
  const normalized = products.map(normalizePriceProduct);
  localStorage.setItem(PRICE_HUB_KEYS.PRODUCTS, JSON.stringify(normalized));
  notifyListeners();
};

export const getSuppliers = (): Supplier[] => {
  const stored = localStorage.getItem(PRICE_HUB_KEYS.SUPPLIERS);
  if (!stored) {
    const normalized = SEED_SUPPLIERS.map(normalizeSupplier);
    localStorage.setItem(PRICE_HUB_KEYS.SUPPLIERS, JSON.stringify(normalized));
    return normalized;
  }
  try {
    const parsed = JSON.parse(stored);
    if (Array.isArray(parsed)) {
      return parsed.map(normalizeSupplier);
    }
    return SEED_SUPPLIERS.map(normalizeSupplier);
  } catch {
    return SEED_SUPPLIERS.map(normalizeSupplier);
  }
};

export const saveSuppliers = (suppliers: Supplier[]) => {
  const normalized = suppliers.map(normalizeSupplier);
  localStorage.setItem(PRICE_HUB_KEYS.SUPPLIERS, JSON.stringify(normalized));
  notifyListeners();
};

export const getQuotations = (): SupplierQuotation[] => {
  const stored = localStorage.getItem(PRICE_HUB_KEYS.QUOTATIONS);
  if (!stored) {
    const normalized = SEED_QUOTATIONS.map(normalizeQuotation);
    localStorage.setItem(PRICE_HUB_KEYS.QUOTATIONS, JSON.stringify(normalized));
    return normalized;
  }
  try {
    const list: SupplierQuotation[] = JSON.parse(stored);
    if (Array.isArray(list)) {
      return list.map(normalizeQuotation);
    }
    return SEED_QUOTATIONS.map(normalizeQuotation);
  } catch {
    return SEED_QUOTATIONS.map(normalizeQuotation);
  }
};

export const saveQuotations = (quotations: SupplierQuotation[]) => {
  const normalized = quotations.map(normalizeQuotation);
  localStorage.setItem(PRICE_HUB_KEYS.QUOTATIONS, JSON.stringify(normalized));
  notifyListeners();
};

export const getAuditLogs = (): QuotationAuditLog[] => {
  const stored = localStorage.getItem(PRICE_HUB_KEYS.AUDIT_LOGS);
  if (!stored) {
    localStorage.setItem(PRICE_HUB_KEYS.AUDIT_LOGS, JSON.stringify(SEED_AUDIT_LOGS));
    return SEED_AUDIT_LOGS;
  }
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : SEED_AUDIT_LOGS;
  } catch {
    return SEED_AUDIT_LOGS;
  }
};

export const addAuditLog = (logData: Omit<QuotationAuditLog, 'id' | 'changedAt'>) => {
  const logs = getAuditLogs();
  const newLog: QuotationAuditLog = {
    ...logData,
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    changedAt: new Date().toISOString(),
  };
  logs.unshift(newLog);
  localStorage.setItem(PRICE_HUB_KEYS.AUDIT_LOGS, JSON.stringify(logs.slice(0, 300))); // Keep last 300 logs
  syncDocToFirestore('quotationAuditLogs', newLog.id, newLog);
};

// ========================================================
// 4. MODULE A – DASHBOARD ANALYTICS & METRICS
// ========================================================

export interface PriceHubDashboardStats {
  totalPriceProducts: number;
  totalSuppliers: number;
  newQuotesThisMonth: number;
  expiringQuotesCount: number;
  expiredQuotesCount: number;
  staleProductsCount: number; // Chưa có báo giá trong 30 ngày
  notablePriceChanges: {
    productId: string;
    productName: string;
    supplierName: string;
    oldPrice: number;
    newPrice: number;
    changeAmount: number;
    changePercent: number;
    quoteDate: string;
  }[];
  topCompetitiveSuppliers: {
    supplierId: string;
    supplierName: string;
    totalQuotes: number;
    lowestPriceCount: number;
    competitiveRate: number;
  }[];
}

export const getPriceHubDashboardStats = (filters?: {
  supplierId?: string;
  category?: string;
  staffName?: string;
  month?: string; // YYYY-MM
}): PriceHubDashboardStats => {
  const products = getPriceProducts();
  const suppliers = getSuppliers().filter((s) => s.isActive);
  const quotations = getQuotations();

  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  // Filter quotations if specified
  const filteredQuotations = quotations.filter((q) => {
    if (filters?.supplierId && q.supplierId !== filters.supplierId) return false;
    if (filters?.staffName && q.createdBy !== filters.staffName) return false;
    if (filters?.month && !q.quoteDate.startsWith(filters.month)) return false;
    return true;
  });

  // Calculate new quotes this month
  const newQuotesThisMonth = filteredQuotations.filter((q) => q.quoteDate.startsWith(currentMonthStr)).length;

  // Expiring and expired quotes
  let expiringQuotesCount = 0;
  let expiredQuotesCount = 0;
  filteredQuotations.forEach((q) => {
    if (q.expiryDate) {
      const exp = new Date(q.expiryDate);
      const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays < 0) {
        expiredQuotesCount++;
      } else if (diffDays <= 15) {
        expiringQuotesCount++;
      }
    }
  });

  // Stale products count (> 30 days without quote)
  const productLastQuoteMap = new Map<string, Date>();
  quotations.forEach((q) => {
    const qDate = new Date(q.quoteDate);
    (q.items || []).forEach((item) => {
      const existing = productLastQuoteMap.get(item.productId);
      if (!existing || qDate > existing) {
        productLastQuoteMap.set(item.productId, qDate);
      }
    });
  });

  let staleProductsCount = 0;
  products.forEach((p) => {
    const lastDate = productLastQuoteMap.get(p.id);
    if (!lastDate) {
      staleProductsCount++;
    } else {
      const diffDays = Math.floor((now.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays > 30) staleProductsCount++;
    }
  });

  // Notable price changes detection
  const notablePriceChanges: PriceHubDashboardStats['notablePriceChanges'] = [];
  products.forEach((p) => {
    // Gather all quote items for this product sorted by date
    const itemsWithDate: { item: QuotationItem; quote: SupplierQuotation }[] = [];
    quotations.forEach((q) => {
      (q.items || []).forEach((item) => {
        if (item.productId === p.id) {
          itemsWithDate.push({ item, quote: q });
        }
      });
    });

    itemsWithDate.sort((a, b) => new Date(b.quote.quoteDate).getTime() - new Date(a.quote.quoteDate).getTime());

    if (itemsWithDate.length >= 2) {
      const newest = itemsWithDate[0];
      const previous = itemsWithDate[1];
      const oldPrice = previous.item.netPricePerUnit;
      const newPrice = newest.item.netPricePerUnit;
      if (oldPrice > 0 && oldPrice !== newPrice) {
        const changeAmount = newPrice - oldPrice;
        const changePercent = Number(((changeAmount / oldPrice) * 100).toFixed(1));
        if (Math.abs(changePercent) >= 2) {
          notablePriceChanges.push({
            productId: p.id,
            productName: p.name,
            supplierName: newest.quote.supplierName,
            oldPrice,
            newPrice,
            changeAmount,
            changePercent,
            quoteDate: newest.quote.quoteDate,
          });
        }
      }
    }
  });

  // Competitive suppliers calculation
  const supplierLowestCountMap = new Map<string, number>();
  const supplierTotalQuotesMap = new Map<string, number>();

  products.forEach((p) => {
    let lowestNet = Infinity;
    let lowestSupplierId: string | null = null;

    quotations.forEach((q) => {
      (q.items || []).forEach((item) => {
        if (item.productId === p.id) {
          supplierTotalQuotesMap.set(q.supplierId, (supplierTotalQuotesMap.get(q.supplierId) || 0) + 1);
          if (item.netPricePerUnit < lowestNet) {
            lowestNet = item.netPricePerUnit;
            lowestSupplierId = q.supplierId;
          }
        }
      });
    });

    if (lowestSupplierId) {
      supplierLowestCountMap.set(lowestSupplierId, (supplierLowestCountMap.get(lowestSupplierId) || 0) + 1);
    }
  });

  const topCompetitiveSuppliers: PriceHubDashboardStats['topCompetitiveSuppliers'] = suppliers
    .map((s) => {
      const totalQuotes = supplierTotalQuotesMap.get(s.id) || 0;
      const lowestCount = supplierLowestCountMap.get(s.id) || 0;
      const competitiveRate = totalQuotes > 0 ? Math.round((lowestCount / totalQuotes) * 100) : 0;
      return {
        supplierId: s.id,
        supplierName: s.name,
        totalQuotes,
        lowestPriceCount: lowestCount,
        competitiveRate,
      };
    })
    .filter((s) => s.totalQuotes > 0)
    .sort((a, b) => b.competitiveRate - a.competitiveRate)
    .slice(0, 5);

  return {
    totalPriceProducts: products.length,
    totalSuppliers: suppliers.length,
    newQuotesThisMonth,
    expiringQuotesCount,
    expiredQuotesCount,
    staleProductsCount,
    notablePriceChanges: notablePriceChanges.slice(0, 8),
    topCompetitiveSuppliers,
  };
};

// ========================================================
// 5. MODULE B – PRICE PRODUCTS CRUD & MERGE
// ========================================================

export const savePriceProduct = (
  productData: Partial<PriceProduct> & { name: string },
  staffName: string = 'Nhân viên Sale'
): PriceProduct => {
  const products = getPriceProducts();
  const nowStr = new Date().toISOString();
  const actor = productData.createdBy?.trim() || staffName;

  if (productData.id) {
    // Edit existing product
    const index = products.findIndex((p) => p.id === productData.id);
    if (index !== -1) {
      const old = products[index];
      const nextCode =
        productData.code?.trim() ||
        productData.internalCode?.trim() ||
        old.internalCode ||
        old.code ||
        'KDT-PR-000';
      const nextSpecs =
        productData.specifications?.trim() ||
        productData.specification?.trim() ||
        old.specifications;
      const nextImage = productData.image || productData.imageUrl || old.image;
      const nextAttach =
        productData.attachmentUrl || productData.technicalDocUrl || old.attachmentUrl;

      const updated = normalizePriceProduct({
        ...old,
        ...productData,
        internalCode: nextCode,
        code: nextCode,
        name: productData.name.trim(),
        model: productData.model?.trim() ?? old.model ?? '',
        brand: productData.brand?.trim() || old.brand || 'Chính hãng',
        specifications: nextSpecs,
        specification: nextSpecs,
        image: nextImage,
        imageUrl: nextImage,
        attachmentUrl: nextAttach,
        technicalDocUrl: nextAttach,
        unit: productData.unit?.trim() || old.unit || 'Cái',
        category: productData.category?.trim() || old.category || 'Khác',
        updatedAt: nowStr,
      });
      products[index] = updated;
      savePriceProducts(products);
      syncDocToFirestore('priceProducts', updated.id, updated);

      addAuditLog({
        productId: updated.id,
        action: 'update',
        description: `Chỉnh sửa thông tin sản phẩm hỏi giá: ${updated.name}`,
        changedBy: actor,
        oldValues: old,
        newValues: updated,
      });

      return updated;
    }
  }

  // Generate internal code KDT-PR-XXX
  const maxNum = products.reduce((max, p) => {
    const match = (p.internalCode || p.code)?.match(/KDT-PR-(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      return num > max ? num : max;
    }
    return max;
  }, 0);
  const nextCode =
    productData.code?.trim() ||
    productData.internalCode?.trim() ||
    `KDT-PR-${String(maxNum + 1).padStart(3, '0')}`;

  const specs = productData.specifications?.trim() || productData.specification?.trim() || undefined;
  const img = productData.image || productData.imageUrl || undefined;
  const att = productData.attachmentUrl || productData.technicalDocUrl || undefined;

  const newProd = normalizePriceProduct({
    id: `pr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    internalCode: nextCode,
    code: nextCode,
    name: productData.name.trim(),
    model: productData.model?.trim() || '',
    brand: productData.brand?.trim() || 'Chính hãng',
    origin: productData.origin?.trim() || undefined,
    specifications: specs,
    specification: specs,
    packingSpec: productData.packingSpec?.trim() || undefined,
    unit: productData.unit?.trim() || 'Cái',
    category: productData.category?.trim() || 'Khác',
    image: img,
    imageUrl: img,
    attachmentUrl: att,
    technicalDocUrl: att,
    attachmentName: productData.attachmentName || undefined,
    notes: productData.notes?.trim() || undefined,
    createdBy: actor,
    createdAt: nowStr,
    updatedAt: nowStr,
    linkedInventoryProductId: productData.linkedInventoryProductId || undefined,
    linkedInventoryProductName: productData.linkedInventoryProductName || undefined,
    linkedInventoryProductSku: productData.linkedInventoryProductSku || undefined,
  });

  products.unshift(newProd);
  savePriceProducts(products);
  syncDocToFirestore('priceProducts', newProd.id, newProd);

  addAuditLog({
    productId: newProd.id,
    action: 'create',
    description: `Thêm sản phẩm hỏi giá mới: ${newProd.name} (${newProd.internalCode})`,
    changedBy: actor,
    newValues: newProd,
  });

  return newProd;
};

export const deletePriceProduct = (id: string, staffName: string = 'Nhân viên Sale'): boolean => {
  const products = getPriceProducts();
  const index = products.findIndex((p) => p.id === id);
  if (index === -1) return false;

  const target = products[index];
  products.splice(index, 1);
  savePriceProducts(products);
  deleteDocFromFirestore('priceProducts', id);

  addAuditLog({
    productId: id,
    action: 'delete',
    description: `Xóa sản phẩm hỏi giá: ${target.name} (${target.internalCode})`,
    changedBy: staffName,
    oldValues: target,
  });

  return true;
};

/**
 * Gộp sản phẩm trùng sau xác nhận của người dùng:
 * Toàn bộ lịch sử báo giá của sourceProduct sẽ chuyển sang targetProduct!
 */
export const mergePriceProducts = (
  targetProductId: string,
  sourceProductId: string,
  staffName: string = 'Nhân viên Sale'
): boolean => {
  if (targetProductId === sourceProductId) return false;

  const products = getPriceProducts();
  const target = products.find((p) => p.id === targetProductId);
  const source = products.find((p) => p.id === sourceProductId);
  if (!target || !source) return false;

  // Update all quotations referencing sourceProductId to targetProductId
  const quotations = getQuotations();
  let updatedCount = 0;

  quotations.forEach((q) => {
    let qChanged = false;
    (q.items || []).forEach((item) => {
      if (item.productId === sourceProductId) {
        item.productId = targetProductId;
        item.productName = target.name;
        item.productModel = target.model;
        updatedCount++;
        qChanged = true;
      }
    });
    if (qChanged) {
      q.updatedAt = new Date().toISOString();
      syncDocToFirestore('supplierQuotations', q.id, q);
    }
  });

  saveQuotations(quotations);

  // Remove source product
  const remaining = products.filter((p) => p.id !== sourceProductId);
  savePriceProducts(remaining);
  deleteDocFromFirestore('priceProducts', sourceProductId);

  addAuditLog({
    productId: targetProductId,
    action: 'merge_product',
    description: `Gộp sản phẩm trùng: Gộp "${source.name}" (${source.internalCode}) vào "${target.name}" (${target.internalCode}). Đã chuyển ${updatedCount} dòng báo giá.`,
    changedBy: staffName,
    oldValues: { sourceId: source.id, sourceName: source.name },
    newValues: { targetId: target.id, targetName: target.name },
  });

  return true;
};

/**
 * Liên kết hoặc hủy liên kết một sản phẩm hỏi giá với sản phẩm tồn kho KDT
 */
export const linkPriceProductToInventory = (
  priceProductId: string,
  inventoryProductId: string | null,
  staffName: string = 'Nhân viên Sale'
): boolean => {
  const products = getPriceProducts();
  const prod = products.find((p) => p.id === priceProductId);
  if (!prod) return false;

  const oldLinked = prod.linkedInventoryProductId;
  prod.linkedInventoryProductId = inventoryProductId || undefined;
  prod.updatedAt = new Date().toISOString();

  savePriceProducts(products);
  syncDocToFirestore('priceProducts', prod.id, prod);

  addAuditLog({
    productId: priceProductId,
    action: 'link_inventory',
    description: inventoryProductId
      ? `Liên kết sản phẩm hỏi giá "${prod.name}" với kho KDT ID: ${inventoryProductId}`
      : `Hủy liên kết kho KDT cho sản phẩm "${prod.name}"`,
    changedBy: staffName,
    oldValues: { linkedInventoryProductId: oldLinked },
    newValues: { linkedInventoryProductId: inventoryProductId },
  });

  notifyListeners();
  return true;
};

/**
 * Tự động đồng bộ danh mục sản phẩm từ Kho hàng KDT sang Kho Báo Giá (PriceHub):
 * - Sản phẩm có trong kho tự động xuất hiện bên Báo giá NPP để Sale chỉ việc chọn và cập nhật giá mới.
 * - Không tạo trùng lặp nếu đã khớp ID kho, mã SKU/Model hoặc tên sản phẩm.
 */
export const syncInventoryToPriceHub = (inventoryProducts?: Product[]): PriceProduct[] => {
  const warehouseList = inventoryProducts || getWarehouseProducts();
  const existing = getPriceProducts();
  if (!Array.isArray(warehouseList) || warehouseList.length === 0) {
    return existing;
  }

  const nowStr = new Date().toISOString();
  const updatedList = [...existing];
  const changedDocs: PriceProduct[] = [];

  const norm = (val?: string) => (val || '').trim().toLowerCase();

  // Build quick lookup indexes
  const byLinkedId = new Map<string, number>();
  const bySku = new Map<string, number>();
  const byName = new Map<string, number>();
  const byDeterministicId = new Map<string, number>();

  updatedList.forEach((pp, idx) => {
    if (pp.linkedInventoryProductId) byLinkedId.set(pp.linkedInventoryProductId, idx);
    byDeterministicId.set(pp.id, idx);
    const m = norm(pp.model);
    const lSku = norm(pp.linkedInventoryProductSku);
    if (m) bySku.set(m, idx);
    if (lSku) bySku.set(lSku, idx);
    const n = norm(pp.name);
    if (n) byName.set(n, idx);
  });

  for (const ip of warehouseList) {
    if (!ip || !ip.id || !ip.name) continue;
    const cleanInvId = String(ip.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
    const deterministicId = `inv-${cleanInvId}`;
    const ipSkuNorm = norm(ip.sku);
    const ipNameNorm = norm(ip.name);

    let matchIdx = byLinkedId.get(ip.id);
    if (matchIdx === undefined) matchIdx = byDeterministicId.get(deterministicId);
    if (matchIdx === undefined && ipSkuNorm) matchIdx = bySku.get(ipSkuNorm);
    if (matchIdx === undefined && ipNameNorm) matchIdx = byName.get(ipNameNorm);

    if (matchIdx !== undefined) {
      const currentPP = updatedList[matchIdx];
      const needsLinkUpdate =
        currentPP.linkedInventoryProductId !== ip.id ||
        currentPP.linkedInventoryProductName !== ip.name ||
        currentPP.linkedInventoryProductSku !== ip.sku ||
        (currentPP.id === deterministicId &&
          (currentPP.name !== ip.name ||
            currentPP.brand !== (ip.brand || currentPP.brand) ||
            currentPP.category !== (ip.category || currentPP.category)));

      if (needsLinkUpdate) {
        const patched = normalizePriceProduct({
          ...currentPP,
          name: currentPP.id === deterministicId ? ip.name : currentPP.name,
          model: currentPP.model || ip.sku || '',
          brand:
            currentPP.id === deterministicId
              ? ip.brand || currentPP.brand || 'Chính hãng'
              : currentPP.brand || ip.brand || 'Chính hãng',
          category:
            currentPP.id === deterministicId
              ? ip.category || currentPP.category || 'Điện máy'
              : currentPP.category || ip.category || 'Điện máy',
          linkedInventoryProductId: ip.id,
          linkedInventoryProductName: ip.name,
          linkedInventoryProductSku: ip.sku,
          updatedAt: nowStr,
        });
        updatedList[matchIdx] = patched;
        byLinkedId.set(ip.id, matchIdx);
        changedDocs.push(patched);
      }
    } else {
      const created = normalizePriceProduct({
        id: deterministicId,
        internalCode: (ip.sku || deterministicId).trim(),
        code: (ip.sku || deterministicId).trim(),
        name: ip.name.trim(),
        model: (ip.sku || '').trim(),
        brand: (ip.brand || 'Chính hãng').trim(),
        category: (ip.category || 'Điện máy').trim(),
        unit: 'Cái',
        notes: ip.description || 'Đồng bộ tự động từ Kho hàng KDT-89',
        createdBy: 'Kho KDT-89',
        createdAt: ip.createdAt || nowStr,
        updatedAt: nowStr,
        linkedInventoryProductId: ip.id,
        linkedInventoryProductName: ip.name,
        linkedInventoryProductSku: ip.sku,
      });
      const newIndex = updatedList.length;
      updatedList.push(created);
      byLinkedId.set(ip.id, newIndex);
      byDeterministicId.set(created.id, newIndex);
      if (ipSkuNorm) bySku.set(ipSkuNorm, newIndex);
      if (ipNameNorm) byName.set(ipNameNorm, newIndex);
      changedDocs.push(created);
    }
  }

  if (changedDocs.length > 0) {
    savePriceProducts(updatedList);
    batchSyncDocsToFirestore('priceProducts', changedDocs).catch(() => {});
  }

  return updatedList;
};

// ========================================================
// 6. MODULE C – SUPPLIERS CRUD & METRICS
// ========================================================

export const saveSupplier = (
  supplierData: Partial<Supplier> & { name: string },
  staffName: string = 'Nhân viên Sale'
): Supplier => {
  const suppliers = getSuppliers();
  const nowStr = new Date().toISOString();

  if (supplierData.id) {
    const index = suppliers.findIndex((s) => s.id === supplierData.id);
    if (index !== -1) {
      const old = suppliers[index];
      const nextName = supplierData.name.trim();
      const nextCode = supplierData.code?.trim().toUpperCase() || old.code;
      const groups = supplierData.productGroups || supplierData.categories || old.productGroups || [];

      const updated = normalizeSupplier({
        ...old,
        ...supplierData,
        code: nextCode,
        name: nextName,
        productGroups: groups,
        categories: groups,
        updatedAt: nowStr,
      });
      suppliers[index] = updated;
      saveSuppliers(suppliers);
      syncDocToFirestore('suppliers', updated.id, updated);

      // Propagate NPP name/code/contact changes across all linked quotations & warehouse products
      const nameChanged = old.name.trim() !== updated.name.trim();
      const codeChanged = old.code.trim() !== updated.code.trim();
      if (nameChanged || codeChanged) {
        const quotations = getQuotations();
        let quoteUpdated = false;
        const nextQuotes = quotations.map((q) => {
          if (
            q.supplierId === updated.id ||
            (q.supplierName && q.supplierName.trim().toLowerCase() === old.name.trim().toLowerCase())
          ) {
            quoteUpdated = true;
            const nextQ: SupplierQuotation = {
              ...q,
              supplierId: updated.id,
              supplierName: updated.name,
              supplierCode: updated.code,
              supplierContact: updated.contactPerson || q.supplierContact,
              supplierPhone: updated.phone || q.supplierPhone,
              updatedAt: nowStr,
            };
            syncDocToFirestore('supplierQuotations', nextQ.id, nextQ);
            return nextQ;
          }
          return q;
        });
        if (quoteUpdated) {
          saveQuotations(nextQuotes);
        }

        if (nameChanged) {
          try {
            renameDistributorAcrossApp(old.name, updated.name);
          } catch (e) {
            console.warn('Could not rename distributor across warehouse:', e);
          }
        }
      }

      addAuditLog({
        supplierId: updated.id,
        action: 'update',
        description:
          old.name !== updated.name
            ? `Đổi tên nhà cung cấp "${old.name}" thành "${updated.name}" (${updated.code}) và đồng bộ báo giá liên quan`
            : `Chỉnh sửa thông tin nhà cung cấp: ${updated.name}`,
        changedBy: staffName,
        oldValues: old,
        newValues: updated,
      });

      return updated;
    }
  }

  // Generate code NCC-XXX
  const maxNum = suppliers.reduce((max, s) => {
    const match = s.code?.match(/(?:NCC|NPP)-(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      return num > max ? num : max;
    }
    return max;
  }, 0);
  const nextCode = `NPP-${String(maxNum + 1).padStart(3, '0')}`;

  const groups = supplierData.productGroups || supplierData.categories || [];
  const newSup = normalizeSupplier({
    id: `sup-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    code: supplierData.code?.trim().toUpperCase() || nextCode,
    name: supplierData.name.trim(),
    contactPerson: supplierData.contactPerson?.trim() || undefined,
    phone: supplierData.phone?.trim() || undefined,
    email: supplierData.email?.trim() || undefined,
    address: supplierData.address?.trim() || undefined,
    website: supplierData.website?.trim() || undefined,
    productGroups: groups,
    categories: groups,
    paymentTerms: supplierData.paymentTerms?.trim() || undefined,
    notes: supplierData.notes?.trim() || undefined,
    isActive: supplierData.isActive !== undefined ? supplierData.isActive : true,
    createdAt: nowStr,
    updatedAt: nowStr,
  });

  suppliers.unshift(newSup);
  saveSuppliers(suppliers);
  syncDocToFirestore('suppliers', newSup.id, newSup);

  addAuditLog({
    supplierId: newSup.id,
    action: 'create',
    description: `Thêm nhà cung cấp mới: ${newSup.name} (${newSup.code})`,
    changedBy: staffName,
    newValues: newSup,
  });

  return newSup;
};

export const deactivateSupplier = (id: string, staffName: string = 'Nhân viên Sale'): boolean => {
  const suppliers = getSuppliers();
  const index = suppliers.findIndex((s) => s.id === id);
  if (index === -1) return false;

  suppliers[index].isActive = false;
  suppliers[index].updatedAt = new Date().toISOString();
  saveSuppliers(suppliers);
  syncDocToFirestore('suppliers', suppliers[index].id, suppliers[index]);

  addAuditLog({
    supplierId: id,
    action: 'update',
    description: `Tạm ngừng hoạt động nhà cung cấp: ${suppliers[index].name} (Bảo toàn toàn bộ lịch sử báo giá)`,
    changedBy: staffName,
  });

  return true;
};

export const deleteSupplierPermanent = (
  id: string,
  staffName: string = 'Nhân viên Sale'
): boolean => {
  const suppliers = getSuppliers();
  const index = suppliers.findIndex((s) => s.id === id);
  if (index === -1) return false;

  const target = suppliers[index];
  suppliers.splice(index, 1);
  saveSuppliers(suppliers);
  deleteDocFromFirestore('suppliers', id);

  addAuditLog({
    supplierId: id,
    action: 'delete',
    description: `Xóa nhà cung cấp: ${target.name} (${target.code})`,
    changedBy: staffName,
    oldValues: target,
  });

  return true;
};

// ========================================================
// 7. MODULE D & E – QUOTATIONS CRUD, AUDIT & HISTORY
// ========================================================

const safeDateISOString = (dateStr?: string): string => {
  if (!dateStr) return new Date().toISOString();
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
};

const syncQuotationItemsToWarehouse = (quote: SupplierQuotation) => {
  try {
    const priceProducts = getPriceProducts();
    const warehouseProducts = getWarehouseProducts();
    const norm = (v?: string) => (v || '').trim().toLowerCase();

    (quote.items || []).forEach((item) => {
      const pp = priceProducts.find((p) => p.id === item.productId);
      let inventoryId = pp?.linkedInventoryProductId;

      if (!inventoryId && pp) {
        const matchedInv = warehouseProducts.find(
          (wp) =>
            (pp.model && norm(wp.sku) === norm(pp.model)) ||
            (pp.internalCode && norm(wp.sku) === norm(pp.internalCode)) ||
            (pp.name && norm(wp.name) === norm(pp.name))
        );
        if (matchedInv) {
          inventoryId = matchedInv.id;
        }
      }

      if (inventoryId) {
        syncQuoteSnapshotToWarehouseProduct(inventoryId, {
          distributorName: quote.supplierName,
          quoteDate: quote.quoteDate,
          quotedPrice: item.quotedPrice || 0,
          minQuantity: item.minQuantity || 1,
          giftDescription: item.giftDescription,
          giftValue: item.giftValue || 0,
          netCostPerUnit: item.netPrice ?? item.netPricePerUnit ?? item.quotedPrice ?? 0,
          inStockAtDistributor: item.stockStatus !== 'out_of_stock',
          contactPerson: quote.supplierContact,
          note: item.notes || quote.notes,
          updatedBy: quote.createdBy,
          sourceQuotationId: `${quote.id}-${item.productId}`,
        });
      }
    });
  } catch (err) {
    console.warn('Could not sync quotation back to warehouse inventory:', err);
  }
};

export const saveQuotation = (
  quotationData: Omit<SupplierQuotation, 'id' | 'createdAt' | 'updatedAt' | 'quotationCode'> & {
    id?: string;
    quotationCode?: string;
  },
  staffName: string = 'Nhân viên Sale',
  options?: { skipWarehouseSync?: boolean }
): SupplierQuotation => {
  const quotations = getQuotations();
  const nowStr = new Date().toISOString();
  const safeQuoteDate = quotationData.quoteDate
    ? quotationData.quoteDate.slice(0, 10)
    : nowStr.slice(0, 10);
  const safeExpiry = quotationData.expiryDate || quotationData.validUntil;
  const safeDeliveryMethod = quotationData.deliveryMethod || quotationData.deliveryTerms;

  // Normalize items and compute calculated net costs
  const processedItems: QuotationItem[] = (quotationData.items || []).map((item, idx) => {
    const shippingFee = item.shippingFee !== undefined ? item.shippingFee : item.freightCost;
    const otherFees = item.otherFees !== undefined ? item.otherFees : item.otherCost;
    const deliveryDays = item.deliveryDays !== undefined ? item.deliveryDays : item.leadTimeDays;

    const net = calculateNetPrice({
      quotedPrice: item.quotedPrice || 0,
      discountPercent: item.discountPercent,
      discountAmount: item.discountAmount,
      giftValue: item.giftValue,
      minQuantity: item.minQuantity,
    });

    const totalEst = calculateTotalEstimatedCost({
      netPricePerUnit: net,
      vatPercent: item.vatPercent,
      shippingFee,
      otherFees,
    });

    return {
      ...item,
      id: item.id || `qi-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      minQuantity: Math.max(1, item.minQuantity || 1),
      shippingFee,
      freightCost: shippingFee,
      otherFees,
      otherCost: otherFees,
      deliveryDays,
      leadTimeDays: deliveryDays,
      netPricePerUnit: net,
      netPrice: net,
      totalEstimatedCost: totalEst,
      estimatedTotalCost: totalEst,
      stockStatus: item.stockStatus || 'in_stock',
    };
  });

  if (quotationData.id) {
    // Edit existing quotation
    const index = quotations.findIndex((q) => q.id === quotationData.id);
    if (index !== -1) {
      const old = quotations[index];
      const updated = normalizeQuotation({
        ...old,
        ...quotationData,
        quoteDate: safeQuoteDate,
        expiryDate: safeExpiry ? safeDateISOString(safeExpiry).slice(0, 10) : old.expiryDate,
        validUntil: safeExpiry ? safeDateISOString(safeExpiry).slice(0, 10) : old.validUntil,
        deliveryMethod: safeDeliveryMethod || old.deliveryMethod,
        deliveryTerms: safeDeliveryMethod || old.deliveryTerms,
        items: processedItems.map((it) => ({ ...it, quotationId: old.id })),
        updatedAt: nowStr,
      });
      quotations[index] = updated;
      saveQuotations(quotations);
      syncDocToFirestore('supplierQuotations', updated.id, updated);

      addAuditLog({
        quotationId: updated.id,
        supplierId: updated.supplierId,
        action: 'update',
        description: `Chỉnh sửa báo giá ${updated.quotationCode} từ NCC ${updated.supplierName} (${updated.items.length} sản phẩm)`,
        changedBy: quotationData.createdBy || staffName,
        oldValues: old,
        newValues: updated,
      });

      if (!options?.skipWarehouseSync) {
        syncQuotationItemsToWarehouse(updated);
      }

      return updated;
    }
  }

  // Generate quotation code BG-YYYY-XXX
  const currentYear = new Date().getFullYear();
  const yearQuotes = quotations.filter((q) => q.quotationCode?.startsWith(`BG-${currentYear}`));
  const maxNum = yearQuotes.reduce((max, q) => {
    const match = q.quotationCode?.match(new RegExp(`BG-${currentYear}-(\\d+)`));
    if (match) {
      const num = parseInt(match[1], 10);
      return num > max ? num : max;
    }
    return max;
  }, 0);
  const nextCode = quotationData.quotationCode || `BG-${currentYear}-${String(maxNum + 1).padStart(3, '0')}`;
  const newId = `quote-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const newQuote = normalizeQuotation({
    ...quotationData,
    id: newId,
    quotationCode: nextCode,
    quoteDate: safeQuoteDate,
    expiryDate: safeExpiry ? safeDateISOString(safeExpiry).slice(0, 10) : undefined,
    validUntil: safeExpiry ? safeDateISOString(safeExpiry).slice(0, 10) : undefined,
    deliveryMethod: safeDeliveryMethod,
    deliveryTerms: safeDeliveryMethod,
    items: processedItems.map((it) => ({ ...it, quotationId: newId })),
    currency: quotationData.currency || 'VNĐ',
    status: quotationData.status || 'valid',
    createdBy: quotationData.createdBy || staffName,
    createdAt: nowStr,
    updatedAt: nowStr,
  });

  quotations.unshift(newQuote);
  saveQuotations(quotations);
  syncDocToFirestore('supplierQuotations', newQuote.id, newQuote);

  addAuditLog({
    quotationId: newQuote.id,
    supplierId: newQuote.supplierId,
    action: 'create',
    description: `Tạo báo giá mới ${newQuote.quotationCode} từ NCC ${newQuote.supplierName} (Ngày: ${newQuote.quoteDate}, ${newQuote.items.length} sản phẩm)`,
    changedBy: newQuote.createdBy || staffName,
    newValues: newQuote,
  });

  if (!options?.skipWarehouseSync) {
    syncQuotationItemsToWarehouse(newQuote);
  }

  return newQuote;
};

/**
 * Ghi nhận báo giá được nhập từ Kho / Bảng giá Net (DistributorQuoteModal) sang Trung tâm Báo giá NPP
 */
export const recordWarehouseQuoteInPriceHub = (
  product: Product,
  quoteData: {
    distributorName: string;
    quoteDate: string;
    quotedPrice: number;
    minQuantity: number;
    giftDescription?: string;
    giftValue?: number;
    inStockAtDistributor?: boolean;
    contactPerson?: string;
    note?: string;
    updatedBy?: string;
  }
): SupplierQuotation => {
  const cleanSupName = quoteData.distributorName.trim();
  const suppliers = getSuppliers();
  let supplier = suppliers.find(
    (s) => s.name.trim().toLowerCase() === cleanSupName.toLowerCase()
  );

  if (!supplier) {
    supplier = saveSupplier(
      {
        name: cleanSupName,
        contactPerson: quoteData.contactPerson?.trim() || undefined,
        productGroups: product.category ? [product.category] : [],
        isActive: true,
      },
      quoteData.updatedBy || 'Sale KDT'
    );
  }

  const syncedList = syncInventoryToPriceHub([product]);
  const priceProd =
    syncedList.find((p) => p.linkedInventoryProductId === product.id) ||
    syncedList.find((p) => p.model && p.model.toLowerCase() === product.sku.toLowerCase());

  const targetProductId =
    priceProd?.id ||
    savePriceProduct({
      name: product.name,
      model: product.sku,
      brand: product.brand || 'Chính hãng',
      category: product.category || 'Điện máy',
      unit: 'Cái',
      linkedInventoryProductId: product.id,
      linkedInventoryProductName: product.name,
      linkedInventoryProductSku: product.sku,
    }).id;

  const net = calculateNetPrice({
    quotedPrice: quoteData.quotedPrice,
    giftValue: quoteData.giftValue,
    minQuantity: quoteData.minQuantity,
  });

  return saveQuotation(
    {
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierCode: supplier.code,
      supplierContact: quoteData.contactPerson || supplier.contactPerson,
      supplierPhone: supplier.phone,
      quoteDate: (quoteData.quoteDate || new Date().toISOString()).slice(0, 10),
      currency: 'VNĐ',
      status: 'valid',
      notes: quoteData.note || 'Cập nhật từ Bảng giá Kho & Net',
      createdBy: quoteData.updatedBy || 'Sale KDT',
      items: [
        {
          id: `qi-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          quotationId: '',
          productId: targetProductId,
          productName: product.name,
          productModel: product.sku,
          unit: 'Cái',
          quotedPrice: quoteData.quotedPrice,
          giftDescription: quoteData.giftDescription,
          giftValue: quoteData.giftValue,
          minQuantity: Math.max(1, quoteData.minQuantity || 1),
          netPricePerUnit: net,
          netPrice: net,
          totalEstimatedCost: net,
          estimatedTotalCost: net,
          stockStatus: quoteData.inStockAtDistributor !== false ? 'in_stock' : 'pre_order',
          notes: quoteData.note,
        },
      ],
    },
    quoteData.updatedBy || 'Sale KDT',
    { skipWarehouseSync: true }
  );
};

// ========================================================
// 8. MODULE F – PRICE COMPARISON MATRIX FOR A PRODUCT
// ========================================================

export interface ProductPriceComparisonRow {
  supplierId: string;
  supplierName: string;
  contactPerson?: string;
  phone?: string;
  quoteDate: string;
  expiryDate?: string;
  quotedPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  giftDescription?: string;
  giftValue?: number;
  minQuantity: number;
  netPricePerUnit: number; // Giá sau chiết khấu (để xếp hạng)
  totalEstimatedCost: number; // Gồm VAT + ship nếu có
  isLowestPrice: boolean;
  isExpired: boolean;
  isStale: boolean; // Báo giá > 30 ngày
  stockStatus: 'in_stock' | 'order' | 'out_of_stock' | 'unconfirmed';
  deliveryDays?: number;
  paymentTerms?: string;
  notes?: string;
  quotationId: string;
  quotationCode: string;
  historyQuotesCount: number; // Số lần NCC này từng báo giá cho sản phẩm này
}

export interface PriceComparisonEntry {
  item: QuotationItem;
  quote: SupplierQuotation;
  supplier: Supplier;
  isLowestNetPrice: boolean;
  priceDifference: number;
  rank: number;
}

export const getProductPriceComparison = (
  productId: string,
  quotationsList?: SupplierQuotation[],
  suppliersList?: Supplier[]
): any => {
  const quotations = quotationsList || getQuotations();
  const suppliers = suppliersList || getSuppliers();

  // Find all quotation items matching this product
  interface QuoteMatch {
    quote: SupplierQuotation;
    item: QuotationItem;
    supplier: Supplier;
  }
  const matches: QuoteMatch[] = [];

  quotations.forEach((q) => {
    const sup = suppliers.find((s) => s.id === q.supplierId) || {
      id: q.supplierId,
      code: q.supplierCode || 'NCC',
      name: q.supplierName,
      isActive: true,
      createdAt: q.createdAt,
      updatedAt: q.updatedAt,
    };

    (q.items || []).forEach((item) => {
      if (item.productId === productId) {
        matches.push({ quote: q, item, supplier: sup });
      }
    });
  });

  if (matches.length === 0) {
    const emptyResult: any = [];
    emptyResult.productId = productId;
    emptyResult.bestSupplierQuote = undefined;
    emptyResult.allQuotes = [];
    return emptyResult;
  }

  // Sort matches by netPrice ascending (lowest price first)
  matches.sort((a, b) => {
    const netA = a.item.netPrice !== undefined ? a.item.netPrice : a.item.netPricePerUnit || 0;
    const netB = b.item.netPrice !== undefined ? b.item.netPrice : b.item.netPricePerUnit || 0;
    return netA - netB;
  });

  const lowestNet =
    matches[0].item.netPrice !== undefined
      ? matches[0].item.netPrice
      : matches[0].item.netPricePerUnit || 0;

  const allQuotes: PriceComparisonEntry[] = matches.map((m, idx) => {
    const curNet =
      m.item.netPrice !== undefined ? m.item.netPrice : m.item.netPricePerUnit || 0;
    return {
      item: {
        ...m.item,
        netPrice: curNet,
      },
      quote: m.quote,
      supplier: m.supplier,
      isLowestNetPrice: idx === 0,
      priceDifference: curNet - lowestNet,
      rank: idx + 1,
    };
  });

  const result: any = [...allQuotes];
  result.productId = productId;
  result.bestSupplierQuote = allQuotes[0];
  result.allQuotes = allQuotes;
  return result;
};

// ========================================================
// 9. MODULE G – FAST SEARCH & LOOKUP ENGINE
// ========================================================

export interface FastLookupResult {
  product: PriceProduct;
  latestPrice?: number;
  lowestActivePrice?: number;
  latestSupplierName?: string;
  latestQuoteDate?: string;
  totalSuppliersCount: number;
  totalQuotesCount: number;
  discountNote?: string;
  stockStatus?: 'in_stock' | 'order' | 'out_of_stock' | 'unconfirmed';
}

export const searchFastPriceHub = (
  query: string,
  productsList?: PriceProduct[],
  quotationsList?: SupplierQuotation[],
  suppliersList?: Supplier[],
  filters?: { brand?: string; category?: string } | string,
  inventoryProductsList?: Product[]
): any[] => {
  const products = productsList || getPriceProducts();
  const quotations = quotationsList || getQuotations();
  const suppliers = suppliersList || getSuppliers();
  const inventoryProducts = inventoryProductsList || getWarehouseProducts();

  let categoryFilter: string | undefined;
  let brandFilter: string | undefined;

  if (typeof filters === 'string') {
    categoryFilter = filters;
  } else if (filters) {
    categoryFilter = filters.category;
    brandFilter = filters.brand;
  }

  const qLower = query.toLowerCase().trim();

  const matchedProducts = products.filter((p) => {
    if (categoryFilter && categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (brandFilter && brandFilter !== 'all' && p.brand !== brandFilter) return false;
    if (!qLower) return true;
    return (
      p.name.toLowerCase().includes(qLower) ||
      (p.code || p.internalCode || '').toLowerCase().includes(qLower) ||
      (p.model || '').toLowerCase().includes(qLower) ||
      (p.brand || '').toLowerCase().includes(qLower) ||
      (p.origin || '').toLowerCase().includes(qLower) ||
      (p.specifications || p.specification || '').toLowerCase().includes(qLower)
    );
  });

  const now = new Date();
  const inventoryMap = new Map<string, Product>();
  inventoryProducts.forEach((ip) => inventoryMap.set(ip.id, ip));

  const results = matchedProducts.map((p) => {
    interface MatchRecord {
      q: SupplierQuotation;
      item: QuotationItem;
      supplier: Supplier;
    }
    const matches: MatchRecord[] = [];
    const linkedWarehouseProduct = p.linkedInventoryProductId
      ? inventoryMap.get(p.linkedInventoryProductId)
      : undefined;

    quotations.forEach((q) => {
      const sup = suppliers.find((s) => s.id === q.supplierId) || {
        id: q.supplierId,
        code: q.supplierCode || 'NCC',
        name: q.supplierName,
        isActive: true,
        createdAt: q.createdAt,
        updatedAt: q.updatedAt,
      };

      (q.items || []).forEach((item) => {
        if (item.productId === p.id) {
          matches.push({ q, item, supplier: sup });
        }
      });
    });

    // Sort by net price ascending for bestQuote
    const sortedByPrice = [...matches].sort((a, b) => {
      const netA = a.item.netPrice !== undefined ? a.item.netPrice : a.item.netPricePerUnit || 0;
      const netB = b.item.netPrice !== undefined ? b.item.netPrice : b.item.netPricePerUnit || 0;
      return netA - netB;
    });

    // Sort by quoteDate descending for latestQuote
    const sortedByDate = [...matches].sort(
      (a, b) => new Date(b.q.quoteDate).getTime() - new Date(a.q.quoteDate).getTime()
    );

    const bestMatch = sortedByPrice[0];
    const latestMatch = sortedByDate[0];

    const supplierSet = new Set<string>();
    matches.forEach((m) => supplierSet.add(m.q.supplierId));

    let bestQuoteObj = bestMatch
      ? {
          netPrice:
            bestMatch.item.netPrice !== undefined
              ? bestMatch.item.netPrice
              : bestMatch.item.netPricePerUnit || 0,
          quoteDate: bestMatch.q.quoteDate,
          stockStatus: bestMatch.item.stockStatus,
          leadTimeDays: bestMatch.item.deliveryDays || bestMatch.item.leadTimeDays,
        }
      : undefined;

    let latestQuoteObj = latestMatch
      ? {
          netPrice:
            latestMatch.item.netPrice !== undefined
              ? latestMatch.item.netPrice
              : latestMatch.item.netPricePerUnit || 0,
          quoteDate: latestMatch.q.quoteDate,
          stockStatus: latestMatch.item.stockStatus,
          leadTimeDays: latestMatch.item.deliveryDays || latestMatch.item.leadTimeDays,
        }
      : undefined;

    let bestSupplier = bestMatch ? bestMatch.supplier : undefined;

    // Fallback to linked warehouse distributor quote if no PriceHub quotation rows exist yet
    if (!bestQuoteObj && linkedWarehouseProduct && (linkedWarehouseProduct.distributorNetCost || linkedWarehouseProduct.distributorBasePrice)) {
      const net = linkedWarehouseProduct.distributorNetCost || linkedWarehouseProduct.distributorBasePrice || 0;
      const qDate = linkedWarehouseProduct.distributorQuoteDate || linkedWarehouseProduct.priceUpdatedAt || linkedWarehouseProduct.createdAt;
      bestQuoteObj = {
        netPrice: net,
        quoteDate: qDate,
        stockStatus: linkedWarehouseProduct.stock > 0 ? 'in_stock' : 'pre_order',
        leadTimeDays: linkedWarehouseProduct.stock > 0 ? 0 : 2,
      };
      latestQuoteObj = bestQuoteObj;
      if (linkedWarehouseProduct.distributorName) {
        bestSupplier = {
          id: 'warehouse-sup',
          code: 'NPP-KHO',
          name: linkedWarehouseProduct.distributorName,
          isActive: true,
          createdAt: qDate,
          updatedAt: qDate,
        };
        supplierSet.add(linkedWarehouseProduct.distributorName);
      }
    }

    const isStale = bestQuoteObj
      ? Math.floor((now.getTime() - new Date(bestQuoteObj.quoteDate).getTime()) / (1000 * 60 * 60 * 24)) > 30
      : false;

    return {
      product: p,
      linkedWarehouseProduct,
      bestQuote: bestQuoteObj,
      latestQuote: latestQuoteObj,
      bestSupplier,
      isStale,
      totalQuotesCount: matches.length || (bestQuoteObj ? 1 : 0),
      suppliersCount: supplierSet.size,
      totalSuppliersCount: supplierSet.size,
      latestPrice: latestQuoteObj?.netPrice,
      lowestActivePrice: bestQuoteObj?.netPrice,
      latestSupplierName: latestMatch?.q.supplierName || bestSupplier?.name,
      latestQuoteDate: latestMatch?.q.quoteDate || bestQuoteObj?.quoteDate,
      stockStatus: bestQuoteObj?.stockStatus,
    };
  });

  // Sort results so items with quotes and items in warehouse appear first cleanly
  return results.sort((a, b) => {
    const aHasQuote = a.bestQuote ? 1 : 0;
    const bHasQuote = b.bestQuote ? 1 : 0;
    if (aHasQuote !== bHasQuote) return bHasQuote - aHasQuote;
    const aStock = a.linkedWarehouseProduct?.stock || 0;
    const bStock = b.linkedWarehouseProduct?.stock || 0;
    if (aStock > 0 && bStock <= 0) return -1;
    if (bStock > 0 && aStock <= 0) return 1;
    return a.product.name.localeCompare(b.product.name, 'vi');
  });
};

// ========================================================
// 10. MODULE D (IMPORT TOOL) – EXCEL / CSV / PDF PARSER
// ========================================================

/**
 * Fuzzy score calculator between two strings (0 to 1)
 */
const calculateMatchScore = (str1: string, str2: string): number => {
  const s1 = str1.toLowerCase().replace(/[^a-z0-9]/g, '');
  const s2 = str2.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1.0;
  if (s1.includes(s2) || s2.includes(s1)) return 0.85;

  // Word token overlap
  const words1 = str1.toLowerCase().split(/\s+/).filter(Boolean);
  const words2 = str2.toLowerCase().split(/\s+/).filter(Boolean);
  const common = words1.filter((w) => words2.includes(w));
  return Number((common.length / Math.max(words1.length, words2.length)).toFixed(2));
};

/**
 * Đọc file Excel / CSV và tạo danh sách xem trước (Preview)
 */
export const parseExcelOrCsvFile = async (
  file: File,
  existingProductsList?: PriceProduct[],
  suppliersList?: Supplier[]
): Promise<any> => {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  // Convert to JSON array of objects
  const rawRows: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });
  const existingProducts = existingProductsList || getPriceProducts();
  const suppliers = suppliersList || getSuppliers();

  let detectedSupplierId: string | undefined;
  const fileNameLower = file.name.toLowerCase();
  for (const s of suppliers) {
    if (fileNameLower.includes(s.name.toLowerCase()) || (s.code && fileNameLower.includes(s.code.toLowerCase()))) {
      detectedSupplierId = s.id;
      break;
    }
  }

  const previewRows: QuotationImportPreviewRow[] = [];

  rawRows.forEach((row, idx) => {
    // Intelligently map common column header variations in Vietnamese & English
    const getVal = (keys: string[]): any => {
      for (const k of keys) {
        const foundKey = Object.keys(row).find((rk) => rk.toLowerCase().trim() === k.toLowerCase().trim());
        if (foundKey && row[foundKey] !== undefined && row[foundKey] !== '') {
          return row[foundKey];
        }
      }
      return '';
    };

    const name = String(getVal(['Tên sản phẩm', 'Tên hàng', 'Tên mặt hàng', 'Product Name', 'Item Name', 'Mô tả', 'Description']) || '').trim();
    const model = String(getVal(['Mã hàng', 'Model', 'Part Number', 'Mã SKU', 'Mã hiệu', 'SKU', 'Item Code']) || '').trim();
    const brand = String(getVal(['Hãng', 'Thương hiệu', 'Brand', 'Hãng sản xuất']) || '').trim();
    const unit = String(getVal(['ĐVT', 'Đơn vị tính', 'Unit', 'ĐVTính']) || 'Cái').trim();
    const rawPrice = getVal(['Đơn giá', 'Giá báo', 'Giá bán', 'Price', 'Quoted Price', 'Đơn giá niêm yết', 'Giá']);
    const rawDiscount = getVal(['Chiết khấu', 'CK %', 'Discount %', 'CK', 'Discount']);
    const rawQty = getVal(['Số lượng tối thiểu', 'MOQ', 'Số lượng', 'Min Quantity', 'Bậc SL', 'SL']);
    const rawNotes = getVal(['Ghi chú', 'Notes', 'Tình trạng', 'Tình trạng hàng']);

    // Parse numeric price
    let parsedPrice = 0;
    if (typeof rawPrice === 'number') {
      parsedPrice = rawPrice;
    } else if (typeof rawPrice === 'string') {
      const clean = rawPrice.replace(/[^0-9]/g, '');
      parsedPrice = clean ? parseInt(clean, 10) : 0;
    }

    // Parse discount percent
    let parsedDiscountPct = 0;
    if (typeof rawDiscount === 'number') {
      parsedDiscountPct = rawDiscount <= 1 ? rawDiscount * 100 : rawDiscount;
    } else if (typeof rawDiscount === 'string') {
      const clean = rawDiscount.replace(/[^0-9.]/g, '');
      parsedDiscountPct = clean ? parseFloat(clean) : 0;
    }

    const parsedMinQty = typeof rawQty === 'number' && rawQty > 0 ? rawQty : parseInt(String(rawQty).replace(/[^0-9]/g, ''), 10) || 1;

    // Validate line
    if (!name && !model && parsedPrice === 0) {
      return; // Skip empty row
    }

    let validationError = '';
    if (!name && !model) {
      validationError = 'Thiếu tên sản phẩm hoặc mã model';
    } else if (parsedPrice <= 0) {
      validationError = 'Đơn giá phải lớn hơn 0';
    }

    // Attempt fuzzy match with existing price products catalog
    let bestMatch: PriceProduct | null = null;
    let highestScore = 0;

    existingProducts.forEach((ep) => {
      let score = 0;
      if (model && ep.model) {
        score = Math.max(score, calculateMatchScore(model, ep.model) * 1.2);
      }
      if (name && ep.name) {
        score = Math.max(score, calculateMatchScore(name, ep.name));
      }
      if (score > highestScore && score >= 0.5) {
        highestScore = score;
        bestMatch = ep;
      }
    });

    const net = Math.round(parsedPrice * (1 - parsedDiscountPct / 100));

    previewRows.push({
      rowIndex: idx + 1,
      productName: name || model,
      rawProductName: name || model,
      productModel: model || undefined,
      rawModel: model || undefined,
      brand: brand || bestMatch?.brand || 'Chính hãng',
      category: bestMatch?.category || 'Khác',
      unit: unit || bestMatch?.unit || 'Cái',
      quotedPrice: parsedPrice,
      discountPercent: parsedDiscountPct > 0 ? parsedDiscountPct : undefined,
      netPrice: net,
      minQuantity: parsedMinQty,
      notes: rawNotes ? String(rawNotes) : undefined,
      matchedProductId: bestMatch?.id,
      matchedProductName: bestMatch?.name,
      matchScore: highestScore > 0 ? Number(highestScore.toFixed(2)) : undefined,
      isNewProduct: !bestMatch,
      createNewIfMissing: !bestMatch,
      isMatched: !!bestMatch,
      isValid: !validationError,
      hasError: !!validationError,
      validationError: validationError || undefined,
      errorMessage: validationError || undefined,
    });
  });

  const resultObj: any = [...previewRows];
  resultObj.rows = previewRows;
  resultObj.detectedSupplierId = detectedSupplierId;
  return resultObj;
};

/**
 * Thực thi import dữ liệu sau khi người dùng đã xem trước và xác nhận
 */
export const executeQuotationImport = (
  params: any,
  productsList?: PriceProduct[],
  suppliersList?: Supplier[],
  staffName?: string
): any => {
  const staff = staffName || params.staffName || 'Nhân viên Sale';
  const suppliers = suppliersList || getSuppliers();
  const supplier = suppliers.find((s) => s.id === params.supplierId);
  const supplierName = supplier?.name || 'Nhà cung cấp đối tác';

  const rows: QuotationImportPreviewRow[] = params.confirmedRows || params.rows || [];
  let createdCount = 0;
  const quotationItems: QuotationItem[] = [];

  rows.forEach((row: any, idx: number) => {
    if (row.hasError || (row.quotedPrice || 0) <= 0) return;

    let targetProductId = row.matchedProductId;

    // If marked as new product or no match, create a new PriceProduct in catalog
    if (row.createNewIfMissing || row.isNewProduct || !targetProductId) {
      const created = savePriceProduct(
        {
          name: row.rawProductName || row.productName,
          model: row.rawModel || row.productModel || '',
          brand: row.brand || 'Chính hãng',
          unit: row.unit || 'Cái',
          category: row.category || 'Khác',
          notes: `Tự động tạo từ import file: ${params.fileName}`,
        },
        staff
      );
      targetProductId = created.id;
      createdCount++;
    }

    const net = calculateNetPrice({
      quotedPrice: row.quotedPrice,
      discountPercent: row.discountPercent,
      discountAmount: row.discountAmount,
      minQuantity: row.minQuantity,
    });

    quotationItems.push({
      id: `qi-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      quotationId: '',
      productId: targetProductId,
      productName: row.rawProductName || row.productName,
      productModel: row.rawModel || row.productModel,
      unit: row.unit || 'Cái',
      quotedPrice: row.quotedPrice,
      discountPercent: row.discountPercent,
      discountAmount: row.discountAmount,
      minQuantity: row.minQuantity || 1,
      netPricePerUnit: net,
      netPrice: net,
      totalEstimatedCost: net,
      stockStatus: row.stockStatus || 'in_stock',
      notes: row.notes,
    });
  });

  // Save quotation
  const savedQuote = saveQuotation(
    {
      supplierId: params.supplierId,
      supplierName,
      supplierContact: supplier?.contactPerson,
      supplierPhone: supplier?.phone,
      quoteDate: params.quoteDate,
      expiryDate: params.expiryDate,
      currency: params.currency || 'VNĐ',
      status: 'valid',
      notes: `Nhập tự động từ file ${params.fileName} (${quotationItems.length} sản phẩm)`,
      createdBy: staff,
      items: quotationItems,
    },
    staff
  );

  return {
    ...savedQuote,
    quotation: savedQuote,
    createdProductsCount: createdCount,
  };
};

// ========================================================
// EXPORT ALIASES & COMPONENT HELPER WRAPPERS
// ========================================================
export const getSupplierQuotations = getQuotations;
export const saveSupplierQuotation = saveQuotation;
export const getQuotationAuditLogs = (quotationId?: string): QuotationAuditLog[] => {
  const allLogs = getAuditLogs();
  if (!quotationId) return allLogs;
  return allLogs.filter((log) => log.quotationId === quotationId);
};
export const deleteSupplier = deactivateSupplier;

export const calculateQuotationItemNetPrice = (params: {
  quotedPrice: number;
  discountPercent?: number;
  discountAmount?: number;
  giftValue?: number;
  minQuantity?: number;
}): number => {
  return calculateNetPrice(params);
};

export const calculateItemEstimatedCost = (params: {
  netPrice: number;
  vatPercent?: number;
  freightCost?: number;
  otherCost?: number;
}): number => {
  return calculateTotalEstimatedCost({
    netPricePerUnit: params.netPrice,
    vatPercent: params.vatPercent,
    shippingFee: params.freightCost,
    otherFees: params.otherCost,
  });
};

export const getSupplierStats = (
  supplierId: string,
  quotationsList?: SupplierQuotation[],
  productsList?: PriceProduct[]
) => {
  const allQ = quotationsList || getQuotations();
  const supplierQ = allQ.filter((q) => q.supplierId === supplierId);
  const prodIds = new Set<string>();
  supplierQ.forEach((q) => {
    (q.items || []).forEach((it) => prodIds.add(it.productId));
  });

  return {
    quotesCount: supplierQ.length,
    productsCount: prodIds.size,
  };
};

export const updateSupplierQuotationWithAudit = (
  quotationId: string,
  updates: Partial<SupplierQuotation>,
  staffName: string = 'Nhân viên Sale',
  reason: string = 'Cập nhật thông tin báo giá'
): SupplierQuotation | null => {
  const quotations = getQuotations();
  const index = quotations.findIndex((q) => q.id === quotationId);
  if (index === -1) return null;

  const old = quotations[index];
  const nextItems: QuotationItem[] = (updates.items || old.items || []).map((item, idx) => {
    const minQty = Math.max(1, item.minQuantity || 1);
    const shippingFee = item.shippingFee !== undefined ? item.shippingFee : item.freightCost;
    const otherFees = item.otherFees !== undefined ? item.otherFees : item.otherCost;
    const net = calculateNetPrice({
      quotedPrice: item.quotedPrice || 0,
      discountPercent: item.discountPercent,
      discountAmount: item.discountAmount,
      giftValue: item.giftValue,
      minQuantity: minQty,
    });
    const totalEst = calculateTotalEstimatedCost({
      netPricePerUnit: net,
      vatPercent: item.vatPercent,
      shippingFee,
      otherFees,
    });
    return {
      ...item,
      id: item.id || `qi-${Date.now()}-${idx}`,
      quotationId,
      minQuantity: minQty,
      netPricePerUnit: net,
      netPrice: net,
      totalEstimatedCost: totalEst,
      estimatedTotalCost: totalEst,
    };
  });

  const updated = normalizeQuotation({
    ...old,
    ...updates,
    items: nextItems,
    updatedAt: new Date().toISOString(),
  });

  quotations[index] = updated;
  saveQuotations(quotations);
  syncDocToFirestore('supplierQuotations', updated.id, updated);

  addAuditLog({
    quotationId,
    supplierId: updated.supplierId,
    action: 'update',
    description: `Cập nhật báo giá ${updated.quotationCode || `#${updated.id.slice(0, 8)}`} (${updated.supplierName}): ${reason}`,
    changedBy: staffName,
    reason,
    fieldChanged: 'Giá / Điều kiện báo giá',
    oldValue: `${(old.items || []).length} dòng báo giá`,
    newValue: `${(updated.items || []).length} dòng báo giá`,
    oldValues: old,
    newValues: updated,
  });

  syncQuotationItemsToWarehouse(updated);

  return updated;
};

export const deleteSupplierQuotation = (
  quotationId: string,
  reason: string = 'Xóa báo giá không còn sử dụng',
  staffName: string = 'Nhân viên Sale'
): boolean => {
  const quotations = getQuotations();
  const index = quotations.findIndex((q) => q.id === quotationId);
  if (index === -1) return false;

  const target = quotations[index];
  quotations.splice(index, 1);
  saveQuotations(quotations);
  deleteDocFromFirestore('supplierQuotations', quotationId);

  addAuditLog({
    quotationId,
    supplierId: target.supplierId,
    action: 'delete',
    description: `Xóa báo giá ${target.quotationCode || `#${target.id.slice(0, 8)}`} từ ${target.supplierName}: ${reason}`,
    changedBy: staffName,
    reason,
    oldValues: target,
  });

  return true;
};
