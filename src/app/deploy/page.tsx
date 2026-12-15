import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { DeployPanel } from "@/components/deploy/DeployPanel";
import { artifactFacts } from "@/lib/server/evidence";
import { JUDGEABLE } from "@/lib/ledger";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deploy (owner, local only)", robots: { index: false, follow: false } };

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  const a = artifactFacts();
  return (
    <div className="cx-wrap cx-page grid max-w-[880px] gap-6">
      <h1 className="dx-h2">Deploy DebtrixLedger</h1>
      <p className="cx-note">
        Owner tool on localhost only. Creation code {a.codeBytes} bytes, sha256{" "}
        <span className="cx-mono [overflow-wrap:anywhere]" data-testid="deploy-sha">
          {a.codeSha}
        </span>{" "}
        (scripts/contracts-artifacts.mjs prints the same; scripts/verify-deployment.mjs compares the creation transaction with it).
        Constructor: (publisher, Morpho Blue {a.morpho}, the {JUDGEABLE.length}-entry allowlist in contracts/judgeable.json).
      </p>
      {ledgerLive() ? <p className="cx-alert">Already configured: {CONTRACTS.ledger}. Deploying again makes a second, separate contract.</p> : null}
      <DeployPanel code={a.code} morpho={a.morpho} />
    </div>
  );
}
