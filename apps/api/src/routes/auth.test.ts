import assert from "node:assert/strict";
import { duplicateIdentityError } from "./auth.js";

assert.equal(
  duplicateIdentityError(
    { username: "alice", email: "alice@example.com" },
    { username: "alice2", email: "alice@example.com" },
  ).code,
  "EMAIL_ALREADY_USED",
);

assert.equal(
  duplicateIdentityError(
    { username: "alice", email: "alice@example.com" },
    { username: "alice", email: "alice2@example.com" },
  ).code,
  "USERNAME_TAKEN",
);

console.log("auth duplicate identity ok");
