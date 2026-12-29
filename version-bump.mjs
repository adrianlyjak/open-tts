import { readFileSync, writeFileSync } from "node:fs";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const bumpStyle = process.argv[2] || "patch";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const parts = pkg.version.split(/[.-]/g);

let nextVersion;
if (bumpStyle === "major") {
  nextVersion = `${Number.parseInt(parts[0], 10) + 1}.0.0`;
} else if (bumpStyle === "minor") {
  nextVersion = `${parts[0]}.${Number.parseInt(parts[1], 10) + 1}.0`;
} else if (bumpStyle === "patch") {
  nextVersion = `${parts[0]}.${parts[1]}.${Number.parseInt(parts[2], 10) + 1}`;
} else if (bumpStyle === "specified" && process.argv[3]) {
  nextVersion = process.argv[3].replace(/^v/, "");
} else {
  throw new Error(`Unsupported bump style: ${bumpStyle}`);
}

if (!SEMVER_RE.test(nextVersion)) {
  throw new Error(`Invalid semver version: ${nextVersion}`);
}

for (const file of ["package.json", "web/package.json"]) {
  const json = JSON.parse(readFileSync(file, "utf8"));
  json.version = nextVersion;
  writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
}

console.log(nextVersion);
