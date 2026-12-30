import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const tmpDir = fs.mkdtempSync(path.join(rootDir, "node_modules", ".paseo-host-sidebar-test-"));
process.once("exit", () => fs.rmSync(tmpDir, { recursive: true, force: true }));
const outDir = path.join(tmpDir, "out");
const tsconfigPath = path.join(tmpDir, "tsconfig.json");

fs.writeFileSync(
  tsconfigPath,
  JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      types: ["node"],
      skipLibCheck: true,
      esModuleInterop: true,
      outDir,
    },
    files: [path.join(rootDir, "shared", "host-sidebar.ts")],
  }),
  "utf8",
);

const tscJs = path.join(rootDir, "node_modules", "typescript", "bin", "tsc");
execFileSync(process.execPath, [tscJs, "-p", tsconfigPath], { stdio: "inherit" });

const mod = await import(pathToFileURL(path.join(outDir, "host-sidebar.js")).href);

test("resolveOrderedHosts merges configured and discovered hosts with online hosts first", () => {
  const configured = [
    { serverId: "srv_laptop", label: "노트북", status: "offline" },
    { serverId: "srv_home", label: "집 PC", status: "online" },
    { serverId: "srv_office", label: "회사 PC", status: "online" },
  ];
  const ordered = mod.resolveOrderedHosts(configured, ["srv_home", "srv_extra123456"]);
  assert.deepEqual(
    ordered.map((h) => h.serverId),
    ["srv_home", "srv_office", "srv_extra123456", "srv_laptop"],
  );
  assert.equal(ordered[2].label, "extra123");

  const unreachable = [
    { serverId: "srv_a", label: "A", status: "error" },
    { serverId: "srv_b", label: "B", status: "connecting" },
    { serverId: "srv_c", label: "C", status: "online" },
  ];
  assert.deepEqual(
    mod.resolveOrderedHosts(unreachable, []).map((h) => h.serverId),
    ["srv_c", "srv_a", "srv_b"],
  );
});

test("compareWorkspaces prioritizes needs_input > failed > running > pinned > recent done", () => {
  const items = [
    {
      name: "old-done",
      title: "Old Done",
      indicator: "done",
      pinnedAt: null,
      lastPromptAt: "2026-12-20T00:00:00.000Z",
      statusEnteredAt: null,
      createdAt: null,
    },
    {
      name: "running-ws",
      title: "Running Task",
      indicator: "running",
      pinnedAt: null,
      lastPromptAt: "2026-12-25T00:00:00.000Z",
      statusEnteredAt: null,
      createdAt: null,
    },
    {
      name: "pinned-done",
      title: "Pinned Done",
      indicator: "done",
      pinnedAt: "2026-12-22T00:00:00.000Z",
      lastPromptAt: "2026-12-21T00:00:00.000Z",
      statusEnteredAt: null,
      createdAt: null,
    },
    {
      name: "input-ws",
      title: "Needs Approval",
      indicator: "needs_input",
      pinnedAt: null,
      lastPromptAt: "2026-12-24T00:00:00.000Z",
      statusEnteredAt: null,
      createdAt: null,
    },
    {
      name: "recent-done",
      title: "Recent Done",
      indicator: "done",
      pinnedAt: null,
      lastPromptAt: "2026-12-29T00:00:00.000Z",
      statusEnteredAt: null,
      createdAt: null,
    },
  ];

  items.sort(mod.compareWorkspaces);
  assert.deepEqual(
    items.map((x) => x.name),
    ["input-ws", "running-ws", "pinned-done", "recent-done", "old-done"],
  );
});

test("getHostStatGroupKeys and computeHostLiveCounts calculate tones accurately", () => {
  const counts = new Map();
  const sample = [
    { hostId: "srv_a", indicator: "needs_input" },
    { hostId: "srv_a", indicator: "running" },
    { hostId: "srv_a", indicator: "done" },
    { hostId: "srv_b", indicator: "failed" },
  ];
  for (const ws of sample) {
    for (const key of mod.getHostStatGroupKeys(ws)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  const hostA = mod.computeHostLiveCounts("srv_a", counts);
  assert.equal(hostA.totalCount, 3);
  assert.equal(hostA.attentionCount, 1);
  assert.equal(hostA.runningCount, 1);
  assert.equal(hostA.badgeTone, "warning");

  const hostB = mod.computeHostLiveCounts("srv_b", counts);
  assert.equal(hostB.totalCount, 1);
  assert.equal(hostB.failedCount, 1);
  assert.equal(hostB.badgeTone, "danger");
});

test("matchesWorkspaceFilter filters background, archiving, onlyActive, and search queries", () => {
  const ws = {
    background: false,
    archivingAt: null,
    indicator: "done",
    title: "화면 테스트",
    name: "ui-test",
    projectDisplayName: "sample-project",
    branch: "main",
    directory: "C:\\sample-project",
    labels: ["sample"],
  };

  assert.equal(
    mod.matchesWorkspaceFilter(ws, { searchQuery: "화면", onlyActive: false }),
    true,
  );
  assert.equal(
    mod.matchesWorkspaceFilter(ws, { searchQuery: "home-pc", onlyActive: false, hostLabel: "HOME-PC" }),
    true,
  );
  assert.equal(
    mod.matchesWorkspaceFilter(ws, { searchQuery: "", onlyActive: true }),
    false,
  );
  assert.equal(
    mod.matchesWorkspaceFilter({ ...ws, background: true }, { searchQuery: "", onlyActive: false }),
    false,
  );
});

test("makeProjectGroupKey and parseProjectGroupKey round-trip safely", () => {
  const k1 = mod.makeProjectGroupKey("srv_1", "prj_abc");
  assert.deepEqual(mod.parseProjectGroupKey(k1), { hostId: "srv_1", projectId: "prj_abc" });

  const k2 = mod.makeProjectGroupKey("srv_1", null);
  assert.deepEqual(mod.parseProjectGroupKey(k2), { hostId: "srv_1", projectId: null });
});

test("isStaleWorkspace folds only old, unpinned, finished workspaces", () => {
  const now = Date.parse("2026-12-30T00:00:00.000Z");
  const old = {
    indicator: "done",
    pinnedAt: null,
    lastPromptAt: "2026-12-20T00:00:00.000Z",
    statusEnteredAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
  };
  assert.equal(mod.isStaleWorkspace(old, now), true);
  assert.equal(mod.isStaleWorkspace({ ...old, lastPromptAt: "2026-12-24T00:00:00.000Z" }, now), false);
  assert.equal(mod.isStaleWorkspace({ ...old, pinnedAt: "2026-12-02T00:00:00.000Z" }, now), false);
  assert.equal(mod.isStaleWorkspace({ ...old, indicator: "needs_input" }, now), false);
  assert.equal(mod.isStaleWorkspace({ ...old, indicator: "running" }, now), false);
  assert.equal(mod.isStaleWorkspace({ ...old, lastPromptAt: null, createdAt: null }, now), false);
});

test("formatRelativeTimeKo formats elapsed time and skips unknown times", () => {
  const now = Date.parse("2026-12-30T00:00:00.000Z");
  const minute = 60_000;
  assert.equal(mod.formatRelativeTimeKo(0, now), null);
  assert.equal(mod.formatRelativeTimeKo(now - 30_000, now), "방금");
  assert.equal(mod.formatRelativeTimeKo(now - 5 * minute, now), "5분 전");
  assert.equal(mod.formatRelativeTimeKo(now - 3 * 60 * minute, now), "3시간 전");
  assert.equal(mod.formatRelativeTimeKo(now - 8 * 24 * 60 * minute, now), "8일 전");
});
