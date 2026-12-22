export class AppError extends Error {
  constructor(message, { statusCode = 500, code = 'INTERNAL_ERROR', details = null } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details = null) {
    super(message, { statusCode: 400, code: 'BAD_REQUEST', details });
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = null) {
    super(message, { statusCode: 422, code: 'VALIDATION_ERROR', details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', details = null) {
    super(message, { statusCode: 401, code: 'UNAUTHORIZED', details });
  }
}

function extractCodeAndDetails(defaultCode, rawDetails) {
  if (
    rawDetails &&
    typeof rawDetails === 'object' &&
    !Array.isArray(rawDetails) &&
    typeof rawDetails.code === 'string' &&
    rawDetails.code.trim().length > 0
  ) {
    const { code, ...rest } = rawDetails;
    return {
      code,
      details: Object.keys(rest).length > 0 ? rest : null,
    };
  }
  return { code: defaultCode, details: rawDetails ?? null };
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions', details = null) {
    const extracted = extractCodeAndDetails('FORBIDDEN', details);
    super(message, { statusCode: 403, ...extracted });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', details = null) {
    super(message, { statusCode: 404, code: 'NOT_FOUND', details });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', details = null) {
    const extracted = extractCodeAndDetails('CONFLICT', details);
    super(message, { statusCode: 409, ...extracted });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'External service unavailable', code = 'SERVICE_UNAVAILABLE', details = null) {
    super(message, { statusCode: 503, code, details });
  }
}

export class ExternalServiceError extends AppError {
  constructor(message = 'External integration error', code = 'EXTERNAL_SERVICE_ERROR', details = null) {
    super(message, { statusCode: 502, code, details });
  }
}
