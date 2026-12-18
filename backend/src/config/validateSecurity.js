const invalid = name => {
  throw new Error(`Invalid security configuration: ${name}. Configure a unique secret; see backend/.env.example.`);
};

function signingSecret(env, name) {
  const value = env[name];
  if (typeof value !== "string" || value.trim() !== value || value.length < 32 ||
      /change[-_ ]?me|placeholder|example|dev-access-secret|dev-refresh-secret/i.test(value) ||
      new Set(value).size < 10) invalid(name);
  return value;
}

/** Validate before tokens are accepted or encrypted fields are accessed. No fallback keys. */
export function validateSecurity(env) {
  const accessSecret = signingSecret(env, "JWT_ACCESS_SECRET");
  const refreshSecret = signingSecret(env, "JWT_REFRESH_SECRET");
  if (accessSecret === refreshSecret) invalid("JWT_REFRESH_SECRET (must differ from JWT_ACCESS_SECRET)");
  const key = env.ENCRYPTION_KEY;
  if (typeof key !== "string" || !/^[a-f0-9]{64}$/i.test(key) ||
      new Set(key.toLowerCase()).size < 10 || /^(0123456789abcdef){4}$/i.test(key)) invalid("ENCRYPTION_KEY");
  if (env.GATEWAY_WEBHOOK_SECRET) {
    const webhookSecret = signingSecret(env, "GATEWAY_WEBHOOK_SECRET");
    if (webhookSecret === accessSecret || webhookSecret === refreshSecret || webhookSecret === key) {
      invalid("GATEWAY_WEBHOOK_SECRET (must be independent)");
    }
  }
  if (env.NODE_ENV === "production" && (!env.DB_PASSWORD || !env.DB_PASSWORD.trim())) invalid("DB_PASSWORD");
  return {
    jwt: { accessSecret, refreshSecret, accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN || "15m",
      refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN || "7d" },
    encryption: { key: Buffer.from(key, "hex"), algorithm: "aes-256-gcm" },
  };
}
