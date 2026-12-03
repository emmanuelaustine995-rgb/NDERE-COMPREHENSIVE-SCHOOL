import jwt from "jsonwebtoken";

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    const payload = jwt.verify(token, process.env.SESSION_SECRET, { issuer: "ndere-school-api", audience: "ndere-school-web" });
    req.user = { id: payload.sub, schoolId: payload.schoolId, role: payload.role };
    return next();
  } catch {
    return res.status(401).json({ error: "Session is invalid or expired" });
  }
}

const FULL_ACCESS_ROLES = new Set(["HEADTEACHER", "DEPUTY_HEADTEACHER", "HOD"]);

export function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || (!FULL_ACCESS_ROLES.has(req.user.role) && !roles.includes(req.user.role))) {
      return res.status(403).json({ error: "You are not authorised to perform this action" });
    }
    next();
  };
}
