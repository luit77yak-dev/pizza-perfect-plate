import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

test("exact Food archived transport preserves native receiver, rejects redirect and invalid JWT", async () => {
  const root = mkdtempSync(join(tmpdir(), "neroxa-food-auth-"));
  const original = globalThis.fetch;
  try {
    const records = readFileSync("audits/runtime-integration/sources.ndjson", "utf8").trim().split("\n").map(JSON.parse);
    for (const r of records) {
      assert.equal(createHash("sha256").update(r.content).digest("hex"), r.sha256);
      if (!/^(admin|worker)\/[a-z0-9.-]+\.mjs$/.test(r.path) || r.path.endsWith(".test.mjs")) continue;
      mkdirSync(join(root, r.path.split("/")[0]), { recursive: true });
      writeFileSync(join(root, r.path), r.content);
    }
    const { authGetUser } = await import(pathToFileURL(join(root,"worker/composition.mjs")).href);
    let status = 302;
    let calls = 0;
    globalThis.fetch = async function (url, init) {
      assert.equal(this, globalThis);
      assert.equal(url, "https://iefaoaqzltvpfabyeelj.supabase.co/auth/v1/user");
      assert.equal(init.redirect, "manual");
      assert.equal(init.cache, "no-store");
      assert.equal(init.headers.Authorization, "Bearer synthetic");
      calls++;
      return new Response(null, { status });
    };
    const get = authGetUser({ publicKey:"sb_publishable_mock" });
    await assert.rejects(get("synthetic"), { message:"AUTH_REMOTE_REDIRECT" });
    status=401;
    await assert.rejects(get("synthetic"), { message:"AUTH_REMOTE_DENIED" });
    assert.equal(calls,2);
  } finally {
    globalThis.fetch = original;
    rmSync(root,{recursive:true,force:true});
  }
});
