import { spawn } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
const version = packageJson.version;
if (typeof version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
  throw new Error("package.json must define a stable MAJOR.MINOR.PATCH version");
}
const checks = [
  ["unit tests", "npm", ["run", "test:unit"]],
  ["lint", "npm", ["run", "lint"]],
  ["documentation audit", "npm", ["run", "audit:docs"]],
  ["dependency audit (including build tools)", "npm", ["audit"]],
  ["extension build", "npm", ["run", "build"]],
  ["source and archive validation", "npm", ["run", "validate"]],
  ["release asset verification", process.execPath, ["scripts/run-python.cjs", "scripts/release_assets.py", "dist", version, "--write"]],
  ["archive validator negative tests", "npm", ["run", "test:archives"]],
  // addons-linter comes from a small, integrity-pinned lockfile of its own
  // (tools/amo-linter) so it is not fetched from the registry unpinned at test
  // time, while its dev-only dependency tree stays out of the root npm audit.
  ["AMO linter toolchain install", "npm", ["ci", "--prefix", "tools/amo-linter", "--no-audit", "--no-fund"]],
  ["AMO validation (Firefox)", process.execPath, [path.join(repoRoot, "tools", "amo-linter", "node_modules", "addons-linter", "bin", "addons-linter"), "--warnings-as-errors", `dist/koalashot-firefox-${version}.zip`]],
];

function runCheck([label, command, args]) {
  return new Promise((resolve, reject) => {
    console.log(`\n==> ${label}`);
    const useNodeCli = process.platform === "win32" && ["npm", "npx"].includes(command);
    const executable = useNodeCli ? process.execPath : command;
    const childArgs = useNodeCli
      ? [path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", `${command}-cli.js`), ...args]
      : args;
    const child = spawn(executable, childArgs, {
      cwd: repoRoot,
      env: { ...process.env },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${label} failed with exit code ${code}`));
      }
    });
  });
}

for (const check of checks) {
  await runCheck(check);
}

console.log("\nRelease verification passed");
