import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";

export const sha = (value) => createHash("sha256").update(value).digest("hex");
export const salt = () => randomBytes(16).toString("hex");
export const hashPassword = (value, valueSalt) =>
  scryptSync(value, valueSalt, 64).toString("hex");
export const matching = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
export const now = () => new Date().toISOString();
export const id = () => randomUUID();
