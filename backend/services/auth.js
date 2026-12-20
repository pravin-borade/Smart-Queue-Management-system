import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { check, field } from "../middleware/errors.js";
import { lockStaff, transaction } from "./locks.js";

const ttl = 8 * 60 * 60;
export const staffView = ({ id, name, email, role, counterId }) => ({
  id,
  name,
  email,
  role,
  counter: counterId,
});
export function emailOf(value) {
  const email = field(value, 3, 254).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Provide a valid email.");
  return email;
}
export async function hashPassword(password) {
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      Buffer.byteLength(password) <= 72,
    "Password must contain at least 10 characters and at most 72 UTF-8 bytes.",
  );
  return bcrypt.hash(password, 12);
}
const dummyHash = bcrypt.hash("invalid-password-placeholder", 12);
export function authService(db, config) {
  const cookie = {
    httpOnly: true,
    sameSite: "strict",
    secure: config.secure,
    path: "/",
  };
  const options = {
    algorithms: ["HS256"],
    issuer: "smartq",
    audience: "smartq-staff",
  };
  async function identify(req) {
    const token =
      req.headers.cookie?.match(/(?:^|;\s*)smartq=([^;]+)/)?.[1] ||
      req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return;
    let claims;
    try {
      claims = jwt.verify(token, config.secret, options);
    } catch {
      return;
    }
    if (
      typeof claims.jti !== "string" ||
      !/^[\da-f-]{36}$/.test(claims.jti) ||
      !/^\d+$/.test(claims.sub)
    )
      return;
    const session = await db.session.findUnique({
      where: { id: claims.jti },
      include: { staff: true },
    });
    if (
      session &&
      session.expiresAt > new Date() &&
      String(session.staffId) === claims.sub &&
      session.staff.role === claims.role
    ) {
      req.sid = session.id;
      req.user = staffView(session.staff);
    }
  }
  async function login(req, res) {
    const { email, password, role } = req.body;
    check(
      typeof password === "string" && Buffer.byteLength(password) <= 72,
      "Invalid credentials.",
      401,
    );
    const account = await db.staff.findUnique({
      where: { email: emailOf(email) },
    });
    const valid = await bcrypt.compare(
      password,
      account?.passwordHash || (await dummyHash),
    );
    check(
      valid && account?.role === role,
      "Incorrect email, password or role.",
      401,
    );
    const session = await transaction(db, async (tx) => {
      const staff = await lockStaff(tx, account.id);
      check(
        staff.email === account.email &&
          staff.passwordHash === account.passwordHash,
        "Credentials changed.",
        401,
      );
      if (req.sid) await tx.session.deleteMany({ where: { id: req.sid } });
      await tx.session.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });
      return tx.session.create({
        data: {
          id: randomUUID(),
          staffId: staff.id,
          expiresAt: new Date(Date.now() + ttl * 1000),
        },
      });
    });
    const token = jwt.sign({ role }, config.secret, {
      algorithm: "HS256",
      issuer: options.issuer,
      audience: options.audience,
      subject: String(account.id),
      jwtid: session.id,
      expiresIn: ttl,
    });
    res
      .cookie("smartq", token, { ...cookie, maxAge: ttl * 1000 })
      .json({ role });
  }
  async function logout(req, res) {
    if (req.sid) await db.session.deleteMany({ where: { id: req.sid } });
    res.clearCookie("smartq", cookie).json({ ok: true });
  }
  return { identify, login, logout };
}
export const requireRole = (role) => (req, res, next) => {
  check(req.user, "Please log in.", 401);
  check(req.user.role === role, "Access denied.", 403);
  next();
};
