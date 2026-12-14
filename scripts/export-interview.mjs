import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const WRANGLER_BIN = path.join(REPO_ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
const DB_NAME = "akaki-interviewer-db";
const DEFAULT_EXPORT_DIR = path.join(REPO_ROOT, "exports");

function printUsage() {
  console.log(`Usage:
  npm run export:list
  npm run export:latest
  npm run export -- <interview-id>
  npm run export:remote:list
  npm run export:remote:latest
  npm run export:remote -- <interview-id>
  node scripts/export-interview.mjs <interview-id> [--remote] [--out path/to/file.txt]`);
}

function escapeSqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function queryD1(sql, { remote = false } = {}) {
  if (!fs.existsSync(WRANGLER_BIN)) {
    throw new Error("Local wrangler binary not found. Run npm install first.");
  }

  const targetFlag = remote ? "--remote" : "--local";
  const stdout = execFileSync(
    process.execPath,
    [WRANGLER_BIN, "d1", "execute", DB_NAME, targetFlag, "--json", "--command", sql],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  // Wrangler may emit notices before or after JSON; locate the outer JSON array/object safely.
  const jsonStart = stdout.indexOf("[");
  const jsonEnd = stdout.lastIndexOf("]");
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd < jsonStart) {
    throw new Error(`Unexpected output from wrangler d1 execute:\n${stdout}`);
  }

  const parsed = JSON.parse(stdout.slice(jsonStart, jsonEnd + 1));
  const firstResult = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!firstResult?.success) {
    throw new Error(`${remote ? "Remote" : "Local"} D1 query did not succeed.`);
  }

  return Array.isArray(firstResult.results) ? firstResult.results : [];
}

function listInterviews(options) {
  const rows = queryD1(`
    SELECT
      i.id AS id,
      i.created_at AS started_at,
      COUNT(m.id) AS message_count,
      (SELECT COUNT(*) FROM teacher_list_entries t WHERE t.interview_id = i.id) AS teacher_count,
      (SELECT COUNT(*) FROM interview_reports r WHERE r.interview_id = i.id) AS report_count,
      MAX(m.created_at) AS last_message_at
    FROM interviews i
    LEFT JOIN messages m ON m.interview_id = i.id
    GROUP BY i.id, i.created_at
    ORDER BY COALESCE(MAX(m.created_at), i.created_at) DESC;
  `, options);

  const locationLabel = options.remote ? "remote" : "local";
  if (rows.length === 0) {
    console.log(`No saved interviews found in ${locationLabel} D1.`);
    return;
  }

  console.log(`Saved ${locationLabel} interviews (${rows.length}):\n`);
  for (const row of rows) {
    console.log(`- ID: ${row.id}`);
    console.log(`  Started:  ${row.started_at}`);
    console.log(`  Updated:  ${row.last_message_at || row.started_at}`);
    console.log(`  Messages: ${row.message_count}`);
    console.log(`  Teachers: ${row.teacher_count}`);
    console.log(`  Reports:  ${row.report_count}`);
  }
}

function findLatestInterviewId(options) {
  const rows = queryD1(`
    SELECT i.id AS id
    FROM interviews i
    LEFT JOIN messages m ON m.interview_id = i.id
    GROUP BY i.id, i.created_at
    ORDER BY COALESCE(MAX(m.created_at), i.created_at) DESC
    LIMIT 1;
  `, options);

  if (rows.length === 0) {
    throw new Error(
      `No saved interviews found in ${options.remote ? "remote" : "local"} D1.`,
    );
  }

  return rows[0].id;
}

function exportInterview(interviewId, customOutPath, options) {
  const safeSqlId = escapeSqlString(interviewId);
  const interviews = queryD1(
    `SELECT id, created_at FROM interviews WHERE id = ${safeSqlId} LIMIT 1;`,
    options,
  );

  if (interviews.length === 0) {
    throw new Error(
      `Interview "${interviewId}" was not found in ${options.remote ? "remote" : "local"} D1.`,
    );
  }

  const messages = queryD1(`
    SELECT role, text, created_at
    FROM messages
    WHERE interview_id = ${safeSqlId}
    ORDER BY id ASC;
  `, options);

  const teachers = queryD1(`
    SELECT teacher_name, subjects, created_at
    FROM teacher_list_entries
    WHERE interview_id = ${safeSqlId}
    ORDER BY id ASC;
  `, options);

  const reports = queryD1(`
    SELECT is_partial, missing_topics_json, report_text, created_at
    FROM interview_reports
    WHERE interview_id = ${safeSqlId}
    ORDER BY id DESC
    LIMIT 1;
  `, options);

  const interview = interviews[0];
  const latestReport = reports[0] || null;
  const lines = [
    "Akaki Adventist School — Requirements Interview",
    `Interview ID: ${interview.id}`,
    `Started: ${interview.created_at}`,
    `Exported: ${new Date().toISOString()}`,
    `Messages: ${messages.length}`,
    `Confirmed Teachers: ${teachers.length}`,
    `Saved Final Report: ${latestReport ? "Yes" : "No"}`,
    "============================================================",
    "",
    "FINAL REPORT",
    "------------",
  ];

  if (!latestReport) {
    lines.push("(No final report generated yet)");
  } else {
    let missingTopics = [];
    try {
      const parsed = JSON.parse(latestReport.missing_topics_json || "[]");
      if (Array.isArray(parsed)) {
        missingTopics = parsed;
      }
    } catch {
      missingTopics = [];
    }

    lines.push("Label: AI draft - to be checked by the Principal");
    lines.push(
      `Status: ${latestReport.is_partial ? "Partial Report (sessions not finished)" : "Complete Report"}`,
    );
    lines.push(`Generated: ${latestReport.created_at}`);
    if (missingTopics.length > 0) {
      lines.push("Missing Topics:");
      missingTopics.forEach((topic) => {
        lines.push(`- ${topic}`);
      });
    }
    lines.push("");
    lines.push(String(latestReport.report_text ?? "").replace(/\r?\n/g, "\r\n"));
  }

  lines.push("");
  lines.push("CONFIRMED TEACHER LIST");
  lines.push("----------------------");

  if (teachers.length === 0) {
    lines.push("(No teacher list entries saved)");
  } else {
    teachers.forEach((teacher, idx) => {
      lines.push(`${idx + 1}. ${teacher.teacher_name} — ${teacher.subjects}`);
    });
  }

  lines.push("");
  lines.push("CONVERSATION TRANSCRIPT");
  lines.push("-----------------------");
  lines.push("");

  for (const msg of messages) {
    const speaker = msg.role === "user" ? "Principal" : "Interviewer";
    const normalizedText = String(msg.text ?? "").replace(/\r?\n/g, "\r\n");
    lines.push(`[${msg.created_at}] ${speaker}:`);
    lines.push(normalizedText);
    lines.push("");
  }

  const safeFilename = `${interview.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
  const outPath = customOutPath
    ? path.resolve(process.cwd(), customOutPath)
    : path.join(DEFAULT_EXPORT_DIR, `interview-${safeFilename}`);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // Prepend UTF-8 BOM (\uFEFF) and use CRLF so Windows Notepad and PowerShell display Amharic properly.
  const fileContent = `\uFEFF${lines.join("\r\n")}`;
  fs.writeFileSync(outPath, fileContent, "utf8");

  console.log(`Exported ${messages.length} message(s) to: ${outPath}`);
}

function parseArgs(argv) {
  const args = {
    list: false,
    latest: false,
    remote: false,
    interviewId: "",
    out: "",
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--list" || arg === "-l") {
      args.list = true;
    } else if (arg === "--latest") {
      args.latest = true;
    } else if (arg === "--remote" || arg === "-r") {
      args.remote = true;
    } else if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--out" || arg === "-o") {
      i += 1;
      if (!argv[i]) {
        throw new Error("--out requires a file path.");
      }
      args.out = argv[i];
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (!args.interviewId && arg === "list") {
      args.list = true;
    } else if (!args.interviewId && arg === "latest") {
      args.latest = true;
    } else if (!args.interviewId) {
      args.interviewId = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }

  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || (!args.list && !args.latest && !args.interviewId)) {
    printUsage();
    process.exit(args.help ? 0 : 1);
  }

  const options = { remote: args.remote };

  if (args.list) {
    listInterviews(options);
    return;
  }

  const targetId = args.latest
    ? findLatestInterviewId(options)
    : args.interviewId;
  exportInterview(targetId, args.out, options);
}

try {
  main();
} catch (err) {
  console.error(`Export failed: ${err?.message || err}`);
  process.exit(1);
}
