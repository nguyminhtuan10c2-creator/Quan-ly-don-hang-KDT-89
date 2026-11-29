import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Package,
  Plus,
  Search,
  Check,
  Building2,
  FolderTree,
  DollarSign,
  TrendingUp,
  Tag,
  ArrowRight,
  Layers,
  Sparkles,
  ChevronDown,
  Warehouse,
  Trash2,
  FileSpreadsheet,
  Copy,
  Calendar,
} from 'lucide-react';
import { Product, CategoryItem, BrandItem } from '../types';
import {
  saveProduct,
  saveCategory,
  saveBrand,
  formatVND,
  getActiveStaff,
  getAllDistributorNames,
  DISTRIBUTOR_PRESETS,
} from '../services/storageService';

interface StockImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories: CategoryItem[];
  brands: BrandItem[];
  onStockImported: (savedProduct: Product, addedCount: number) => void;
  initialProduct?: Product | null;
}

export interface BulkImportItem {
  id: string;
  productId?: string;
  name: string;
  model: string;
  category: string;
  brand: string;
  quantity: number;
  costPrice: number;
  retailPrice: number;
}

export const StockImportModal: React.FC<StockImportModalProps> = ({
  isOpen,
  onClose,
  products,
  categories,
  brands,
  onStockImported,
  initialProduct = null,
}) => {
  if (!isOpen) return null;

  const activeStaff = getActiveStaff();

  // Mode: 'single' (Nhập lẻ) | 'bulk' (Nhập hàng loạt)
  const [importMode, setImportMode] = useState<'single' | 'bulk'>('single');

  // Local categories, brands & distributors state to allow instant quick-add without reload
  const [localCategories, setLocalCategories] = useState<CategoryItem[]>(categories);
  const [localBrands, setLocalBrands] = useState<BrandItem[]>(brands);
  const [localDistributors, setLocalDistributors] = useState<string[]>(getAllDistributorNames());

  useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  useEffect(() => {
    setLocalBrands(brands);
  }, [brands]);

  // Distributor Selection for Single & Bulk mode
  const [selectedDistributor, setSelectedDistributor] = useState<string>(
    initialProduct?.distributorName || localDistributors[0] || 'NPP Daikin Miền Nam'
  );
  const [isDistributorDropdownOpen, setIsDistributorDropdownOpen] = useState(false);
  const [distributorQuery, setDistributorQuery] = useState('');
  const distributorDropdownRef = useRef<HTMLDivElement>(null);

  // ==========================================
  // SINGLE ITEM IMPORT STATE
  // ==========================================
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(initialProduct);
  const [productSearch, setProductSearch] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const [productName, setProductName] = useState(initialProduct?.name || '');
  const [productModel, setProductModel] = useState(initialProduct?.sku || '');
  const [selectedCategory, setSelectedCategory] = useState(
    initialProduct?.category || categories[0]?.name || 'Máy lạnh'
  );
  const [selectedBrand, setSelectedBrand] = useState(
    initialProduct?.brand || brands[0]?.name || 'Daikin'
  );
  const [importQuantity, setImportQuantity] = useState<number>(5);
  const [costPrice, setCostPrice] = useState<number | ''>(
    initialProduct?.costPrice || 5000000
  );
  const [retailPrice, setRetailPrice] = useState<number | ''>(
    initialProduct?.price || 6200000
  );
  const [importNote, setImportNote] = useState('');

  // Category dropdown state
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState('');
  const categoryDropdownRef = useRef<HTMLDivElement>(null);

  // Brand dropdown state
  const [isBrandDropdownOpen, setIsBrandDropdownOpen] = useState(false);
  const [brandQuery, setBrandQuery] = useState('');
  const brandDropdownRef = useRef<HTMLDivElement>(null);

  // ==========================================
  // BULK IMPORT STATE (Hàng loạt nhiều món)
  // ==========================================
  const [bulkRows, setBulkRows] = useState<BulkImportItem[]>([
    {
      id: 'row-1',
      name: '',
      model: '',
      category: categories[0]?.name || 'Máy lạnh',
      brand: brands[0]?.name || 'Daikin',
      quantity: 5,
      costPrice: 5000000,
      retailPrice: 6200000,
    },
    {
      id: 'row-2',
      name: '',
      model: '',
      category: categories[0]?.name || 'Máy lạnh',
      brand: brands[0]?.name || 'Panasonic',
      quantity: 5,
      costPrice: 6000000,
      retailPrice: 7500000,
    },
  ]);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkPasteOpen, setBulkPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [activeRowSearchId, setActiveRowSearchId] = useState<string | null>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target as Node)) {
        setIsCategoryDropdownOpen(false);
      }
      if (brandDropdownRef.current && !brandDropdownRef.current.contains(e.target as Node)) {
        setIsBrandDropdownOpen(false);
      }
      if (distributorDropdownRef.current && !distributorDropdownRef.current.contains(e.target as Node)) {
        setIsDistributorDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter existing products for quick lookup in single mode
  const suggestedProducts = useMemo(() => {
    if (!productSearch.trim()) return [];
    const q = productSearch.toLowerCase().trim();
    return products
      .filter((p) => {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          (p.category && p.category.toLowerCase().includes(q))
        );
      })
      .slice(0, 7);
  }, [products, productSearch]);

  // Filter categories
  const filteredCategories = useMemo(() => {
    const q = categoryQuery.toLowerCase().trim();
    if (!q) return localCategories;
    return localCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [localCategories, categoryQuery]);

  const canQuickAddCategory = useMemo(() => {
    const q = categoryQuery.trim();
    if (!q) return false;
    return !localCategories.some((c) => c.name.toLowerCase() === q.toLowerCase());
  }, [localCategories, categoryQuery]);

  // Filter brands
  const filteredBrands = useMemo(() => {
    const q = brandQuery.toLowerCase().trim();
    if (!q) return localBrands;
    return localBrands.filter((b) => b.name.toLowerCase().includes(q));
  }, [localBrands, brandQuery]);

  const canQuickAddBrand = useMemo(() => {
    const q = brandQuery.trim();
    if (!q) return false;
    return !localBrands.some((b) => b.name.toLowerCase() === q.toLowerCase());
  }, [localBrands, brandQuery]);

  // Filter distributors
  const filteredDistributors = useMemo(() => {
    const q = distributorQuery.toLowerCase().trim();
    if (!q) return localDistributors;
    return localDistributors.filter((d) => d.toLowerCase().includes(q));
  }, [localDistributors, distributorQuery]);

  const canQuickAddDistributor = useMemo(() => {
    const q = distributorQuery.trim();
    if (!q) return false;
    return !localDistributors.some((d) => d.toLowerCase() === q.toLowerCase());
  }, [localDistributors, distributorQuery]);

  // Handlers for single mode
  const handleSelectProduct = (p: Product) => {
    setSelectedProduct(p);
    setProductName(p.name);
    setProductModel(p.sku || '');
    setSelectedCategory(p.category || localCategories[0]?.name || 'Máy lạnh');
    setSelectedBrand(p.brand || localBrands[0]?.name || 'Daikin');
    setCostPrice(p.costPrice || Math.round(p.price * 0.78));
    setRetailPrice(p.price);
    if (p.distributorName) {
      setSelectedDistributor(p.distributorName);
    }
    setImportQuantity(5);
    setProductSearch('');
    setIsSearchFocused(false);
  };

  const handleResetToNew = () => {
    setSelectedProduct(null);
    setProductName('');
    setProductModel('');
    setCostPrice(5000000);
    setRetailPrice(6200000);
    setImportQuantity(5);
    setImportNote('');
  };

  const handleQuickAddCategory = (catName: string) => {
    const trimmed = catName.trim();
    if (!trimmed) return;
    const newCat = saveCategory({ name: trimmed });
    setLocalCategories((prev) => [...prev, newCat]);
    setSelectedCategory(trimmed);
    setCategoryQuery('');
    setIsCategoryDropdownOpen(false);
  };

  const handleQuickAddBrand = (bName: string) => {
    const trimmed = bName.trim();
    if (!trimmed) return;
    const newBrand = saveBrand({ name: trimmed });
    setLocalBrands((prev) => [...prev, newBrand]);
    setSelectedBrand(trimmed);
    setBrandQuery('');
    setIsBrandDropdownOpen(false);
  };

  const handleQuickAddDistributor = (distName: string) => {
    const trimmed = distName.trim();
    if (!trimmed) return;
    setLocalDistributors((prev) => (prev.includes(trimmed) ? prev : [trimmed, ...prev]));
    setSelectedDistributor(trimmed);
    setDistributorQuery('');
    setIsDistributorDropdownOpen(false);
  };

  const applyMarginPct = (pct: number) => {
    const baseCost = Number(costPrice) || 0;
    if (baseCost <= 0) return;
    const calculatedRetail = Math.round((baseCost * (1 + pct / 100)) / 10000) * 10000;
    setRetailPrice(calculatedRetail);
  };

  const profitPerUnit = useMemo(() => {
    const retail = Number(retailPrice) || 0;
    const cost = Number(costPrice) || 0;
    return retail - cost;
  }, [retailPrice, costPrice]);

  const profitPct = useMemo(() => {
    const cost = Number(costPrice) || 0;
    if (cost <= 0) return 0;
    return Math.round((profitPerUnit / cost) * 100);
  }, [profitPerUnit, costPrice]);

  // ==========================================
  // BULK IMPORT HANDLERS
  // ==========================================
  const handleAddBulkRow = () => {
    setBulkRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        name: '',
        model: '',
        category: localCategories[0]?.name || 'Máy lạnh',
        brand: localBrands[0]?.name || 'Daikin',
        quantity: 5,
        costPrice: 5000000,
        retailPrice: 6200000,
      },
    ]);
  };

  const handleRemoveBulkRow = (id: string) => {
    if (bulkRows.length <= 1) {
      alert('Cần ít nhất một dòng sản phẩm để nhập kho!');
      return;
    }
    setBulkRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleUpdateBulkRow = (id: string, updates: Partial<BulkImportItem>) => {
    setBulkRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const updated = { ...r, ...updates };
        // If cost price changed and retail was default, calculate auto retail +18%
        if (updates.costPrice !== undefined && updates.retailPrice === undefined) {
          const newCost = Number(updates.costPrice) || 0;
          if (newCost > 0 && r.retailPrice <= r.costPrice) {
            updated.retailPrice = Math.round((newCost * 1.18) / 10000) * 10000;
          }
        }
        return updated;
      })
    );
  };

  const handleSelectProductForBulkRow = (rowId: string, p: Product) => {
    handleUpdateBulkRow(rowId, {
      productId: p.id,
      name: p.name,
      model: p.sku || '',
      category: p.category || localCategories[0]?.name || 'Máy lạnh',
      brand: p.brand || localBrands[0]?.name || 'Daikin',
      costPrice: p.costPrice || Math.round(p.price * 0.78),
      retailPrice: p.price,
    });
    setActiveRowSearchId(null);
  };

  // Parse Excel text paste
  const handleApplyPasteText = () => {
    if (!pasteText.trim()) return;

    const lines = pasteText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const parsedRows: BulkImportItem[] = [];

    lines.forEach((line, idx) => {
      // Split by tab, comma, or semicolon
      const parts = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
        ? line.split(';')
        : line.split(',');

      const cleanParts = parts.map((p) => p.trim());
      const pName = cleanParts[0] || `Sản phẩm lô #${idx + 1}`;
      const pQty = parseInt(cleanParts[1] || '5', 10) || 5;
      const pCost = parseInt(cleanParts[2]?.replace(/[^0-9]/g, '') || '5000000', 10) || 5000000;
      const pRetail = parseInt(cleanParts[3]?.replace(/[^0-9]/g, '') || '0', 10) || Math.round((pCost * 1.2) / 10000) * 10000;
      const pBrand = cleanParts[4] || localBrands[0]?.name || 'Daikin';
      const pCategory = cleanParts[5] || localCategories[0]?.name || 'Máy lạnh';

      // Check if matches an existing product in inventory
      const matched = products.find(
        (p) =>
          p.name.toLowerCase() === pName.toLowerCase() ||
          p.sku.toLowerCase() === pName.toLowerCase()
      );

      parsedRows.push({
        id: `paste-${Date.now()}-${idx}`,
        productId: matched?.id,
        name: matched ? matched.name : pName,
        model: matched ? matched.sku : '',
        category: matched?.category || pCategory,
        brand: matched?.brand || pBrand,
        quantity: pQty,
        costPrice: matched?.costPrice || pCost,
        retailPrice: matched?.price || pRetail,
      });
    });

    if (parsedRows.length > 0) {
      setBulkRows(parsedRows);
      setBulkPasteOpen(false);
      setPasteText('');
    }
  };

  // Bulk Summary Stats
  const bulkSummary = useMemo(() => {
    const totalItems = bulkRows.length;
    const totalQuantity = bulkRows.reduce((acc, r) => acc + (Number(r.quantity) || 0), 0);
    const totalCost = bulkRows.reduce(
      (acc, r) => acc + (Number(r.costPrice) || 0) * (Number(r.quantity) || 0),
      0
    );
    const totalRetail = bulkRows.reduce(
      (acc, r) => acc + (Number(r.retailPrice) || 0) * (Number(r.quantity) || 0),
      0
    );
    return { totalItems, totalQuantity, totalCost, totalRetail };
  }, [bulkRows]);

  // Submit Bulk Handler
  const handleBulkSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    const invalidRow = bulkRows.find((r) => !r.name.trim() || Number(r.quantity) <= 0);
    if (invalidRow) {
      alert('Vui lòng kiểm tra lại: mỗi dòng phải có Tên sản phẩm và Số lượng nhập lớn hơn 0!');
      return;
    }

    const staffName = activeStaff?.employeeName || 'Quản lý kho';
    const noteText = bulkNote.trim() || `Nhập kho theo lô (${bulkSummary.totalItems} mặt hàng) từ ${selectedDistributor}`;
    const todayIso = new Date().toISOString();
    const todayYmd = todayIso.slice(0, 10);

    let lastSavedProduct: Product | null = null;
    let totalAdded = 0;

    bulkRows.forEach((row) => {
      const qty = Number(row.quantity) || 1;
      const cost = Number(row.costPrice) || 0;
      const retail = Number(row.retailPrice) || cost;

      // Find if existing in products
      const existing = row.productId
        ? products.find((p) => p.id === row.productId)
        : products.find((p) => p.name.trim().toLowerCase() === row.name.trim().toLowerCase());

      if (existing) {
        // UPDATE EXISTING PRODUCT
        const updated = saveProduct({
          id: existing.id,
          name: existing.name,
          sku: existing.sku,
          category: row.category || existing.category,
          brand: row.brand || existing.brand,
          stock: existing.stock + qty,
          price: retail > 0 ? retail : existing.price,
          costPrice: cost > 0 ? cost : existing.costPrice,
          distributorName: selectedDistributor,
          distributorQuoteDate: todayYmd,
          distributorBasePrice: cost,
          distributorNetCost: cost,
          priceUpdatedAt: todayIso,
          priceUpdatedBy: staffName,
          priceNote: `${noteText} (+${qty} con)`,
          isWarrantyEligible: existing.isWarrantyEligible ?? true,
          warrantyMonths: existing.warrantyMonths || 12,
          activationBonusAmount: existing.activationBonusAmount || 0,
        });
        lastSavedProduct = updated;
      } else {
        // CREATE BRAND NEW PRODUCT
        const modelPart = (row.model || '').trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        const brandPart = (row.brand || '').trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
        const generatedSku = modelPart
          ? `${brandPart ? brandPart + '-' : ''}${modelPart}`
          : `KDT-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;

        const created = saveProduct({
          name: row.name.trim(),
          sku: generatedSku,
          category: row.category || localCategories[0]?.name || 'Máy lạnh',
          brand: row.brand || localBrands[0]?.name || 'Daikin',
          stock: qty,
          price: retail,
          costPrice: cost,
          distributorName: selectedDistributor,
          distributorQuoteDate: todayYmd,
          distributorBasePrice: cost,
          distributorNetCost: cost,
          priceUpdatedAt: todayIso,
          priceUpdatedBy: staffName,
          priceNote: noteText,
          isWarrantyEligible: true,
          warrantyMonths: 12,
          activationBonusAmount: 0,
        });
        lastSavedProduct = created;
      }

      totalAdded += qty;
    });

    if (lastSavedProduct) {
      onStockImported(lastSavedProduct, totalAdded);
    }
    onClose();
  };

  // Submit Single Handler
  const handleSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const cleanName = productName.trim();
    if (!cleanName) {
      alert('Vui lòng nhập tên sản phẩm!');
      return;
    }

    const qty = Number(importQuantity) || 1;
    if (qty <= 0) {
      alert('Số lượng nhập phải lớn hơn 0!');
      return;
    }

    const finalCost = Number(costPrice) || 0;
    const finalPrice = Number(retailPrice) || finalCost;
    const staffName = activeStaff?.employeeName || 'Quản lý kho';
    const noteText = importNote.trim()
      ? importNote.trim()
      : selectedProduct
      ? `Nhập thêm kho +${qty} chiếc từ ${selectedDistributor}`
      : `Nhập kho mới từ ${selectedDistributor}`;
    const todayYmd = new Date().toISOString().slice(0, 10);

    let savedResult: Product;

    if (selectedProduct) {
      // 1. IMPORTING MORE STOCK FOR EXISTING PRODUCT
      const newTotalStock = selectedProduct.stock + qty;
      savedResult = saveProduct({
        id: selectedProduct.id,
        name: cleanName,
        sku: selectedProduct.sku,
        category: selectedCategory,
        brand: selectedBrand,
        stock: newTotalStock,
        price: finalPrice,
        costPrice: finalCost,
        distributorName: selectedDistributor,
        distributorQuoteDate: todayYmd,
        distributorBasePrice: finalCost,
        distributorNetCost: finalCost,
        priceUpdatedAt: new Date().toISOString(),
        priceUpdatedBy: staffName,
        priceNote: noteText,
        isWarrantyEligible: selectedProduct.isWarrantyEligible ?? true,
        warrantyMonths: selectedProduct.warrantyMonths || 12,
        activationBonusAmount: selectedProduct.activationBonusAmount || 0,
        description: selectedProduct.description || '',
      });
    } else {
      // 2. CREATING & IMPORTING A BRAND NEW PRODUCT
      const modelPart = productModel.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const brandPart = selectedBrand.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
      const generatedSku = modelPart
        ? `${brandPart ? brandPart + '-' : ''}${modelPart}`
        : `KDT-${Date.now().toString().slice(-6)}`;

      savedResult = saveProduct({
        name: cleanName,
        sku: generatedSku,
        category: selectedCategory,
        brand: selectedBrand,
        stock: qty,
        price: finalPrice,
        costPrice: finalCost,
        distributorName: selectedDistributor,
        distributorQuoteDate: todayYmd,
        distributorBasePrice: finalCost,
        distributorNetCost: finalCost,
        priceUpdatedAt: new Date().toISOString(),
        priceUpdatedBy: staffName,
        priceNote: noteText,
        isWarrantyEligible: true,
        warrantyMonths: 12,
        activationBonusAmount: 0,
        description: '',
      });
    }

    onStockImported(savedResult, qty);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white px-4 sm:px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 text-white flex items-center justify-center border border-white/20 shadow-inner shrink-0">
              <Warehouse className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-base sm:text-lg tracking-tight">
                  Phiếu Nhập Hàng Vào Kho KDT
                </h3>
                <span className="hidden sm:inline bg-blue-500/30 text-blue-200 text-[10px] font-bold px-2 py-0.5 rounded-full border border-blue-400/30">
                  Kho Thực Tế
                </span>
              </div>
              <p className="text-xs text-blue-200/80">
                Nhập lẻ hoặc nhập hàng loạt từ Nhà Phân Phối (NPP), tự động tăng tồn kho & cập nhật giá vốn
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs (Single vs Bulk Import) */}
        <div className="bg-slate-100 px-4 sm:px-6 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 bg-slate-200/80 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setImportMode('single')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                importMode === 'single'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1. Nhập từng sản phẩm
            </button>
            <button
              type="button"
              onClick={() => setImportMode('bulk')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                importMode === 'bulk'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>2. Nhập hàng loạt (Lô hàng)</span>
              <span className="bg-amber-400 text-slate-950 text-[10px] px-1.5 py-0.2 rounded-full font-black">
                Mới
              </span>
            </button>
          </div>

          {/* Distributor Selector in Header Bar for Quick Access */}
          <div className="flex items-center gap-2 relative" ref={distributorDropdownRef}>
            <span className="text-xs font-bold text-slate-600 flex items-center gap-1 shrink-0">
              <Building2 className="w-3.5 h-3.5 text-purple-600" />
              <span>NPP:</span>
            </span>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsDistributorDropdownOpen(!isDistributorDropdownOpen)}
                className="bg-white border border-slate-300 hover:border-purple-400 text-slate-900 font-extrabold text-xs px-3 py-1.5 rounded-xl flex items-center justify-between gap-2 shadow-2xs min-w-[180px] max-w-[260px] truncate cursor-pointer"
              >
                <span className="truncate">{selectedDistributor}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {isDistributorDropdownOpen && (
                <div className="absolute right-0 top-full mt-1 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-2 z-50 animate-in fade-in duration-100">
                  <div className="p-1 border-b border-slate-100 pb-2">
                    <input
                      type="text"
                      placeholder="Tìm hoặc gõ NPP mới..."
                      value={distributorQuery}
                      onChange={(e) => setDistributorQuery(e.target.value)}
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 focus:ring-2 focus:ring-purple-500 font-medium"
                      autoFocus
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto py-1 space-y-0.5">
                    {filteredDistributors.map((dist) => (
                      <button
                        key={dist}
                        type="button"
                        onClick={() => {
                          setSelectedDistributor(dist);
                          setIsDistributorDropdownOpen(false);
                          setDistributorQuery('');
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between transition-colors ${
                          selectedDistributor === dist
                            ? 'bg-purple-50 text-purple-800'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span className="truncate">{dist}</span>
                        {selectedDistributor === dist && (
                          <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>

                  {canQuickAddDistributor && (
                    <button
                      type="button"
                      onClick={() => handleQuickAddDistributor(distributorQuery)}
                      className="w-full mt-1 p-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 font-extrabold text-xs flex items-center justify-center gap-1 border border-purple-200 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      <span>+ Thêm nhanh NPP "{distributorQuery.trim()}"</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* MODE 1: SINGLE ITEM IMPORT */}
        {/* ======================================================== */}
        {importMode === 'single' && (
          <form onSubmit={handleSingleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {/* Quick Search for Existing Products */}
            <div className="space-y-1.5 relative" ref={searchContainerRef}>
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tìm nhanh sản phẩm có sẵn trong kho để nhập thêm</span>
                </label>
                {selectedProduct && (
                  <button
                    type="button"
                    onClick={handleResetToNew}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    + Nhập sản phẩm mới tinh
                  </button>
                )}
              </div>

              <div className="relative">
                <input
                  type="text"
                  placeholder="Gõ tên sản phẩm hoặc model (ví dụ: Daikin, Casper, Sanaky 200L...)"
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setIsSearchFocused(true);
                  }}
                  onFocus={() => setIsSearchFocused(true)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all shadow-2xs"
                />

                {isSearchFocused && suggestedProducts.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-30 max-h-56 overflow-y-auto">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 py-1">
                      Gợi ý sản phẩm có sẵn:
                    </p>
                    {suggestedProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectProduct(p)}
                        className="w-full p-2 rounded-xl text-left hover:bg-blue-50 transition-colors flex items-center justify-between group cursor-pointer"
                      >
                        <div>
                          <p className="font-bold text-xs text-slate-900 group-hover:text-blue-700">
                            {p.name}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-0.5">
                            <span className="font-mono bg-slate-100 px-1.5 py-0.2 rounded font-bold">
                              {p.sku}
                            </span>
                            <span>{p.category}</span>
                            <span>•</span>
                            <span className="font-bold text-emerald-600">
                              Tồn: {p.stock} chiếc
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-black text-slate-700 bg-slate-100 px-2 py-1 rounded-lg">
                          {formatVND(p.price)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Product Details Form */}
            <div className="space-y-4 pt-1">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Tên sản phẩm nhập kho <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Máy lạnh Daikin Inverter 1.5 HP FTKF35XVMV"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Category Dropdown with Instant Quick Add */}
                <div className="relative" ref={categoryDropdownRef}>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Loại sản phẩm (Ngành hàng)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCategoryDropdownOpen(!isCategoryDropdownOpen)}
                    className="w-full bg-white border border-slate-300 hover:border-blue-400 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 flex items-center justify-between text-left"
                  >
                    <span>{selectedCategory}</span>
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </button>

                  {isCategoryDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-20">
                      <input
                        type="text"
                        placeholder="Tìm hoặc gõ loại mới..."
                        value={categoryQuery}
                        onChange={(e) => setCategoryQuery(e.target.value)}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus:ring-2 focus:ring-blue-500 font-medium mb-1.5"
                        autoFocus
                      />
                      <div className="max-h-40 overflow-y-auto space-y-0.5">
                        {filteredCategories.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCategory(c.name);
                              setIsCategoryDropdownOpen(false);
                              setCategoryQuery('');
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between ${
                              selectedCategory === c.name
                                ? 'bg-blue-50 text-blue-700'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>{c.name}</span>
                            {selectedCategory === c.name && (
                              <Check className="w-3.5 h-3.5 text-blue-600" />
                            )}
                          </button>
                        ))}
                      </div>

                      {canQuickAddCategory && (
                        <button
                          type="button"
                          onClick={() => handleQuickAddCategory(categoryQuery)}
                          className="w-full mt-1.5 p-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-extrabold text-xs flex items-center justify-center gap-1 border border-blue-200"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[3]" />
                          <span>+ Thêm nhanh loại "{categoryQuery.trim()}"</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Brand Dropdown with Instant Quick Add */}
                <div className="relative" ref={brandDropdownRef}>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Hãng sản xuất (Thương hiệu)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsBrandDropdownOpen(!isBrandDropdownOpen)}
                    className="w-full bg-white border border-slate-300 hover:border-indigo-400 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 flex items-center justify-between text-left"
                  >
                    <span>{selectedBrand}</span>
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </button>

                  {isBrandDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-2xl shadow-xl border border-slate-200 p-2 z-20">
                      <input
                        type="text"
                        placeholder="Tìm hoặc gõ hãng mới..."
                        value={brandQuery}
                        onChange={(e) => setBrandQuery(e.target.value)}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus:ring-2 focus:ring-indigo-500 font-medium mb-1.5"
                        autoFocus
                      />
                      <div className="max-h-40 overflow-y-auto space-y-0.5">
                        {filteredBrands.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setSelectedBrand(b.name);
                              setIsBrandDropdownOpen(false);
                              setBrandQuery('');
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between ${
                              selectedBrand === b.name
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>{b.name}</span>
                            {selectedBrand === b.name && (
                              <Check className="w-3.5 h-3.5 text-indigo-600" />
                            )}
                          </button>
                        ))}
                      </div>

                      {canQuickAddBrand && (
                        <button
                          type="button"
                          onClick={() => handleQuickAddBrand(brandQuery)}
                          className="w-full mt-1.5 p-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-extrabold text-xs flex items-center justify-center gap-1 border border-indigo-200"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[3]" />
                          <span>+ Thêm nhanh hãng "{brandQuery.trim()}"</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Quantity & Pricing Grid */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Quantity */}
                  <div>
                    <label className="text-xs font-extrabold text-slate-800 block mb-1">
                      Số lượng nhập kho <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => setImportQuantity(Math.max(1, importQuantity - 1))}
                        className="w-10 h-10 rounded-xl bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0 active:scale-95"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={1}
                        required
                        value={importQuantity}
                        onChange={(e) => setImportQuantity(parseInt(e.target.value, 10) || 1)}
                        className="w-full text-center bg-white border border-slate-300 rounded-xl py-2 font-black text-sm text-slate-900 focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setImportQuantity(importQuantity + 1)}
                        className="w-10 h-10 rounded-xl bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0 active:scale-95"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Cost Price */}
                  <div>
                    <label className="text-xs font-extrabold text-slate-800 block mb-1">
                      Giá vốn nhập từ NPP (VNĐ)
                    </label>
                    <input
                      type="number"
                      step={10000}
                      min={0}
                      value={costPrice}
                      onChange={(e) =>
                        setCostPrice(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                      }
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="text-[10px] text-slate-500 block mt-0.5 font-semibold">
                      {formatVND(Number(costPrice) || 0)}
                    </span>
                  </div>

                  {/* Retail Price */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-extrabold text-slate-800">
                        Giá bán niêm yết (VNĐ)
                      </label>
                      {profitPct > 0 && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.2 rounded">
                          Lãi {profitPct}%
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      step={10000}
                      min={0}
                      value={retailPrice}
                      onChange={(e) =>
                        setRetailPrice(e.target.value === '' ? '' : parseInt(e.target.value, 10))
                      }
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold text-blue-900 focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex items-center gap-1 mt-1">
                      <span className="text-[10px] text-slate-400">Gợi ý:</span>
                      <button
                        type="button"
                        onClick={() => applyMarginPct(12)}
                        className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.2 rounded hover:bg-slate-100 font-bold"
                      >
                        +12%
                      </button>
                      <button
                        type="button"
                        onClick={() => applyMarginPct(15)}
                        className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.2 rounded hover:bg-slate-100 font-bold text-blue-700"
                      >
                        +15%
                      </button>
                      <button
                        type="button"
                        onClick={() => applyMarginPct(20)}
                        className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.2 rounded hover:bg-slate-100 font-bold text-purple-700"
                      >
                        +20%
                      </button>
                    </div>
                  </div>
                </div>

                {/* Import Note */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Ghi chú đợt nhập (Tùy chọn)
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Nhập theo hợp đồng NPP đợt 1 hè 2026..."
                    value={importNote}
                    onChange={(e) => setImportNote(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Submit Bar for Single Mode */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200">
              <div className="text-xs text-slate-500">
                <span>Nhà phân phối: </span>
                <strong className="text-slate-900">{selectedDistributor}</strong>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] flex-1 sm:flex-none py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 sm:flex-none py-2.5 px-6 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs shadow-md shadow-indigo-600/30 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Xác nhận nhập kho (+{importQuantity} chiếc)</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ======================================================== */}
        {/* MODE 2: BULK IMPORT (Nhập hàng loạt nhiều sản phẩm) */}
        {/* ======================================================== */}
        {importMode === 'bulk' && (
          <form onSubmit={handleBulkSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {/* Top Toolbar for Bulk Mode */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-slate-900">
                  Danh sách sản phẩm lô hàng ({bulkRows.length} mặt hàng)
                </span>
                <span className="text-[11px] text-slate-500">
                  Tổng: <strong>{bulkSummary.totalQuantity} chiếc</strong>
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setBulkPasteOpen(!bulkPasteOpen)}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-indigo-700 border border-indigo-200 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Dán từ Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddBulkRow}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                  <span>+ Thêm dòng sản phẩm</span>
                </button>
              </div>
            </div>

            {/* Paste from Excel collapsible box */}
            {bulkPasteOpen && (
              <div className="p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                    <Copy className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Dán dữ liệu từ file Excel / Google Sheets:</span>
                  </span>
                  <span className="text-[10px] text-indigo-700">
                    Định dạng mỗi dòng: Tên sản phẩm [Tab] Số lượng [Tab] Giá vốn [Tab] Giá bán
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Daikin Inverter 1.5 HP\t5\t5000000\t6200000\nCasper 1HP\t10\t4200000\t5300000\nTủ lạnh Sanaky 200L\t3\t4800000\t5900000`}
                  className="w-full bg-white border border-indigo-300 rounded-xl p-3 text-xs font-mono focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkPasteOpen(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 font-bold bg-white rounded-lg border border-slate-200"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyPasteText}
                    className="px-3 py-1.5 text-xs text-white font-extrabold bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow-xs"
                  >
                    Áp dụng vào bảng
                  </button>
                </div>
              </div>
            )}

            {/* Bulk Rows List (Responsive Cards on Mobile, Table on Desktop) */}
            <div className="space-y-2.5">
              {bulkRows.map((row, index) => {
                const isSearching = activeRowSearchId === row.id;
                const rowProfit = (Number(row.retailPrice) || 0) - (Number(row.costPrice) || 0);

                return (
                  <div
                    key={row.id}
                    className="p-3.5 bg-white rounded-2xl border border-slate-200 hover:border-slate-300 shadow-2xs space-y-2.5 transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2 flex-1">
                        <span className="w-6 h-6 rounded-lg bg-blue-100 text-blue-800 text-xs font-black flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <div className="relative flex-1">
                          <input
                            type="text"
                            required
                            placeholder="Gõ tên hoặc chọn sản phẩm có sẵn..."
                            value={row.name}
                            onChange={(e) => {
                              handleUpdateBulkRow(row.id, { name: e.target.value });
                              setActiveRowSearchId(row.id);
                            }}
                            onFocus={() => setActiveRowSearchId(row.id)}
                            className="w-full bg-slate-50 hover:bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-500"
                          />

                          {/* Inline auto-suggest for row */}
                          {isSearching && row.name.trim().length > 1 && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-slate-200 p-1.5 z-30 max-h-48 overflow-y-auto">
                              <p className="text-[10px] font-bold text-slate-400 px-2 py-0.5">
                                Gợi ý từ kho hàng:
                              </p>
                              {products
                                .filter((p) =>
                                  p.name.toLowerCase().includes(row.name.toLowerCase()) ||
                                  p.sku.toLowerCase().includes(row.name.toLowerCase())
                                )
                                .slice(0, 5)
                                .map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => handleSelectProductForBulkRow(row.id, p)}
                                    className="w-full p-2 text-left hover:bg-blue-50 rounded-lg text-xs font-bold text-slate-800 flex items-center justify-between"
                                  >
                                    <span className="truncate">{p.name}</span>
                                    <span className="text-[10px] bg-slate-100 px-1.5 py-0.2 rounded font-mono text-slate-600 shrink-0">
                                      Kho: {p.stock}
                                    </span>
                                  </button>
                                ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveBulkRow(row.id)}
                        title="Xóa dòng này"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Row Parameters Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                      {/* Category */}
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Ngành hàng
                        </label>
                        <select
                          value={row.category}
                          onChange={(e) => handleUpdateBulkRow(row.id, { category: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold text-slate-800"
                        >
                          {localCategories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Brand */}
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Hãng sản xuất
                        </label>
                        <select
                          value={row.brand}
                          onChange={(e) => handleUpdateBulkRow(row.id, { brand: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-semibold text-slate-800"
                        >
                          {localBrands.map((b) => (
                            <option key={b.id} value={b.name}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Quantity */}
                      <div>
                        <label className="text-[10px] font-black text-slate-800 block mb-0.5">
                          Số lượng nhập
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={row.quantity}
                          onChange={(e) =>
                            handleUpdateBulkRow(row.id, {
                              quantity: parseInt(e.target.value, 10) || 1,
                            })
                          }
                          className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-black text-slate-900 text-center"
                        />
                      </div>

                      {/* Cost Price */}
                      <div>
                        <label className="text-[10px] font-extrabold text-slate-800 block mb-0.5">
                          Giá vốn NPP (đ)
                        </label>
                        <input
                          type="number"
                          step={10000}
                          min={0}
                          value={row.costPrice}
                          onChange={(e) =>
                            handleUpdateBulkRow(row.id, {
                              costPrice: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 font-bold text-slate-900"
                        />
                      </div>

                      {/* Retail Price */}
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <label className="text-[10px] font-extrabold text-slate-800">
                            Giá bán niêm yết
                          </label>
                          {rowProfit > 0 && (
                            <span className="text-[9px] font-bold text-emerald-700">
                              +
                              {Math.round(
                                (rowProfit / (Number(row.costPrice) || 1)) * 100
                              )}
                              %
                            </span>
                          )}
                        </div>
                        <input
                          type="number"
                          step={10000}
                          min={0}
                          value={row.retailPrice}
                          onChange={(e) =>
                            handleUpdateBulkRow(row.id, {
                              retailPrice: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 font-bold text-blue-900"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Note for Bulk Import */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Ghi chú cho lô hàng (Tùy chọn)
              </label>
              <input
                type="text"
                placeholder="Ví dụ: Nhập hàng đợt 1 tháng 11 từ Daikin Miền Nam..."
                value={bulkNote}
                onChange={(e) => setBulkNote(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800"
              />
            </div>

            {/* Bulk Summary & Submit Bar */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200">
              <div className="flex items-center gap-3 text-xs">
                <span className="text-slate-500">
                  Tổng vốn lô hàng:
                  <strong className="text-slate-900 ml-1">
                    {formatVND(bulkSummary.totalCost)}
                  </strong>
                </span>
                <span className="text-slate-300">•</span>
                <span className="text-slate-500">
                  Dự kiến doanh thu:
                  <strong className="text-emerald-700 ml-1">
                    {formatVND(bulkSummary.totalRetail)}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] flex-1 sm:flex-none py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 sm:flex-none py-2.5 px-6 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs shadow-md shadow-indigo-600/30 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>
                    Xác nhận nhập lô ({bulkSummary.totalItems} món - {bulkSummary.totalQuantity} chiếc)
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
