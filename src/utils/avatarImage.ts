const AVATAR_SIZE = 160;
const AVATAR_QUALITY = 0.75;

const AVATAR_PALETTE: Array<{ bg: string; text: string }> = [
  { bg: '#FFD166', text: '#18181B' },
  { bg: '#FF758F', text: '#FFFFFF' },
  { bg: '#06D6A0', text: '#111827' },
  { bg: '#4CC9F0', text: '#111827' },
  { bg: '#B388EB', text: '#FFFFFF' },
  { bg: '#FF9F1C', text: '#18181B' },
  { bg: '#80ED99', text: '#111827' },
  { bg: '#F72585', text: '#FFFFFF' },
  { bg: '#72EFDD', text: '#111827' },
  { bg: '#F4A261', text: '#18181B' },
];

/** Extracts a clean single-character initial for fallback avatars */
export function getAvatarInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const chars = Array.from(trimmed);
  return (chars[0] ?? '?').toUpperCase();
}

/** Deterministic vibrant color swatch for a participant's fallback avatar */
export function getAvatarColor(name: string): { bg: string; text: string } {
  let hash = 0;
  const trimmed = name.trim();
  for (let i = 0; i < trimmed.length; i += 1) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % AVATAR_PALETTE.length;
  return AVATAR_PALETTE[idx];
}

/** Safely looks up a participant avatar Data URL by exact trimmed name */
export function resolveAvatarUrl(
  key: string | undefined,
  avatars?: Record<string, string>
): string | undefined {
  if (!key || !avatars) return undefined;
  const trimmed = key.trim();
  const url = avatars[trimmed];
  return typeof url === 'string' && url.length > 0 ? url : undefined;
}

/** Estimates total serialized size in KB for Firestore 1 MB document safety */
export function estimateAvatarsSizeKB(
  avatars?: Record<string, string>
): number {
  if (!avatars) return 0;
  let totalBytes = 0;
  for (const val of Object.values(avatars)) {
    totalBytes += val.length;
  }
  return Math.round(totalBytes / 1024);
}

/**
 * Center-crops an uploaded image file to a 160x160 square and compresses to WebP
 * (falling back to JPEG on older browsers). Typical output: 10–18 KB Data URL.
 */
export async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('請選擇圖片檔案（JPG、PNG、WebP 或 HEIC）。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('無法讀取圖片，請換一張再試。'));
      el.src = objectUrl;
    });

    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - side) / 2);
    const sy = Math.floor((img.naturalHeight - side) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('瀏覽器不支援 Canvas 圖片壓縮。');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    const webp = canvas.toDataURL('image/webp', AVATAR_QUALITY);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
