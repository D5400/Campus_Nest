const db = require('../db');

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  db.execute('SELECT role,account_status,is_active,session_version,email_verified,phone,phone_verified FROM users WHERE id=?', [req.session.user.id])
    .then(([rows]) => {
      const user = rows[0];
      if (!user || user.account_status !== 'active' || !user.is_active || !user.email_verified || (user.phone && !user.phone_verified) || user.session_version !== req.session.user.session_version) {
        return req.session.destroy(error => {
          if (error) return next(error);
          res.clearCookie('campusnest.sid', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
          res.status(401).json({ error: 'Your session is no longer valid. Please sign in again.' });
        });
      }
      req.session.user.role = user.role;
      next();
    })
    .catch(next);
}
function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    next();
  };
}
module.exports = { requireAuth, allowRoles };
