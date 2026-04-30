const jwt = require('jsonwebtoken');

/**
 * Authentication middleware.
 * Verifies the JWT and attaches user context to req.user.
 * req.user includes: { id, tenantId, role, email }
 *
 * SECURITY NOTE:
 * tenantId comes from the verified JWT, not from the request body or query params.
 * This prevents a user from spoofing a different tenantId to access another tenant's data.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = {
      id: decoded.userId,
      tenantId: decoded.tenantId,  // ✅ Tenant boundary from verified token
      role: decoded.role,
      email: decoded.email,
    };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Role guard factory.
 * Usage: requireRole('admin') or requireRole('admin', 'manager')
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Access denied. Required role: ${roles.join(' or ')}` });
    }
    next();
  };
}

module.exports = { authenticate, requireRole };
