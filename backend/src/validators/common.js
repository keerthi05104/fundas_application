import { z } from 'zod';

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export function singleUuidParamSchema(paramName) {
  return z.object({
    [paramName]: uuidSchema,
  });
}
