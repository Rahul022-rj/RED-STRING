
import { Link, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  fetchCases,
  createGuestSession
} from "../services/api.js";
import {
  getAllProgress,
  getProfile,
  isLoggedIn,
  hasPlayerSession,
  startSession,
  hydrate
} from "../game/storage.js";
import { levelInfo, ACHIEVEMENTS } from "../game/rules.js";
import { sfx } from "../game/sfx.js";
import { on } from "../game/events.js";
import { isNativeApp, APK_URL } from "../game/platform.js";

export default function Home() {
  const [profile, setProfile] = useState(getProfile);
  const [archive, setArchive] = useState([]);
  const [offline, setOffline] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [guestError, setGuestError] = useState("");

  const navigate = useNavigate();
  const progress = getAllProgress();

  useEffect(() => on("profile", setProfile), []);

  useEffect(() => {
    fetchCases()
      .then(setArchive)
      .catch(() => setOffline(true));
  }, []);

  async function playAsGuest() {
    if (guestLoading) return;

    setGuestLoading(true);
    setGuestError("");
    sfx.click();

    try {
      const result = await createGuestSession();

      startSession(result.token, result.profile);

      await hydrate();

      navigate("/cases");
    } catch (error) {
      setGuestError(
        error.message || "Unable to start guest session. Please try again."
      );
    } finally {
      setGuestLoading(false);
    }
  }

  const inProgress = Object.entries(progress).find(
    ([cid, value]) =>
      value.started &&
      !value.completed &&
      archive.some((c) => c.id === cid)
  );

  const ongoing =
    inProgress && archive.find((c) => c.id === inProgress[0]);

  const lv = levelInfo(profile.xp);
  const unlocked = Object.keys(profile.achievements).length;

  return (
    <div className="home">
      <div className="hero-glow" />
      <div className="rain" aria-hidden="true" />

      <div className="home-content">
        <h1 className="hero-title">
          <span className="logo-string" /> RED STRING
        </h1>

        <p className="hero-tag">
          Every clue connects. Every truth has a cost.
        </p>

        {!hasPlayerSession() ? (
          <div className="enlist pop-in">
            <div className="case-number">NEW RECRUIT?</div>

            <p>
              Create a detective account to save your cases, board and rank
              online. Or jump straight into the investigation as a guest.
            </p>

            <div className="btn-row center">
              <Link
                to="/login?mode=register"
                className="btn btn-primary btn-big"
                onClick={() => sfx.click()}
              >
                Join the force
              </Link>

              <Link
                to="/login"
                className="btn btn-ghost btn-big"
                onClick={() => sfx.click()}
              >
                Log in
              </Link>
            </div>

            <div className="btn-row center">
              <button
                type="button"
                className="btn btn-primary btn-big"
                onClick={playAsGuest}
                disabled={guestLoading}
              >
                {guestLoading ? "Starting..." : "Play as Guest"}
              </button>
            </div>

            <p className="muted">
              Guest progress is saved separately and does not require an account.
            </p>

            {guestError && (
              <p className="error-text">{guestError}</p>
            )}
          </div>
        ) : (
          <>
            <p className="welcome">
              Welcome back,{" "}
              <strong>
                {isLoggedIn() ? `${lv.title} ${profile.name}` : "Guest Detective"}
              </strong>.
            </p>

            <div className="hero-actions">
              {ongoing && (
                <Link
                  to={"/investigation/" + ongoing.id}
                  className="btn btn-primary btn-big"
                  onClick={() => sfx.click()}
                >
                  ▶ Continue: {ongoing.title}
                </Link>
              )}

              <Link
                to="/cases"
                className={
                  "btn btn-big " +
                  (ongoing ? "btn-ghost" : "btn-primary")
                }
                onClick={() => sfx.click()}
              >
                New Investigation
              </Link>
            </div>
          </>
        )}

        {offline && (
          <p className="error-text">
            Can't reach the precinct server right now.
          </p>
        )}

        {!isNativeApp && (
          <a
            className="app-badge"
            href={APK_URL}
            onClick={() => sfx.click()}
          >
            <span className="app-badge-icon">📱</span>
            <span>
              <small>Get it for Android</small>
              <strong>Download the app</strong>
            </span>
          </a>
        )}

        <div className="stats-row">
          <div className="stat-card">
            <span className="stat-value">Lv {lv.level}</span>
            <span className="stat-label">{lv.title}</span>
            <span className="xp-bar">
              <span
                style={{ width: (lv.into / lv.need) * 100 + "%" }}
              />
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-value">{profile.stats.correct}</span>
            <span className="stat-label">Cases Solved</span>
          </div>

          <div className="stat-card">
            <span className="stat-value">{archive.length}</span>
            <span className="stat-label">Case Archive</span>
          </div>

          <div className="stat-card">
            <span className="stat-value">
              {unlocked}/{ACHIEVEMENTS.length}
            </span>
            <span className="stat-label">Achievements</span>
          </div>
        </div>
      </div>
    </div>
  );
}
