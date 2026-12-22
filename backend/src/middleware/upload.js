import multer from 'multer';
import { getStorageConfig } from '../config/storage.config.js';
import { BadRequestError } from '../utils/errors.js';

const storage = multer.memoryStorage();

export function createImageUploadMiddleware({ maxFiles = 1 } = {}) {
  let cachedMiddleware = null;

  return (req, res, next) => {
    if (!cachedMiddleware) {
      const storageConfig = getStorageConfig();

      const upload = multer({
        storage,
        limits: {
          fileSize: storageConfig.maxImageSizeBytes,
          files: maxFiles,
        },
        fileFilter: (_req, file, cb) => {
          const normalized = file.mimetype === 'image/jpg' ? 'image/jpeg' : file.mimetype;
          if (!storageConfig.allowedImageMimeTypes.includes(normalized)) {
            return cb(
              new BadRequestError(
                `Unsupported file MIME type: ${file.mimetype}. Allowed types: image/jpeg, image/png`
              )
            );
          }
          return cb(null, true);
        },
      });

      cachedMiddleware = maxFiles === 1 ? upload.single('image') : upload.array('images', maxFiles);
    }

    return cachedMiddleware(req, res, next);
  };
}
