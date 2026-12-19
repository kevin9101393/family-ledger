#!/usr/bin/env node
/**
 * Exact-to-the-minute push reminder trigger for local Linux server crontab.
 * Reads REMINDER_CRON_URL and CRON_SECRET from .env.local and pings
 * /api/cron/reminders every minute. Only logs errors or actual deliveries.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const LOG_DIR = path.join(os.homedir(), "backups", "family-ledger");
const LOG_FILE = path.join(LOG_DIR, "reminders.log");

function loadEnvLocal() {
  const envPath = path.join(PROJECT_ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

function appendLog(line) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${line}\n`, "utf8");
}

async function main() {
  loadEnvLocal();
  const rawUrl = process.env.REMINDER_CRON_URL?.trim();
  if (!rawUrl) {
    // Not configured yet — exit silently so cron doesn't spam logs
    return;
  }
  const url = rawUrl.endsWith("/api/cron/reminders")
    ? rawUrl
    : `${rawUrl.replace(/\/+$/, "")}/api/cron/reminders`;
  const secret = process.env.CRON_SECRET?.trim() || "";

  const headers = {};
  if (secret) {
    headers["Authorization"] = `Bearer ${secret}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { method: "GET", headers, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      appendLog(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      return;
    }
    try {
      const json = JSON.parse(text);
      if (json.sent > 0) {
        appendLog(`SENT ${json.sent} push(es) at ${json.now} (rules=${json.notifiedRules})`);
      }
    } catch {
      // ignore non-JSON body
    }
  } catch (err) {
    appendLog(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}

main();
