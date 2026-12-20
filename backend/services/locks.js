import { check } from "../middleware/errors.js";
export function transaction(db, fn) {
  return db.$transaction(fn, { maxWait: 15000, timeout: 20000 });
}
export async function lockCounter(tx, id) {
  const [counter] =
    await tx.$queryRaw`SELECT * FROM "Counter" WHERE id=${id} FOR UPDATE`;
  check(counter, "Counter not found.", 404);
  return counter;
}
export async function lockStaff(tx, id) {
  const [staff] =
    await tx.$queryRaw`SELECT * FROM "Staff" WHERE id=${id} FOR UPDATE`;
  check(staff, "Staff account not found.", 401);
  return staff;
}
