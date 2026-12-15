"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says TBA and copies nothing. */
export function CaPill({ testid = "ca-pill" }: { testid?: string }) {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  return (
    <div className="inline-flex min-w-0 max-w-full items-center gap-3 rounded-[5px] bg-white/[0.04] py-1.5 pl-4 pr-1.5 shadow-[var(--glass)]" data-testid={testid}>
      <span className="cx-label shrink-0">{BRAND.symbol} CA</span>
      <span className={`cx-mono min-w-0 flex-1 text-[12.5px] ${live ? "[overflow-wrap:anywhere]" : "truncate"}`}>{live ? BRAND.ca : "TBA, not launched yet"}</span>
      {live ? (
        <>
          <button
            type="button"
            className="cx-iconbtn"
            aria-label="Copy token address"
            onClick={() => {
              navigator.clipboard?.writeText(BRAND.ca).then(() => {
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              });
            }}
          >
            {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          </button>
          <a className="cx-label px-2 hover:text-[#ccff00]" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </>
      ) : (
        <span className="cx-iconbtn opacity-50" aria-hidden="true">
          <CopyIcon size={14} />
        </span>
      )}
    </div>
  );
}
