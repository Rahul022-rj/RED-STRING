const GuestProgress = require("../models/GuestProgress");
const { findCase } = require("../services/caseStore");
const {
  HOURS,
  MAX_CITED,
  scoreAccusation
} = require("../services/progression");

const GUEST_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CONNECTIONS = 60;

function guestProfile(guestId) {
  return {
    id: guestId || null,
    username: null,
    name: "Guest Detective",
    guest: true,
    xp: 0,
    stats: {
      accusations: 0,
      correct: 0,
      streak: 0,
      bestStreak: 0,
      breaks: 0,
      evidenceFound: 0,
      hintsUsed: 0,
      generated: 0
    },
    achievements: {},
    cases: {}
  };
}

async function requireCase(caseId) {
  if (typeof caseId !== "string" || !caseId.trim()) return null;
  return findCase(caseId.trim());
}

async function getGuestProgress(guestId, caseId) {
  return GuestProgress.findOneAndUpdate(
    { guestId, caseId },
    {
      $setOnInsert: {
        data: {},
        board: { positions: {}, connections: [] },
        hintsServed: [],
        expiresAt: new Date(Date.now() + GUEST_TTL_MS)
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function getState(req, res) {
  const docs = await GuestProgress.find({
    guestId: req.guestId,
    expiresAt: { $gt: new Date() }
  }).lean();

  const progress = {};
  const boards = {};

  for (const doc of docs) {
    progress[doc.caseId] = doc.data || {};
    boards[doc.caseId] = doc.board || {
      positions: {},
      connections: []
    };
  }

  return res.json({
    profile: guestProfile(req.guestId),
    progress,
    boards
  });
}

async function saveProgress(req, res) {
  const caseId = req.params.caseId;
  const c = await requireCase(caseId);
  if (!c) return res.status(404).json({ error: "Case not found" });

  const { data } = req.body || {};
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return res.status(400).json({ error: "data object required" });
  }

  const existing = await getGuestProgress(req.guestId, caseId);
  const next = { ...data };

  // Completion and scoring are server-controlled.
  delete next.completed;
  delete next.result;
  delete next.reward;
  delete next.theory;
  delete next.accusedAt;

  if (existing.data && existing.data.completed) {
    ["completed", "result", "reward", "theory", "accusedAt"].forEach((key) => {
      if (existing.data[key] !== undefined) next[key] = existing.data[key];
    });
  }

  existing.data = next;
  existing.markModified("data");
  await existing.save();

  return res.json({ ok: true });
}

async function saveBoard(req, res) {
  const caseId = req.params.caseId;
  const c = await requireCase(caseId);
  if (!c) return res.status(404).json({ error: "Case not found" });

  const { board } = req.body || {};
  if (!board || typeof board !== "object" || Array.isArray(board)) {
    return res.status(400).json({ error: "board object required" });
  }

  const positions = board.positions && typeof board.positions === "object" && !Array.isArray(board.positions)
    ? board.positions
    : {};
  const connections = Array.isArray(board.connections)
    ? board.connections.filter((item) =>
        item && typeof item.a === "string" && typeof item.b === "string"
      ).slice(0, MAX_CONNECTIONS)
    : [];

  const prog = await getGuestProgress(req.guestId, caseId);
  prog.board = { positions, connections };
  prog.markModified("board");
  await prog.save();

  return res.json({ ok: true });
}

async function resetProgress(req, res) {
  const c = await requireCase(req.params.caseId);
  if (!c) return res.status(404).json({ error: "Case not found" });

  await GuestProgress.deleteOne({
    guestId: req.guestId,
    caseId: req.params.caseId
  });

  return res.json({ ok: true });
}

async function hint(req, res) {
  const { caseId, level } = req.body || {};
  if (!caseId || level === undefined || level === null) {
    return res.status(400).json({ error: "caseId and level required" });
  }

  const c = await requireCase(caseId);
  if (!c) return res.status(404).json({ error: "Case not found" });

  const numericLevel = Number(level);
  if (!Number.isFinite(numericLevel)) {
    return res.status(400).json({ error: "level must be a number" });
  }
  const lvl = Math.min(3, Math.max(1, Math.floor(numericLevel)));

  const prog = await getGuestProgress(req.guestId, caseId);
  if (!prog.hintsServed.includes(lvl)) {
    prog.hintsServed.push(lvl);
    await prog.save();
  }

  const hints = Array.isArray(c.hints) ? c.hints : [];
  return res.json({
    hint: hints[lvl - 1] || "Your informant has nothing more to say.",
    level: lvl,
    profile: guestProfile(req.guestId)
  });
}

async function accuse(req, res) {
  const { caseId, culpritId, supportingEvidence, theory } = req.body || {};
  if (!caseId || !culpritId) {
    return res.status(400).json({
      error: "caseId and culpritId are required"
    });
  }

  const c = await requireCase(caseId);
  if (!c) return res.status(404).json({ error: "Case not found" });

  const suspects = Array.isArray(c.suspects) ? c.suspects : [];
  if (!suspects.some((suspect) => suspect.id === culpritId)) {
    return res.status(400).json({ error: "Unknown suspect" });
  }

  const prog = await GuestProgress.findOne({
    guestId: req.guestId,
    caseId,
    expiresAt: { $gt: new Date() }
  });
  const data = (prog && prog.data) || {};

  if (!data.started) {
    return res.status(400).json({ error: "Take the case before accusing anyone" });
  }
  if (data.completed) {
    return res.status(409).json({
      error: "This case is already closed. Replay it to accuse again."
    });
  }

  const evidence = Array.isArray(c.evidence) ? c.evidence : [];
  const validEvidence = new Set(evidence.map((item) => item.id));
  const discovered = [...new Set(Array.isArray(data.discovered) ? data.discovered : [])]
    .filter((id) => validEvidence.has(id));
  const cited = [...new Set(Array.isArray(supportingEvidence) ? supportingEvidence : [])]
    .filter((id) => discovered.includes(id))
    .slice(0, MAX_CITED);

  const rawConnections = prog.board && Array.isArray(prog.board.connections)
    ? prog.board.connections
    : [];
  const connections = rawConnections
    .filter((item) => item && typeof item.a === "string" && typeof item.b === "string")
    .slice(0, MAX_CONNECTIONS);

  const hintsUsed = Math.min(
    3,
    Math.max(
      Array.isArray(prog.hintsServed) ? prog.hintsServed.length : 0,
      data.hints && typeof data.hints === "object" ? Object.keys(data.hints).length : 0
    )
  );

  const hoursTotal = HOURS[c.difficulty] || 13;
  const hoursLeft = Math.max(
    0,
    Math.min(hoursTotal, hoursTotal - (Number(data.hoursUsed) || 0))
  );

  const result = scoreAccusation(c, {
    culpritId,
    cited,
    discovered,
    connections,
    hintsUsed,
    hoursLeft
  });

  prog.data = {
    ...data,
    completed: true,
    result,
    reward: null,
    theory: String(theory || "").slice(0, 2000),
    accusedAt: new Date().toISOString()
  };
  prog.markModified("data");
  await prog.save();

  return res.json({
    ...result,
    reward: null,
    unlocked: [],
    progress: prog.data,
    profile: guestProfile(req.guestId)
  });
}

async function recordEvent(req, res) {
  const { type } = req.body || {};
  const allowed = ["evidence", "break", "lawyered"];
  if (!allowed.includes(type)) {
    return res.status(400).json({ error: "Unknown event" });
  }

  return res.json({
    profile: guestProfile(req.guestId),
    unlocked: []
  });
}

module.exports = {
  getState,
  saveProgress,
  saveBoard,
  resetProgress,
  hint,
  accuse,
  recordEvent
};
