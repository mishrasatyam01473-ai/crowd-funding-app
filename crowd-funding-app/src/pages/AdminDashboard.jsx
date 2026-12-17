import React, { useEffect, useState, useCallback } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import { getAdminUser, clearAdminUser } from "../utils/auth.js";
import "./AdminDashboard.css";

const AdminDashboard = () => {
  const navigate = useNavigate();
  const [admin] = useState(() => getAdminUser());

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [searchDonation, setSearchDonation] = useState("");
  const [searchCampaign, setSearchCampaign] = useState("");
  const [searchPending, setSearchPending] = useState("");
  const [campaignStatusFilter, setCampaignStatusFilter] = useState("all");
  const [campaignToDelete, setCampaignToDelete] = useState(null);
  const [campaignToReject, setCampaignToReject] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [notification, setNotification] = useState(null);

  const fetchAdminData = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/data`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || "Failed to fetch admin data");
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const loadAdminData = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/admin/data`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.message || "Failed to fetch admin data");
        if (!ignore) setData(json);
      } catch (err) {
        if (!ignore) setError(err.message);
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    loadAdminData();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => {
      setNotification(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [notification]);

  const handleLogout = () => {
    clearAdminUser();
    navigate("/admin-login");
  };

  // --- Approve Campaign Handler ---
  const handleApproveCampaign = async (campaign) => {
    setApprovingId(campaign._id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/campaigns/${campaign._id}/approve`, {
        method: "PUT",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || "Failed to approve campaign");

      setData((prev) => {
        if (!prev) return prev;
        const updatedCampaigns = (prev.campaigns || []).map((c) =>
          c._id === campaign._id
            ? { ...c, status: "approved", approvalDate: new Date(), rejectedReason: "" }
            : c
        );
        const pendingCount = updatedCampaigns.filter((c) => (c.status || "pending") === "pending").length;
        const activeCount = updatedCampaigns.filter(
          (c) => (c.status === "approved" || !c.status) && Number(c.raised || 0) < Number(c.goal || 0)
        ).length;

        return {
          ...prev,
          campaigns: updatedCampaigns,
          stats: {
            ...prev.stats,
            pendingCampaigns: pendingCount,
            activeCampaigns: activeCount,
          },
        };
      });

      setNotification({
        type: "success",
        message: `Campaign "${campaign.title}" has been approved! It is now active on the public site.`,
      });
    } catch (err) {
      setNotification({
        type: "error",
        message: err.message || "Failed to approve campaign.",
      });
    } finally {
      setApprovingId(null);
    }
  };

  // --- Reject Campaign Handler ---
  const handleOpenRejectModal = (campaign) => {
    setCampaignToReject(campaign);
    setRejectReason("");
  };

  const handleConfirmReject = async (e) => {
    if (e) e.preventDefault();
    if (!campaignToReject) return;
    setIsRejecting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/campaigns/${campaignToReject._id}/reject`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: rejectReason.trim() || "Campaign does not meet platform requirements.",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || "Failed to reject campaign");

      setData((prev) => {
        if (!prev) return prev;
        const updatedCampaigns = (prev.campaigns || []).map((c) =>
          c._id === campaignToReject._id
            ? {
                ...c,
                status: "rejected",
                rejectedReason: rejectReason.trim() || "Campaign does not meet platform requirements.",
              }
            : c
        );
        const pendingCount = updatedCampaigns.filter((c) => (c.status || "pending") === "pending").length;
        const rejectedCount = updatedCampaigns.filter((c) => c.status === "rejected").length;
        const activeCount = updatedCampaigns.filter(
          (c) => (c.status === "approved" || !c.status) && Number(c.raised || 0) < Number(c.goal || 0)
        ).length;

        return {
          ...prev,
          campaigns: updatedCampaigns,
          stats: {
            ...prev.stats,
            pendingCampaigns: pendingCount,
            rejectedCampaigns: rejectedCount,
            activeCampaigns: activeCount,
          },
        };
      });

      setNotification({
        type: "success",
        message: `Campaign "${campaignToReject.title}" has been rejected.`,
      });
      setCampaignToReject(null);
      setRejectReason("");
    } catch (err) {
      setNotification({
        type: "error",
        message: err.message || "Failed to reject campaign.",
      });
    } finally {
      setIsRejecting(false);
    }
  };

  // --- Delete Campaign Handler ---
  const handleDeleteCampaign = async () => {
    if (!campaignToDelete) return;
    const targetId = campaignToDelete._id;
    const targetTitle = campaignToDelete.title;
    setIsDeleting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/campaigns/${targetId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to delete campaign");
      }

      // Update state locally
      setData((prev) => {
        if (!prev) return prev;
        const targetCamp = prev.campaigns?.find((c) => c._id === targetId);
        const updatedCampaigns = (prev.campaigns || []).filter((c) => c._id !== targetId);

        const goalDiff = Number(targetCamp?.goal || 0);
        const wasPending = (targetCamp?.status || "pending") === "pending";
        const wasRejected = targetCamp?.status === "rejected";
        const wasApproved = targetCamp?.status === "approved" || !targetCamp?.status;
        const wasCompleted = wasApproved && Boolean(targetCamp?.goalReached);

        return {
          ...prev,
          campaigns: updatedCampaigns,
          stats: {
            ...prev.stats,
            totalCampaigns: Math.max(0, (prev.stats?.totalCampaigns || 0) - 1),
            pendingCampaigns: wasPending
              ? Math.max(0, (prev.stats?.pendingCampaigns || 0) - 1)
              : (prev.stats?.pendingCampaigns || 0),
            rejectedCampaigns: wasRejected
              ? Math.max(0, (prev.stats?.rejectedCampaigns || 0) - 1)
              : (prev.stats?.rejectedCampaigns || 0),
            activeCampaigns: wasApproved && !wasCompleted
              ? Math.max(0, (prev.stats?.activeCampaigns || 0) - 1)
              : (prev.stats?.activeCampaigns || 0),
            completedCampaigns: wasCompleted
              ? Math.max(0, (prev.stats?.completedCampaigns || 0) - 1)
              : (prev.stats?.completedCampaigns || 0),
            totalGoal: Math.max(0, (prev.stats?.totalGoal || 0) - goalDiff),
          },
        };
      });

      setNotification({
        type: "success",
        message: `Campaign "${targetTitle}" has been permanently deleted.`,
      });
      setCampaignToDelete(null);
    } catch (err) {
      setNotification({
        type: "error",
        message: err.message || "Failed to delete campaign. Please try again.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (!admin) return <Navigate to="/admin-login" replace />;

  if (loading) {
    return (
      <div className="admin-loading">
        <div className="admin-spinner" />
        <p>Loading admin data...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="admin-error">
        <h2>Error</h2>
        <p>{error}</p>
        <button onClick={fetchAdminData}>Retry</button>
      </div>
    );
  }

  const { campaigns = [], donations = [], stats = {} } = data || {};

  const filteredDonations = donations.filter((d) => {
    const q = searchDonation.toLowerCase();
    return (
      !q ||
      d.donorName?.toLowerCase().includes(q) ||
      d.donorEmail?.toLowerCase().includes(q) ||
      d.campaignName?.toLowerCase().includes(q) ||
      d.donationId?.toLowerCase().includes(q)
    );
  });

  const pendingCampaigns = campaigns.filter((c) => (c.status || "pending") === "pending");

  const filteredPending = pendingCampaigns.filter((c) => {
    const q = searchPending.toLowerCase();
    return (
      !q ||
      c.title?.toLowerCase().includes(q) ||
      c.creator?.toLowerCase().includes(q) ||
      c.mailid?.toLowerCase().includes(q) ||
      c.description?.toLowerCase().includes(q)
    );
  });

  const filteredCampaigns = campaigns.filter((c) => {
    const q = searchCampaign.toLowerCase();
    const matchesQuery =
      !q ||
      c.title?.toLowerCase().includes(q) ||
      c.creator?.toLowerCase().includes(q) ||
      c.mailid?.toLowerCase().includes(q);

    if (!matchesQuery) return false;

    if (campaignStatusFilter === "pending") return (c.status || "pending") === "pending";
    if (campaignStatusFilter === "approved") return (c.status === "approved" || !c.status) && !c.goalReached;
    if (campaignStatusFilter === "completed") return (c.status === "approved" || !c.status) && Boolean(c.goalReached);
    if (campaignStatusFilter === "rejected") return c.status === "rejected";
    return true;
  });

  const fmt = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

  return (
    <div className="admin-page">
      {/* Notification Toast */}
      {notification && (
        <div className={`admin-notification-toast ${notification.type}`}>
          <div className="admin-notif-body">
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
            className="admin-notif-close"
            onClick={() => setNotification(null)}
            aria-label="Dismiss notification"
          >
            &times;
          </button>
        </div>
      )}

      {/* Header */}
      <header className="admin-header">
        <div className="admin-header-left">
          <div className="admin-header-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
          </div>
          <div>
            <h1 className="admin-title">Admin Dashboard</h1>
            <p className="admin-subtitle">Welcome, {admin.username || admin.email}</p>
          </div>
        </div>
        <button className="admin-logout-btn" onClick={handleLogout}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          Logout
        </button>
      </header>

      {/* Tabs */}
      <nav className="admin-tabs">
        {[
          { id: "overview", label: "Overview" },
          {
            id: "pending",
            label: `Pending Approvals (${pendingCampaigns.length})`,
            hasBadge: pendingCampaigns.length > 0,
          },
          { id: "campaigns", label: `All Campaigns (${campaigns.length})` },
          { id: "donations", label: `Donations (${donations.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            className={`admin-tab-btn ${activeTab === tab.id ? "active" : ""} ${tab.hasBadge ? "tab-alert" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.hasBadge && <span className="tab-pending-dot" />}
          </button>
        ))}
        <button
          className="admin-refresh-btn"
          onClick={() => { setLoading(true); fetchAdminData(); }}
          title="Refresh data"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="23 4 23 10 17 10" />
            <polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          Refresh
        </button>
      </nav>

      <main className="admin-main">
        {/* ── OVERVIEW TAB ── */}
        {activeTab === "overview" && (
          <>
            <div className="admin-stats-grid">
              <div className="admin-stat-card blue">
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
                  </svg>
                </div>
                <div className="admin-stat-num">{stats.totalCampaigns}</div>
                <div className="admin-stat-label">Total Campaigns</div>
              </div>

              {/* Pending Approvals Card with Quick Action */}
              <div
                className={`admin-stat-card amber-alert ${pendingCampaigns.length > 0 ? "needs-attention" : ""}`}
                onClick={() => setActiveTab("pending")}
                style={{ cursor: "pointer" }}
                title="Click to review pending campaigns"
              >
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <div className="admin-stat-num highlight-amber">{pendingCampaigns.length}</div>
                <div className="admin-stat-label">Pending Approval</div>
                {pendingCampaigns.length > 0 && (
                  <span className="admin-quick-review-pill">Review Now →</span>
                )}
              </div>

              <div className="admin-stat-card green">
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                </div>
                <div className="admin-stat-num">{stats.activeCampaigns}</div>
                <div className="admin-stat-label">Active Campaigns</div>
              </div>

              <div className="admin-stat-card gold">
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </div>
                <div className="admin-stat-num">{stats.completedCampaigns}</div>
                <div className="admin-stat-label">Goals Reached</div>
              </div>

              <div className="admin-stat-card purple">
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                  </svg>
                </div>
                <div className="admin-stat-num">{stats.totalDonations}</div>
                <div className="admin-stat-label">Total Donations</div>
              </div>

              <div className="admin-stat-card emerald wide">
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                  </svg>
                </div>
                <div className="admin-stat-num">{fmt(stats.totalRaised)}</div>
                <div className="admin-stat-label">Total Amount Raised</div>
              </div>

              <div className="admin-stat-card indigo wide">
                <div className="admin-stat-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <div className="admin-stat-num">{fmt(stats.totalGoal)}</div>
                <div className="admin-stat-label">Total Goal Amount</div>
              </div>
            </div>

            {/* Pending Approvals Notice Banner on Overview */}
            {pendingCampaigns.length > 0 && (
              <div className="admin-pending-alert-banner">
                <div className="alert-banner-left">
                  <span className="alert-pulse-icon">⏳</span>
                  <div>
                    <strong>{pendingCampaigns.length} Campaign{pendingCampaigns.length > 1 ? "s" : ""} Awaiting Approval</strong>
                    <p>New user campaigns have been submitted and require administrator review before going live.</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-banner-review-btn"
                  onClick={() => setActiveTab("pending")}
                >
                  Review Pending Campaigns →
                </button>
              </div>
            )}

            {/* Mini campaign list on overview */}
            <div className="admin-section-title">Recent Campaigns</div>
            <div className="admin-overview-campaigns">
              {campaigns.slice(0, 6).map((c) => {
                const pct = Math.min(100, Math.round((Number(c.raised || 0) / Math.max(Number(c.goal || 1), 1)) * 100));
                const isPending = (c.status || "pending") === "pending";
                const isRejected = c.status === "rejected";

                return (
                  <div key={c._id} className={`admin-overview-row ${isPending ? "row-pending" : ""}`}>
                    <div className="admin-ov-info">
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span className="admin-ov-title">{c.title}</span>
                        {isPending && <span className="admin-ov-chip-pending">⏳ Pending</span>}
                        {isRejected && <span className="admin-ov-chip-rejected">❌ Rejected</span>}
                      </div>
                      <span className="admin-ov-creator">by {c.creator} ({c.mailid})</span>
                    </div>
                    <div className="admin-ov-bar-wrap">
                      <div className="admin-ov-bar-bg">
                        <div className={`admin-ov-bar-fill ${c.goalReached ? "reached" : ""}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="admin-ov-pct">{pct}%</span>
                    </div>
                    <div className="admin-ov-amounts">
                      <span className="admin-ov-raised">{fmt(c.raised)}</span>
                      <span className="admin-ov-sep">/</span>
                      <span className="admin-ov-goal">{fmt(c.goal)}</span>
                    </div>
                    {c.goalReached && <span className="admin-ov-badge">✓ Done</span>}

                    {/* Actions on overview */}
                    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                      {isPending && (
                        <button
                          type="button"
                          className="admin-ov-approve-btn"
                          title="Approve this campaign"
                          onClick={() => handleApproveCampaign(c)}
                          disabled={approvingId === c._id}
                        >
                          ✓
                        </button>
                      )}
                      <button
                        type="button"
                        className="admin-ov-delete-btn"
                        title={`Delete "${c.title}"`}
                        onClick={() => setCampaignToDelete(c)}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          <line x1="10" y1="11" x2="10" y2="17" />
                          <line x1="14" y1="11" x2="14" y2="17" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── PENDING APPROVALS TAB ── */}
        {activeTab === "pending" && (
          <div className="admin-pending-tab-content">
            <div className="admin-tab-header-box">
              <div>
                <h2>Pending Approvals ({pendingCampaigns.length})</h2>
                <p>
                  Review submitted user campaigns. Approved campaigns will be added immediately to the active list on the platform.
                </p>
              </div>
            </div>

            <div className="admin-search-bar">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Search pending campaigns by title, creator, email..."
                value={searchPending}
                onChange={(e) => setSearchPending(e.target.value)}
              />
            </div>

            {filteredPending.length === 0 ? (
              <div className="admin-empty-pending-state">
                <div className="admin-empty-pending-icon">✨</div>
                <h3>All Caught Up!</h3>
                <p>
                  {searchPending
                    ? "No pending campaigns matched your search filter."
                    : "There are currently no campaigns waiting for administrator review."}
                </p>
                <button
                  type="button"
                  className="admin-tab-btn active"
                  style={{ marginTop: "12px" }}
                  onClick={() => setActiveTab("campaigns")}
                >
                  View All Active Campaigns →
                </button>
              </div>
            ) : (
              <div className="admin-pending-cards-grid">
                {filteredPending.map((c) => (
                  <div key={c._id} className="admin-pending-card">
                    <div className="pending-card-top-bar">
                      <span className="pending-badge-pulsing">
                        <span className="pulse-dot-amber" />
                        Awaiting Review
                      </span>
                      <span className="pending-submission-date">
                        Submitted: {c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Recently"}
                      </span>
                    </div>

                    <div className="pending-card-body">
                      {c.image && (
                        <div className="pending-card-image-wrap">
                          <img src={c.image} alt={c.title} className="pending-card-img" />
                        </div>
                      )}

                      <div className="pending-card-details">
                        <h3 className="pending-card-title">{c.title}</h3>

                        <div className="pending-meta-row">
                          <div className="pending-meta-item">
                            <span className="meta-label">Creator:</span>
                            <strong className="meta-val">{c.creator}</strong>
                          </div>
                          <div className="pending-meta-item">
                            <span className="meta-label">Email:</span>
                            <strong className="meta-val">{c.mailid}</strong>
                          </div>
                          <div className="pending-meta-item">
                            <span className="meta-label">Funding Goal:</span>
                            <strong className="meta-val highlight-goal">{fmt(c.goal)}</strong>
                          </div>
                        </div>

                        <div className="pending-desc-box">
                          <span className="pending-desc-label">Campaign Description:</span>
                          <p className="pending-desc-text">{c.description}</p>
                        </div>
                      </div>
                    </div>

                    <div className="pending-card-actions">
                      <div className="pending-actions-left">
                        <button
                          type="button"
                          className="btn-approve-primary"
                          onClick={() => handleApproveCampaign(c)}
                          disabled={approvingId === c._id}
                        >
                          {approvingId === c._id ? (
                            <>
                              <span className="admin-inline-spinner" />
                              <span>Approving...</span>
                            </>
                          ) : (
                            <>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                              <span>Approve & Add to Active</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          className="btn-reject-secondary"
                          onClick={() => handleOpenRejectModal(c)}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                          <span>Reject</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        className="admin-camp-delete-btn"
                        title="Delete this campaign"
                        onClick={() => setCampaignToDelete(c)}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── ALL CAMPAIGNS TAB ── */}
        {activeTab === "campaigns" && (
          <>
            <div className="admin-search-bar">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Search campaigns by title, creator, email..."
                value={searchCampaign}
                onChange={(e) => setSearchCampaign(e.target.value)}
              />
            </div>

            {/* Campaign Status Filter Pills */}
            <div className="admin-filter-pills-bar">
              <button
                type="button"
                className={`admin-filter-pill ${campaignStatusFilter === "all" ? "active" : ""}`}
                onClick={() => setCampaignStatusFilter("all")}
              >
                All ({campaigns.length})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${campaignStatusFilter === "pending" ? "active" : ""}`}
                onClick={() => setCampaignStatusFilter("pending")}
              >
                ⏳ Pending ({pendingCampaigns.length})
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${campaignStatusFilter === "approved" ? "active" : ""}`}
                onClick={() => setCampaignStatusFilter("approved")}
              >
                🟢 Active
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${campaignStatusFilter === "completed" ? "active" : ""}`}
                onClick={() => setCampaignStatusFilter("completed")}
              >
                🎉 Goal Reached
              </button>
              <button
                type="button"
                className={`admin-filter-pill ${campaignStatusFilter === "rejected" ? "active" : ""}`}
                onClick={() => setCampaignStatusFilter("rejected")}
              >
                ❌ Rejected
              </button>
            </div>

            <div className="admin-campaign-cards">
              {filteredCampaigns.length === 0 ? (
                <div className="admin-empty">No campaigns found matching your filter.</div>
              ) : filteredCampaigns.map((c) => {
                const raised = Number(c.raised || 0);
                const goal = Number(c.goal || 1);
                const pct = Math.min(100, Math.round((raised / goal) * 100));
                const isPending = (c.status || "pending") === "pending";
                const isRejected = c.status === "rejected";
                const isApproved = c.status === "approved" || !c.status;

                return (
                  <div
                    key={c._id}
                    className={`admin-campaign-card ${c.goalReached ? "completed" : ""} ${isPending ? "is-pending-admin-card" : ""}`}
                  >
                    {/* Status badge in card corner */}
                    {isPending && (
                      <div className="admin-card-status-badge pending">
                        <span className="pulse-dot-amber" />
                        <span>⏳ Pending Approval</span>
                      </div>
                    )}
                    {isApproved && c.goalReached && (
                      <div className="admin-card-status-badge completed">
                        <span>🎉 Goal Reached</span>
                      </div>
                    )}
                    {isApproved && !c.goalReached && (
                      <div className="admin-card-status-badge active">
                        <span>🟢 Active on Platform</span>
                      </div>
                    )}
                    {isRejected && (
                      <div className="admin-card-status-badge rejected">
                        <span>❌ Rejected</span>
                      </div>
                    )}

                    <div className="admin-camp-top">
                      {c.image && <img src={c.image} alt={c.title} className="admin-camp-img" />}
                      <div className="admin-camp-info">
                        <h3 className="admin-camp-title">{c.title}</h3>
                        <p className="admin-camp-desc">{c.description}</p>
                        <p className="admin-camp-meta">
                          <span>by <strong>{c.creator}</strong></span>
                          <span className="admin-camp-dot">·</span>
                          <span>{c.mailid}</span>
                        </p>
                        {isRejected && c.rejectedReason && (
                          <div className="admin-camp-rejected-note">
                            <strong>Reason:</strong> {c.rejectedReason}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Progress */}
                    <div className="admin-camp-progress">
                      <div className="admin-camp-bar-bg">
                        <div
                          className={`admin-camp-bar-fill ${c.goalReached ? "reached" : ""}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="admin-camp-amounts">
                        <div className="admin-camp-amount-item">
                          <span className="admin-camp-amount-label">Raised</span>
                          <span className="admin-camp-amount-val raised">{fmt(raised)}</span>
                        </div>
                        <div className="admin-camp-pct-badge">{pct}%</div>
                        <div className="admin-camp-amount-item right">
                          <span className="admin-camp-amount-label">Goal</span>
                          <span className="admin-camp-amount-val goal">{fmt(goal)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="admin-camp-footer">
                      <span className="admin-camp-date">
                        Created: {c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                      </span>

                      <div className="admin-camp-card-actions-row">
                        {isPending && (
                          <>
                            <button
                              type="button"
                              className="admin-btn-quick-approve"
                              onClick={() => handleApproveCampaign(c)}
                              disabled={approvingId === c._id}
                              title="Approve campaign"
                            >
                              ✓ Approve
                            </button>
                            <button
                              type="button"
                              className="admin-btn-quick-reject"
                              onClick={() => handleOpenRejectModal(c)}
                              title="Reject campaign"
                            >
                              ✕ Reject
                            </button>
                          </>
                        )}
                        {isRejected && (
                          <button
                            type="button"
                            className="admin-btn-quick-approve"
                            onClick={() => handleApproveCampaign(c)}
                            disabled={approvingId === c._id}
                            title="Re-approve campaign"
                          >
                            ✓ Re-Approve
                          </button>
                        )}

                        <button
                          type="button"
                          className="admin-camp-delete-btn"
                          title="Delete this campaign"
                          onClick={() => setCampaignToDelete(c)}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* ── DONATIONS TAB ── */}
        {activeTab === "donations" && (
          <>
            <div className="admin-search-bar">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="Search by donor, email, campaign, donation ID..."
                value={searchDonation}
                onChange={(e) => setSearchDonation(e.target.value)}
              />
            </div>

            <div className="admin-total-bar">
              <span>Showing <strong>{filteredDonations.length}</strong> donations</span>
              <span className="admin-total-amount">
                Total: <strong>{fmt(filteredDonations.reduce((s, d) => s + Number(d.amount || 0), 0))}</strong>
              </span>
            </div>

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Donation ID</th>
                    <th>Campaign</th>
                    <th>Donor</th>
                    <th>Email</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDonations.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="admin-empty-row">No donations found.</td>
                    </tr>
                  ) : filteredDonations.map((d, i) => (
                    <tr key={d.donationId}>
                      <td className="admin-td-num">{i + 1}</td>
                      <td className="admin-td-id">{d.donationId}</td>
                      <td className="admin-td-camp">{d.campaignName || "—"}</td>
                      <td>{d.donorName}</td>
                      <td className="admin-td-email">{d.donorEmail || "—"}</td>
                      <td className="admin-td-amount">{fmt(d.amount)}</td>
                      <td className="admin-td-method">{d.paymentMethod}</td>
                      <td>
                        <span className={`admin-status-pill ${d.paymentStatus === "SUCCESS" ? "success" : "pending"}`}>
                          {d.paymentStatus}
                        </span>
                      </td>
                      <td className="admin-td-date">{d.donationDate || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {/* Reject Campaign Modal */}
      {campaignToReject && (
        <div
          className="admin-modal-backdrop"
          onClick={() => {
            if (!isRejecting) setCampaignToReject(null);
          }}
        >
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-icon-wrap" style={{ background: "rgba(239, 68, 68, 0.15)", color: "#ef4444" }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
            </div>
            <h3 className="admin-modal-title">Reject Campaign</h3>
            <p className="admin-modal-subtitle">
              Provide a reason for rejecting this campaign. The creator will be able to review this in their dashboard.
            </p>

            <form onSubmit={handleConfirmReject} style={{ width: "100%" }}>
              <div className="admin-modal-camp-box">
                <div className="admin-modal-camp-title">{campaignToReject.title}</div>
                <div className="admin-modal-camp-details">
                  <span>Creator: <strong>{campaignToReject.creator || campaignToReject.mailid || "Unknown"}</strong></span>
                  <span>Goal: <strong>{fmt(campaignToReject.goal)}</strong></span>
                </div>
              </div>

              <div style={{ margin: "16px 0", textAlign: "left" }}>
                <label style={{ display: "block", marginBottom: "6px", fontSize: "0.85rem", fontWeight: "600", color: "#cbd5e1" }}>
                  Rejection Reason *
                </label>
                <textarea
                  rows="3"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g., Campaign description lacks verifiable details or violates community funding guidelines."
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    color: "inherit",
                    fontSize: "0.88rem",
                    fontFamily: "inherit",
                    resize: "vertical",
                    boxSizing: "border-box",
                  }}
                  required
                />
              </div>

              <div className="admin-modal-actions">
                <button
                  type="button"
                  className="admin-modal-cancel-btn"
                  onClick={() => setCampaignToReject(null)}
                  disabled={isRejecting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-modal-confirm-delete-btn"
                  style={{ background: "#ef4444" }}
                  disabled={isRejecting}
                >
                  {isRejecting ? (
                    <>
                      <span className="admin-inline-spinner" />
                      <span>Rejecting...</span>
                    </>
                  ) : (
                    <>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                      <span>Confirm Rejection</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {campaignToDelete && (
        <div
          className="admin-modal-backdrop"
          onClick={() => {
            if (!isDeleting) setCampaignToDelete(null);
          }}
        >
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-icon-wrap">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h3 className="admin-modal-title">Delete Campaign?</h3>
            <p className="admin-modal-subtitle">
              Are you sure you want to delete this campaign? This action is permanent and cannot be undone.
            </p>

            <div className="admin-modal-camp-box">
              <div className="admin-modal-camp-title">{campaignToDelete.title}</div>
              <div className="admin-modal-camp-details">
                <span>Creator: <strong>{campaignToDelete.creator || campaignToDelete.mailid || "Unknown"}</strong></span>
                <span>Goal: <strong>{fmt(campaignToDelete.goal)}</strong></span>
                <span>Raised: <strong>{fmt(campaignToDelete.raised)}</strong></span>
              </div>
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-modal-cancel-btn"
                onClick={() => setCampaignToDelete(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-modal-confirm-delete-btn"
                onClick={handleDeleteCampaign}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <>
                    <span className="admin-inline-spinner" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                    <span>Yes, Delete Campaign</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
