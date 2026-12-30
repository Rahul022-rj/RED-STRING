const mongoose = require("mongoose");

const guestProgressSchema = new mongoose.Schema(
  {
    // Random guest ID from the signed guest JWT.
    guestId: {
      type: String,
      required: true,
      trim: true
    },

    caseId: {
      type: String,
      required: true,
      trim: true
    },

    // Investigation state.
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({})
    },

    // Investigation board.
    board: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({ positions: {}, connections: [] })
    },

    // Hint levels actually served by the server.
    hintsServed: {
      type: [Number],
      default: []
    },

    // Guest progress is retained for 30 days.
    expiresAt: {
      type: Date,
      required: true
    }
  },
  {
    timestamps: true,
    minimize: false
  }
);

// One document per guest per case.
guestProgressSchema.index(
  { guestId: 1, caseId: 1 },
  { unique: true }
);

// MongoDB removes expired guest progress automatically.
guestProgressSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

module.exports = mongoose.model("GuestProgress", guestProgressSchema);
