'use client';

import {
  HEIC_UPLOAD_MESSAGE,
  MAX_IMAGE_OUTPUT_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_LABEL,
  PREPARED_IMAGE_HINT,
  isLikelyHeic,
  isPdfBytes,
  isPdfFileName,
  resolveUploadMime,
  type UploadInspectResult,
} from '@/app/lib/uploads';

export type PreparedUpload =
  | {
      file: File;
      mime: string;
      extension: string;
      convertedFromHeic: boolean;
    }
  | {
      error: 'PHOTO_TOO_LARGE' | 'INVALID_PHOTO' | 'HEIC_UNSUPPORTED' | 'PROCESS_FAILED';
      message: string;
    };

/** Max edge during HEIC convert and final compress — enough for desk ID checks. */
export const IMAGE_MAX_EDGE = 1600;
const HEIC_JPEG_QUALITY = 0.82;
const COMPRESS_MAX_MB = 0.35;
const COMPRESS_QUALITY = 0.75;
const HARD_RECOMPRESS_MAX_MB = 0.25;
const HARD_RECOMPRESS_QUALITY = 0.65;

function jpegNameFrom(name: string) {
  const base = name.replace(/\.(heic|heif|jpg|jpeg|png|webp)$/i, '').trim() || 'photo';
  return `${base}.jpg`;
}

function fitWithin(width: number, height: number, maxEdge: number) {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Prefer Safari/native decode when the browser can already open HEIC — downscale on draw. */
async function convertHeicViaCanvas(file: File): Promise<File | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height, IMAGE_MAX_EDGE);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((next) => resolve(next), 'image/jpeg', HEIC_JPEG_QUALITY);
    });
    if (!blob) return null;
    return new File([blob], jpegNameFrom(file.name), { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return null;
  }
}

async function convertHeicViaLibrary(file: File): Promise<File> {
  const heic2any = (await import('heic2any')).default;
  const converted = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: HEIC_JPEG_QUALITY,
  });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  if (!blob) throw new Error('HEIC_EMPTY');
  // heic2any may emit full-res; run through compressor next so we never keep it.
  return new File([blob], jpegNameFrom(file.name), { type: 'image/jpeg', lastModified: Date.now() });
}

export async function convertHeicToJpeg(file: File): Promise<File> {
  const native = await convertHeicViaCanvas(file);
  if (native) return native;
  return convertHeicViaLibrary(file);
}

async function compressImage(
  file: File,
  options?: { maxSizeMB?: number; initialQuality?: number; maxWidthOrHeight?: number },
) {
  const { default: imageCompression } = await import('browser-image-compression');
  return imageCompression(file, {
    maxSizeMB: options?.maxSizeMB ?? COMPRESS_MAX_MB,
    maxWidthOrHeight: options?.maxWidthOrHeight ?? IMAGE_MAX_EDGE,
    initialQuality: options?.initialQuality ?? COMPRESS_QUALITY,
    fileType: 'image/jpeg',
    useWebWorker: true,
  });
}

/**
 * Normalize a picked file for upload across devices:
 * HEIC → JPEG (downscaled), sniff MIME from bytes, always compress images to JPEG.
 */
export async function prepareUploadFile(
  file: File,
  options?: { imagesOnly?: boolean; compress?: boolean },
): Promise<PreparedUpload> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      error: 'PHOTO_TOO_LARGE',
      message: `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum allowed is ${MAX_UPLOAD_LABEL}.`,
    };
  }

  let working = file;
  let convertedFromHeic = false;
  const shouldCompress = options?.compress !== false;

  try {
    const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
    const looksPdf =
      !options?.imagesOnly
      && (isPdfFileName(file.name) || /pdf/i.test(file.type || '') || isPdfBytes(head));

    // Short-circuit PDFs before any image/HEIC conversion path.
    if (looksPdf) {
      const named = isPdfFileName(file.name)
        ? (file.type === 'application/pdf'
          ? file
          : new File([file], file.name, { type: 'application/pdf', lastModified: file.lastModified }))
        : new File([file], `${(file.name || 'document').replace(/\.[^.]+$/, '') || 'document'}.pdf`, {
            type: 'application/pdf',
            lastModified: file.lastModified,
          });
      return {
        file: named,
        mime: 'application/pdf',
        extension: 'pdf',
        convertedFromHeic: false,
      };
    }

    if (isLikelyHeic(file, head)) {
      try {
        working = await convertHeicToJpeg(file);
        convertedFromHeic = true;
      } catch {
        return { error: 'HEIC_UNSUPPORTED', message: HEIC_UPLOAD_MESSAGE };
      }
    }

    const bytes = new Uint8Array(await working.arrayBuffer());
    const resolved: UploadInspectResult = resolveUploadMime(working, bytes, {
      imagesOnly: options?.imagesOnly,
    });
    if ('error' in resolved) {
      if (resolved.error === 'HEIC_UNSUPPORTED') {
        return { error: 'HEIC_UNSUPPORTED', message: HEIC_UPLOAD_MESSAGE };
      }
      return {
        error: 'INVALID_PHOTO',
        message: options?.imagesOnly
          ? 'File must be a JPG, PNG, WEBP, or HEIC image. Prefer Take photo on iPhone.'
          : 'File must be a supported image or PDF.',
      };
    }

    if (resolved.mime === 'application/pdf') {
      const named = working.name.toLowerCase().endsWith('.pdf')
        ? working
        : new File([working], `${working.name || 'document'}.pdf`, {
            type: 'application/pdf',
            lastModified: working.lastModified,
          });
      return {
        file: named,
        mime: 'application/pdf',
        extension: 'pdf',
        convertedFromHeic: false,
      };
    }

    let output = working;
    if (shouldCompress) {
      try {
        const compressed = await compressImage(working);
        output = new File([compressed], jpegNameFrom(compressed.name || working.name), {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
      } catch {
        // Keep the converted/original image if compression fails on an odd device.
        output = new File([working], jpegNameFrom(working.name), {
          type: 'image/jpeg',
          lastModified: working.lastModified,
        });
      }

      if (output.size > MAX_IMAGE_OUTPUT_BYTES) {
        try {
          const harder = await compressImage(output, {
            maxSizeMB: HARD_RECOMPRESS_MAX_MB,
            initialQuality: HARD_RECOMPRESS_QUALITY,
            maxWidthOrHeight: 1280,
          });
          output = new File([harder], jpegNameFrom(harder.name || output.name), {
            type: 'image/jpeg',
            lastModified: Date.now(),
          });
        } catch {
          /* fall through to size check */
        }
      }

      if (output.size > MAX_IMAGE_OUTPUT_BYTES) {
        return {
          error: 'PHOTO_TOO_LARGE',
          message: `Could not compress this photo under 1 MB. ${PREPARED_IMAGE_HINT}`,
        };
      }
    } else if (!working.type) {
      output = new File([working], `${working.name.replace(/\.[^.]+$/, '')}.${resolved.extension}`, {
        type: resolved.mime,
        lastModified: working.lastModified,
      });
    }

    if (output.size > MAX_UPLOAD_BYTES) {
      return {
        error: 'PHOTO_TOO_LARGE',
        message: `Processed file is too large. Maximum allowed is ${MAX_UPLOAD_LABEL}.`,
      };
    }

    return {
      file: output,
      mime: output.type || (shouldCompress ? 'image/jpeg' : resolved.mime),
      extension: shouldCompress ? 'jpg' : resolved.extension,
      convertedFromHeic,
    };
  } catch {
    return {
      error: 'PROCESS_FAILED',
      message: options?.imagesOnly
        ? `File could not be processed. ${PREPARED_IMAGE_HINT}`
        : `File could not be processed. ${PREPARED_IMAGE_HINT}`,
    };
  }
}
