import multer from 'multer';
import AppError from '../utils/AppError.js';

export function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'ROUTE_NOT_FOUND'));
}

export function errorHandler(error, req, res, next) {
  let normalized = error;
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    normalized = new AppError(
      tooLarge ? 'Uploaded file exceeds the maximum allowed size' : error.message,
      tooLarge ? 413 : 400,
      error.code
    );
  } else if (error?.name === 'ValidationError') {
    normalized = new AppError(error.message, 400, 'VALIDATION_ERROR');
  } else if (error?.code === 11000) {
    normalized = new AppError('A record with that value already exists', 409, 'DUPLICATE_VALUE');
  }
  const statusCode = normalized.statusCode || 500;
  if (statusCode >= 500) console.error(error);
  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && !normalized.isOperational ? 'Internal server error' : normalized.message,
    data: null,
    error: { code: normalized.code || 'INTERNAL_ERROR' }
  });
}
