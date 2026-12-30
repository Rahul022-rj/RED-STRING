
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const connectDB = require("./config/db");
const wrap = require("./middleware/wrap");
const { optionalAuth } = require("./middleware/auth");

const caseRoutes = require("./routes/caseRoutes");
const gameRoutes = require("./routes/gameRoutes");
const generateRoutes = require("./routes/generateRoutes");
const authRoutes = require("./routes/authRoutes");
const meRoutes = require("./routes/meRoutes");
const guestRoutes = require("./routes/guestRoutes");

const {
  leaderboard,
  caseLeaderboard
} = require("./controllers/meController");

const app = express();
const PORT = process.env.PORT || 5000;

app.set("trust proxy", 1);

// ============================================
// CORS CONFIGURATION
// ============================================

const allowedOrigins = new Set([
  // Vite development server
  "http://localhost:5173",

  // Vite production preview
  "http://localhost:4173",

  // Local network development (if required)
  "http://127.0.0.1:5173",
  "http://127.0.0.1:4173",

  // CrazyGames
  "https://www.crazygames.com",
  "https://red-string.game-files.crazygames.com",

  // Capacitor mobile application
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",

  // Additional configured frontend origins
  ...String(process.env.FRONTEND_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
]);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests without Origin headers.
      // These include server-to-server and command-line requests.
      if (!origin) {
        return callback(null, true);
      }

      if (allowedOrigins.has(origin)) {
        return callback(null, true);
      }

      console.warn("CORS blocked origin:", origin);
      return callback(null, false);
    },

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS"
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization"
    ],

    credentials: true,
    optionsSuccessStatus: 204
  })
);

// ============================================
// MIDDLEWARE
// ============================================

app.use(express.json({ limit: "1mb" }));

// ============================================
// HEALTH CHECK
// ============================================

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    db: mongoose.connection.readyState === 1
      ? "connected"
      : "disconnected",
    mail: require("./services/mailer").isConfigured()
      ? "configured"
      : "not configured"
  });
});

// ============================================
// API ROUTES
// ============================================

app.use("/api/auth", authRoutes);

app.use("/api/me", meRoutes);

app.use("/api/guest", guestRoutes);

app.use("/api/cases", caseRoutes);

app.use("/api/game", gameRoutes);

app.use("/api/generate", generateRoutes);

// ============================================
// LEADERBOARD
// ============================================

app.get(
  "/api/leaderboard",
  wrap(optionalAuth),
  wrap(leaderboard)
);

app.get(
  "/api/leaderboard/case/:caseId",
  wrap(caseLeaderboard)
);

// ============================================
// API 404 HANDLER
// ============================================

app.use("/api", (req, res) => {
  res.status(404).json({
    error: "Not found"
  });
});

// ============================================
// SERVE REACT FRONTEND IN PRODUCTION
// ============================================

const dist = path.join(
  __dirname,
  "..",
  "client",
  "dist"
);

if (fs.existsSync(dist)) {
  app.use(express.static(dist));

  app.get("*", (req, res) => {
    res.sendFile(
      path.join(dist, "index.html")
    );
  });
}

// ============================================
// GLOBAL ERROR HANDLER
// ============================================

app.use((err, req, res, next) => {
  console.error("Server error:", err);

  if (res.headersSent) {
    return next(err);
  }

  res.status(500).json({
    error: "Server error"
  });
});

// ============================================
// START SERVER
// ============================================

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(
        "RED STRING server running on port " + PORT
      );
    });
  })
  .catch((err) => {
    console.error(
      "Could not connect to MongoDB:",
      err.message
    );

    console.error(
      "Set MONGODB_URI in server/.env (see server/.env.example)."
    );

    process.exit(1);
  });
