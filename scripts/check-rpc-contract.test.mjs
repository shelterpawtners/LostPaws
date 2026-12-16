import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";

test("reports an undeclared literal RPC with its source location", () => {
  const root = mkdtempSync(join(tmpdir(), "lostpaws-rpc-contract-"));
  try {
    const script = join(root, "scripts", "check-rpc-contract.mjs");
    const migrations = join(root, "supabase", "migrations");
    const src = join(root, "src", "nested");
    mkdirSync(join(root, "scripts"));
    mkdirSync(migrations, { recursive: true });
    mkdirSync(src, { recursive: true });

    copyFileSync(new URL("./check-rpc-contract.mjs", import.meta.url), script);
    writeFileSync(
      join(migrations, "20261216000000_contract.sql"),
      [
        "CREATE OR REPLACE FUNCTION public.EXISTING_RPC() RETURNS int LANGUAGE sql AS $$",
        "  -- CREATE FUNCTION public.fake_rpc()",
        "  SELECT 1;",
        "$$;",
        "-- CREATE FUNCTION public.fake_rpc()",
        "CREATE FUNCTION private.fake_rpc() RETURNS int LANGUAGE sql AS $$ SELECT 1; $$;",
      ].join("\n"),
    );
    const file = join(src, "client.ts");
    const existingCalls = [
      "// db.rpc('comment_only')",
      "const example = \"db.rpc('string_only')\";",
      "db?.rpc(",
      "  'existing_rpc',",
      ");",
      'db.rpc("existing_rpc");',
      "db.rpc(dynamicName);",
    ].join("\n");
    writeFileSync(file, existingCalls);

    const run = () =>
      spawnSync(process.execPath, [script], { encoding: "utf8" });
    const passing = run();
    assert.equal(passing.status, 0, passing.stderr);
    assert.match(passing.stdout, /\b2 literal calls\b/);

    writeFileSync(file, existingCalls + '\nawait db.rpc("fake_rpc");\n');
    const failing = run();
    assert.equal(failing.status, 1);
    assert.equal(
      failing.stderr.trim(),
      'src/nested/client.ts:8: no public migration declaration for RPC "fake_rpc"',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
