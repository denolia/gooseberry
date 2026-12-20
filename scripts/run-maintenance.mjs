import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { "dry-run": { type: "boolean" }, verbose: { type: "boolean" } },
});
const root = join(import.meta.dirname, "..");
const directory = "harness/maintenance";
const shared = readPrompt("harness/maintenance.md");
const prompts = readdirSync(join(root, directory), { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
  .map((entry) => entry.name)
  .sort();

if (prompts.length === 0) {
  console.error(`No maintenance prompts found in ${directory}.`);
  process.exitCode = 1;
} else if (values["dry-run"]) {
  for (const name of prompts) console.log(join(directory, name));
} else {
  runChecks();
}

function runChecks() {
  const report = "harness/reports/latest.md";
  mkdirSync(join(root, "harness/reports"), { recursive: true });
  const started = new Date().toISOString();
  const sections = [];
  function save(status) {
    writeFileSync(
      join(root, report),
      `# Maintenance report\n\n${started} · ${status}\n\n${sections.join("\n\n")}\n`,
    );
  }

  for (const [index, name] of prompts.entries()) {
    const file = join(directory, name);
    console.log(`[${index + 1}/${prompts.length}] ${name}`);
    save(`Running ${name}`);
    try {
      const check = readPrompt(file);
      const title = check.match(/^# (.+)/)?.[1] ?? name;
      const summary = runCodex(`${shared}\n\n${check}\n`);
      sections.push(`## ${title}\n\n${summary}`);
    } catch (error) {
      const skipped = prompts.slice(index + 1);
      sections.push(`## Failed — ${name}\n\n${error.message}`);
      if (skipped.length) sections.push(`**Skipped** — ${skipped.join(", ")}`);
      save(`Stopped after ${index} of ${prompts.length} checks completed`);
      console.error(error.message);
      process.exitCode ||= 1;
      break;
    }
  }
  if (!process.exitCode) save(`Completed all ${prompts.length} checks`);
  console.log(`Report: ${report}`);
}

function runCodex(prompt) {
  const temp = mkdtempSync(join(tmpdir(), "gooseberry-maintenance-"));
  const output = join(temp, "summary.md");
  const stream = values.verbose ? "inherit" : "ignore";
  try {
    const result = spawnSync(
      "codex",
      [
        "--search",
        "exec",
        "--approve-for-me",
        "--ephemeral",
        "--output-last-message",
        output,
        "-",
      ],
      { cwd: root, input: prompt, stdio: ["pipe", stream, stream] },
    );
    if (result.error?.code === "ENOENT") {
      throw new Error("Install the Codex CLI and make sure codex is on PATH.");
    }
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      const reason = result.signal ?? `exit ${result.status}`;
      throw new Error(
        `Codex stopped (${reason}). Run with --verbose for details.`,
      );
    }
    const summary = existsSync(output) && readFileSync(output, "utf8").trim();
    if (!summary)
      throw new Error(
        "Codex returned no summary. Run with --verbose for details.",
      );
    return summary;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function readPrompt(file) {
  const text = readFileSync(join(root, file), "utf8").trimEnd();
  if (!text) throw new Error(`Empty maintenance prompt in ${file}.`);
  return text;
}
