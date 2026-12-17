import { TestNetworkNoAppView } from "@atproto/dev-env";
import { writeFile } from "node:fs/promises";
import net from "node:net";

// Groups name the group host as http://localhost:2600, and the PDS asks it
// before taking a record in a group's space. Here that address leads to the
// group host of the opt-in `groups` profile, and nowhere else. Without that
// profile, nothing answers there.
net
  .createServer((client) => {
    const upstream = net.connect({ host: "172.30.83.10", port: 2600 });
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    client.pipe(upstream).pipe(client);
  })
  .listen(2600, "127.0.0.1");

const network = await TestNetworkNoAppView.create({
  plc: { port: 2582 },
  pds: {
    port: 2583,
    hostname: "localhost",
    serviceHandleDomains: [".test"],
    crawlers: [],
    handleBackupNameservers: [],
    serviceName: "LOCAL-ONLY disposable sandbox",
    homeUrl: "http://localhost:2583",
    termsOfServiceUrl: "http://localhost:2583",
    privacyPolicyUrl: "http://localhost:2583",
    supportUrl: "http://localhost:2583",
  },
});

const accounts = [];
// Three generic test accounts. AT Protocol has no notion of roles at the
// protocol layer, so these are just plain DIDs with handles; the test
// decides which account plays which part (member, outsider, issuer, etc.).
for (const handle of ["alice.test", "bob.test", "carol.test"]) {
  const agent = network.pds.getAgent();
  const response = await agent.createAccount({
    handle,
    email: `${handle}@example.invalid`,
    password: "local-sandbox-only",
  });
  accounts.push({ handle, did: response.data.did });
}
await writeFile("/tmp/sandbox-accounts.json", JSON.stringify(accounts));
console.log(
  JSON.stringify(
    {
      sandbox: "LOCAL ONLY: disposable, no public federation",
      pds: "http://127.0.0.1:2583",
      plc: "http://127.0.0.1:2582",
      accounts,
      note: "Accounts and records reset whenever the process restarts.",
    },
    null,
    2,
  ),
);
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await network.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
