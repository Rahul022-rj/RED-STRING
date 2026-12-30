
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const SECRET = process.env.JWT_SECRET || "dev-only-secret-change-me";

if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set in production");
  }
  console.warn("[auth] JWT_SECRET not set - using an insecure development secret.");
}

// Registered-user token.
function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), type: "user" },
    SECRET,
    { expiresIn: "30d" }
  );
}

// Guest token. guestId must be a server-generated random identifier.
function signGuestToken(guestId) {
  return jwt.sign(
    { sub: guestId, type: "guest" },
    SECRET,
    { expiresIn: "30d" }
  );
}

// Read and verify a bearer token.
function readToken(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ")
    ? header.slice(7)
    : null;

  if (!token) return null;

  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
}

// Load a registered user.
async function loadUser(req) {
  const payload = readToken(req);

  if (!payload || payload.type === "guest") return null;

  try {
    const user = await User.findById(payload.sub);

    // Reject sessions created before a password change.
    if (
      user &&
      user.passwordChangedAt &&
      payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000
    ) {
      return null;
    }

    return user;
  } catch {
    return null;
  }
}

// Load either a registered user or a guest player.
async function loadPlayer(req) {
  const payload = readToken(req);

  if (!payload || !payload.sub) return null;

  // Guest identity is accepted only from a valid signed guest token.
  if (payload.type === "guest") {
    return {
      type: "guest",
      guestId: payload.sub
    };
  }

  // Existing account tokens remain supported.
  const user = await loadUser(req);

  if (!user) return null;

  return {
    type: "user",
    user
  };
}

// Registered accounts only.
async function requireAuth(req, res, next) {
  const user = await loadUser(req);

  if (!user) {
    return res.status(401).json({ error: "Please log in" });
  }

  req.user = user;
  req.playerType = "user";
  next();
}

// Registered users OR guests.
async function requirePlayer(req, res, next) {
  const player = await loadPlayer(req);

  if (!player) {
    return res.status(401).json({
      error: "A valid player session is required"
    });
  }

  req.playerType = player.type;

  if (player.type === "user") {
    req.user = player.user;
  } else {
    req.guestId = player.guestId;
  }

  next();
}
// Guest accounts only. Registered-user tokens are rejected.
async function requireGuest(req, res, next) {
  const payload = readToken(req);

  if (!payload || payload.type !== "guest" || !payload.sub) {
    return res.status(401).json({
      error: "A valid guest session is required"
    });
  }

  req.guestId = payload.sub;
  req.playerType = "guest";
  next();
}
// Optional registered-user authentication.
// Guests are not treated as registered leaderboard accounts.
async function optionalAuth(req, res, next) {
  req.user = await loadUser(req);
  req.playerType = req.user ? "user" : null;
  next();
}

module.exports = {
  signToken,
  signGuestToken,
  loadUser,
  loadPlayer,
  requireAuth,
  requirePlayer,
  requireGuest,
  optionalAuth
};