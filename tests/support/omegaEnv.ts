import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Omega reads these from the process environment. Tests get their own store key and home, so no test
// writes ~/.omega, and no trace leaves the machine even when .env holds Future AGI keys.
const home = mkdtempSync(join(tmpdir(), "geranos-omega-home-"));
process.on("exit", () => rmSync(home, { recursive: true, force: true }));
process.env.OMEGA_HOME = home;
process.env.OMEGA_STORE_KEY = randomBytes(32).toString("base64");
process.env.OMEGA_TELEMETRY = "0";
for (const name of [
  "FI_API_KEY",
  "FI_SECRET_KEY",
  "OMEGA_TRACE_FILE",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
])
  delete process.env[name];
