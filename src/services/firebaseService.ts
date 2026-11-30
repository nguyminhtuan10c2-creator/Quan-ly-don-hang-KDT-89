import {
  collection,
  doc,
  setDoc,
  getDocs,
  getDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Order,
  Product,
  Staff,
  StoreInfo,
  DepartureLocation,
  DeliveryTrip,
  PriceProduct,
  Supplier,
  SupplierQuotation,
} from '../types';
import {
  getOrders,
  getProducts,
  getStaffList,
  getStoreInfo,
  getDepartureLocations,
  getDeliveryTrips,
  saveOrders,
  saveProducts,
  saveStaffList,
  saveStoreInfo,
  setEntityChangeHandler,
  notifyListeners,
} from './storageService';
import {
  getPriceProducts,
  getSuppliers,
  getQuotations,
  getAuditLogs,
  savePriceProducts,
  saveSuppliers,
  saveQuotations,
  normalizePriceProduct,
  normalizeSupplier,
  normalizeQuotation,
  notifyPriceHubListeners,
  PRICE_HUB_KEYS,
} from './priceHubService';

export interface FirebaseSyncStatus {
  isConfigured: boolean;
  isConnected: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  totalSyncedOrders: number;
}

let syncStatus: FirebaseSyncStatus = {
  isConfigured: true,
  isConnected: false,
  isSyncing: false,
  lastSyncedAt: localStorage.getItem('kdt89_firebase_last_sync'),
  error: null,
  totalSyncedOrders: 0,
};

type SyncStatusListener = (status: FirebaseSyncStatus) => void;
const listeners = new Set<SyncStatusListener>();

export const subscribeToSyncStatus = (listener: SyncStatusListener) => {
  listeners.add(listener);
  listener({ ...syncStatus });
  return () => {
    listeners.delete(listener);
  };
};

const notifySyncStatus = () => {
  listeners.forEach((fn) => fn({ ...syncStatus }));
};

// Wire automatic entity sync to Firestore whenever local data changes (mobile or desktop)
setEntityChangeHandler((entity, action, data) => {
  if (entity === 'order') {
    if (action === 'save') {
      saveOrderToFirebase(data).catch(() => {});
    } else if (action === 'delete') {
      deleteOrderFromFirebase(data).catch(() => {});
    }
  } else if (entity === 'product') {
    if (action === 'save') {
      saveProductToFirebase(data).catch(() => {});
    } else if (action === 'delete') {
      deleteProductFromFirebase(data).catch(() => {});
    }
  } else if (entity === 'trip') {
    if (action === 'save') {
      saveTripToFirebase(data).catch(() => {});
    } else if (action === 'delete') {
      deleteTripFromFirebase(data).catch(() => {});
    }
  } else if (entity === 'staff') {
    if (action === 'save') {
      saveStaffToFirebase(data).catch(() => {});
    } else if (action === 'delete') {
      deleteStaffFromFirebase(data).catch(() => {});
    }
  }
});


/**
 * Upload all current local data (orders, products, staff, store info) to Firebase Firestore
 */
export async function syncAllToFirebase(): Promise<{ success: boolean; count: number }> {
  syncStatus.isSyncing = true;
  syncStatus.error = null;
  notifySyncStatus();

  try {
    const orders = getOrders();
    const products = getProducts();
    const staff = getStaffList();
    const store = getStoreInfo();

    // 1. Sync Store Info
    try {
      await setDoc(doc(db, 'storeSettings', 'info'), {
        name: store.name,
        phone: store.phone,
        address: store.address,
        taxCode: store.taxCode || '',
        website: store.website || '',
        bankAccount: store.bankAccount || '',
        bankName: store.bankName || '',
        bankOwner: store.bankOwner || '',
        lat: store.lat || 10.7418,
        lng: store.lng || 106.6722,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'storeSettings/info');
    }

    // 2. Sync Departure Locations (Kho hàng & Điểm xuất phát)
    const departureLocations = getDepartureLocations();
    for (const dep of departureLocations) {
      try {
        await setDoc(doc(db, 'departureLocations', dep.id), {
          id: String(dep.id),
          name: String(dep.name),
          address: String(dep.address),
          lat: Number(dep.lat || 10.7418),
          lng: Number(dep.lng || 106.6722),
          phone: String(dep.phone || ''),
          isDefault: Boolean(dep.isDefault),
          notes: String(dep.notes || ''),
          createdAt: String(dep.createdAt || new Date().toISOString()),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `departureLocations/${dep.id}`);
      }
    }

    // 3. Sync Orders
    for (const order of orders) {
      const cleanOrder = {
        id: String(order.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
        orderCode: String(order.orderCode || `ORD-${Date.now()}`).slice(0, 64),
        customerName: String(order.customerName || 'Khách lẻ').slice(0, 128),
        customerPhone: String(order.customerPhone || '0000000000').slice(0, 32),
        deliveryAddress: String(order.deliveryAddress || '').slice(0, 512),
        deliveryLat: typeof order.deliveryLat === 'number' ? order.deliveryLat : 0,
        deliveryLng: typeof order.deliveryLng === 'number' ? order.deliveryLng : 0,
        storeLat: typeof order.storeLat === 'number' ? order.storeLat : 10.7418,
        storeLng: typeof order.storeLng === 'number' ? order.storeLng : 106.6722,
        departureLocationId: String(order.departureLocationId || ''),
        departureLocationName: String(order.departureLocationName || ''),
        departureAddress: String(order.departureAddress || ''),
        employeeId: String(order.employeeId || ''),
        employeeName: String(order.employeeName || ''),
        totalAmount: Math.max(0, Number(order.totalAmount || 0)),
        subtotal: Math.max(0, Number(order.subtotal || order.totalAmount || 0)),
        shippingFee: Math.max(0, Number(order.shippingFee || 0)),
        prepaidAmount: Math.max(0, Number(order.prepaidAmount || 0)),
        remainingAmount: Math.max(0, Number(order.remainingAmount || 0)),
        deliveryDate: String(order.deliveryDate || ''),
        deliveryTime: String(order.deliveryTime || ''),
        deliveryStaffId: String(order.deliveryStaffId || ''),
        deliveryStaffName: String(order.deliveryStaffName || ''),
        deliveryStaffPhone: String(order.deliveryStaffPhone || ''),
        deliveryNotes: String(order.deliveryNotes || ''),
        paymentStatus: order.paymentStatus || 'unpaid',
        paymentMethod: String(order.paymentMethod || 'cod'),
        status: order.status || 'pending',
        notes: String(order.notes || '').slice(0, 1000),
        createdAt: String(order.createdAt || new Date().toISOString()),
        updatedAt: String(order.updatedAt || new Date().toISOString()),
        items: Array.isArray(order.items) ? JSON.parse(JSON.stringify(order.items)) : [],
        deliveryLogs: Array.isArray(order.deliveryLogs) ? JSON.parse(JSON.stringify(order.deliveryLogs)) : [],
        paymentLogs: Array.isArray(order.paymentLogs) ? JSON.parse(JSON.stringify(order.paymentLogs)) : [],
      };

      try {
        await setDoc(doc(db, 'orders', cleanOrder.id), cleanOrder);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orders/${cleanOrder.id}`);
      }
    }

    // 3. Sync Products
    for (const p of products) {
      const cleanProduct = {
        id: String(p.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
        name: String(p.name || 'Sản phẩm').trim().slice(0, 256) || 'Sản phẩm',
        sku: String(p.sku || p.id || 'SKU').trim().slice(0, 64) || 'SKU',
        stock: Math.max(0, Number(p.stock || 0)),
        price: Math.max(0, Number(p.price || 0)),
        costPrice: Math.max(0, Number(p.costPrice || 0)),
        category: String(p.category || 'Thiết bị gia dụng'),
        brand: String(p.brand || 'KDT-89'),
        isWarrantyEligible: Boolean(p.isWarrantyEligible),
        warrantyMonths: Number(p.warrantyMonths || 12),
        activationBonusAmount: Number(p.activationBonusAmount || 0),
        description: String(p.description || ''),
        isOrderOnDemand: Boolean(p.isOrderOnDemand),
        distributorName: String(p.distributorName || ''),
        distributorQuoteDate: String(p.distributorQuoteDate || ''),
        distributorBasePrice: Number(p.distributorBasePrice || 0),
        distributorMinQuantity: Number(p.distributorMinQuantity || 1),
        distributorGiftDesc: String(p.distributorGiftDesc || ''),
        distributorGiftValue: Number(p.distributorGiftValue || 0),
        distributorNetCost: Number(p.distributorNetCost || 0),
        priceNote: String(p.priceNote || ''),
        createdAt: String(p.createdAt || new Date().toISOString()),
      };

      try {
        await setDoc(doc(db, 'products', cleanProduct.id), cleanProduct);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `products/${cleanProduct.id}`);
      }
    }

    // 4. Sync Staff
    for (const s of staff) {
      const validRole = s.role === 'Admin' || s.role === 'Sales' || s.role === 'Delivery' ? s.role : 'Sales';
      const cleanStaff = {
        id: String(s.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
        employeeId: String(s.employeeId || 'NV').trim().slice(0, 64),
        employeeName: String(s.employeeName || 'Nhân viên').trim().slice(0, 128),
        role: validRole,
        email: String(s.email || ''),
        phone: String(s.phone || '').slice(0, 32),
        avatar: String(s.avatar || ''),
      };

      try {
        await setDoc(doc(db, 'staff', cleanStaff.id), cleanStaff);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `staff/${cleanStaff.id}`);
      }
    }

    // 5. Sync Delivery Trips
    const trips = getDeliveryTrips();
    for (const trip of trips) {
      const cleanTrip = {
        id: String(trip.id),
        tripCode: String(trip.tripCode),
        departureLocationId: String(trip.departureLocationId || ''),
        departureLocationName: String(trip.departureLocationName || ''),
        departureAddress: String(trip.departureAddress || ''),
        departureLat: Number(trip.departureLat || 10.7418),
        departureLng: Number(trip.departureLng || 106.6722),
        shipperId: String(trip.shipperId || ''),
        shipperName: String(trip.shipperName || ''),
        shipperPhone: String(trip.shipperPhone || ''),
        orderIds: Array.isArray(trip.orderIds) ? trip.orderIds : [],
        status: trip.status || 'planning',
        totalDistanceKm: Number(trip.totalDistanceKm || 0),
        totalDurationMins: Number(trip.totalDurationMins || 0),
        totalCodAmount: Number(trip.totalCodAmount || 0),
        totalItemsCount: Number(trip.totalItemsCount || 0),
        notes: String(trip.notes || ''),
        createdAt: String(trip.createdAt || new Date().toISOString()),
        startedAt: String(trip.startedAt || ''),
        completedAt: String(trip.completedAt || ''),
      };

      try {
        await setDoc(doc(db, 'deliveryTrips', cleanTrip.id), cleanTrip);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `deliveryTrips/${cleanTrip.id}`);
      }
    }

    // 6. Sync KDT Price Hub (Suppliers, PriceProducts, Quotations, AuditLogs)
    const priceProducts = getPriceProducts();
    for (const pp of priceProducts) {
      if (pp.id && /^[a-zA-Z0-9_-]+$/.test(pp.id)) {
        try {
          await setDoc(doc(db, 'priceProducts', pp.id), JSON.parse(JSON.stringify(pp)));
        } catch (err) {
          console.warn(`Could not sync priceProduct ${pp.id}:`, err);
        }
      }
    }

    const suppliers = getSuppliers();
    for (const sup of suppliers) {
      if (sup.id && /^[a-zA-Z0-9_-]+$/.test(sup.id)) {
        try {
          await setDoc(doc(db, 'suppliers', sup.id), JSON.parse(JSON.stringify(sup)));
        } catch (err) {
          console.warn(`Could not sync supplier ${sup.id}:`, err);
        }
      }
    }

    const quotations = getQuotations();
    for (const q of quotations) {
      if (q.id && /^[a-zA-Z0-9_-]+$/.test(q.id)) {
        try {
          await setDoc(doc(db, 'supplierQuotations', q.id), JSON.parse(JSON.stringify(q)));
        } catch (err) {
          console.warn(`Could not sync quotation ${q.id}:`, err);
        }
      }
    }

    const auditLogs = getAuditLogs().slice(0, 50);
    for (const log of auditLogs) {
      if (log.id && /^[a-zA-Z0-9_-]+$/.test(log.id)) {
        try {
          await setDoc(doc(db, 'quotationAuditLogs', log.id), JSON.parse(JSON.stringify(log)));
        } catch {
          // Audit logs are immutable after create; ignore update attempts
        }
      }
    }

    const now = new Date().toLocaleString('vi-VN');
    localStorage.setItem('kdt89_firebase_last_sync', now);
    syncStatus.isConnected = true;
    syncStatus.isSyncing = false;
    syncStatus.lastSyncedAt = now;
    syncStatus.totalSyncedOrders = orders.length;
    notifySyncStatus();

    return { success: true, count: orders.length };
  } catch (error) {
    syncStatus.isSyncing = false;
    syncStatus.error = error instanceof Error ? error.message : 'Lỗi đồng bộ Firebase';
    notifySyncStatus();
    throw error;
  }
}

/**
 * Fetch and pull data from Firestore down into local store
 */
export async function pullFromFirebase(): Promise<{ success: boolean; ordersCount: number }> {
  syncStatus.isSyncing = true;
  syncStatus.error = null;
  notifySyncStatus();

  try {
    // 1. Orders
    const ordersSnap = await getDocs(collection(db, 'orders'));
    const remoteOrders: Order[] = [];
    ordersSnap.forEach((docSnap) => {
      const data = docSnap.data() as any;
      if (data && data.id) {
        remoteOrders.push({
          ...data,
          items: Array.isArray(data.items) ? data.items : [],
          deliveryLogs: Array.isArray(data.deliveryLogs) ? data.deliveryLogs : [],
          paymentLogs: Array.isArray(data.paymentLogs) ? data.paymentLogs : [],
        } as Order);
      }
    });

    if (remoteOrders.length > 0) {
      saveOrders(remoteOrders);
    }

    // 2. Products
    const productsSnap = await getDocs(collection(db, 'products'));
    const remoteProducts: Product[] = [];
    productsSnap.forEach((docSnap) => {
      remoteProducts.push(docSnap.data() as Product);
    });

    if (remoteProducts.length > 0) {
      saveProducts(remoteProducts);
    }

    // 3. Staff
    const staffSnap = await getDocs(collection(db, 'staff'));
    const remoteStaff: Staff[] = [];
    staffSnap.forEach((docSnap) => {
      const d = docSnap.data() as Staff;
      if (d && d.id && d.employeeId) {
        remoteStaff.push(d);
      }
    });

    if (remoteStaff.length > 0) {
      // Merge with any local staff created offline not yet uploaded
      const localStaff = getStaffList();
      const mergedStaff = [...remoteStaff];
      localStaff.forEach((ls) => {
        const exists = mergedStaff.some(
          (rs) =>
            rs.id === ls.id ||
            rs.employeeId.trim().toLowerCase() === ls.employeeId.trim().toLowerCase()
        );
        if (!exists) {
          mergedStaff.push(ls);
          saveStaffToFirebase(ls).catch(() => {});
        }
      });
      mergedStaff.sort((a, b) => a.employeeId.localeCompare(b.employeeId));
      saveStaffList(mergedStaff);
    }

    // 4. Price Hub (Products, Suppliers, Quotations)
    try {
      const ppSnap = await getDocs(collection(db, 'priceProducts'));
      const remotePriceProducts: PriceProduct[] = [];
      ppSnap.forEach((s) => {
        const d = s.data() as PriceProduct;
        if (d && d.id && d.name) remotePriceProducts.push(normalizePriceProduct(d));
      });
      if (remotePriceProducts.length > 0) savePriceProducts(remotePriceProducts);

      const supSnap = await getDocs(collection(db, 'suppliers'));
      const remoteSuppliers: Supplier[] = [];
      supSnap.forEach((s) => {
        const d = s.data() as Supplier;
        if (d && d.id && d.name) remoteSuppliers.push(normalizeSupplier(d));
      });
      if (remoteSuppliers.length > 0) saveSuppliers(remoteSuppliers);

      const quoteSnap = await getDocs(collection(db, 'supplierQuotations'));
      const remoteQuotes: SupplierQuotation[] = [];
      quoteSnap.forEach((s) => {
        const d = s.data() as SupplierQuotation;
        if (d && d.id) remoteQuotes.push(normalizeQuotation(d));
      });
      if (remoteQuotes.length > 0) saveQuotations(remoteQuotes);
    } catch (phErr) {
      console.warn('Pull Price Hub notice:', phErr);
    }

    const now = new Date().toLocaleString('vi-VN');
    localStorage.setItem('kdt89_firebase_last_sync', now);
    syncStatus.isConnected = true;
    syncStatus.isSyncing = false;
    syncStatus.lastSyncedAt = now;
    syncStatus.totalSyncedOrders = remoteOrders.length;
    notifySyncStatus();

    return { success: true, ordersCount: remoteOrders.length };
  } catch (error) {
    syncStatus.isSyncing = false;
    syncStatus.error = error instanceof Error ? error.message : 'Lỗi tải từ Firebase';
    notifySyncStatus();
    throw error;
  }
}

/**
 * Delete a delivery trip from Firestore
 */
export async function deleteTripFromFirebase(tripId: string): Promise<boolean> {
  try {
    await deleteDoc(doc(db, 'deliveryTrips', tripId));
    return true;
  } catch (err) {
    console.warn('Could not delete trip from Firebase Firestore:', err);
    return false;
  }
}

/**
 * Delete an order from Firestore
 */
export async function deleteOrderFromFirebase(orderId: string): Promise<boolean> {
  try {
    await deleteDoc(doc(db, 'orders', orderId));
    return true;
  } catch (err) {
    console.warn('Could not delete order from Firebase Firestore:', err);
    return false;
  }
}

/**
 * Direct real-time sync single order to Firestore
 */
export async function saveOrderToFirebase(order: Order): Promise<boolean> {
  try {
    const cleanOrder = {
      id: String(order.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
      orderCode: String(order.orderCode || `ORD-${Date.now()}`).slice(0, 64),
      customerName: String(order.customerName || 'Khách lẻ').slice(0, 128),
      customerPhone: String(order.customerPhone || '0000000000').slice(0, 32),
      deliveryAddress: String(order.deliveryAddress || '').slice(0, 512),
      deliveryLat: typeof order.deliveryLat === 'number' ? order.deliveryLat : 0,
      deliveryLng: typeof order.deliveryLng === 'number' ? order.deliveryLng : 0,
      storeLat: typeof order.storeLat === 'number' ? order.storeLat : 10.7418,
      storeLng: typeof order.storeLng === 'number' ? order.storeLng : 106.6722,
      departureLocationId: String(order.departureLocationId || ''),
      departureLocationName: String(order.departureLocationName || ''),
      departureAddress: String(order.departureAddress || ''),
      employeeId: String(order.employeeId || ''),
      employeeName: String(order.employeeName || ''),
      totalAmount: Math.max(0, Number(order.totalAmount || 0)),
      subtotal: Math.max(0, Number(order.subtotal || order.totalAmount || 0)),
      shippingFee: Math.max(0, Number(order.shippingFee || 0)),
      prepaidAmount: Math.max(0, Number(order.prepaidAmount || 0)),
      remainingAmount: Math.max(0, Number(order.remainingAmount || 0)),
      deliveryDate: String(order.deliveryDate || ''),
      deliveryTime: String(order.deliveryTime || ''),
      deliveryStaffId: String(order.deliveryStaffId || ''),
      deliveryStaffName: String(order.deliveryStaffName || ''),
      deliveryStaffPhone: String(order.deliveryStaffPhone || ''),
      deliveryNotes: String(order.deliveryNotes || ''),
      paymentStatus: order.paymentStatus || 'unpaid',
      paymentMethod: String(order.paymentMethod || 'cod'),
      status: order.status || 'pending',
      notes: String(order.notes || '').slice(0, 1000),
      createdAt: String(order.createdAt || new Date().toISOString()),
      updatedAt: String(order.updatedAt || new Date().toISOString()),
      items: Array.isArray(order.items) ? JSON.parse(JSON.stringify(order.items)) : [],
      deliveryLogs: Array.isArray(order.deliveryLogs) ? JSON.parse(JSON.stringify(order.deliveryLogs)) : [],
      paymentLogs: Array.isArray(order.paymentLogs) ? JSON.parse(JSON.stringify(order.paymentLogs)) : [],
    };
    await setDoc(doc(db, 'orders', cleanOrder.id), cleanOrder);
    return true;
  } catch (err) {
    console.warn('Could not sync order to Firebase:', err);
    return false;
  }
}

/**
 * Direct real-time sync single product to Firestore
 */
export async function saveProductToFirebase(product: Product): Promise<boolean> {
  try {
    const cleanProduct = {
      id: String(product.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
      name: String(product.name || 'Sản phẩm').trim().slice(0, 256) || 'Sản phẩm',
      sku: String(product.sku || product.id || 'SKU').trim().slice(0, 64) || 'SKU',
      stock: Math.max(0, Number(product.stock || 0)),
      price: Math.max(0, Number(product.price || 0)),
      costPrice: Math.max(0, Number(product.costPrice || 0)),
      category: String(product.category || 'Thiết bị gia dụng'),
      brand: String(product.brand || 'KDT-89'),
      isWarrantyEligible: Boolean(product.isWarrantyEligible),
      warrantyMonths: Number(product.warrantyMonths || 12),
      activationBonusAmount: Number(product.activationBonusAmount || 0),
      description: String(product.description || ''),
      isOrderOnDemand: Boolean(product.isOrderOnDemand),
      distributorName: String(product.distributorName || ''),
      distributorQuoteDate: String(product.distributorQuoteDate || ''),
      distributorBasePrice: Number(product.distributorBasePrice || 0),
      distributorMinQuantity: Number(product.distributorMinQuantity || 1),
      distributorGiftDesc: String(product.distributorGiftDesc || ''),
      distributorGiftValue: Number(product.distributorGiftValue || 0),
      distributorNetCost: Number(product.distributorNetCost || 0),
      createdAt: String(product.createdAt || new Date().toISOString()),
      priceUpdatedAt: String(product.priceUpdatedAt || new Date().toISOString()),
      priceUpdatedBy: String(product.priceUpdatedBy || ''),
      priceNote: String(product.priceNote || ''),
      priceHistory: Array.isArray(product.priceHistory) ? product.priceHistory : [],
      stockUpdatedAt: String(product.stockUpdatedAt || new Date().toISOString()),
      stockHistory: Array.isArray(product.stockHistory) ? product.stockHistory : [],
    };
    await setDoc(doc(db, 'products', cleanProduct.id), cleanProduct);
    return true;
  } catch (err) {
    console.warn('Could not sync product to Firebase:', err);
    return false;
  }
}

/**
 * Direct real-time sync single delivery trip to Firestore
 */
export async function saveTripToFirebase(trip: DeliveryTrip): Promise<boolean> {
  try {
    const cleanTrip = {
      id: String(trip.id),
      tripCode: String(trip.tripCode),
      departureLocationId: String(trip.departureLocationId || ''),
      departureLocationName: String(trip.departureLocationName || ''),
      departureAddress: String(trip.departureAddress || ''),
      departureLat: Number(trip.departureLat || 10.7418),
      departureLng: Number(trip.departureLng || 106.6722),
      shipperId: String(trip.shipperId || ''),
      shipperName: String(trip.shipperName || ''),
      shipperPhone: String(trip.shipperPhone || ''),
      orderIds: Array.isArray(trip.orderIds) ? trip.orderIds : [],
      status: trip.status || 'planning',
      totalDistanceKm: Number(trip.totalDistanceKm || 0),
      totalDurationMins: Number(trip.totalDurationMins || 0),
      totalCodAmount: Number(trip.totalCodAmount || 0),
      totalItemsCount: Number(trip.totalItemsCount || 0),
      notes: String(trip.notes || ''),
      createdAt: String(trip.createdAt || new Date().toISOString()),
      startedAt: String(trip.startedAt || ''),
      completedAt: String(trip.completedAt || ''),
    };
    await setDoc(doc(db, 'deliveryTrips', cleanTrip.id), cleanTrip);
    return true;
  } catch (err) {
    console.warn('Could not sync trip to Firebase:', err);
    return false;
  }
}

/**
 * Delete product from Firestore
 */
export async function deleteProductFromFirebase(productId: string): Promise<boolean> {
  try {
    const cleanId = String(productId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    if (cleanId) {
      await deleteDoc(doc(db, 'products', cleanId));
    }
    if (productId && productId !== cleanId && /^[a-zA-Z0-9_-]+$/.test(productId)) {
      await deleteDoc(doc(db, 'products', productId));
    }
    return true;
  } catch (err) {
    console.warn('Could not delete product from Firestore:', err);
    return false;
  }
}

/**
 * Direct real-time sync single staff to Firestore
 */
export async function saveStaffToFirebase(staff: Staff): Promise<boolean> {
  try {
    const validRole =
      staff.role === 'Admin' || staff.role === 'Sales' || staff.role === 'Delivery'
        ? staff.role
        : 'Sales';
    const cleanId = String(staff.id || `staff-${Date.now()}`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128);
    const cleanStaff = {
      id: cleanId,
      employeeId: String(staff.employeeId || 'NV').trim().slice(0, 64),
      employeeName: String(staff.employeeName || 'Nhân viên').trim().slice(0, 128),
      role: validRole,
      email: String(staff.email || ''),
      phone: String(staff.phone || '').slice(0, 32),
      avatar: String(staff.avatar || ''),
    };
    await setDoc(doc(db, 'staff', cleanStaff.id), cleanStaff);
    return true;
  } catch (err) {
    console.warn('Could not sync staff to Firebase:', err);
    return false;
  }
}

/**
 * Delete staff from Firestore
 */
export async function deleteStaffFromFirebase(staffId: string): Promise<boolean> {
  try {
    if (!/^[a-zA-Z0-9_-]+$/.test(staffId)) return false;
    await deleteDoc(doc(db, 'staff', staffId));
    return true;
  } catch (err) {
    console.warn('Could not delete staff from Firestore:', err);
    return false;
  }
}

/**
 * Initialize 2-way real-time listeners for orders, products, trips, staff, and Price Hub
 * Whenever data changes on phone or another browser/app, desktop receives snapshot and updates immediately!
 */
let realtimeUnsubscribes: Array<() => void> = [];

export function initRealtimeFirestoreSync(onDataChange?: () => void) {
  if (realtimeUnsubscribes.length > 0) {
    return () => {};
  }

  try {
    // 1. Orders Listener
    const unsubOrders = onSnapshot(collection(db, 'orders'), (snapshot) => {
      if (snapshot.empty) return;
      const remoteOrders: Order[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as any;
        if (data && data.id && data.orderCode) {
          remoteOrders.push({
            ...data,
            items: Array.isArray(data.items) ? data.items : [],
            deliveryLogs: Array.isArray(data.deliveryLogs) ? data.deliveryLogs : [],
            paymentLogs: Array.isArray(data.paymentLogs) ? data.paymentLogs : [],
          } as Order);
        }
      });
      if (remoteOrders.length > 0) {
        remoteOrders.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        localStorage.setItem('ordermanager_orders_v5', JSON.stringify(remoteOrders));
        syncStatus.isConnected = true;
        syncStatus.totalSyncedOrders = remoteOrders.length;
        syncStatus.lastSyncedAt = new Date().toLocaleTimeString('vi-VN');
        notifySyncStatus();
        notifyListeners();
        if (onDataChange) onDataChange();
      }
    }, (err) => {
      console.warn('Realtime Orders sync listener notice:', err);
    });

    // 2. Products Listener
    const unsubProducts = onSnapshot(collection(db, 'products'), (snapshot) => {
      if (snapshot.empty) return;
      const remoteProducts: Product[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Product;
        if (data && data.id && data.name) {
          remoteProducts.push(data);
        }
      });
      if (remoteProducts.length > 0) {
        localStorage.setItem('ordermanager_products_v5', JSON.stringify(remoteProducts));
        notifyListeners();
        if (onDataChange) onDataChange();
      }
    }, (err) => {
      console.warn('Realtime Products sync listener notice:', err);
    });

    // 3. Delivery Trips Listener
    const unsubTrips = onSnapshot(collection(db, 'deliveryTrips'), (snapshot) => {
      if (snapshot.empty) return;
      const remoteTrips: DeliveryTrip[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as DeliveryTrip;
        if (data && data.id && data.tripCode) {
          remoteTrips.push(data);
        }
      });
      if (remoteTrips.length > 0) {
        localStorage.setItem('ordermanager_delivery_trips_v5', JSON.stringify(remoteTrips));
        notifyListeners();
        if (onDataChange) onDataChange();
      }
    }, (err) => {
      console.warn('Realtime Trips sync listener notice:', err);
    });

    // 4. Staff Listener (Real-time sync across web, PWA & mobile)
    let isFirstStaffSnapshot = true;
    const unsubStaff = onSnapshot(collection(db, 'staff'), (snapshot) => {
      const remoteStaff: Staff[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Staff;
        if (data && data.id && data.employeeId && data.employeeName) {
          remoteStaff.push(data);
        }
      });

      if (isFirstStaffSnapshot) {
        isFirstStaffSnapshot = false;
        const localStaff = getStaffList();
        if (remoteStaff.length === 0) {
          // Seed Firestore with local staff if collection is empty
          localStaff.forEach((ls) => saveStaffToFirebase(ls).catch(() => {}));
          return;
        }
        // Merge any custom staff created locally that isn't on Firestore yet
        const merged = [...remoteStaff];
        localStaff.forEach((ls) => {
          const exists = merged.some(
            (rs) =>
              rs.id === ls.id ||
              rs.employeeId.trim().toLowerCase() === ls.employeeId.trim().toLowerCase()
          );
          if (!exists) {
            merged.push(ls);
            saveStaffToFirebase(ls).catch(() => {});
          }
        });
        merged.sort((a, b) => a.employeeId.localeCompare(b.employeeId));
        localStorage.setItem('ordermanager_staff_v5', JSON.stringify(merged));
        notifyListeners();
        if (onDataChange) onDataChange();
      } else if (remoteStaff.length > 0) {
        remoteStaff.sort((a, b) => a.employeeId.localeCompare(b.employeeId));
        localStorage.setItem('ordermanager_staff_v5', JSON.stringify(remoteStaff));
        notifyListeners();
        if (onDataChange) onDataChange();
      }
    }, (err) => {
      console.warn('Realtime Staff sync listener notice:', err);
    });

    realtimeUnsubscribes = [unsubOrders, unsubProducts, unsubTrips, unsubStaff];

    // 5. Price Hub Listeners (Price Products, Suppliers, Quotations)
    try {
      const unsubPriceProds = onSnapshot(
        collection(db, 'priceProducts'),
        (snapshot) => {
          if (snapshot.empty) return;
          const remote: PriceProduct[] = [];
          snapshot.forEach((snap) => {
            const d = snap.data() as PriceProduct;
            if (d && d.id && d.name) remote.push(normalizePriceProduct(d));
          });
          if (remote.length > 0) {
            localStorage.setItem(PRICE_HUB_KEYS.PRODUCTS, JSON.stringify(remote));
            notifyPriceHubListeners();
            if (onDataChange) onDataChange();
          }
        },
        (err) => {
          console.warn('Realtime priceProducts sync notice:', err);
        }
      );

      const unsubSuppliers = onSnapshot(
        collection(db, 'suppliers'),
        (snapshot) => {
          if (snapshot.empty) return;
          const remote: Supplier[] = [];
          snapshot.forEach((snap) => {
            const d = snap.data() as Supplier;
            if (d && d.id && d.name) remote.push(normalizeSupplier(d));
          });
          if (remote.length > 0) {
            localStorage.setItem(PRICE_HUB_KEYS.SUPPLIERS, JSON.stringify(remote));
            notifyPriceHubListeners();
            notifyListeners();
            if (onDataChange) onDataChange();
          }
        },
        (err) => {
          console.warn('Realtime suppliers sync notice:', err);
        }
      );

      const unsubQuotes = onSnapshot(
        collection(db, 'supplierQuotations'),
        (snapshot) => {
          if (snapshot.empty) return;
          const remote: SupplierQuotation[] = [];
          snapshot.forEach((snap) => {
            const d = snap.data() as SupplierQuotation;
            if (d && d.id) remote.push(normalizeQuotation(d));
          });
          if (remote.length > 0) {
            localStorage.setItem(PRICE_HUB_KEYS.QUOTATIONS, JSON.stringify(remote));
            notifyPriceHubListeners();
            if (onDataChange) onDataChange();
          }
        },
        (err) => {
          console.warn('Realtime supplierQuotations sync notice:', err);
        }
      );

      realtimeUnsubscribes.push(unsubPriceProds, unsubSuppliers, unsubQuotes);
    } catch (e) {
      console.warn('Price Hub realtime sync notice:', e);
    }

    return () => {
      realtimeUnsubscribes.forEach((unsub) => unsub());
      realtimeUnsubscribes = [];
    };
  } catch (err) {
    console.warn('Could not initialize Firestore realtime sync:', err);
    return () => {};
  }
}


