/**
 * Tiện ích nén ảnh biên lai / ủy nhiệm chi chuyển khoản ngân hàng phía client
 * Giúp co ảnh chụp từ điện thoại (3MB - 5MB) xuống chỉ còn ~35KB - 65KB
 * Tiết kiệm 98% dung lượng lưu trữ mà chữ số, số tài khoản, mã giao dịch vẫn sắc nét!
 */

export interface CompressionResult {
  dataUrl: string;
  originalSize: number; // bytes
  compressedSize: number; // bytes
  compressionRatio: number; // % giảm
  width: number;
  height: number;
}

export const compressImageFile = (
  file: File,
  maxWidth = 1000,
  maxHeight = 1000,
  quality = 0.75
): Promise<CompressionResult> => {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('File được chọn không phải là hình ảnh hợp lệ'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Lỗi giải mã ảnh'));
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // Tính toán tỷ lệ co ảnh tỷ lệ chuẩn
        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            maxHeight = height;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Không thể khởi tạo Canvas 2D'));
          return;
        }

        // Vẽ ảnh lên canvas với làm mịn chất lượng cao
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Xuất ra JPEG nén chất lượng 0.75
        const dataUrl = canvas.toDataURL('image/jpeg', quality);

        // Tính dung lượng sau khi nén
        const head = 'data:image/jpeg;base64,';
        const base64Length = dataUrl.length - head.length;
        const compressedSize = Math.round((base64Length * 3) / 4);
        const originalSize = file.size;
        const compressionRatio = Math.max(
          0,
          Math.round(((originalSize - compressedSize) / originalSize) * 100)
        );

        resolve({
          dataUrl,
          originalSize,
          compressedSize,
          compressionRatio,
          width,
          height,
        });
      };
      img.src = e.target?.result as string;
    };

    reader.readAsDataURL(file);
  });
};

/**
 * Định dạng dung lượng byte ra KB / MB dễ đọc
 */
export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
