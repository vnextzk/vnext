import assert from "node:assert/strict";
import { createR2PutSignedUrl } from "./r2-presign.js";

const url = await createR2PutSignedUrl({
  accountId: "example-account",
  accessKeyId: "example-access-key",
  secretAccessKey: "example-secret-key",
  bucket: "vnext-temp",
  key: "u_1/p_1/d_1/dist.zip",
  expiresInSeconds: 600,
  contentType: "application/zip",
});

const parsed = new URL(url);

assert.equal(parsed.hostname, "example-account.r2.cloudflarestorage.com");
assert.equal(parsed.pathname, "/vnext-temp/u_1/p_1/d_1/dist.zip");
assert.equal(parsed.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
assert.equal(parsed.searchParams.get("X-Amz-Expires"), "600");
assert.equal(parsed.searchParams.get("X-Amz-SignedHeaders"), "content-type;host");
assert.ok(parsed.searchParams.get("X-Amz-Signature"));

console.log("r2 presign ok");
