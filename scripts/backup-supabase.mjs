#!/usr/bin/env node
/**
 * Automated Supabase → Local Server exact mirror backup.
 * Writes atomically to ~/backups/family-ledger/latest/:
 *   - snapshot.json.gz  (lossless full dump of all tables)
 *   - expenses.csv      (UTF-8 BOM, Excel / Google Sheets ready)
 *   - loans.csv         (UTF-8 BOM, Excel / Google Sheets ready)
 *   - manifest.json     (timestamp, row counts, SHA-256 checksum)
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const BACKUP_ROOT = process.env.FAMILY_LEDGER_BACKUP_DIR
  ? path.resolve(process.env.FAMILY_LEDGER_BACKUP_DIR)
  : path.join(os.homedir(), "backups", "family-ledger");
const LATEST_DIR = path.join(BACKUP_ROOT, "latest");
const LOG_FILE = path.join(BACKUP_ROOT, "backup.log");

const TABLES = [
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
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function csvCell(val) {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvCell(row[h])).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

async function fetchAllRows(supabase, table) {
  const pageSize = 1000;
  const all = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(from, from + pageSize - 1);
    if (error) {
      // Gracefully skip optional tables that haven't been migrated yet
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        /does not exist|schema cache/i.test(error.message || "")
      ) {
        return { rows: [], skipped: true };
      }
      throw new Error(`Failed reading ${table}: ${error.message}`);
    }
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return { rows: all, skipped: false };
}

function appendLog(line) {
  fs.mkdirSync(BACKUP_ROOT, { recursive: true });
  fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${line}\n`, "utf8");
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ""
  ).trim();

  if (!url || !serviceKey) {
    const msg = "ERROR: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local";
    appendLog(msg);
    console.error(msg);
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const startedAt = new Date().toISOString();
  const tablesData = {};
  const tableCounts = {};

  for (const table of TABLES) {
    const { rows, skipped } = await fetchAllRows(supabase, table);
    tablesData[table] = rows;
    tableCounts[table] = skipped ? "skipped" : rows.length;
  }

  // Build readable lookup maps for CSV export
  const ledgerMap = new Map(
    (tablesData.ledgers ?? []).map((l) => [l.id, l.name_zh || l.name_en || l.id])
  );
  const categoryMap = new Map(
    (tablesData.categories ?? []).map((c) => [c.id, `${c.icon || ""} ${c.name_zh || c.name_en || ""}`.trim()])
  );
  const profileMap = new Map(
    (tablesData.profiles ?? []).map((p) => [p.id, p.display_name || p.id])
  );

  const expensesCsvRows = (tablesData.expenses ?? []).map((e) => ({
    id: e.id,
    date: e.expense_date,
    ledger: ledgerMap.get(e.ledger_id) ?? e.ledger_id,
    category: categoryMap.get(e.category_id) ?? "",
    title: e.title || "",
    amount: e.amount,
    currency: e.currency,
    exchange_rate: e.exchange_rate,
    base_amount: e.base_amount,
    payment_method: e.payment_method || "cash",
    location: e.location || "",
    paid_by: profileMap.get(e.paid_by) ?? e.paid_by,
    note: e.note || "",
    installment: e.installment ? JSON.stringify(e.installment) : "",
    recurring: e.recurring ? JSON.stringify(e.recurring) : "",
    deleted_at: e.deleted_at || "",
  }));

  const loansCsvRows = (tablesData.loans ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    principal: l.principal,
    currency: l.currency,
    annual_rate: l.annual_rate,
    rate_changes: l.rate_changes ? JSON.stringify(l.rate_changes) : "",
    term_months: l.term_months,
    grace_months: l.grace_months,
    repayment_method: l.repayment_method,
    start_date: l.start_date,
    billing_day: l.billing_day,
    handling_fee: l.handling_fee,
    payment_method: l.payment_method || "cash",
    paid_by: profileMap.get(l.paid_by) ?? l.paid_by,
    is_shared: l.is_shared,
    note: l.note || "",
    deleted_at: l.deleted_at || "",
  }));

  const incomesCsvRows = (tablesData.incomes ?? []).map((inc) => ({
    id: inc.id,
    date: inc.income_date,
    income_type: inc.income_type,
    title: inc.title || "",
    payer: inc.payer || "",
    deposit_account: inc.deposit_account || "",
    received_by: profileMap.get(inc.received_by) ?? inc.received_by,
    currency: inc.currency,
    exchange_rate: inc.exchange_rate,
    base_amount_raw: inc.base_amount_raw,
    gross_amount: inc.gross_amount,
    net_amount: inc.net_amount,
    base_net_amount: inc.base_net_amount,
    earnings: inc.earnings ? JSON.stringify(inc.earnings) : "",
    deductions: inc.deductions ? JSON.stringify(inc.deductions) : "",
    recurring: inc.recurring ? JSON.stringify(inc.recurring) : "",
    is_shared: inc.is_shared,
    note: inc.note || "",
    deleted_at: inc.deleted_at || "",
  }));

  const snapshotObj = {
    version: 1,
    backedUpAt: startedAt,
    tables: tablesData,
  };
  const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(snapshotObj), "utf8"), {
    level: 9,
  });
  const sha256 = crypto.createHash("sha256").update(gzBuffer).digest("hex");

  const manifest = {
    backedUpAt: startedAt,
    tableCounts,
    snapshotSizeBytes: gzBuffer.length,
    snapshotSha256: sha256,
  };

  // Atomic directory swap so ~/backups/family-ledger/latest is never half-written
  fs.mkdirSync(BACKUP_ROOT, { recursive: true });
  const tmpDir = path.join(BACKUP_ROOT, `.tmp-${Date.now()}`);
  const prevDir = path.join(BACKUP_ROOT, `.prev-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });

  fs.writeFileSync(path.join(tmpDir, "snapshot.json.gz"), gzBuffer);
  fs.writeFileSync(
    path.join(tmpDir, "expenses.csv"),
    toCsv(
      [
        "id",
        "date",
        "ledger",
        "category",
        "title",
        "amount",
        "currency",
        "exchange_rate",
        "base_amount",
        "payment_method",
        "location",
        "paid_by",
        "note",
        "installment",
        "recurring",
        "deleted_at",
      ],
      expensesCsvRows
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(tmpDir, "loans.csv"),
    toCsv(
      [
        "id",
        "name",
        "principal",
        "currency",
        "annual_rate",
        "rate_changes",
        "term_months",
        "grace_months",
        "repayment_method",
        "start_date",
        "billing_day",
        "handling_fee",
        "payment_method",
        "paid_by",
        "is_shared",
        "note",
        "deleted_at",
      ],
      loansCsvRows
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(tmpDir, "incomes.csv"),
    toCsv(
      [
        "id",
        "date",
        "income_type",
        "title",
        "payer",
        "deposit_account",
        "received_by",
        "currency",
        "exchange_rate",
        "base_amount_raw",
        "gross_amount",
        "net_amount",
        "base_net_amount",
        "earnings",
        "deductions",
        "recurring",
        "is_shared",
        "note",
        "deleted_at",
      ],
      incomesCsvRows
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(tmpDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8"
  );

  if (fs.existsSync(LATEST_DIR)) {
    fs.renameSync(LATEST_DIR, prevDir);
  }
  fs.renameSync(tmpDir, LATEST_DIR);
  if (fs.existsSync(prevDir)) {
    fs.rmSync(prevDir, { recursive: true, force: true });
  }

  const summary = `OK -> ${LATEST_DIR} (${gzBuffer.length} bytes) counts=${JSON.stringify(tableCounts)}`;
  appendLog(summary);
  console.log(summary);
}

main().catch((err) => {
  const msg = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
  try {
    appendLog(msg);
  } catch {}
  console.error(msg);
  process.exit(1);
});
