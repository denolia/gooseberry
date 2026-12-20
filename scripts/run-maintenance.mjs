import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { "dry-run": { type: "boolean" } } });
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
}

for (const name of prompts) {
  const file = join(directory, name);
  console.log(`\n## ${file}`);
  if (values["dry-run"]) continue;

  const prompt = `${shared}\n\n${readPrompt(file)}\n`;
  const result = spawnSync(
    "codex",
    ["--search", "exec", "--approve-for-me", "--ephemeral", "-"],
    { cwd: root, input: prompt, stdio: ["pipe", "inherit", "inherit"] },
  );
  if (result.status !== 0) {
    const reason =
      result.error?.code === "ENOENT"
        ? "Install the Codex CLI and make sure codex is on PATH."
        : (result.error?.message ?? result.signal ?? `exit ${result.status}`);
    console.error(`Maintenance stopped at ${file} (${reason}).`);
    process.exitCode = result.status ?? 1;
    break;
  }
}

function readPrompt(file) {
  const text = readFileSync(join(root, file), "utf8").trimEnd();
  if (!text) throw new Error(`Empty maintenance prompt in ${file}.`);
  return text;
}
