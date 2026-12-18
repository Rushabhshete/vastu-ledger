import { randomBytes } from "node:crypto";

// Isolated, ephemeral keys for tests; production validation remains unchanged.
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString("hex");
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString("hex");
process.env.ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.GATEWAY_WEBHOOK_SECRET = "";
