import { randomUUID } from 'node:crypto';
import cloudinary from '../config/cloudinary.js';
import { config } from '../config/env.js';
import AppError from '../utils/AppError.js';

function assertConfigured() {
  if (!config.cloudinary.cloudName || !config.cloudinary.apiKey || !config.cloudinary.apiSecret) {
    throw new AppError('Cloudinary is not configured', 503, 'STORAGE_NOT_CONFIGURED');
  }
}

function storageUploadError(error, operation = 'upload') {
  if (error?.http_code === 403) {
    return new AppError(
      'Cloudinary rejected the upload because this API key does not have create permission',
      503,
      'STORAGE_PERMISSION_DENIED'
    );
  }
  if (error?.http_code === 401) {
    return new AppError(
      'Cloudinary credentials are invalid',
      503,
      'STORAGE_AUTH_FAILED'
    );
  }
  return new AppError(
    `Cloudinary ${operation} failed: ${error?.message || 'Unexpected storage response'}`,
    502,
    'STORAGE_UPLOAD_FAILED'
  );
}

function uploadOptions(options = {}) {
  return {
    folder: options.folder,
    public_id: options.publicId || randomUUID(),
    resource_type: options.resourceType || 'auto',
    type: 'authenticated',
    access_mode: 'authenticated',
    use_filename: false,
    unique_filename: true,
    overwrite: false
  };
}

export async function uploadBuffer(buffer, options = {}) {
  assertConfigured();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(uploadOptions(options), (error, result) => {
      if (error) {
        return reject(storageUploadError(error, 'upload'));
      }
      if (!result) {
        return reject(new AppError('Cloudinary returned no upload result', 502, 'STORAGE_UPLOAD_FAILED'));
      }
      resolve({
        publicId: result.public_id,
        resourceType: result.resource_type,
        deliveryType: result.type || 'authenticated',
        format: result.format || 'bin',
        url: result.secure_url,
        bytes: result.bytes
      });
    });
    stream.end(buffer);
  });
}

export async function copyFromUrl(url, options = {}) {
  assertConfigured();
  try {
    const result = await cloudinary.uploader.upload(url, uploadOptions(options));
    return {
      publicId: result.public_id,
      resourceType: result.resource_type,
      deliveryType: result.type || 'authenticated',
      format: result.format || 'bin',
      url: result.secure_url,
      bytes: result.bytes
    };
  } catch (error) {
    throw storageUploadError(error, 'copy');
  }
}

export async function deleteAsset(publicId, resourceType = 'raw') {
  assertConfigured();
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      invalidate: true
    });
    if (!['ok', 'not found'].includes(result.result)) {
      throw new AppError(`Cloudinary delete failed: ${result.result}`, 502, 'STORAGE_DELETE_FAILED');
    }
    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(`Cloudinary delete failed: ${error.message}`, 502, 'STORAGE_DELETE_FAILED');
  }
}

export function getUrl(publicId, resourceType = 'raw', format = 'bin', deliveryType = 'upload') {
  assertConfigured();
  return cloudinary.utils.private_download_url(publicId, format || 'bin', {
    resource_type: resourceType,
    type: deliveryType,
    expires_at: Math.floor(Date.now() / 1000) + 300
  });
}
