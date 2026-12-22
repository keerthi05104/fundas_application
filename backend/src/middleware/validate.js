import { ValidationError } from '../utils/errors.js';

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
    code: issue.code,
  }));
}

export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(new ValidationError('Request body validation failed', formatZodIssues(result.error.issues)));
    }
    req.validatedBody = result.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return next(new ValidationError('Query parameter validation failed', formatZodIssues(result.error.issues)));
    }
    req.validatedQuery = result.data;
    return next();
  };
}

export function validateParams(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return next(new ValidationError('Route parameter validation failed', formatZodIssues(result.error.issues)));
    }
    req.validatedParams = result.data;
    return next();
  };
}
