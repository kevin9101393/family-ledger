#!/usr/bin/env node
/**
 * Restore a snapshot.json.gz created by scripts/backup-supabase.mjs back to Supabase.
 * Safe dry-run by default; pass --apply to actually upsert rows in FK-safe order.
 *
 * Usage:
 *   node scripts/restore-supabase.mjs ~/backups/family-ledger/latest/snapshot.json.gz
 *   node scripts/restore-supabase.mjs ~/backups/family-ledger/latest/snapshot.json.gz --apply
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const RESTORE_ORDER = [
  "families",
  "profiles",
  "family_members",
  "ledgers",
  "categories",
  "expenses",
  "loans",
  "incomes",
  "income_templates",
  "item_comments",
  "push_subscriptions",
];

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

async function main() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => !a.startsWith("--"));
  const apply = args.includes("--apply");

  if (!fileArg) {
    console.error("Usage: node scripts/restore-supabase.mjs <path-to-snapshot.json.gz> [--apply]");
    process.exit(1);
  }

  const resolved = path.resolve(fileArg);
  const rawBuf = fs.readFileSync(resolved);
  const jsonText = resolved.endsWith(".gz")
    ? zlib.gunzipSync(rawBuf).toString("utf8")
    : rawBuf.toString("utf8");
  const snapshot = JSON.parse(jsonText);

  console.log(`Snapshot timestamp: ${snapshot.backedUpAt}`);
  for (const table of RESTORE_ORDER) {
    const rows = snapshot.tables?.[table] ?? [];
    console.log(`  - ${table}: ${rows.length} rows`);
  }

  if (!apply) {
    console.log("\nDry run complete. Re-run with --apply to upsert rows into Supabase.");
    return;
  }

  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ""
  ).trim();
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  for (const table of RESTORE_ORDER) {
    const rows = snapshot.tables?.[table] ?? [];
    if (rows.length === 0) continue;
    const chunkSize = 200;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const batch = rows.slice(i, i + chunkSize);
      const { error } = await supabase.from(table).upsert(batch);
      if (error) {
        throw new Error(`Failed restoring ${table}: ${error.message}`);
      }
    }
    console.log(`Restored ${table}: ${rows.length} rows`);
  }
  console.log("Restore complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
