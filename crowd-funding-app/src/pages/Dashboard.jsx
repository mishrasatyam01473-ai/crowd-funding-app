import React, { useEffect, useState } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import { getAuthUser, clearAuthUser } from "../utils/auth.js";
import "./Dashboard.css";

const Dashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState(() => getAuthUser());
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notification, setNotification] = useState(null);

  // Modal states
  const [campaignToEdit, setCampaignToEdit] = useState(null);
  const [campaignToDelete, setCampaignToDelete] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state for editing
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    goal: "",
    image: "",
  });

  // Filter state for campaigns (all, active, pending, rejected, completed)
  const [campaignFilter, setCampaignFilter] = useState("all");

  // Notification auto-dismiss timer
  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => {
      setNotification(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [notification]);

  useEffect(() => {
    let ignore = false;

    const loadDashboard = async () => {
      try {
        const activeUser = getAuthUser();
        if (!activeUser || (!activeUser.id && !activeUser.mailid)) {
          clearAuthUser();
          navigate("/user-login", { replace: true });
          return;
        }

        const identifier = activeUser.id || activeUser.mailid;
        const response = await fetch(`${API_BASE_URL}/api/user/${identifier}`);
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Failed to fetch dashboard data");
        }

        if (!ignore) {
          setUser(data.user || activeUser);
          const userCampaigns = Array.isArray(data.campaigns)
            ? data.campaigns
            : data.campaign
            ? [data.campaign]
            : [];
          setCampaigns(userCampaigns);
        }
      } catch (err) {
        console.error("Dashboard error occurred");
        if (!ignore) setError(err.message);
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    loadDashboard();
    return () => {
      ignore = true;
    };
  }, [navigate]);

  const handleLogout = () => {
    clearAuthUser();
    navigate("/user-login");
  };

  // --- Edit Campaign Handlers ---
  const handleOpenEditModal = (c) => {
    setCampaignToEdit(c);
    setEditForm({
      title: c.title || "",
      description: c.description || "",
      goal: c.goal || "",
      image: c.image || "",
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!campaignToEdit) return;
    if (!editForm.title.trim() || !editForm.description.trim() || !editForm.goal) {
      setNotification({ type: "error", message: "Please fill out all required fields." });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        title: editForm.title.trim(),
        description: editForm.description.trim(),
        goal: Number(editForm.goal),
        creator: campaignToEdit.creator || user?.name || "Creator",
        image: editForm.image?.trim() || "",
      };

      const res = await fetch(`${API_BASE_URL}/api/campaigns/${campaignToEdit._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to update campaign");
      }

      const updated = json.campaign || { ...campaignToEdit, ...payload };
      setCampaigns((prev) =>
        prev.map((c) => (c._id === campaignToEdit._id ? updated : c))
      );

      setCampaignToEdit(null);
      setNotification({
        type: "success",
        message: `Campaign "${payload.title}" updated successfully!`,
      });
    } catch (err) {
      setNotification({
        type: "error",
        message: err.message || "Error updating campaign. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Delete Campaign Handlers ---
  const handleDeleteConfirm = async () => {
    if (!campaignToDelete) return;
    setIsSubmitting(true);
    const targetId = campaignToDelete._id;
    const targetTitle = campaignToDelete.title;

    try {
      const res = await fetch(`${API_BASE_URL}/api/campaigns/${targetId}`, {
        method: "DELETE",
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Failed to delete campaign");
      }

      setCampaigns((prev) => prev.filter((c) => c._id !== targetId));
      setCampaignToDelete(null);
      setNotification({
        type: "success",
        message: `Campaign "${targetTitle}" has been deleted.`,
      });
    } catch (err) {
      setNotification({
        type: "error",
        message: err.message || "Error deleting campaign. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const fmt = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

  if (!user) {
    return <Navigate to="/user-login" replace />;
  }

  if (loading) {
    return (
      <div className="dashboard-loading">
        <div className="dashboard-spinner" />
        <p>Loading your dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard-error">
        <h2>Something went wrong</h2>
        <p>{error}</p>
        <button
          onClick={() => {
            clearAuthUser();
            navigate("/user-login");
          }}
        >
          Go to Login
        </button>
      </div>
    );
  }

  // Aggregate metrics
  const totalRaised = campaigns.reduce((sum, c) => sum + Number(c.raised || 0), 0);

  const pendingCampaigns = campaigns.filter((c) => (c.status || "pending") === "pending");
  const approvedCampaigns = campaigns.filter((c) => c.status === "approved" || !c.status);
  const rejectedCampaigns = campaigns.filter((c) => c.status === "rejected");
  const completedCount = approvedCampaigns.filter(
    (c) => Number(c.raised || 0) >= Number(c.goal || 1)
  ).length;
  const activeCount = approvedCampaigns.filter(
    (c) => Number(c.raised || 0) < Number(c.goal || 1)
  ).length;

  const filteredCampaigns = campaigns.filter((c) => {
    if (campaignFilter === "pending") return (c.status || "pending") === "pending";
    if (campaignFilter === "active") return (c.status === "approved" || !c.status) && Number(c.raised || 0) < Number(c.goal || 1);
    if (campaignFilter === "completed") return (c.status === "approved" || !c.status) && Number(c.raised || 0) >= Number(c.goal || 1);
    if (campaignFilter === "rejected") return c.status === "rejected";
    return true;
  });

  return (
    <div className="dashboard-page">
      {/* Toast Notification */}
      {notification && (
        <div className={`user-toast-banner ${notification.type}`}>
          <div className="toast-body">
            {notification.type === "success" ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            )}
            <span>{notification.message}</span>
          </div>
          <button
            type="button"
            className="toast-close-btn"
            onClick={() => setNotification(null)}
            aria-label="Dismiss"
          >
            &times;
          </button>
        </div>
      )}

      {/* Header */}
      <div className="dashboard-header">
        <div>
          <h1>My Dashboard</h1>
          <p>Welcome back, {user?.name || user?.mailid || "User"}</p>
        </div>
        <div className="dashboard-header-actions">
          <button
            type="button"
            className="create-campaign-header-btn"
            onClick={() => navigate("/create-programme")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Create Campaign</span>
          </button>
          <button className="logout-button" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

      {/* User Information Card */}
      <div className="user-section">
        <h2>User Information</h2>
        <div className="user-card">
          {user?.name && (
            <div className="user-info">
              <span className="info-label">Name</span>
              <span className="info-value">{user.name}</span>
            </div>
          )}

          <div className="user-info">
            <span className="info-label">Email</span>
            <span className="info-value">{user?.mailid}</span>
          </div>

          <div className="user-info">
            <span className="info-label">Account Role</span>
            <span className="info-value">
              {campaigns.length > 0
                ? `Campaign Creator (${campaigns.length} ${campaigns.length === 1 ? "campaign" : "campaigns"})`
                : "Active Member"}
            </span>
          </div>
        </div>
      </div>

      {/* Overview Metric Stats */}
      <div className="user-stats-grid">
        <div className="user-stat-card blue">
          <div className="stat-card-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
          </div>
          <div className="stat-card-val">{campaigns.length}</div>
          <div className="stat-card-label">Total Campaigns</div>
        </div>

        <div className="user-stat-card amber">
          <div className="stat-card-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div className="stat-card-val highlight-amber">{pendingCampaigns.length}</div>
          <div className="stat-card-label">Pending Approval</div>
        </div>

        <div className="user-stat-card emerald">
          <div className="stat-card-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </div>
          <div className="stat-card-val highlight">{fmt(totalRaised)}</div>
          <div className="stat-card-label">Amount Collected</div>
        </div>

        <div className="user-stat-card indigo">
          <div className="stat-card-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </div>
          <div className="stat-card-val">{activeCount}</div>
          <div className="stat-card-label">Active on Platform</div>
        </div>
      </div>

      {/* Campaigns Section */}
      <div className="campaign-section">
        <div className="campaign-section-header">
          <div>
            <h2>My Campaigns ({campaigns.length})</h2>
            <p className="section-subtext">
              View donation progress, monitor approval status, edit campaign details, or launch new campaigns
            </p>
          </div>
          <button
            type="button"
            className="create-campaign-btn-primary"
            onClick={() => navigate("/create-programme")}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Create Campaign</span>
          </button>
        </div>

        {/* Campaign Filter Tabs */}
        <div className="user-camp-filter-pills">
          <button
            type="button"
            className={`user-filter-pill ${campaignFilter === "all" ? "active" : ""}`}
            onClick={() => setCampaignFilter("all")}
          >
            All ({campaigns.length})
          </button>
          <button
            type="button"
            className={`user-filter-pill ${campaignFilter === "pending" ? "active" : ""}`}
            onClick={() => setCampaignFilter("pending")}
          >
            ⏳ Pending Approval ({pendingCampaigns.length})
          </button>
          <button
            type="button"
            className={`user-filter-pill ${campaignFilter === "active" ? "active" : ""}`}
            onClick={() => setCampaignFilter("active")}
          >
            🟢 Active ({activeCount})
          </button>
          {completedCount > 0 && (
            <button
              type="button"
              className={`user-filter-pill ${campaignFilter === "completed" ? "active" : ""}`}
              onClick={() => setCampaignFilter("completed")}
            >
              🎉 Goal Reached ({completedCount})
            </button>
          )}
          {rejectedCampaigns.length > 0 && (
            <button
              type="button"
              className={`user-filter-pill ${campaignFilter === "rejected" ? "active" : ""}`}
              onClick={() => setCampaignFilter("rejected")}
            >
              ❌ Not Approved ({rejectedCampaigns.length})
            </button>
          )}
        </div>

        {filteredCampaigns.length > 0 ? (
          <div className="user-campaigns-list">
            {filteredCampaigns.map((c) => {
              const raised = Number(c.raised || 0);
              const goal = Number(c.goal || 1);
              const pct = Math.min(100, Math.round((raised / goal) * 100));
              const isPending = (c.status || "pending") === "pending";
              const isRejected = c.status === "rejected";
              const isApproved = c.status === "approved" || !c.status;
              const goalReached = isApproved && raised >= goal;
              const remaining = Math.max(0, goal - raised);

              return (
                <div
                  key={c._id}
                  className={`user-campaign-card ${goalReached ? "completed" : ""} ${isPending ? "is-pending-card" : ""} ${isRejected ? "is-rejected-card" : ""}`}
                >
                  {/* Status Banner Ribbons */}
                  {isPending && (
                    <div className="camp-status-ribbon pending">
                      <span className="pulse-dot-amber"></span>
                      <span>⏳ Pending Admin Approval</span>
                    </div>
                  )}
                  {isRejected && (
                    <div className="camp-status-ribbon rejected">
                      <span>❌ Campaign Not Approved</span>
                    </div>
                  )}
                  {goalReached && (
                    <div className="goal-reached-ribbon">
                      <span>🎉 Funding Goal Reached!</span>
                    </div>
                  )}

                  <div className="camp-card-body">
                    {/* Media thumbnail */}
                    {c.image ? (
                      <div className="camp-card-image-wrap">
                        <img src={c.image} alt={c.title} className="camp-card-img" />
                      </div>
                    ) : (
                      <div className="camp-card-image-placeholder">
                        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                      </div>
                    )}

                    {/* Content details */}
                    <div className="camp-card-main">
                      <div className="camp-card-header">
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "4px" }}>
                            <h3 className="camp-card-title">{c.title}</h3>
                            {isPending && (
                              <span className="user-badge-status pending">Under Review</span>
                            )}
                            {isApproved && !goalReached && (
                              <span className="user-badge-status active">Live & Active</span>
                            )}
                            {isRejected && (
                              <span className="user-badge-status rejected">Needs Revision</span>
                            )}
                          </div>
                          <p className="camp-card-creator">
                            Creator: <strong>{c.creator || user?.name}</strong>
                            {c.createdAt && (
                              <span className="camp-date-chip">
                                · Created on {new Date(c.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <p className="camp-card-desc">{c.description}</p>

                      {/* Approval Status Explanatory Box for Pending Campaigns */}
                      {isPending && (
                        <div className="user-camp-approval-notice">
                          <div className="notice-icon">⏳</div>
                          <div className="notice-content">
                            <strong>Pending Administrator Approval</strong>
                            <p>
                              This campaign has been submitted and is currently being reviewed by our administrative team. Once approved, it will automatically appear in active projects on the home page and start accepting donations.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Rejection Notice Box */}
                      {isRejected && (
                        <div className="user-camp-rejection-notice">
                          <div className="notice-icon">⚠️</div>
                          <div className="notice-content">
                            <strong>Feedback from Administrator:</strong>
                            <p>{c.rejectedReason || "This campaign did not meet the required platform guidelines."}</p>
                          </div>
                        </div>
                      )}

                      {/* Collection Progress & Amounts */}
                      <div className="camp-collection-box">
                        <div className="camp-amount-row">
                          <div className="camp-amount-block">
                            <span className="camp-amount-tag">Amount Collected</span>
                            <span className="camp-amount-value collected">{fmt(raised)}</span>
                          </div>
                          <div className="camp-pct-pill">{pct}% Funded</div>
                          <div className="camp-amount-block right">
                            <span className="camp-amount-tag">Target Goal</span>
                            <span className="camp-amount-value goal">{fmt(goal)}</span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="camp-bar-track">
                          <div
                            className={`camp-bar-fill ${goalReached ? "reached" : ""}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="camp-collection-sub">
                          <span>
                            {goalReached
                              ? "🎯 Target accomplished!"
                              : `₹${remaining.toLocaleString("en-IN")} needed to achieve target goal`}
                          </span>
                        </div>
                      </div>

                      {/* Card Action Controls: Edit & Delete */}
                      <div className="camp-actions-toolbar">
                        <button
                          type="button"
                          className="camp-tool-btn edit"
                          onClick={() => handleOpenEditModal(c)}
                          title="Edit campaign details"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                          <span>Edit Campaign</span>
                        </button>

                        <button
                          type="button"
                          className="camp-tool-btn delete"
                          onClick={() => setCampaignToDelete(c)}
                          title="Delete this campaign"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            <line x1="10" y1="11" x2="10" y2="17" />
                            <line x1="14" y1="11" x2="14" y2="17" />
                          </svg>
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : campaigns.length > 0 ? (
          <div className="user-empty-state">
            <div className="empty-icon-wrap">
              <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <h3>No Campaigns In This Category</h3>
            <p>You have no campaigns under the "{campaignFilter}" filter.</p>
            <button
              type="button"
              className="create-campaign-btn-primary"
              onClick={() => setCampaignFilter("all")}
            >
              <span>View All Campaigns</span>
            </button>
          </div>
        ) : (
          <div className="user-empty-state">
            <div className="empty-icon-wrap">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
              </svg>
            </div>
            <h3>No Campaigns Created Yet</h3>
            <p>You haven't launched any campaigns yet. Start fundraising today and make an impact!</p>
            <button
              type="button"
              className="create-campaign-btn-primary"
              onClick={() => navigate("/create-programme")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Create Your First Campaign</span>
            </button>
          </div>
        )}
      </div>

      {/* --- EDIT CAMPAIGN MODAL --- */}
      {campaignToEdit && (
        <div
          className="user-modal-overlay"
          onClick={() => {
            if (!isSubmitting) setCampaignToEdit(null);
          }}
        >
          <div className="user-modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-dialog-header">
              <div>
                <h3>Edit Campaign</h3>
                <p>Modify the details of "{campaignToEdit.title}"</p>
              </div>
              <button
                type="button"
                className="modal-close-icon"
                onClick={() => setCampaignToEdit(null)}
                disabled={isSubmitting}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="modal-form">
              <div className="modal-current-status-banner">
                <span>Amount Collected So Far: <strong>{fmt(campaignToEdit.raised)}</strong></span>
              </div>

              <div className="modal-form-group">
                <label>Campaign Title *</label>
                <input
                  type="text"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  required
                />
              </div>

              <div className="modal-form-group">
                <label>Campaign Description *</label>
                <textarea
                  rows="4"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  required
                />
              </div>

              <div className="modal-form-group">
                <label>Target Funding Goal (₹) *</label>
                <input
                  type="number"
                  min={Number(campaignToEdit.raised || 1)}
                  value={editForm.goal}
                  onChange={(e) => setEditForm({ ...editForm, goal: e.target.value })}
                  required
                />
                <span className="field-hint">
                  Must be at least the amount collected so far ({fmt(campaignToEdit.raised)})
                </span>
              </div>

              <div className="modal-form-group">
                <label>Image URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={editForm.image}
                  onChange={(e) => setEditForm({ ...editForm, image: e.target.value })}
                />
              </div>

              <div className="modal-form-actions">
                <button
                  type="button"
                  className="modal-btn-cancel"
                  onClick={() => setCampaignToEdit(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="modal-btn-submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <span className="modal-spinner" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- DELETE CONFIRMATION MODAL --- */}
      {campaignToDelete && (
        <div
          className="user-modal-overlay"
          onClick={() => {
            if (!isSubmitting) setCampaignToDelete(null);
          }}
        >
          <div className="user-modal-dialog delete-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </div>

            <h3 className="delete-modal-title">Delete Campaign?</h3>
            <p className="delete-modal-msg">
              Are you sure you want to permanently delete this campaign? All donation progress will be removed and this action cannot be undone.
            </p>

            <div className="delete-camp-summary">
              <div className="delete-camp-name">{campaignToDelete.title}</div>
              <div className="delete-camp-stats">
                <span>Goal: <strong>{fmt(campaignToDelete.goal)}</strong></span>
                <span>Amount Collected: <strong>{fmt(campaignToDelete.raised)}</strong></span>
              </div>
            </div>

            <div className="modal-form-actions">
              <button
                type="button"
                className="modal-btn-cancel"
                onClick={() => setCampaignToDelete(null)}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="modal-btn-delete-confirm"
                onClick={handleDeleteConfirm}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <span className="modal-spinner" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Yes, Delete Campaign</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;