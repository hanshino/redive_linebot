const GroupAccessService = require("../service/GroupAccessService");

/**
 * Group authorization for /api routes. Must run after verifyToken (needs
 * req.profile) and after the id-format check. Puts the resolved flags on
 * req.groupAccess so handlers can shape their response (e.g. mask secrets).
 *
 * level "member": active member, or anyone allowed to manage the group.
 * level "admin":  allowed to manage the group (see GroupAccessService).
 *
 * @param {"member"|"admin"} level
 * @param {String} param route param holding the group id
 */
exports.requireGroupAccess = (level, param = "groupId") => {
  return async (req, res, next) => {
    const access = await GroupAccessService.resolve(req.params[param], req.profile?.userId);
    req.groupAccess = access;

    const allowed = level === "admin" ? access.admin : access.member || access.admin;
    if (!allowed) return res.status(403).json({ message: "forbidden" });

    next();
  };
};

/**
 * Custom orders hang off a LINE source id: a group (C…) goes through group
 * access, a user (U…) only reaches their own orders, anything else (rooms)
 * has no membership record and is refused on the web side.
 *
 * @param {"member"|"admin"} level
 */
exports.requireSourceAccess = level => {
  const groupCheck = exports.requireGroupAccess(level, "sourceId");

  return (req, res, next) => {
    const { sourceId } = req.params;
    if (sourceId.startsWith("C")) return groupCheck(req, res, next);
    if (sourceId.startsWith("U") && sourceId === req.profile?.userId) return next();
    return res.status(403).json({ message: "forbidden" });
  };
};
