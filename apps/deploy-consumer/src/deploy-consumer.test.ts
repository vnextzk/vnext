import { zipSync } from "fflate";
import {
  assetUploadBatches,
  assetUploadConcurrency,
  resolveDeployLimits,
  scanBlockedContent,
  validateHtmlArtifact,
  validateZip,
} from "./index.js";

const deployLimits = {
  unpackedMaxBytes: 1024 * 1024,
  maxFileCount: 100,
  maxSingleFileBytes: 1024 * 1024,
};

const validZip = zipSync({
  "dist/": new Uint8Array(),
  "dist/index.html": new TextEncoder().encode("<html></html>"),
  "dist/assets/": new Uint8Array(),
  "dist/assets/app.js": new TextEncoder().encode("console.log('ok')"),
});

const assets = validateZip(validZip, deployLimits);
assertDeepEqual(assets.map((asset) => asset.path).sort(), ["assets/app.js", "index.html"]);

const htmlAssets = validateHtmlArtifact(
  new TextEncoder().encode("<!doctype html><html><body>ok</body></html>"),
  deployLimits,
);
assertDeepEqual(htmlAssets, [
  {
    path: "index.html",
    body: new TextEncoder().encode("<!doctype html><html><body>ok</body></html>"),
    contentType: "text/html; charset=utf-8",
  },
]);
assertThrows(
  () => validateHtmlArtifact(new TextEncoder().encode("plain text"), deployLimits),
  "HTML file is invalid",
);

const unsafeZip = zipSync({
  "../index.html": new TextEncoder().encode("<html></html>"),
});
assertThrows(() => validateZip(unsafeZip, deployLimits), "Unsafe ZIP path");
const missingIndexZip = zipSync({
  "dist/assets/app.js": new TextEncoder().encode("console.log('ok')"),
});
assertThrows(() => validateZip(missingIndexZip, deployLimits), "index.html is missing");

scanBlockedContent(
  [
    {
      path: "index.html",
      body: new TextEncoder().encode("<html>safe</html>"),
      contentType: "text/html; charset=utf-8",
    },
  ],
  { BLOCKED_CONTENT_TERMS: "blocked" },
);
assertThrows(
  () =>
    scanBlockedContent(
      [
        {
          path: "assets/app.js",
          body: new TextEncoder().encode('console.log("blocked phrase")'),
          contentType: "application/javascript; charset=utf-8",
        },
      ],
      { BLOCKED_CONTENT_TERMS: "blocked phrase" },
    ),
  "Deployment content is blocked",
);
scanBlockedContent(
  [
    {
      path: "assets/logo.png",
      body: new TextEncoder().encode("blocked phrase"),
      contentType: "image/png",
    },
  ],
  { BLOCKED_CONTENT_TERMS: "blocked phrase" },
);

const cachedDeployLimits = await resolveDeployLimits({
  CONFIG: {
    get: async (key: string) =>
      key === "deploy.limits"
        ? JSON.stringify({
            unpacked_max_bytes: 4096,
            max_file_count: 12,
            max_single_file_bytes: 2048,
          })
        : null,
    put: async () => undefined,
  },
} as never);
assertDeepEqual(cachedDeployLimits, {
  unpackedMaxBytes: 4096,
  maxFileCount: 12,
  maxSingleFileBytes: 2048,
});

assertDeepEqual(
  assetUploadConcurrency(
    Array.from({ length: 20 }, () => ({
      body: new Uint8Array(1024),
    })),
  ),
  16,
);
assertDeepEqual(assetUploadConcurrency([{ body: new Uint8Array(3 * 1024 * 1024) }]), 4);
assertDeepEqual(
  assetUploadBatches(
    [
      { body: new Uint8Array(5 * 1024 * 1024) },
      { body: new Uint8Array(5 * 1024 * 1024) },
      { body: new Uint8Array(1024) },
    ],
    16,
  ).map((batch) => batch.length),
  [1, 2],
);

console.log("deploy consumer zip validation ok");

function assertDeepEqual(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Assertion failed: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
  }
}

function assertThrows(fn: () => unknown, expectedMessage: string) {
  try {
    fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes(expectedMessage)) {
      return;
    }
    throw new Error(`Unexpected error message: ${message}`);
  }
  throw new Error(`Expected function to throw: ${expectedMessage}`);
}
