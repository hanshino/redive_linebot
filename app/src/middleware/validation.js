const AdminModel = require("../model/application/Admin");
const {
  SAFE_METHODS,
  readSessionToken,
  getSession,
  isAllowedOrigin,
} = require("../service/AuthSessionService");

/**
 * A guard for one route parameter: answers 400 unless `req.params[name]` matches.
 * Declared on the route next to the handler, e.g. `lineGroupIdParam("groupId")`.
 */
const paramGuard = pattern => name => (req, res, next) => {
  if (!pattern.test(req.params[name])) {
    res.status(400).send("");
    return;
  }

  next();
};

/** LINE 來源 id（群組 C / 使用者 U / 聊天室 R） */
exports.lineSourceIdParam = paramGuard(/^[CUR][a-f0-9]{32}$/);
/** LINE 群組 id */
exports.lineGroupIdParam = paramGuard(/^C[a-f0-9]{32}$/);
/** LINE 使用者 id */
exports.lineUserIdParam = paramGuard(/^U[a-f0-9]{32}$/);

/**
 * Cookie session authentication. No Authorization bearer fallback exists —
 * the only credential the browser holds is the HttpOnly `redive_session`
 * cookie, so an attacker page cannot read or replay it.
 *
 * Contract kept from the old LIFF-token middleware: on success `req.profile`
 * carries `{ userId, displayName, pictureUrl }`.
 */
exports.verifyToken = async (req, res, next) => {
  // Cookie auth is ambient, so unsafe verbs need a same-origin check (CSRF).
  if (!SAFE_METHODS.has(req.method) && !isAllowedOrigin(req.get("Origin"))) {
    return Forbidden(res);
  }

  const token = readSessionToken(req.headers.cookie);
  if (!token) return Unauthorized(res);

  let profile;
  try {
    profile = await getSession(token);
  } catch (err) {
    // Redis is down: the session may well be valid, so do NOT log the user
    // out — 503 keeps the client's cookie and lets it retry.
    console.error("[auth] session lookup failed", err && err.message);
    return ServiceUnavailable(res);
  }

  if (!profile) return Unauthorized(res);

  req.profile = profile;
  next();
};

exports.verifyAdmin = async (req, res, next) => {
  try {
    const { userId } = req.profile;
    const adminList = await AdminModel.getList();
    const adminData = adminList.find(data => data.userId === userId);
    if (adminData === undefined) return Forbidden(res);

    req.profile = {
      ...req.profile,
      ...adminData,
    };

    next();
  } catch (error) {
    next(error);
  }
};

exports.verifyPrivilege = (allow = 9) => {
  return (req, res, next) => {
    const privilege = req.profile?.privilege;
    const isValidPrivilege =
      (typeof privilege === "number" &&
        Number.isFinite(privilege) &&
        Number.isInteger(privilege)) ||
      (typeof privilege === "string" && /^(?:0|[1-9])$/.test(privilege));
    const level = Number(privilege);

    if (!isValidPrivilege || level < 0 || level > 9 || level < allow) {
      return Forbidden(res);
    }

    next();
  };
};

/**
 * The guards of an admin endpoint, in order: a session, an admin row, and at least `level`.
 * @param {number} [level=5]
 * @returns {Function[]}
 */
exports.requireAdmin = (level = 5) => [
  exports.verifyToken,
  exports.verifyAdmin,
  exports.verifyPrivilege(level),
];

/**
 * 贊助後台的授權判斷：單一 LINE userId、非等級制、fail-closed。
 *
 * 見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §5。
 * `verifySponsorshipOwner` 與 `GET /api/me` 的 `canManageSponsorship` 欄位
 * 必須共用這同一段邏輯，不得各自重寫一份比對規則。
 */
const LINE_USER_ID_PATTERN = /^U[a-f0-9]{32}$/;

function sponsorshipOwnerId() {
  const raw = process.env.SPONSORSHIP_OWNER_LINE_USER_ID;
  return typeof raw === "string" && LINE_USER_ID_PATTERN.test(raw) ? raw : null;
}

/**
 * @param {String} userId 待檢查的 LINE userId（例如 req.profile.userId）
 * @returns {Boolean}
 */
exports.isSponsorshipOwner = userId => {
  const ownerId = sponsorshipOwnerId();
  // 先做格式驗證，格式無效視為「owner 未配置」——避免 env 未設定時兩邊都是
  // undefined，`undefined === undefined` 誤判為 true 而放行。
  if (!ownerId) return false;
  if (typeof userId !== "string" || !userId) return false;
  return userId === ownerId;
};

exports.verifySponsorshipOwner = (req, res, next) => {
  // owner 未配置 / 格式無效 —— fail closed，不放行任何人，包含本人。
  if (!sponsorshipOwnerId()) {
    return res.status(503).json({ message: "sponsorship owner not configured." });
  }

  if (exports.isSponsorshipOwner(req.profile?.userId)) return next();
  return Forbidden(res);
};

exports.socketSetProfile = async (socket, next) => {
  if (!isAllowedOrigin(socket.handshake.headers.origin)) {
    return next(new Error("Authentication error"));
  }

  const token = readSessionToken(socket.handshake.headers.cookie);
  if (!token) return next(new Error("Authentication error"));

  let profile;
  try {
    profile = await getSession(token);
  } catch (err) {
    console.error("[auth] socket session lookup failed", err && err.message);
    return next(new Error("Service unavailable"));
  }

  if (!profile) return next(new Error("Authentication error"));

  socket.data.profile = profile;
  return next();
};

exports.socketVerifyAdmin = async (socket, next) => {
  const { userId } = socket.data.profile || {};

  let adminData;
  try {
    const adminList = await AdminModel.getList();
    adminData = adminList.find(data => data.userId === userId);
  } catch (err) {
    console.error("[auth] socket admin lookup failed", err && err.message);
    return next(new Error("Service unavailable"));
  }

  // Every branch must call next() exactly once — calling it twice lets an
  // unauthorized socket through after the rejection.
  if (adminData === undefined) return next(new Error("Authentication error"));

  socket.data.profile = { ...socket.data.profile, ...adminData };
  return next();
};

function Unauthorized(res) {
  res.status(401).json({ message: "invalid token." });
}

function Forbidden(res) {
  res.status(403).json({ message: "forbidden" });
}

function ServiceUnavailable(res) {
  res.status(503).json({ message: "session store unavailable." });
}
