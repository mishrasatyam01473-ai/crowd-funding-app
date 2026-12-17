const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const fs = require("fs");
const crypto = require("crypto");
const XLSX = require("xlsx");
const Razorpay = require("razorpay");

const app = express();

// ============================================================================
// 1. MIDDLEWARE & SECURITY CONFIGURATION
// ============================================================================

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5172",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests from local dev servers, configured production domains, and deployment previews
      if (
        !origin ||
        origin.startsWith("http://localhost:") ||
        origin.startsWith("http://127.0.0.1:") ||
        allowedOrigins.includes(origin) ||
        allowedOrigins.some((o) => origin.startsWith(o)) ||
        origin.endsWith(".vercel.app") ||
        origin.endsWith(".netlify.app") ||
        process.env.NODE_ENV !== "production"
      ) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
  })
);

app.use(express.json());

// Basic health check endpoints
app.get("/", (req, res) => {
  res.status(200).json({ status: "ok", message: "Crowdfunding API running" });
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "healthy", timestamp: new Date().toISOString() });
});

// ============================================================================
// 2. DATABASE MODELS & SCHEMAS
// ============================================================================

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/crowdfunding";

let dbConnectPromise = null;
const ensureDbConnected = () => {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve();
  }
  if (!dbConnectPromise) {
    dbConnectPromise = mongoose
      .connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 })
      .then(() => {
        console.log("MongoDB connected successfully");
      })
      .catch((err) => {
        console.error("MongoDB connection error:", err.message);
        dbConnectPromise = null;
      });
  }
  return dbConnectPromise;
};

ensureDbConnected();

app.use("/api", async (req, res, next) => {
  await ensureDbConnected();
  next();
});

// Campaign Schema: One user (mailid) can create multiple campaigns
const campaignSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    mailid: { type: String, required: true, trim: true },
    goal: { type: Number, required: true },
    creator: { type: String, required: true, trim: true },
    raised: { type: Number, default: 0 },
    image: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    approvalDate: { type: Date },
    rejectedReason: { type: String, default: "" },
  },
  { timestamps: true, collection: "campaigns" }
);

const Campaign = mongoose.model("Campaign", campaignSchema);

// User Login Schema: One account per unique email address
const loginDataSchema = new mongoose.Schema(
  {
    name: { type: String, default: "", trim: true },
    mailid: { type: String, required: true, unique: true, trim: true },
    passcode: { type: String, required: true },
    lastLogin: { type: Date, default: Date.now },
    loginCount: { type: Number, default: 0 },
    loginHistory: [
      {
        loginAt: { type: Date, default: Date.now },
        ip: { type: String, default: "" },
        userAgent: { type: String, default: "" },
      },
    ],
  },
  { timestamps: true, collection: "LoginData" }
);

const LoginData = mongoose.model("LoginData", loginDataSchema);

// Donation Record Schema
const donationSchema = new mongoose.Schema(
  {
    donationId: { type: String, required: true, unique: true },
    campaignId: { type: String, default: "" },
    creatorName: { type: String, default: "" },
    campaignName: { type: String, default: "" },
    description: { type: String, default: "" },
    donorName: { type: String, required: true },
    donorEmail: { type: String, default: "" },
    amount: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    paymentMethod: { type: String, default: "Razorpay (Online)" },
    razorpayOrderId: { type: String, default: "" },
    razorpayPaymentId: { type: String, default: "" },
    paymentStatus: { type: String, default: "SUCCESS" },
    donationDate: { type: String, default: "" },
  },
  { timestamps: true, collection: "donations" }
);

const Donation = mongoose.model("Donation", donationSchema);

// Administrator Schema
const adminSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true },
    passcode: { type: String, required: true },
    lastLogin: { type: Date, default: Date.now },
    loginCount: { type: Number, default: 0 },
    loginHistory: [
      {
        loginAt: { type: Date, default: Date.now },
        ip: { type: String, default: "" },
        userAgent: { type: String, default: "" },
      },
    ],
  },
  { timestamps: true, collection: "Admin" }
);

const Admin = mongoose.model("Admin", adminSchema);

// Seed default administrator credentials if not present
const seedDefaultAdmin = async () => {
  try {
    let admin = await Admin.findOne({
      $or: [
        { username: { $regex: /^ADMIN$/i } },
        { email: { $regex: /^ADMIN$/i } },
        { email: "admin@crowdfund.com" },
      ],
    });

    if (!admin) {
      admin = new Admin({
        username: "ADMIN",
        email: "admin@crowdfund.com",
        passcode: "ADMIN",
        lastLogin: new Date(),
        loginCount: 0,
        loginHistory: [],
      });
      await admin.save();
    } else {
      admin.username = "ADMIN";
      admin.passcode = "ADMIN";
      if (!admin.email || admin.email === "ADMIN") {
        admin.email = "admin@crowdfund.com";
      }
      await admin.save();
    }
  } catch {
    // Admin seed completed silently
  }
};

mongoose.connection.once("open", seedDefaultAdmin);
if (mongoose.connection.readyState === 1) seedDefaultAdmin();

// Migrate legacy campaigns without a status to 'approved' so existing campaigns remain active
const migrateExistingCampaigns = async () => {
  try {
    await Campaign.updateMany(
      { status: { $exists: false } },
      { $set: { status: "approved" } }
    );
  } catch {
    // Migration handled silently
  }
};

mongoose.connection.once("open", migrateExistingCampaigns);
if (mongoose.connection.readyState === 1) migrateExistingCampaigns();

// ============================================================================
// 3. PAYMENT GATEWAY SETUP (RAZORPAY)
// ============================================================================

if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
  console.warn("WARNING: Razorpay credentials are missing in environment variables.");
}

const getRazorpayClient = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    return null;
  }
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
};

// ============================================================================
// 4. EXCEL REPORTING & LOCAL FILE STORAGE HELPERS
// ============================================================================

const DATA_FOLDER =
  process.env.DATA_FOLDER ||
  (process.env.VERCEL
    ? "/tmp/data"
    : fs.existsSync(path.join(__dirname, "..", "data"))
    ? path.join(__dirname, "..", "data")
    : path.join(__dirname, "data"));

try {
  if (!fs.existsSync(DATA_FOLDER)) {
    fs.mkdirSync(DATA_FOLDER, { recursive: true });
  }
} catch (folderErr) {
  console.warn("Notice regarding data folder:", folderErr.message);
}

const donationExcelFile = path.join(DATA_FOLDER, "DonationData.xlsx");
const donationHeaders = [
  "Donation ID",
  "Campaign Name",
  "Creator Name",
  "Donor Name",
  "Donor Email",
  "Amount",
  "Currency",
  "Mode of Payment",
  "Date and Time",
  "Payment Status",
  "Campaign ID",
  "Campaign Description",
  "Razorpay Order ID",
  "Razorpay Payment ID",
];

const queryExcelFile = path.join(DATA_FOLDER, "QueryData.xlsx");
const queryHeaders = [
  "Query ID",
  "Name",
  "Email",
  "Phone",
  "Subject",
  "Message",
  "Status",
  "Submitted Date",
];

// Initialize workbook files if they do not exist (skipped on read-only serverless environments)
const initExcelFile = (filePath, sheetName, headers) => {
  if (process.env.VERCEL) return;
  try {
    const exists = fs.existsSync(filePath);
    const isZeroByte = exists && fs.statSync(filePath).size === 0;
    if (!exists || isZeroByte) {
      const workbook = XLSX.utils.book_new();
      const worksheet = XLSX.utils.aoa_to_sheet([headers]);
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
      XLSX.writeFile(workbook, filePath);
    }
  } catch {
    console.error(`Error initializing ${path.basename(filePath)}`);
  }
};

const createDonationExcelFile = () => initExcelFile(donationExcelFile, "Donations", donationHeaders);
const createQueryExcelFile = () => initExcelFile(queryExcelFile, "Queries", queryHeaders);

createDonationExcelFile();
createQueryExcelFile();

/**
 * Appends a verified donation transaction into DonationData.xlsx
 */
const saveDonationToExcel = (record) => {
  if (process.env.VERCEL) return false;
  try {
    createDonationExcelFile();

    const workbook = fs.existsSync(donationExcelFile)
      ? XLSX.readFile(donationExcelFile)
      : XLSX.utils.book_new();

    const sheetName = "Donations";
    const worksheet = workbook.Sheets[sheetName] || workbook.Sheets[workbook.SheetNames[0]];
    const existingRows = worksheet ? XLSX.utils.sheet_to_json(worksheet, { defval: "" }) : [];

    const newRow = {
      "Donation ID": record.donationId || `DON-${Date.now()}`,
      "Campaign Name": record.campaignName || "General Campaign",
      "Creator Name": record.creatorName || "Verified Project Lead",
      "Donor Name": record.donorName || "Anonymous",
      "Donor Email": record.donorEmail || "",
      Amount: Number(record.amount || 0),
      Currency: record.currency || "INR",
      "Mode of Payment": record.paymentMethod || "Razorpay (Online)",
      "Date and Time":
        record.donationDate ||
        new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      "Payment Status": record.paymentStatus || "SUCCESS",
      "Campaign ID": record.campaignId || "",
      "Campaign Description": record.description || "",
      "Razorpay Order ID": record.razorpayOrderId || "",
      "Razorpay Payment ID": record.razorpayPaymentId || "",
    };

    existingRows.push(newRow);

    const newWorksheet = XLSX.utils.json_to_sheet(existingRows, { header: donationHeaders });
    workbook.Sheets[sheetName] = newWorksheet;
    if (!workbook.SheetNames.includes(sheetName)) {
      XLSX.utils.book_append_sheet(workbook, newWorksheet, sheetName);
    }

    XLSX.writeFile(workbook, donationExcelFile);
    return true;
  } catch {
    console.error("Error writing to DonationData.xlsx");
    return false;
  }
};

/**
 * Reads and normalizes donations from DonationData.xlsx
 */
const readDonationsFromExcel = () => {
  const records = [];
  if (!fs.existsSync(donationExcelFile)) return records;

  try {
    const workbook = XLSX.readFile(donationExcelFile);
    const worksheet = workbook.Sheets["Donations"] || workbook.Sheets[workbook.SheetNames[0]];
    if (worksheet) {
      const rows = XLSX.utils.sheet_to_json(worksheet, { defval: "" });
      rows.forEach((r, idx) => {
        records.push({
          donationId: String(r["Donation ID"] || r.donationId || `DON-${idx}`),
          campaignId: String(r["Campaign ID"] || r.campaignId || ""),
          campaignName: String(r["Campaign Name"] || r.campaignName || "Community Initiative"),
          creatorName: String(r["Creator Name"] || r["Campaign Creator"] || r.creatorName || "Verified Creator"),
          description: String(r["Campaign Description"] || r.description || ""),
          donorName: String(r["Donor Name"] || r.donorName || "Anonymous"),
          donorEmail: String(r["Donor Email"] || r.donorEmail || "").trim().toLowerCase(),
          amount: Number(r["Amount"] || r.amount || 0),
          currency: String(r["Currency"] || r.currency || "INR"),
          paymentMethod: String(r["Mode of Payment"] || r["Payment Method"] || r.paymentMethod || "Razorpay (Online)"),
          razorpayOrderId: String(r["Razorpay Order ID"] || r.razorpayOrderId || ""),
          razorpayPaymentId: String(r["Razorpay Payment ID"] || r.razorpayPaymentId || ""),
          paymentStatus: String(r["Payment Status"] || r.paymentStatus || "SUCCESS"),
          donationDate: String(r["Date and Time"] || r["Donation Date"] || r.donationDate || ""),
        });
      });
    }
  } catch {
    // Return collected rows
  }

  return records;
};

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Merges and deduplicates donations from MongoDB and Excel (newest first)
 */
const getMergedDonations = async (filterEmail = null) => {
  const donationMap = new Map();

  // 1. Pull MongoDB records (newest first)
  try {
    const cleanFilter = filterEmail ? filterEmail.trim().toLowerCase() : null;
    const mongoQuery = cleanFilter
      ? { donorEmail: { $regex: new RegExp(`^${escapeRegex(cleanFilter)}$`, "i") } }
      : {};

    const mongoDocs = await Donation.find(mongoQuery).sort({ createdAt: -1 }).lean();
    mongoDocs.forEach((d) => {
      const id = String(d.donationId || d._id);
      donationMap.set(id, {
        donationId: id,
        campaignId: String(d.campaignId || ""),
        campaignName: String(d.campaignName || "Community Initiative"),
        creatorName: String(d.creatorName || "Verified Creator"),
        description: String(d.description || ""),
        donorName: String(d.donorName || "Anonymous"),
        donorEmail: String(d.donorEmail || "").trim().toLowerCase(),
        amount: Number(d.amount || 0),
        currency: String(d.currency || "INR"),
        paymentMethod: String(d.paymentMethod || "Razorpay (Online)"),
        razorpayOrderId: String(d.razorpayOrderId || ""),
        razorpayPaymentId: String(d.razorpayPaymentId || ""),
        paymentStatus: String(d.paymentStatus || "SUCCESS"),
        donationDate: String(d.donationDate || (d.createdAt ? new Date(d.createdAt).toLocaleString("en-IN") : "")),
      });
    });
  } catch {
    // Proceed with Excel records if MongoDB lookup encountered an error
  }

  // 2. Pull Excel records (reverse so newest appended rows come first)
  const excelRecords = readDonationsFromExcel().reverse();
  excelRecords.forEach((d) => {
    if (!donationMap.has(d.donationId)) {
      donationMap.set(d.donationId, d);
    }
  });

  const allDonations = Array.from(donationMap.values());
  if (filterEmail) {
    const cleanMail = filterEmail.trim().toLowerCase();
    return allDonations.filter((d) => d.donorEmail === cleanMail);
  }
  return allDonations;
};

// ============================================================================
// 5. HELPER UTILITIES
// ============================================================================

/**
 * Safe campaign lookup by ObjectId
 */
const findCampaignById = async (id) => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  return await Campaign.findById(id);
};

/**
 * Safe campaign delete by ObjectId
 */
const deleteCampaignById = async (id) => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  return await Campaign.findByIdAndDelete(id);
};

// ============================================================================
// 6. ADMINISTRATOR ENDPOINTS
// ============================================================================

/**
 * Admin Login: Strictly authenticates existing administrative accounts
 */
app.post("/api/admin/login", async (req, res) => {
  try {
    const rawIdentifier = String(req.body.userId || req.body.username || req.body.email || "").trim();
    const rawPasscode = String(req.body.passcode || req.body.password || "").trim();

    if (!rawIdentifier || !rawPasscode) {
      return res.status(400).json({ success: false, message: "Admin User ID and password are required." });
    }

    const clientIp = req.ip || req.headers["x-forwarded-for"] || "127.0.0.1";
    const userAgent = req.headers["user-agent"] || "";

    // Escape regex special characters to prevent regex injection or wildcard matching
    const escapedIdentifier = escapeRegex(rawIdentifier);

    // Lookup existing admin account in Admin collection
    const admin = await Admin.findOne({
      $or: [
        { username: { $regex: new RegExp(`^${escapedIdentifier}$`, "i") } },
        { email: { $regex: new RegExp(`^${escapedIdentifier}$`, "i") } },
      ],
    });

    // Strictly reject if no admin account matches — never auto-register on login!
    if (!admin) {
      return res.status(401).json({ success: false, message: "Invalid Admin User ID or Password." });
    }

    // Verify passcode:
    // For default admin (ADMIN), allow either "ADMIN" or "admin"; for all other accounts, strictly compare stored passcode.
    const isDefaultAdmin =
      admin.username.toUpperCase() === "ADMIN" && admin.passcode.toUpperCase() === "ADMIN";
    const isPasscodeValid = isDefaultAdmin
      ? rawPasscode.toUpperCase() === "ADMIN"
      : admin.passcode === rawPasscode;

    if (!isPasscodeValid) {
      return res.status(401).json({ success: false, message: "Invalid Admin User ID or Password." });
    }

    // Passcode verified — update session history
    admin.lastLogin = new Date();
    admin.loginCount = (admin.loginCount || 0) + 1;
    if (!admin.loginHistory) admin.loginHistory = [];
    admin.loginHistory.push({ loginAt: new Date(), ip: clientIp, userAgent });
    await admin.save();

    return res.status(200).json({
      success: true,
      message: "Admin login successful.",
      admin: {
        id: admin._id,
        username: admin.username,
        email: admin.email,
        lastLogin: admin.lastLogin,
        loginCount: admin.loginCount,
      },
    });
  } catch (err) {
    console.error("Admin login error occurred:", err);
    return res.status(500).json({ success: false, message: "Server error during admin login." });
  }
});

/**
 * Admin Dashboard Comprehensive Overview: Campaigns, Donations, Platform Aggregates
 */
app.get("/api/admin/data", async (req, res) => {
  try {
    const campaigns = await Campaign.find({}).sort({ createdAt: -1 }).lean();
    const allDonations = await getMergedDonations();

    const totalRaised = allDonations.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const totalGoal = campaigns.reduce((sum, c) => sum + (Number(c.goal) || 0), 0);

    const pendingList = campaigns.filter((c) => (c.status || "pending") === "pending");
    const approvedList = campaigns.filter((c) => c.status === "approved" || !c.status);
    const rejectedList = campaigns.filter((c) => c.status === "rejected");

    return res.status(200).json({
      success: true,
      campaigns: campaigns.map((c) => ({
        _id: String(c._id),
        title: c.title,
        description: c.description,
        creator: c.creator,
        mailid: c.mailid,
        goal: Number(c.goal || 0),
        raised: Number(c.raised || 0),
        image: c.image || "",
        status: c.status || "pending",
        approvalDate: c.approvalDate,
        rejectedReason: c.rejectedReason || "",
        createdAt: c.createdAt,
        goalReached: Number(c.raised || 0) >= Number(c.goal || 0),
      })),
      donations: allDonations,
      stats: {
        totalCampaigns: campaigns.length,
        pendingCampaigns: pendingList.length,
        activeCampaigns: approvedList.filter((c) => Number(c.raised || 0) < Number(c.goal || 0)).length,
        completedCampaigns: approvedList.filter((c) => Number(c.raised || 0) >= Number(c.goal || 0)).length,
        rejectedCampaigns: rejectedList.length,
        totalDonations: allDonations.length,
        totalRaised,
        totalGoal,
      },
    });
  } catch {
    console.error("Admin data fetch error occurred");
    return res.status(500).json({ success: false, message: "Failed to fetch admin data." });
  }
});

// Admin Delete Campaign Handler
const handleCampaignDelete = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ success: false, message: "Invalid campaign ID" });

    const campaign = await deleteCampaignById(id);
    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Campaign deleted successfully",
      campaignId: id,
    });
  } catch {
    console.error("Delete campaign error occurred");
    return res.status(500).json({ success: false, message: "Failed to delete campaign" });
  }
};

app.delete("/api/admin/campaigns/:id", handleCampaignDelete);
app.delete("/api/campaigns/:id", handleCampaignDelete);

// Admin Approve Campaign Handler: Transitions campaign to 'approved' so it appears on active platform
app.put("/api/admin/campaigns/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ success: false, message: "Invalid campaign ID" });

    const campaign = await findCampaignById(id);
    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    campaign.status = "approved";
    campaign.approvalDate = new Date();
    campaign.rejectedReason = "";
    await campaign.save();

    return res.status(200).json({
      success: true,
      message: `Campaign "${campaign.title}" has been approved and is now active!`,
      campaign,
    });
  } catch (err) {
    console.error("Approve campaign error:", err);
    return res.status(500).json({ success: false, message: "Failed to approve campaign" });
  }
});

// Admin Reject Campaign Handler
app.put("/api/admin/campaigns/:id/reject", async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    if (!id) return res.status(400).json({ success: false, message: "Invalid campaign ID" });

    const campaign = await findCampaignById(id);
    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    campaign.status = "rejected";
    campaign.rejectedReason = reason && reason.trim() ? reason.trim() : "Campaign does not meet platform requirements.";
    await campaign.save();

    return res.status(200).json({
      success: true,
      message: `Campaign "${campaign.title}" has been rejected.`,
      campaign,
    });
  } catch (err) {
    console.error("Reject campaign error:", err);
    return res.status(500).json({ success: false, message: "Failed to reject campaign" });
  }
});

// ============================================================================
// 7. CAMPAIGN CREATION, LISTING & UPDATE (MULTI-CAMPAIGN PER USER)
// ============================================================================

app.get("/api/campaigns", async (req, res) => {
  try {
    const { status } = req.query;
    let query = {};
    if (status === "all") {
      query = {};
    } else if (status) {
      query = { status };
    } else {
      // By default, public API returns only approved active campaigns
      query = { $or: [{ status: "approved" }, { status: { $exists: false } }] };
    }

    const campaigns = await Campaign.find(query).sort({ createdAt: -1 });
    return res.status(200).json(campaigns);
  } catch {
    console.error("Error fetching campaigns");
    return res.status(500).json({ message: "Internal server error" });
  }
});

/**
 * Campaign Registration Handler:
 * - Provision: Allows one user to create multiple campaigns with the same email.
 * - If account exists, links the new campaign to the existing account without blocking.
 * - If account is new, automatically registers the user account.
 */
const handleCampaignRegistration = async (req, res) => {
  try {
    const { title, description, mailid, passcode, goal, creator, image } = req.body;

    if (!title || !title.trim()) return res.status(400).json({ message: "Title required" });
    if (!description || !description.trim()) return res.status(400).json({ message: "Description required" });
    if (!mailid || !mailid.trim()) return res.status(400).json({ message: "Email required" });
    const goalNum = Number(goal);
    if (!Number.isFinite(goalNum) || goalNum <= 0) return res.status(400).json({ message: "Valid positive goal amount required" });
    if (!creator || !creator.trim()) return res.status(400).json({ message: "Creator required" });

    const trimmedMail = mailid.trim().toLowerCase();
    const existingLogin = await LoginData.findOne({
      mailid: { $regex: new RegExp(`^${escapeRegex(trimmedMail)}$`, "i") },
    });

    let savedLoginData = existingLogin;

    if (existingLogin) {
      // Existing user account: seamlessly link the new campaign to this email
      if (!existingLogin.name && creator) {
        existingLogin.name = creator.trim();
        await existingLogin.save();
      }
    } else {
      // New user account registration
      const newLoginData = new LoginData({
        name: creator ? creator.trim() : "",
        mailid: trimmedMail,
        passcode: passcode && String(passcode).trim() ? String(passcode).trim() : "123456",
      });
      savedLoginData = await newLoginData.save();
    }

    const newCampaign = new Campaign({
      title: title.trim(),
      description: description.trim(),
      mailid: trimmedMail,
      goal: Number(goal),
      creator: creator.trim(),
      raised: 0,
      image: image ? image.trim() : "",
      status: "pending",
    });

    const savedCampaign = await newCampaign.save();

    return res.status(201).json({
      message: "Campaign submitted successfully! It is pending admin approval and will appear on the active platform once approved.",
      campaign: savedCampaign,
      login: savedLoginData
        ? {
          id: savedLoginData._id,
          mailid: savedLoginData.mailid,
          name: savedLoginData.name || "",
        }
        : null,
    });
  } catch {
    console.error("Error creating campaign");
    return res.status(500).json({ message: "Failed to create campaign" });
  }
};

app.post("/api/campaignRegistration", handleCampaignRegistration);

// Update / Edit Campaign Endpoint
const handleCampaignUpdate = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, goal, creator, image } = req.body;

    if (!id) return res.status(400).json({ success: false, message: "Campaign ID required" });

    const campaign = await findCampaignById(id);
    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    if (title && title.trim()) campaign.title = title.trim();
    if (description && description.trim()) campaign.description = description.trim();
    if (goal && !isNaN(goal) && Number(goal) > 0) campaign.goal = Number(goal);
    if (creator && creator.trim()) campaign.creator = creator.trim();
    if (image !== undefined) campaign.image = image ? image.trim() : "";

    const updated = await campaign.save();

    return res.status(200).json({
      success: true,
      message: "Campaign updated successfully",
      campaign: updated,
    });
  } catch {
    console.error("Update campaign error occurred");
    return res.status(500).json({ success: false, message: "Failed to update campaign" });
  }
};

app.put("/api/campaigns/:id", handleCampaignUpdate);

// ============================================================================
// 8. USER AUTHENTICATION & DASHBOARD ENDPOINTS
// ============================================================================

/**
 * User Registration / Signup
 */
const handleSignup = async (req, res) => {
  try {
    const { name, mailid, passcode } = req.body;

    if (!mailid || !passcode) {
      return res.status(400).json({ message: "Email and passcode are required" });
    }

    const trimmedEmail = mailid.trim().toLowerCase();
    const trimmedPasscode = String(passcode).trim();
    const trimmedName = (name || "").trim();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({ message: "Please enter a valid email address" });
    }

    if (trimmedPasscode.length < 4) {
      return res.status(400).json({ message: "Passcode must be at least 4 characters long" });
    }

    const escapedEmail = escapeRegex(trimmedEmail);
    const existingUser = await LoginData.findOne({
      $or: [{ mailid: trimmedEmail }, { mailid: { $regex: new RegExp(`^${escapedEmail}$`, "i") } }],
    });

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists. Please log in instead.",
      });
    }

    const clientIp = req.ip || req.headers["x-forwarded-for"] || "127.0.0.1";
    const userAgent = req.headers["user-agent"] || "";

    const newUser = new LoginData({
      name: trimmedName,
      mailid: trimmedEmail,
      passcode: trimmedPasscode,
      lastLogin: new Date(),
      loginCount: 1,
      loginHistory: [{ loginAt: new Date(), ip: clientIp, userAgent }],
    });

    const savedUser = await newUser.save();

    return res.status(201).json({
      message: "Account created successfully!",
      user: {
        id: savedUser._id,
        mailid: savedUser.mailid,
        name: savedUser.name || "",
      },
    });
  } catch (error) {
    console.error("Signup error occurred");
    if (error.code === 11000) {
      return res.status(409).json({
        message: "An account with this email already exists. Please log in instead.",
      });
    }
    return res.status(500).json({ message: "Server error during account creation" });
  }
};

app.post("/api/signup", handleSignup);

/**
 * User Login (with auto-registration fallback)
 */
app.post("/api/login", async (req, res) => {
  try {
    const { mailid, passcode } = req.body;

    if (!mailid || !passcode) {
      return res.status(400).json({ message: "Email and passcode are required" });
    }

    const trimmedEmail = mailid.trim().toLowerCase();
    const trimmedPasscode = String(passcode).trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({ message: "Please enter a valid email address" });
    }
    const clientIp = req.ip || req.headers["x-forwarded-for"] || "127.0.0.1";
    const userAgent = req.headers["user-agent"] || "";

    const escapedEmail = escapeRegex(trimmedEmail);
    let user = await LoginData.findOne({
      $or: [{ mailid: trimmedEmail }, { mailid: { $regex: new RegExp(`^${escapedEmail}$`, "i") } }],
    });

    // Auto-register account if email does not exist yet
    if (!user) {
      if (trimmedPasscode.length < 4) {
        return res.status(400).json({ message: "Passcode must be at least 4 characters long" });
      }

      const newUser = new LoginData({
        name: "",
        mailid: trimmedEmail,
        passcode: trimmedPasscode,
        lastLogin: new Date(),
        loginCount: 1,
        loginHistory: [{ loginAt: new Date(), ip: clientIp, userAgent }],
      });

      const savedUser = await newUser.save();

      return res.status(200).json({
        message: "Login successful! Account registered in LoginData.",
        user: {
          id: savedUser._id,
          mailid: savedUser.mailid,
          name: savedUser.name || "",
        },
      });
    }

    if (user.passcode !== trimmedPasscode) {
      return res.status(401).json({ message: "Invalid email or passcode" });
    }

    user.lastLogin = new Date();
    user.loginCount = (user.loginCount || 0) + 1;
    if (!user.loginHistory) user.loginHistory = [];
    user.loginHistory.push({ loginAt: new Date(), ip: clientIp, userAgent });
    await user.save();

    return res.status(200).json({
      message: "Login successful",
      user: {
        id: user._id,
        mailid: user.mailid,
        name: user.name || "",
      },
    });
  } catch {
    console.error("Login error occurred");
    return res.status(500).json({ message: "Server error during login" });
  }
});

/**
 * Fetch User Dashboard Data (Returns all campaigns created by this user)
 */
app.get("/api/user/:identifier", async (req, res) => {
  try {
    const { identifier } = req.params;

    let user = null;
    if (mongoose.Types.ObjectId.isValid(identifier)) {
      user = await LoginData.findById(identifier);
    }
    if (!user) {
      const cleanId = identifier.trim();
      user = await LoginData.findOne({
        $or: [
          { mailid: cleanId.toLowerCase() },
          { mailid: { $regex: new RegExp(`^${escapeRegex(cleanId)}$`, "i") } },
        ],
      });
    }

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const escapedMail = escapeRegex(user.mailid.trim());
    const campaigns = await Campaign.find({
      $or: [
        { mailid: { $regex: new RegExp(`^${escapedMail}$`, "i") } },
        ...(user.name ? [{ creator: { $regex: new RegExp(`^${escapeRegex(user.name.trim())}$`, "i") } }] : []),
      ],
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      user: {
        id: user._id,
        mailid: user.mailid,
        name: user.name || "",
      },
      campaign: campaigns[0] || null,
      campaigns: campaigns || [],
    });
  } catch {
    console.error("Dashboard error occurred");
    return res.status(500).json({ message: "Failed to fetch user information" });
  }
});

// ============================================================================
// 9. QUERY SUBMISSION & EXCEL TRACKING
// ============================================================================

app.post("/api/submit-query", async (req, res) => {
  try {
    const { name, email, phone, subject, message } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ success: false, message: "Please enter your full name." });
    if (!email || !email.trim()) return res.status(400).json({ success: false, message: "Please enter your email address." });

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return res.status(400).json({ success: false, message: "Please enter a valid email address." });
    }

    if (!subject || !subject.trim()) return res.status(400).json({ success: false, message: "Please specify a subject." });
    if (!message || !message.trim()) return res.status(400).json({ success: false, message: "Please enter your message." });

    createQueryExcelFile();

    let workbook;
    try {
      workbook = XLSX.readFile(queryExcelFile);
    } catch {
      workbook = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([queryHeaders]);
      XLSX.utils.book_append_sheet(workbook, ws, "Queries");
      XLSX.writeFile(workbook, queryExcelFile);
    }

    let worksheet = workbook.Sheets["Queries"] || workbook.Sheets[workbook.SheetNames[0]];
    if (!worksheet) {
      worksheet = XLSX.utils.aoa_to_sheet([queryHeaders]);
      XLSX.utils.book_append_sheet(workbook, worksheet, "Queries");
    }

    const existingData = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
    if (existingData.length === 0) existingData.push(queryHeaders);

    const queryId = `QRY-${Date.now()}`;
    const submittedDate = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

    existingData.push([
      queryId,
      name.trim(),
      email.trim(),
      phone && phone.trim() ? phone.trim() : "N/A",
      subject.trim(),
      message.trim(),
      "PENDING",
      submittedDate,
    ]);

    const newWorksheet = XLSX.utils.aoa_to_sheet(existingData);
    workbook.Sheets["Queries"] = newWorksheet;
    if (!workbook.SheetNames.includes("Queries")) {
      XLSX.utils.book_append_sheet(workbook, newWorksheet, "Queries");
    }

    XLSX.writeFile(workbook, queryExcelFile);

    return res.status(200).json({
      success: true,
      message: "Your query has been submitted successfully! We will get back to you shortly.",
      queryId,
    });
  } catch {
    console.error("Submit query error occurred");
    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while saving your query.",
    });
  }
});

// ============================================================================
// 10. DONATION & PAYMENT PROCESSING (RAZORPAY)
// ============================================================================

/**
 * Creates a Razorpay payment order
 */
app.post("/api/create-donation-order", async (req, res) => {
  try {
    let { campaignId, creatorName, campaignName, description, donorName, amount } = req.body;

    if (campaignId) {
      try {
        const matched = await findCampaignById(campaignId);
        if (matched) {
          if (matched.status === "pending") {
            return res.status(400).json({
              success: false,
              message: "This campaign is pending admin approval and cannot accept donations yet.",
            });
          }
          if (matched.status === "rejected") {
            return res.status(400).json({
              success: false,
              message: "This campaign has been rejected and cannot accept donations.",
            });
          }
          campaignName = campaignName || matched.title || "";
          creatorName = creatorName || matched.creator || "";
          description = description || matched.description || "";
        }
      } catch {
        // Fallback to provided attributes
      }
    }

    if (!donorName || !donorName.trim()) {
      return res.status(400).json({ success: false, message: "Donor name is required." });
    }

    const donationAmount = Number(amount);
    if (!Number.isFinite(donationAmount) || donationAmount <= 0) {
      return res.status(400).json({ success: false, message: "Please enter a valid donation amount." });
    }

    const amountInPaise = Math.round(donationAmount * 100);
    const options = {
      amount: amountInPaise,
      currency: "INR",
      receipt: `DON_${Date.now()}`,
      notes: {
        campaignId: String(campaignId || ""),
        campaignName: String(campaignName || ""),
        creatorName: String(creatorName || ""),
      },
    };

    const razorpayClient = getRazorpayClient();
    if (!razorpayClient) {
      return res.status(500).json({ success: false, message: "Razorpay credentials are not configured on the server." });
    }

    const order = await razorpayClient.orders.create(options);

    return res.status(200).json({
      success: true,
      key: process.env.RAZORPAY_KEY_ID,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
    });
  } catch {
    console.error("Create order error occurred");
    return res.status(500).json({ success: false, message: "Unable to create Razorpay order." });
  }
});

/**
 * Verifies Razorpay HMAC signature and saves donation records
 */
app.post("/api/verify-donation", async (req, res) => {
  try {
    let {
      campaignId,
      creatorName,
      campaignName,
      description,
      donorName,
      donorEmail,
      amount,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = req.body;

    const donationAmount = Number(amount);
    if (!Number.isFinite(donationAmount) || donationAmount <= 0) {
      return res.status(400).json({ success: false, message: "Invalid donation amount." });
    }

    if (campaignId && (!campaignName || !creatorName)) {
      try {
        const matched = await findCampaignById(campaignId);
        if (matched) {
          campaignName = campaignName || matched.title || "";
          creatorName = creatorName || matched.creator || "";
          description = description || matched.description || "";
        }
      } catch {
        // Continue with available data
      }
    }

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ success: false, message: "Incomplete payment information." });
    }

    const generatedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest("hex");

    if (generatedSignature !== razorpaySignature) {
      console.error("Invalid Razorpay signature.");
      return res.status(400).json({ success: false, message: "Payment verification failed." });
    }

    let paymentMethod = "Razorpay (Online)";
    try {
      const razorpayClient = getRazorpayClient();
      const paymentDetails = razorpayClient ? await razorpayClient.payments.fetch(razorpayPaymentId) : null;
      if (paymentDetails && paymentDetails.method) {
        const methodType = String(paymentDetails.method).toUpperCase();
        if (methodType === "UPI") {
          paymentMethod = paymentDetails.vpa ? `UPI (${paymentDetails.vpa})` : "UPI";
        } else if (methodType === "CARD") {
          const cardNetwork = paymentDetails.card?.network || "Card";
          const last4 = paymentDetails.card?.last4 ? ` ****${paymentDetails.card.last4}` : "";
          paymentMethod = `${cardNetwork}${last4}`;
        } else if (methodType === "NETBANKING") {
          paymentMethod = paymentDetails.bank ? `Net Banking (${paymentDetails.bank})` : "Net Banking";
        } else if (methodType === "WALLET") {
          paymentMethod = paymentDetails.wallet ? `Wallet (${paymentDetails.wallet})` : "Wallet";
        } else {
          paymentMethod = methodType;
        }
      }
    } catch {
      // Default to standard payment method
    }

    const donationId = `DON-${Date.now()}`;
    const donationDate = new Date().toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });

    let savedDonationDoc = null;
    try {
      const newDonation = new Donation({
        donationId,
        campaignId: campaignId || "",
        creatorName: creatorName || "",
        campaignName: campaignName || "",
        description: description || "",
        donorName: donorName ? donorName.trim() : "Anonymous",
        donorEmail: donorEmail ? donorEmail.trim() : "",
        amount: Number(amount),
        currency: "INR",
        paymentMethod,
        razorpayOrderId,
        razorpayPaymentId,
        paymentStatus: "SUCCESS",
        donationDate,
      });

      savedDonationDoc = await newDonation.save();
    } catch {
      console.error("MongoDB donation save error");
    }

    // Increment raised amount on campaign document
    if (campaignId && mongoose.Types.ObjectId.isValid(campaignId)) {
      await Campaign.findByIdAndUpdate(campaignId, {
        $inc: { raised: Number(amount) },
      }).catch(() => { });
    }

    // Synchronize to Excel
    saveDonationToExcel({
      donationId,
      campaignId,
      creatorName,
      campaignName,
      description,
      donorName: donorName ? donorName.trim() : "Anonymous",
      donorEmail: donorEmail ? donorEmail.trim() : "",
      amount: Number(amount),
      currency: "INR",
      paymentMethod,
      razorpayOrderId,
      razorpayPaymentId,
      paymentStatus: "SUCCESS",
      donationDate,
    });

    return res.status(200).json({
      success: true,
      message: "Donation successfully recorded.",
      donationId,
      donation: savedDonationDoc,
    });
  } catch {
    console.error("Verify donation error occurred");
    return res.status(500).json({
      success: false,
      message: "Payment verified but donation could not be saved.",
    });
  }
});

/**
 * User-Specific Donation History (strictly filtered to requested email)
 */
app.get("/api/donations", async (req, res) => {
  try {
    const { email } = req.query;
    const queryEmail = (email || "").trim().toLowerCase();

    if (!queryEmail) {
      return res.status(400).json({
        success: false,
        message: "Email parameter is required. You can access your own donation history only.",
        donations: [],
        count: 0,
        totalAmount: 0,
      });
    }

    const userDonations = await getMergedDonations(queryEmail);
    const totalAmount = userDonations.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    return res.status(200).json({
      success: true,
      donations: userDonations,
      count: userDonations.length,
      totalAmount,
      userEmail: queryEmail,
    });
  } catch {
    console.error("Fetch donations error occurred");
    return res.status(500).json({
      success: false,
      message: "Could not fetch user donation history",
    });
  }
});

// ============================================================================
// 11. SERVER BOOTSTRAP & PROCESS MONITORING
// ============================================================================

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);

    // Optional self-ping to prevent sleep on free tier hosts
    const hostUrl = process.env.RENDER_EXTERNAL_URL || process.env.BACKEND_URL;
    if (hostUrl) {
      const PING_INTERVAL = 12 * 60 * 1000;
      setInterval(async () => {
        try {
          await fetch(`${hostUrl.replace(/\/$/, "")}/health`);
        } catch {
          // Keepalive notice
        }
      }, PING_INTERVAL);
    }
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Port ${PORT} is already in use by another process. Please close the existing process or choose a different port in .env.`
      );
    } else {
      console.error("Server error occurred");
    }
  });
}

module.exports = app;