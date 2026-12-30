
const express = require("express");

const router = express.Router();

const wrap = require("../middleware/wrap");
const { requireGuest } = require("../middleware/auth");
const guestController = require("../controllers/guestController");

// All routes below require a valid guest session.
router.use(wrap(requireGuest));

// Get guest profile and saved investigation state.
router.get(
  "/state",
  wrap(guestController.getState)
);

// Save guest case progress.
router.put(
  "/progress/:caseId",
  wrap(guestController.saveProgress)
);

// Reset guest progress for a particular case.
router.delete(
  "/progress/:caseId",
  wrap(guestController.resetProgress)
);

// Save investigation board.
router.put(
  "/board/:caseId",
  wrap(guestController.saveBoard)
);

// Request investigation hint.
router.post(
  "/hint",
  wrap(guestController.hint)
);

// Submit accusation.
router.post(
  "/accuse",
  wrap(guestController.accuse)
);

// Record guest investigation event.
router.post(
  "/event",
  wrap(guestController.recordEvent)
);

module.exports = router;
