export function check(ok, message, status = 400) {
  if (!ok)
    throw Object.assign(new Error(message), { status, publicMessage: message });
}
export function field(value, min = 1, max = 100) {
  check(
    typeof value === "string" &&
      value.trim().length >= min &&
      value.trim().length <= max &&
      !value.includes("\0"),
    "Check required fields and lengths.",
  );
  return value.trim();
}
export function idOf(value) {
  const n = Number(value);
  check(
    (typeof value === "number" ||
      (typeof value === "string" && /^\d+$/.test(value))) &&
      Number.isInteger(n) &&
      n > 0 &&
      n <= 2147483647,
    "Invalid ID.",
  );
  return n;
}
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.code === "P2002")
    return res
      .status(409)
      .json({ error: "A unique value already exists. Refresh and retry." });
  if (err.code === "P2025")
    return res.status(404).json({ error: "Record not found." });
  if (["P2034", "P2028"].includes(err.code))
    return res
      .status(409)
      .json({ error: "Concurrent request conflict. Please retry." });
  const status = err.status || 500;
  if (status === 500) console.error("Request failed:", err.code || err.name);
  res
    .status(status)
    .json({
      error:
        err.publicMessage ||
        (status === 500 ? "Server error." : "Invalid request."),
    });
}
