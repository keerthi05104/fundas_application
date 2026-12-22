import { getSupabaseAdmin } from '../../config/supabase.js';
import { getStorageConfig } from '../../config/storage.config.js';
import { ExternalServiceError } from '../../utils/errors.js';

export async function uploadPrivateFile({ bucket, path, buffer, contentType }) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage.from(bucket).upload(path, buffer, {
    contentType,
    upsert: false,
  });

  if (error) {
    throw new ExternalServiceError(
      `Failed to upload file to private storage bucket '${bucket}': ${error.message}`,
      'STORAGE_UPLOAD_FAILED'
    );
  }

  return data;
}

export async function createSignedReadUrl({ bucket, path, expiresInSeconds = null }) {
  const storageConfig = getStorageConfig();
  const ttl = expiresInSeconds || storageConfig.signedUrlTtlSeconds;
  const admin = getSupabaseAdmin();

  const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, ttl);
  if (error || !data?.signedUrl) {
    throw new ExternalServiceError(
      `Failed to generate signed URL for '${bucket}/${path}': ${error?.message || 'unknown error'}`,
      'STORAGE_SIGNED_URL_FAILED'
    );
  }

  return {
    signedUrl: data.signedUrl,
    expiresInSeconds: ttl,
  };
}

export async function downloadPrivateFile({ bucket, path }) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) {
    throw new ExternalServiceError(
      `Failed to download file from '${bucket}/${path}': ${error?.message || 'not found'}`,
      'STORAGE_DOWNLOAD_FAILED'
    );
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function deletePrivateFile({ bucket, path }) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.storage.from(bucket).remove([path]);
  if (error) {
    throw new ExternalServiceError(
      `Failed to delete file '${bucket}/${path}': ${error.message}`,
      'STORAGE_DELETE_FAILED'
    );
  }
}
