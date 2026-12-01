import {
  addIpsToUvBitmap,
  isStaleRouteCheck,
  isStatsOnlyBatch,
  mergeStatsAggregate,
  mergeTrafficAggregate,
  routeCheckDelaySeconds,
  statsRetentionCutoffDate,
} from "./index.js";

const now = new Date("2026-05-26T12:00:00.000Z");

assertEqual(statsRetentionCutoffDate(7, now), "2026-05-19", "free retention cutoff");
assertEqual(statsRetentionCutoffDate(30, now), "2026-04-26", "pro retention cutoff");
assertEqual(isStaleRouteCheck(null, "d_1"), false, "pending project route check is active");
assertEqual(isStaleRouteCheck("d_1", "d_1"), false, "current deployment route check is active");
assertEqual(isStaleRouteCheck("d_2", "d_1"), true, "old deployment route check is stale");
assertEqual(
  isStaleRouteCheck("d_2", "d_1", "sync_failed", "deploying"),
  false,
  "failed route check can retry target deployment",
);
assertEqual(
  isStaleRouteCheck("d_2", "d_1", "sync_failed", "route_check_failed"),
  true,
  "finished failed route check is stale",
);

assertEqual(
  isStaleRouteCheck("d_2", "d_1", "route_check_failed", "route_check_failed"),
  true,
  "completed failed route check remains stale",
);
assertEqual(
  isStaleRouteCheck("d_2", "d_2", "sync_failed", "deploying"),
  false,
  "current deployment failed check is not stale",
);
assertEqual(statsRetentionCutoffDate(14, now), "2026-05-12", "custom retention cutoff");
assertEqual(routeCheckDelaySeconds(1), 5, "first route check retry delay");
assertEqual(routeCheckDelaySeconds(3), 20, "third route check retry delay");
assertEqual(routeCheckDelaySeconds(99), 60, "route check retry delay caps");
assertEqual(
  isStatsOnlyBatch([
    { type: "stats", project_id: "p_1", date: "2026-05-26", html_pv: 1 },
    {
      type: "html_traffic",
      project_id: "p_1",
      domain: "demo.vnxt.cc",
      ip: "127.0.0.1",
      date: "2026-05-26",
      html_pv: 2,
    },
  ]),
  true,
  "stats-only batch is detected",
);
assertEqual(
  isStatsOnlyBatch([{ type: "route_sync", project_id: "p_1", deployment_id: "d_1" }]),
  false,
  "mixed maintenance batch is not treated as stats-only",
);

const stats = new Map();
mergeStatsAggregate(stats, {
  projectId: "p_1",
  date: "2026-05-26",
  htmlPv: 1,
});
mergeStatsAggregate(stats, {
  projectId: "p_1",
  date: "2026-05-26",
  htmlPv: 2,
});
assertEqual(stats.get("p_1\n2026-05-26")?.htmlPv, 3, "stats aggregate merges pv");

const traffic = new Map();
mergeTrafficAggregate(traffic, {
  domain: "demo.vnxt.cc",
  date: "2026-05-26",
  pv: 2,
  ips: new Set(["a"]),
});
mergeTrafficAggregate(traffic, {
  domain: "demo.vnxt.cc",
  date: "2026-05-26",
  pv: 3,
  ips: new Set(["a", "b"]),
});
assertEqual(traffic.get("demo.vnxt.cc\n2026-05-26")?.pv, 5, "traffic aggregate merges pv");
assertEqual(traffic.get("demo.vnxt.cc\n2026-05-26")?.ips.size, 2, "traffic aggregate dedupes ips");

const firstUv = addIpsToUvBitmap("", new Set(["127.0.0.1", "127.0.0.1", "127.0.0.2"]));
assertEqual(firstUv.added, 2, "uv bitmap counts unique ips in a batch");
const secondUv = addIpsToUvBitmap(firstUv.bitmap, new Set(["127.0.0.1", "127.0.0.3"]));
assertEqual(secondUv.added, 1, "uv bitmap ignores previously seen ips");
console.log("maintenance consumer retention ok");

function assertEqual(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}
