import sharp from 'sharp';

const MAX_SIDE = 1600;
/** Stops small files that unpack into enormous pictures. */
const MAX_PIXELS = 50_000_000;
const IMAGE_FORMATS = ['jpeg', 'png', 'webp'];

/**
 * Decodes the picture and writes a new WebP file. Nothing else in the original survives, such as
 * the place where a photo was taken. Null when it is not a usable picture.
 */
export async function normalizeImage(bytes: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(bytes, { limitInputPixels: MAX_PIXELS });
    if (!IMAGE_FORMATS.includes((await image.metadata()).format)) return null;
    return await image
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return null;
  }
}

const SIGNATURES: Record<string, Buffer> = {
  'application/pdf': Buffer.from('%PDF-'),
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff]),
  'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
};

/** Whether the file starts the way its declared type must. */
export function matchesType(bytes: Buffer, contentType: string): boolean {
  const signature = SIGNATURES[contentType];
  return signature !== undefined && bytes.subarray(0, signature.length).equals(signature);
}
