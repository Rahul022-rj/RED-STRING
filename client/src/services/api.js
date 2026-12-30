
import { emit } from "../game/events.js";

// Website uses /api. CrazyGames build can use VITE_API_URL.
const base = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "redstring-token";

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}


export function getTokenType() {
  const token = getToken();

  if (!token) return null;

  try {
    const payload = token.split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const decoded = JSON.parse(
      atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))
    );

    return decoded.type === "guest" ? "guest" : "user";
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

async function request(method, path, body, { keepalive = false } = {}) {
  const headers = {};

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const token = getToken();

  if (token) {
    headers.Authorization = "Bearer " + token;
  }

  let r;

  try {
    r = await fetch(base + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      keepalive
    });
  } catch {
    const e = new Error("Can't reach the server. Check your connection.");
    e.offline = true;
    throw e;
  }

  const data = await r.json().catch(() => ({}));

  if (r.status === 401 && token) {
    setToken(null);
    emit("logout");
  }

  if (!r.ok) {
    const e = new Error(data.error || "Request failed: " + r.status);
    e.status = r.status;
    throw e;
  }

  return data;
}

/* =========================
   CASES
========================= */

export const fetchCases = () =>
  request("GET", "/cases");

export const fetchCase = (id) =>
  request("GET", "/cases/" + encodeURIComponent(id));

export const fetchEvidence = (id) =>
  request("GET", "/cases/" + encodeURIComponent(id) + "/evidence");


/* =========================
   REGISTERED PLAYER GAME
========================= */

export const submitAccusation = (payload) =>
  request("POST", "/game/accuse", payload);

export const requestHint = (caseId, level) =>
  request("POST", "/game/hint", { caseId, level });

export const generateCase = (payload) =>
  request("POST", "/generate", payload);

export const deleteCustomCase = (caseId) =>
  request("DELETE", "/generate/" + encodeURIComponent(caseId));


/* =========================
   AUTHENTICATION
========================= */

// Registered account.
export const register = (
  username,
  password,
  displayName,
  email
) =>
  request("POST", "/auth/register", {
    username,
    password,
    displayName,
    email
  });

export const login = (username, password) =>
  request("POST", "/auth/login", {
    username,
    password
  });

// Create a new guest session.
export const createGuestSession = () =>
  request("POST", "/auth/guest", {});

export const forgotPassword = (identifier) =>
  request("POST", "/auth/forgot-password", { identifier });

export const forgotUsername = (email) =>
  request("POST", "/auth/forgot-username", { email });

export const resetPassword = (token, password) =>
  request("POST", "/auth/reset-password", {
    token,
    password
  });

export const updateEmail = (email, password) =>
  request("PUT", "/me/email", { email, password });

export const deleteAccount = (password) =>
  request("DELETE", "/me/account", { password });


/* =========================
   REGISTERED PLAYER STATE
========================= */

export const fetchState = () =>
  request("GET", "/me/state");

export const putProgress = (caseId, data) =>
  request(
    "PUT",
    "/me/progress/" + encodeURIComponent(caseId),
    { data },
    { keepalive: true }
  );

export const putBoard = (caseId, board) =>
  request(
    "PUT",
    "/me/board/" + encodeURIComponent(caseId),
    { board },
    { keepalive: true }
  );

export const deleteProgress = (caseId) =>
  request("DELETE", "/me/progress/" + encodeURIComponent(caseId));

export const putProfile = (patch) =>
  request("PUT", "/me/profile", patch);

export const postEvent = (type) =>
  request("POST", "/me/event", { type });

export const changePassword = (current, next) =>
  request("PUT", "/me/password", { current, next });


/* =========================
   GUEST PLAYER STATE
========================= */

// Load guest investigation state.
export const fetchGuestState = () =>
  request("GET", "/guest/state");

// Save guest investigation progress.
export const putGuestProgress = (caseId, data) =>
  request(
    "PUT",
    "/guest/progress/" + encodeURIComponent(caseId),
    { data },
    { keepalive: true }
  );

// Save guest investigation board.
export const putGuestBoard = (caseId, board) =>
  request(
    "PUT",
    "/guest/board/" + encodeURIComponent(caseId),
    { board },
    { keepalive: true }
);

// Reset guest investigation.
export const deleteGuestProgress = (caseId) =>
  request(
    "DELETE",
    "/guest/progress/" + encodeURIComponent(caseId)
  );

// Request guest hint.
export const requestGuestHint = (caseId, level) =>
  request("POST", "/guest/hint", {
    caseId,
    level
  });

// Submit guest accusation.
export const submitGuestAccusation = (payload) =>
  request("POST", "/guest/accuse", payload);

// Record guest gameplay event.
export const postGuestEvent = (type) =>
  request("POST", "/guest/event", { type });


/* =========================
   LEADERBOARDS
========================= */

export const fetchLeaderboard = () =>
  request("GET", "/leaderboard");

export const fetchCaseLeaderboard = (caseId) =>
  request(
    "GET",
    "/leaderboard/case/" + encodeURIComponent(caseId)
  );
