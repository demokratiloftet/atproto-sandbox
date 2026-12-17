// Seeds the group host with one group, as the last step of `pnpm run up`:
// riders.groups.test, run by alice.test, with bob.test as a member and
// carol.test outside it. Safe to run again: it skips what already exists.
// Spaces an app needs (a message board, say) are the app's to make.
import { execFileSync } from "node:child_process";
import { z } from "zod";
import { login, password } from "./sandbox.ts";

// Deliberately hardcoded, as in sandbox.ts: local sandbox only.
const host = "http://127.0.0.1:2600";
const hostDid = "did:web:localhost%3A2600";
const group = "riders.groups.test";

async function xrpc(
  method: string,
  data?: Record<string, unknown>,
  token?: string,
) {
  const response = await fetch(`${host}/xrpc/${method}`, {
    method: data ? "POST" : "GET",
    headers: {
      ...(data && { "content-type": "application/json" }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    ...(data && { body: JSON.stringify(data) }),
    signal: AbortSignal.timeout(10000),
  });
  const body: unknown = await response.json().catch(() => ({}));
  return { ok: response.ok, body };
}

/** group-host's own command, inside its container, signed in as `handle`. */
function atgrp(handle: string, ...args: string[]) {
  return execFileSync(
    "docker",
    [
      ...["compose", "exec", "-T"],
      ...["-e", `ATGRP_AS=${handle}`, "-e", "ATGRP_PASSWORD"],
      ...["-e", "PDS_URL=http://172.30.83.2:2583"],
      ...["-e", `ATGRP_HOST=${host}`, "-e", `ATGRP_HOST_DID=${hostDid}`],
      ...["group-host", "atgrp", ...args],
    ],
    {
      encoding: "utf8",
      env: { ...process.env, ATGRP_PASSWORD: password },
    },
  );
}

const resolved = z.object({ did: z.string().startsWith("did:") });
async function groupDid() {
  const { ok, body } = await xrpc(
    `com.atproto.identity.resolveHandle?handle=${group}`,
  );
  return ok ? resolved.parse(body).did : undefined;
}

if (!(await groupDid())) {
  atgrp("alice.test", "group", "create", group, "--display-name", "Riders");
  console.log(`Created ${group}, run by alice.test`);
}
const did = await groupDid();
if (!did) throw new Error(`${group} was not created`);

// bob asks to join, as an app asks for someone: with a token from his PDS.
const bob = await login("bob.test");
const auth = await fetch(
  "http://127.0.0.1:2583/xrpc/com.atproto.server.getServiceAuth?" +
    new URLSearchParams({ aud: hostDid, lxm: "org.atgrp.requestJoin" }),
  { headers: { authorization: `Bearer ${bob.accessJwt}` } },
).then(async (r) => z.object({ token: z.string() }).parse(await r.json()));
const join = await xrpc("org.atgrp.requestJoin", { group: did }, auth.token);
if (!join.ok) throw new Error(JSON.stringify(join.body));
// Lets him in while he's waiting; a member already, he keeps his roles.
if (z.object({ status: z.literal("pending") }).safeParse(join.body).success) {
  atgrp("alice.test", "member", "assign", group, "bob.test", "member");
  console.log("Let bob.test in as a member");
}

console.log(
  JSON.stringify(
    {
      group,
      did,
      host,
      admins: ["alice.test"],
      members: ["alice.test", "bob.test"],
      outside: ["carol.test"],
    },
    null,
    2,
  ),
);
