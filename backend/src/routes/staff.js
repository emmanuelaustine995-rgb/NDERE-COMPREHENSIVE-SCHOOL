import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { sendBrevoEmail } from "../services/email.js";
import { sendSchoolNotification } from "../services/notifications.js";

const router = Router();
const prisma = new PrismaClient();
const managers = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER);
const staffRoles = [UserRole.DEPUTY_HEADTEACHER, UserRole.HOD, UserRole.BURSAR, UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.LIBRARIAN, UserRole.STOREKEEPER];

const createSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  phone: z.string().trim().max(25).optional(),
  staffNumber: z.string().trim().max(40).optional(),
  qualification: z.string().trim().max(160).optional(),
  role: z.enum(["DEPUTY_HEADTEACHER", "HOD", "BURSAR", "TEACHER", "CLASS_TEACHER", "LIBRARIAN", "STOREKEEPER"])
});

function usernameBase(firstName, lastName) {
  const clean = value => value.normalize("NFKD").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  return (clean(firstName) + clean(lastName)).slice(0, 28) || "staffmember";
}

router.use(requireAuth);

router.get("/", managers, async (req, res, next) => {
  try {
    const staff = await prisma.user.findMany({
      where: { schoolId: req.user.schoolId, role: { in: staffRoles } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true, username: true, phone: true, role: true, isActive: true, createdAt: true,
        teacherProfile: { select: { id: true, staffNumber: true, qualification: true } } }
    });
    res.json({ staff });
  } catch (error) { next(error); }
});

router.post("/", allowRoles(UserRole.HEADTEACHER), async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Please check the staff details", details: parsed.error.flatten() });
    const data = parsed.data;
    const base = usernameBase(data.firstName, data.lastName);
    let username = base + "@ndere.co.ke";
    for (let suffix = 2; await prisma.user.findUnique({ where: { username } }); suffix++) {
      username = base + suffix + "@ndere.co.ke";
      if (suffix > 10000) throw new Error("Could not generate a unique staff username");
    }
    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const frontend = (process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN || "").split(",")[0].trim().replace(/\/$/, "");
    if (!frontend) return res.status(503).json({ error: "FRONTEND_URL is not configured on the backend. Staff invitation was not created." });
    const activationUrl = frontend + "/#staffInvite=" + encodeURIComponent(rawToken);
    const displayName = data.firstName + " " + data.lastName;
    const message = "NDERE COMPREHENSIVE SCHOOL staff invitation\nHello " + displayName + ". Your login username is " + username + ". Activate your account and create your password using this secure link (expires in 48 hours): " + activationUrl;
    const result = await prisma.$transaction(async tx => {
      const user = await tx.user.create({
        data: { schoolId: req.user.schoolId, firstName: data.firstName, lastName: data.lastName, email: data.email, username, phone: data.phone || null,
          passwordHash: "PENDING_ACTIVATION_" + randomBytes(24).toString("hex"), isActive: false, role: data.role,
          teacherProfile: { create: { staffNumber: data.staffNumber || null, qualification: data.qualification || null } } },
        select: { id: true, firstName: true, lastName: true, email: true, username: true, phone: true, role: true, isActive: true }
      });
      await tx.staffActivationToken.create({ data: { userId: user.id, tokenHash, expiresAt } });
      await tx.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "STAFF_ACCOUNT_INVITED", entityType: "User", entityId: user.id, details: { role: user.role } } });
      return user;
    });
    const deliveries = await Promise.allSettled([
      sendBrevoEmail({
        to: data.email, name: displayName, subject: "Your NDERE school staff account",
        textContent: "Hello " + displayName + ". Your NDERE login username is " + username + ". Activate your account and create your password here: " + activationUrl + ". This link expires in 48 hours. If you did not expect this invitation, contact the school office.",
        htmlContent: "<p>Hello " + displayName.replace(/[&<>"]/g, "") + ",</p><p>Your NDERE school login username is:</p><p><strong>" + username + "</strong></p><p><a href=\"" + activationUrl + "\">Activate your staff account and create your password</a></p><p>This secure link expires in 48 hours and can only be used once.</p><p>If you did not expect this invitation, contact the school office.</p>"
      }),
      data.phone ? sendSchoolNotification(data.phone, message) : Promise.resolve({ skipped: true, reason: "no_phone_number" })
    ]);
    const emailDelivery = deliveries[0].status === "fulfilled"
      ? { ok: true, messageId: deliveries[0].value.messageId || null }
      : { ok: false };
    const mobileDelivery = deliveries[1].status === "fulfilled"
      ? deliveries[1].value
      : { ok: false };
    if (!emailDelivery.ok) console.error("[staff] Brevo invitation email failed; account remains inactive");
    return res.status(201).json({
      message: "Staff account created. Delivery results are shown for each configured channel; the account stays inactive until the staff member uses the one-time link and creates a password.",
      staff: result, delivery: { email: emailDelivery, mobile: mobileDelivery }
    });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ error: "That email, phone number, username or staff number is already registered" });
    next(error);
  }
});

export default router;
