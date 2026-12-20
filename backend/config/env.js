import "dotenv/config";
export function settings() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in .env");
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith("replace_"))
    throw new Error(
      "Set JWT_SECRET to a random secret of at least 32 characters.",
    );
  return {
    secret,
    secure: process.env.NODE_ENV === "production",
    host: process.env.HOST || "127.0.0.1",
    port: Number(process.env.PORT || 3000),
    trustProxy: Number(process.env.TRUST_PROXY || 0),
  };
}
