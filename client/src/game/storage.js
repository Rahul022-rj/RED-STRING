
import { emit } from "./events.js";

import {
  getTokenType,
  fetchState,
  putProgress,
  putBoard,
  deleteProgress,
  putProfile,
  postEvent,
  setToken,
  fetchGuestState,
  putGuestProgress,
  putGuestBoard,
  deleteGuestProgress,
  postGuestEvent
} from "../services/api.js";

const SETTINGS_KEY = "redstring-settings";

const DEFAULT_PROFILE = {
  id: null,
  username: "",
  name: "",
  xp: 0,
  guest: false,
  cases: {},
  achievements: {},
  stats: {
    accusations: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    breaks: 0,
    evidenceFound: 0,
    hintsUsed: 0,
    generated: 0
  }
};

let cache = {
  profile: null,
  progress: {},
  boards: {}
};

function isGuest() {
  return !!cache.profile?.guest;
}

/* ---------- background sync ---------- */

const pending = new Map();
const inflight = new Set();

function schedule(key, fn, delay = 700) {
  const prev = pending.get(key);

  if (prev) clearTimeout(prev.timer);

  pending.set(key, {
    fn,
    timer: setTimeout(() => run(key), delay)
  });
}

function run(key) {
  const job = pending.get(key);

  if (!job) return Promise.resolve();

  pending.delete(key);
  clearTimeout(job.timer);

  const p = job.fn()
    .then(() => emit("sync", "saved"))
    .catch((e) => {
      emit("sync", e.offline ? "offline" : "error");
    })
    .finally(() => inflight.delete(p));

  inflight.add(p);
  emit("sync", "saving");

  return p;
}

function cancel(key) {
  const job = pending.get(key);

  if (job) clearTimeout(job.timer);

  pending.delete(key);
}

export async function flush() {
  await Promise.all([...pending.keys()].map(run));
  await Promise.all([...inflight]);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => flush());

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}

/* ---------- session ---------- */

// Load the correct state depending on the active player.
export async function hydrate() {
  const guest = getTokenType() === "guest";

  const s = guest
    ? await fetchGuestState()
    : await fetchState();

  cache = {
    profile: s.profile,
    progress: s.progress || {},
    boards: s.boards || {}
  };

  emit("profile", getProfile());
}

// Start either a registered or guest session.
export function startSession(token, profile) {
  setToken(token);

  cache = {
    profile,
    progress: {},
    boards: {}
  };

  emit("profile", getProfile());
  emit("login");
}

// Clear the current session.
export async function logout({ flushFirst = true } = {}) {
  if (flushFirst) {
    await flush().catch(() => {});
  }

  pending.forEach((job) => clearTimeout(job.timer));
  pending.clear();

  cache = {
    profile: null,
    progress: {},
    boards: {}
  };

  setToken(null);

  emit("profile", getProfile());
}

// Registered account only.
export const isLoggedIn = () =>
  !!cache.profile && !cache.profile.guest;

// Any active player, including guests.
export const hasPlayerSession = () =>
  !!cache.profile;

// Guest session only.
export const isGuestSession = () =>
  isGuest();

/* ---------- per-case progress ---------- */

export function getAllProgress() {
  return { ...cache.progress };
}

export function getProgress(id) {
  return { ...(cache.progress[id] || {}) };
}

export function saveProgress(id, patch) {
  cache.progress[id] = {
    ...(cache.progress[id] || {}),
    ...patch
  };

  schedule("p:" + id, () => {
    return isGuest()
      ? putGuestProgress(id, cache.progress[id])
      : putProgress(id, cache.progress[id]);
  });

  return { ...cache.progress[id] };
}

// Store server-authored data without sending it back.
export function setProgressLocal(id, data) {
  cancel("p:" + id);
  cache.progress[id] = { ...data };
}

export function resetCase(id) {
  cancel("p:" + id);
  cancel("b:" + id);

  delete cache.progress[id];
  delete cache.boards[id];

  const remove = isGuest()
    ? deleteGuestProgress(id)
    : deleteProgress(id);

  return remove.catch(() => emit("sync", "error"));
}

/* ---------- investigation board ---------- */

export function getBoard(id) {
  const b = cache.boards[id] || {};

  return {
    positions: { ...(b.positions || {}) },
    connections: [...(b.connections || [])]
  };
}

export function saveBoard(id, board) {
  cache.boards[id] = board;

  schedule("b:" + id, () => {
    return isGuest()
      ? putGuestBoard(id, cache.boards[id])
      : putBoard(id, cache.boards[id]);
  });
}

/* ---------- detective profile ---------- */

export function getProfile() {
  const p = cache.profile || {};

  return {
    ...DEFAULT_PROFILE,
    ...p,
    cases: { ...(p.cases || {}) },
    achievements: { ...(p.achievements || {}) },
    stats: {
      ...DEFAULT_PROFILE.stats,
      ...(p.stats || {})
    }
  };
}

export function setProfile(profile) {
  if (!profile) return;

  cache.profile = profile;

  emit("profile", getProfile());
}

// Rename is only available for registered accounts.
export async function renameDetective(name) {
  if (isGuest()) {
    throw new Error("Create an account to change your detective name.");
  }

  const res = await putProfile({ name });

  setProfile(res.profile);

  return res.profile;
}

// Record gameplay events.
export async function recordEvent(type) {
  try {
    const res = isGuest()
      ? await postGuestEvent(type)
      : await postEvent(type);

    if (res.profile) {
      setProfile(res.profile);
    }

    return res.unlocked || [];
  } catch {
    return [];
  }
}

/* ---------- device settings ---------- */

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

export function getSettings() {
  return {
    music: false,
    sfx: true,
    ...readSettings()
  };
}

export function saveSettings(patch) {
  const s = {
    ...getSettings(),
    ...patch
  };

  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }

  emit("settings", s);

  return s;
}
