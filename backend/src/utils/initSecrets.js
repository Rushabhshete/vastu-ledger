import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const destination = path.join(backendRoot, ".env");
// Never rotate an existing encryption key: doing so can make stored data unreadable.
if (fs.existsSync(destination)) {
  console.error("Existing backend/.env preserved. Configure keys manually; encryption key changes require data migration.");
  process.exitCode = 1;
} else {
  let content = fs.readFileSync(path.join(backendRoot, ".env.example"), "utf8");
  for (const name of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "ENCRYPTION_KEY"]) {
    content = content.replace(new RegExp(`^${name}=.*$`, "m"), `${name}=${randomBytes(32).toString("hex")}`);
  }
  fs.writeFileSync(destination, content, { flag: "wx", mode: 0o600 });
  console.log("Created ignored backend/.env with independent random secrets. Set DB_PASSWORD locally before starting.");
}
