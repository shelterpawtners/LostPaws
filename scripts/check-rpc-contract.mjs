import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const migrations = join(root, "supabase", "migrations");
const src = join(root, "src");

// Match the app's direct literal calls. Dynamic names and signatures are
// outside this check. Consume comments and quoted text before looking for calls.
const rpcCalls =
  /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\.\s*rpc\s*(?:\?\.\s*)?\(\s*(["'`])([^"'`\r\n]+)\1\s*(?=[,)])/g;

// Only CREATE statements count as declarations. Skip comments and SQL bodies
// so examples or text embedded in a function cannot satisfy the contract.
const definitions =
  /--[^\r\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|(\$(?:[a-z_][a-z_0-9]*)?\$)[\s\S]*?\1|\bcreate\s+(?:or\s+replace\s+)?function\s+(?:public|"public")\s*\.\s*(?:"([^"]+)"|([a-z_][a-z_0-9]*))\s*\(/gi;

const declared = new Set();
for (const file of readdirSync(migrations, { withFileTypes: true })) {
  if (!file.isFile() || !file.name.endsWith(".sql")) continue;

  const sql = readFileSync(join(migrations, file.name), "utf8");
  for (const [, , quoted, unquoted] of sql.matchAll(definitions)) {
    if (quoted ?? unquoted) declared.add(quoted ?? unquoted.toLowerCase());
  }
}

const sourcePaths = readdirSync(src, { recursive: true, withFileTypes: true })
  .filter((file) => file.isFile() && /\.[jt]sx?$/.test(file.name))
  .map((file) => join(file.parentPath, file.name))
  .sort();

let calls = 0;
let missing = 0;
for (const path of sourcePaths) {
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(rpcCalls)) {
    const name = match[2];
    if (!name || (match[1] === "`" && name.includes("${"))) continue;

    calls++;
    if (declared.has(name)) continue;

    const line = source.slice(0, match.index).split("\n").length;
    const file = relative(root, path).replaceAll("\\", "/");
    console.error(
      `${file}:${line}: no public migration declaration for RPC "${name}"`,
    );
    missing++;
  }
}

if (missing) process.exitCode = 1;
else console.log(`RPC contract: PASS (${calls} literal calls)`);
