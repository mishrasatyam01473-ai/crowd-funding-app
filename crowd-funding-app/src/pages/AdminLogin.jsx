
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import { getAdminUser, setAdminUser, clearAdminUser } from "../utils/auth.js";
import "./AdminLogin.css";

const AdminLogin = () => {
  const navigate = useNavigate();

  // Admin credentials state (empty by default, no auto-fill)
  const [adminUserId, setAdminUserId] = useState("");
  const [adminPasscode, setAdminPasscode] = useState("");
  const [showAdminPasscode, setShowAdminPasscode] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [activeAdmin, setActiveAdmin] = useState(() => getAdminUser());

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    const cleanUserId = adminUserId.trim();
    const cleanPasscode = adminPasscode.trim();

    if (!cleanUserId || !cleanPasscode) {
      setError("Please enter your Admin User ID and password.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: cleanUserId, passcode: cleanPasscode }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Invalid Admin User ID or Password.");
      }

      setMessage("Admin authentication successful! Accessing admin dashboard...");
      setAdminUser(data.admin);
      setActiveAdmin(data.admin);

      setTimeout(() => {
        navigate("/admin", { replace: true });
      }, 600);
    } catch (err) {
      console.error("Admin authentication error:", err.message);
      setError(err.message || "Invalid Admin User ID or Password.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOutCurrent = () => {
    clearAdminUser();
    setActiveAdmin(null);
    setMessage("Signed out of current admin session. You may sign in below.");
    setError("");
  };

  return (
    <div className="admin-login-wrapper">
      <div className="admin-login-card-dedicated">
        {/* Header with restricted shield badge */}
        <div className="admin-card-header">
          <div className="admin-badge-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <span>Authorised Personnel Only</span>
          </div>

          <h1>Admin Portal</h1>
          <p className="admin-card-subtitle">
            Sign in with authorized administrator credentials to manage platform campaigns, transactions, and user requests.
          </p>
        </div>

        {/* Active session banner if already signed in */}
        {activeAdmin && (
          <div className="admin-active-session-banner">
            <div className="admin-session-info">
              <span className="admin-session-dot" />
              <span>
                Active session: <strong>{activeAdmin.username || activeAdmin.email}</strong>
              </span>
            </div>
            <div className="admin-session-actions">
              <button
                type="button"
                className="admin-session-continue-btn"
                onClick={() => navigate("/admin")}
              >
                Go to Dashboard &rarr;
              </button>
              <button
                type="button"
                className="admin-session-clear-btn"
                onClick={handleSignOutCurrent}
              >
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* Status notifications */}
        {message && <div className="success-message" role="alert">{message}</div>}
        {error && <div className="error-message" role="alert">{error}</div>}

        {/* Form without any autofill */}
        <form onSubmit={handleAdminLogin} noValidate autoComplete="off">
          <div className="form-group">
            <label htmlFor="admin-portal-userid">Admin User ID</label>
            <input
              id="admin-portal-userid"
              type="text"
              name="adminUserId"
              value={adminUserId}
              onChange={(e) => setAdminUserId(e.target.value)}
              placeholder="Enter Admin User ID"
              required
              autoComplete="off"
              autoFocus
            />
          </div>

          <div className="form-group">
            <div className="label-row">
              <label htmlFor="admin-portal-passcode">Admin Password</label>
              <button
                type="button"
                className="toggle-passcode-btn"
                onClick={() => setShowAdminPasscode(!showAdminPasscode)}
                tabIndex="-1"
                aria-label={showAdminPasscode ? "Hide password" : "Show password"}
              >
                {showAdminPasscode ? "Hide" : "Show"}
              </button>
            </div>
            <input
              id="admin-portal-passcode"
              type={showAdminPasscode ? "text" : "password"}
              name="adminPasscode"
              value={adminPasscode}
              onChange={(e) => setAdminPasscode(e.target.value)}
              placeholder="Enter Admin Password"
              required
              autoComplete="off"
            />
          </div>

          <button
            type="submit"
            id="admin-submit-btn"
            className="admin-submit-btn"
            disabled={loading}
          >
            {loading ? (
              <span>Authenticating...</span>
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
                <span>Access Admin Panel</span>
              </>
            )}
          </button>
        </form>

        {/* Back navigation */}
        <div className="admin-card-footer">
          <p>
            Not an administrator?{" "}
            <button
              type="button"
              className="admin-back-btn"
              onClick={() => navigate("/user-login")}
            >
              Return to User Sign In
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
