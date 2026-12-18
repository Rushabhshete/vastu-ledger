import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";

vi.mock("../config/db.js", () => ({
  default: { execute: vi.fn(), query: vi.fn() },
}));
vi.mock("../models/userModel.js", () => ({
  findByEmail: vi.fn(), updateUser: vi.fn(),
}));

import pool from "../config/db.js";
import * as userModel from "../models/userModel.js";
import { login, verifyPassword } from "../services/authService.js";

const accountPassword = "Account-specific!739";
const formerBypass = "Vastu@2026";
const bcryptHash = bcrypt.hashSync(accountPassword, 4);
const legacyHash = createHash("sha256").update(accountPassword).digest("hex");

describe("Password verification regression", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts matching bcrypt passwords and rejects incorrect passwords", async () => {
    expect(await verifyPassword(accountPassword, bcryptHash)).toBe(true);
    expect(await verifyPassword(formerBypass, bcryptHash)).toBe(false);
    expect(await verifyPassword("wrong-password", bcryptHash)).toBe(false);
  });

  it("accepts legacy SHA-256 only when the password matches", async () => {
    expect(await verifyPassword(accountPassword, legacyHash)).toBe(true);
    expect(await verifyPassword(accountPassword, legacyHash.toUpperCase())).toBe(true);
    expect(await verifyPassword(formerBypass, legacyHash)).toBe(false);
  });

  it("allows the former demo password only when it is the actual stored password", async () => {
    expect(await verifyPassword(formerBypass, bcrypt.hashSync(formerBypass, 4))).toBe(true);
  });

  it.each([null, undefined, "", "not-a-hash", "$2b$invalid", 42, {}])(
    "fails closed for invalid stored hashes (%j)", async (hash) => {
      expect(await verifyPassword(formerBypass, hash)).toBe(false);
    },
  );

  it("rejects a bypass login before changing the password or creating a session", async () => {
    userModel.findByEmail.mockResolvedValue({ id: 99, password_hash: bcryptHash });
    expect(await login({ email: "member@example.test", password: formerBypass })).toBeNull();
    expect(userModel.updateUser).not.toHaveBeenCalled();
    expect(pool.execute).not.toHaveBeenCalled();
    expect(pool.query).not.toHaveBeenCalled();
  });
});
