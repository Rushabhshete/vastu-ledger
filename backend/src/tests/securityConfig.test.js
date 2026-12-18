import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateSecurity } from "../config/validateSecurity.js";
const valid = () => ({ JWT_ACCESS_SECRET: randomBytes(32).toString("hex"),
  JWT_REFRESH_SECRET: randomBytes(32).toString("hex"), ENCRYPTION_KEY: randomBytes(32).toString("hex") });

describe("Required security configuration", () => {
  it("accepts independent random keys", () => {
    const config = validateSecurity(valid());
    expect(config.encryption.key.length).toBe(32);
    expect(config.jwt.accessExpiresIn).toBe("15m");
  });
  it.each(["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "ENCRYPTION_KEY"])("rejects missing %s", name => {
    const env = valid(); delete env[name];
    expect(() => validateSecurity(env)).toThrow(name);
  });
  it.each(["dev-access-secret-change-me!!", "change-me-access-secret-min-32-chars!!", "x".repeat(64), "short"])("rejects unsafe signing secret %s", value => {
    expect(() => validateSecurity({ ...valid(), JWT_ACCESS_SECRET: value })).toThrow("JWT_ACCESS_SECRET");
  });
  it("rejects identical access and refresh secrets", () => {
    const env = valid(); env.JWT_REFRESH_SECRET = env.JWT_ACCESS_SECRET;
    expect(() => validateSecurity(env)).toThrow("JWT_REFRESH_SECRET");
  });
  it.each(["0123456789abcdef".repeat(4), "0".repeat(64), "z".repeat(64), "abcd"])("rejects malformed or known encryption key %s", value => {
    expect(() => validateSecurity({ ...valid(), ENCRYPTION_KEY: value })).toThrow("ENCRYPTION_KEY");
  });
  it("requires a database password in production", () => {
    expect(() => validateSecurity({ ...valid(), NODE_ENV: "production" })).toThrow("DB_PASSWORD");
    expect(() => validateSecurity({ ...valid(), NODE_ENV: "production", DB_PASSWORD: "configured-locally" })).not.toThrow();
  });
  it("requires independent signing secrets for an enabled webhook", () => {
    const env = valid(); env.GATEWAY_WEBHOOK_SECRET = env.JWT_ACCESS_SECRET;
    expect(() => validateSecurity(env)).toThrow("GATEWAY_WEBHOOK_SECRET");
  });
  it("does not include rejected secret values in configuration errors", () => {
    const value = "private-but-too-short";
    try { validateSecurity({ ...valid(), JWT_ACCESS_SECRET: value }); } catch (error) {
      expect(error.message).not.toContain(value);
    }
  });
  it("cannot import API security with missing keys even if a local env file exists", () => {
    const moduleUrl = new URL("../config/security.js", import.meta.url).href;
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(moduleUrl)})`], {
      env: { ...process.env, JWT_ACCESS_SECRET: "", JWT_REFRESH_SECRET: "", ENCRYPTION_KEY: "" }, encoding: "utf8",
    });
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain("Invalid security configuration: JWT_ACCESS_SECRET");
  });
});

describe("Fresh install secret initialization", () => {
  it("writes valid keys privately and refuses to overwrite existing configuration", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vastu-secrets-test-"));
    try {
      const scripts = path.join(root, "src", "utils"); fs.mkdirSync(scripts, { recursive: true });
      const script = path.join(scripts, "initSecrets.mjs");
      fs.copyFileSync(fileURLToPath(new URL("../utils/initSecrets.js", import.meta.url)), script);
      fs.copyFileSync(fileURLToPath(new URL("../../.env.example", import.meta.url)), path.join(root, ".env.example"));
      const child = spawnSync(process.execPath, [script], { encoding: "utf8" });
      expect(child.status).toBe(0);
      const content = fs.readFileSync(path.join(root, ".env"), "utf8");
      const env = Object.fromEntries(content.split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line)).map(line => {
        const index = line.indexOf("="); return [line.slice(0, index), line.slice(index + 1)];
      }));
      expect(() => validateSecurity(env)).not.toThrow();
      expect(child.stdout).not.toContain(env.ENCRYPTION_KEY);
      const again = spawnSync(process.execPath, [script], { encoding: "utf8" });
      expect(again.status).toBe(1);
      expect(fs.readFileSync(path.join(root, ".env"), "utf8")).toBe(content);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
