import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const TESTS_DIR = path.join(REPO_ROOT, "tests");

function discoverTests() {
  if (!fs.existsSync(TESTS_DIR)) {
    return [];
  }
  return fs
    .readdirSync(TESTS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
    .map((entry) => path.join(TESTS_DIR, entry.name))
    .sort((a, b) => a.localeCompare(b));
}

function main() {
  const testFiles = discoverTests();
  if (testFiles.length === 0) {
    console.error(`No test files matching tests/*.test.mjs found in ${TESTS_DIR}`);
    return 1;
  }

  console.log(`Running ${testFiles.length} test suite(s) via node --test...`);
  for (const file of testFiles) {
    console.log(`  - ${path.relative(REPO_ROOT, file)}`);
  }

  const result = spawnSync(process.execPath, ["--test", ...testFiles], {
    cwd: REPO_ROOT,
    stdio: "inherit",
    env: process.env,
  });

  if (result.error) {
    console.error("Failed to invoke node --test:", result.error.message);
    return 1;
  }

  return result.status ?? 1;
}

process.exitCode = main();
