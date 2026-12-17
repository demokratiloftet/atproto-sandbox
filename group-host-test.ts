// Runs inside the group host's container (the opt-in `groups` profile),
// piped to its node by verify.sh: the image is group-host's own, so this
// file isn't in it. Checks that the host reaches the sandbox's PDS and PLC
// and nothing outside, and runs with no capabilities.
import net from "node:net";
import dns from "node:dns/promises";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";

function reachable(host: string, port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect({ host, port });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(1500);
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.once("timeout", () => done(false));
  });
}
assert(await reachable("172.30.83.2", 2583), "Sandbox PDS must work");
assert(await reachable("172.30.83.2", 2582), "Sandbox PLC must work");
for (const [host, port] of [
  ["1.1.1.1", 443],
  ["8.8.8.8", 53],
  ["2606:4700:4700::1111", 443],
] as const) {
  assert.equal(
    await reachable(host, port),
    false,
    `Egress unexpectedly open: ${host}:${port}`,
  );
  console.log(`PASS group host blocked outbound ${host}:${port}`);
}
for (const server of ["127.0.0.11", "1.1.1.1"]) {
  const resolver = new dns.Resolver({ timeout: 700, tries: 1 });
  resolver.setServers([server]);
  let resolved = false;
  try {
    await resolver.resolve4("example.com");
    resolved = true;
  } catch {}
  assert.equal(resolved, false, `DNS unexpectedly open via ${server}`);
  console.log(`PASS group host blocked DNS via ${server}`);
}
let checkedHost = false;
for (const pid of (await readdir("/proc")).filter((p) => /^\d+$/.test(p))) {
  try {
    const status = await readFile(`/proc/${pid}/status`, "utf8");
    assert.match(status, /CapEff:\s+0+\n/);
    if ((await readFile(`/proc/${pid}/cmdline`, "utf8")).includes("group-host"))
      checkedHost = true;
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
      throw error;
  }
}
assert(checkedHost, "Must find the group host's process");
console.log("PASS group host unprivileged; sandbox PDS and PLC reachable");
