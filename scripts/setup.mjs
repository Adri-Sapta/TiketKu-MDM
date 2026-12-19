// One-command local setup: .env, database schema, seed data.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  const env = readFileSync(".env", "utf8").replace(
    "change-me-to-a-long-random-string-at-least-32-chars",
    randomBytes(32).toString("hex")
  );
  writeFileSync(".env", env);
  console.log("Created .env with a fresh BETTER_AUTH_SECRET.");
}

mkdirSync("data/uploads", { recursive: true });
run("npx drizzle-kit push --force");
run("npx tsx --env-file-if-exists=.env scripts/seed.ts");
console.log("\nSetup done. Start the app with: npm run dev");
