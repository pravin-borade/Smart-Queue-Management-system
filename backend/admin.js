import { db } from "./config/db.js";
import { emailOf, hashPassword } from "./services/auth.js";
import { field } from "./middleware/errors.js";
import { randomBytes } from "node:crypto";
try {
  const email = emailOf(process.argv[2] || process.env.ADMIN_EMAIL);
  const password =
    process.env.ADMIN_PASSWORD || randomBytes(18).toString("base64url");
  await db.staff.create({
    data: {
      name: field(process.argv[3] || process.env.ADMIN_NAME || "Administrator"),
      email,
      passwordHash: await hashPassword(password),
      role: "admin",
    },
  });
  console.log("Created admin:", email);
  if (!process.env.ADMIN_PASSWORD)
    console.log("Save the generated password:", password);
} catch (e) {
  console.error(e.publicMessage || e.code || e.message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
