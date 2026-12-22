import crypto from 'node:crypto';
import { imageSize } from 'image-size';
import { BadRequestError } from './errors.js';

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWithBytes(buffer, bytes) {
  if (!buffer || buffer.length < bytes.length) return false;
  return bytes.every((byte, idx) => buffer[idx] === byte);
}

/**
 * Inspects binary file signature (magic bytes), extracts image dimensions,
 * and computes SHA-256 checksum without trusting client-supplied MIME types alone.
 */
export function inspectAndValidateFundusImage(buffer, declaredMimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new BadRequestError('Uploaded image file is empty');
  }

  let detectedMime = null;
  if (startsWithBytes(buffer, JPEG_MAGIC)) {
    detectedMime = 'image/jpeg';
  } else if (startsWithBytes(buffer, PNG_MAGIC)) {
    detectedMime = 'image/png';
  }

  if (!detectedMime) {
    throw new BadRequestError(
      'Invalid image binary format. Only JPEG and PNG retinal fundus images are supported.'
    );
  }

  if (declaredMimeType && declaredMimeType !== detectedMime) {
    // Allow image/jpg alias to normalize to image/jpeg
    if (!(declaredMimeType === 'image/jpg' && detectedMime === 'image/jpeg')) {
      throw new BadRequestError(
        `File signature (${detectedMime}) does not match declared MIME type (${declaredMimeType})`
      );
    }
  }

  let dimensions;
  try {
    dimensions = imageSize(buffer);
  } catch (err) {
    throw new BadRequestError(`Unable to parse image dimensions: ${err.message}`);
  }

  if (!dimensions?.width || !dimensions?.height) {
    throw new BadRequestError('Could not determine valid image width and height');
  }

  if (dimensions.width < 64 || dimensions.height < 64) {
    throw new BadRequestError(
      `Image resolution (${dimensions.width}x${dimensions.height}) is too small for retinal analysis (minimum 64x64)`
    );
  }

  const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    mimeType: detectedMime,
    extension: detectedMime === 'image/png' ? 'png' : 'jpg',
    widthPx: dimensions.width,
    heightPx: dimensions.height,
    fileSizeBytes: buffer.length,
    sha256Hash,
  };
}
