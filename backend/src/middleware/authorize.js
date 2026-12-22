import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { recordAuditLog } from './audit-log.js';

/**
 * Role-based authorization middleware. Requires `authenticate` to run first.
 */
export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required before role authorization'));
    }

    const userRoles = req.user.roles || [];
    const hasAccess = allowedRoles.some((role) => userRoles.includes(role));

    if (!hasAccess) {
      recordAuditLog({
        req,
        action: 'authz.role_denied',
        resourceType: 'route_access',
        resourceId: req.params?.patientId || null,
        statusCode: 403,
        metadata: {
          requiredRoles: allowedRoles,
          actorRolesCount: userRoles.length,
        },
      }).catch(() => {});

      return next(
        new ForbiddenError(
          `Access denied. Required role(s): ${allowedRoles.join(', ')}`
        )
      );
    }

    return next();
  };
}
