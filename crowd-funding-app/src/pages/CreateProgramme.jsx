import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import { getAuthUser, setAuthUser } from "../utils/auth.js";
import "./CreateProgramme.css";

const CreateProgramme = () => {
  const navigate = useNavigate();
  const authUser = getAuthUser();

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    mailid: authUser?.mailid || "",
    passcode: "",
    goal: "",
    creator: authUser?.name || "",
    image: "",
  });

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleResetForAnother = () => {
    setMessage("");
    setError("");
    setFormData((prev) => ({
      title: "",
      description: "",
      mailid: prev.mailid || authUser?.mailid || "",
      passcode: "",
      goal: "",
      creator: prev.creator || authUser?.name || "",
      image: "",
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/campaignRegistration`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to create campaign");
      }

      if (data.login) {
        setAuthUser(data.login);
      }

      setMessage(
        data.message ||
          "Campaign submitted successfully! Your campaign is now pending admin approval and will go live once reviewed."
      );
      setFormData((prev) => ({
        title: "",
        description: "",
        mailid: prev.mailid || authUser?.mailid || "",
        passcode: "",
        goal: "",
        creator: prev.creator || authUser?.name || "",
        image: "",
      }));
    } catch (err) {
      console.error("Campaign creation error occurred");
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="create-campaign-page">
      <div className="create-campaign-card">
        <h1>Create a Campaign</h1>
        <p className="subtitle">Start your crowdfunding campaign</p>

        {authUser && (
          <div
            style={{
              padding: "12px 16px",
              background: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              borderRadius: "10px",
              marginBottom: "20px",
              fontSize: "0.9rem",
              color: "#10b981",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <span>Logged in as <strong>{authUser.name || authUser.mailid}</strong></span>
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              style={{
                background: "transparent",
                border: "1px solid #10b981",
                color: "#10b981",
                padding: "4px 10px",
                borderRadius: "6px",
                cursor: "pointer",
                fontSize: "0.82rem",
                fontWeight: "600",
              }}
            >
              My Dashboard
            </button>
          </div>
        )}

        {message && (
          <div
            className="success-message"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              alignItems: "center",
              padding: "18px",
              background: "rgba(245, 158, 11, 0.12)",
              border: "1px solid rgba(245, 158, 11, 0.4)",
              borderRadius: "12px",
              color: "inherit",
              marginBottom: "20px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: "700", color: "#f59e0b", fontSize: "1.05rem" }}>
              <span style={{ fontSize: "1.3rem" }}>⏳</span>
              <span>Pending Admin Approval</span>
            </div>
            <p style={{ textAlign: "center", margin: 0, fontSize: "0.92rem", lineHeight: "1.5", color: "#d1d5db" }}>
              {message}
            </p>
            <div style={{ fontSize: "0.82rem", opacity: 0.85, textAlign: "center", color: "#9ca3af" }}>
              ℹ️ To ensure community safety, campaigns are not directly added to the active list. Our administrators review submissions before publication.
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "4px" }}>
              <button
                type="button"
                onClick={() => navigate("/dashboard")}
                style={{
                  padding: "8px 18px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#10b981",
                  color: "#ffffff",
                  fontWeight: "700",
                  cursor: "pointer",
                  fontSize: "0.88rem",
                }}
              >
                Track in My Dashboard →
              </button>
              <button
                type="button"
                onClick={handleResetForAnother}
                style={{
                  padding: "8px 18px",
                  borderRadius: "8px",
                  border: "1px solid rgba(255,255,255,0.2)",
                  background: "transparent",
                  color: "inherit",
                  fontWeight: "600",
                  cursor: "pointer",
                  fontSize: "0.88rem",
                }}
              >
                + Create Another Campaign
              </button>
            </div>
          </div>
        )}
        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Campaign Title</label>
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder="Enter campaign title"
              required
            />
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              placeholder="Describe your campaign"
              rows="6"
              required
            />
          </div>

          <div className="form-group">
            <label>Enter Email</label>
            <input
              type="email"
              name="mailid"
              value={formData.mailid}
              onChange={handleChange}
              placeholder="example@xyz.com"
              required
            />
            <small style={{ display: "block", marginTop: "4px", fontSize: "0.8rem", color: "#8f9aa8" }}>
              One user can create multiple campaigns with the same email ID.
            </small>
          </div>

          {!authUser && (
            <div className="form-group">
              <label>Login Passcode</label>
              <input
                type="password"
                name="passcode"
                value={formData.passcode}
                onChange={handleChange}
                placeholder="Passcode for your account"
              />
              <small style={{ display: "block", marginTop: "4px", fontSize: "0.8rem", color: "#8f9aa8" }}>
                If you already created campaigns with this email, this new campaign will link to your existing account.
              </small>
            </div>
          )}

          <div className="form-group">
            <label>Funding Goal</label>
            <input
              type="number"
              name="goal"
              value={formData.goal}
              onChange={handleChange}
              placeholder="Enter amount"
              min="1"
              required
            />
          </div>

          <div className="form-group">
            <label>Creator Name</label>
            <input
              type="text"
              name="creator"
              value={formData.creator}
              onChange={handleChange}
              placeholder="Enter your name"
              required
            />
          </div>

          <div className="form-group">
            <label>Image URL</label>
            <input
              type="text"
              name="image"
              value={formData.image}
              onChange={handleChange}
              placeholder="Enter image URL"
            />
          </div>

          <button type="submit" className="create-button" disabled={loading}>
            {loading ? "Creating..." : "Create Programme"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default CreateProgramme;