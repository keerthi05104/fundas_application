import { getEnv } from './env.js';

export function getStorageConfig() {
  const env = getEnv();
  return {
    buckets: {
      images: env.SUPABASE_BUCKET_IMAGES,
      heatmaps: env.SUPABASE_BUCKET_HEATMAPS,
      reports: env.SUPABASE_BUCKET_REPORTS,
    },
    signedUrlTtlSeconds: env.SIGNED_URL_TTL_SECONDS,
    maxImageSizeBytes: env.MAX_IMAGE_FILE_SIZE_BYTES,
    allowedImageMimeTypes: ['image/jpeg', 'image/png'],
  };
}
