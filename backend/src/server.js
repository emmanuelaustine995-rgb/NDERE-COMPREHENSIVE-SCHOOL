import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { PrismaClient } from "@prisma/client";
import authRoutes from "./routes/auth.js";
import studentRoutes from "./routes/students.js";
import academicsRoutes from "./routes/academics.js";
import staffRoutes from "./routes/staff.js";
import enrollmentRoutes from "./routes/enrollments.js";
import attendanceRoutes from "./routes/attendance.js";
import financeRoutes from "./routes/finance.js";
import timetableRoutes from "./routes/timetable.js";
import dashboardRoutes from "./routes/dashboard.js";
import guardianRoutes from "./routes/guardian.js";
import noticeRoutes from "./routes/notices.js";
import auditRoutes from "./routes/audit.js";
import teachingRoutes from "./routes/teaching.js";
import reportRoutes from "./routes/reports.js";
import studentLeaderRoutes from "./routes/student-leaders.js";

const app = express();
// Render terminates TLS at its proxy; trust its single forwarding hop for rate-limit IPs.
app.set("trust proxy", 1);
const prisma = new PrismaClient();
const port = Number(process.env.PORT || 4000);
const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173,https://nderecomprehensive.name.ng,https://www.nderecomprehensive.name.ng,https://ndere-school-web.onrender.com").split(",").map(v => v.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin not allowed by CORS"));
  },
  credentials: true
}));
app.use(express.json({ limit: "1mb" }));

app.get("/", (_req, res) => res.status(200).json({ service: "NDERE Comprehensive School API", status: "running", health: "/api/health", documentation: "Use the /api routes from the school web application." }));

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({ status: "ok", database: "connected", service: "ndere-api", timestamp: new Date().toISOString() });
  } catch {
    return res.status(503).json({ status: "degraded", database: "unavailable", service: "ndere-api", timestamp: new Date().toISOString() });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/academics", academicsRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/enrollments", enrollmentRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/timetable", timetableRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/guardian", guardianRoutes);
app.use("/api/notices", noticeRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/teaching", teachingRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/student-leaders", studentLeaderRoutes);
app.use((err, _req, res, _next) => {
  console.error("API error:", err?.message || "Unknown error");
  if (err?.message === "Origin not allowed by CORS") return res.status(403).json({ error: "Request origin is not allowed" });
  return res.status(500).json({ error: "An unexpected server error occurred" });
});
app.use((req, res) => res.status(404).json({ error: "API route not found", path: req.path }));

const server = app.listen(port, () => console.log(`NDERE API listening on port ${port}`));
async function shutdown() {
  server.close(async () => { await prisma.$disconnect(); process.exit(0); });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
