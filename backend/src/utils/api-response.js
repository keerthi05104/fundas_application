export function sendSuccess(res, data, { statusCode = 200, message = null, meta = null } = {}) {
  const payload = {
    success: true,
    ...(message ? { message } : {}),
    data,
    ...(meta ? { meta } : {}),
  };
  return res.status(statusCode).json(payload);
}

export function sendCreated(res, data, message = 'Resource created') {
  return sendSuccess(res, data, { statusCode: 201, message });
}

export function sendPaginated(res, items, { page, limit, total }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return sendSuccess(res, items, {
    meta: {
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    },
  });
}
