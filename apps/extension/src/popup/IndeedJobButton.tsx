import { useEffect, useRef, useState } from "react";
import { findJobForListing } from "./api";
import { copy } from "./copy";
import type { IndeedPosting } from "./indeedPosting";
import type { PopupJob } from "./types";
import { FOCUS, PRIMARY_BUTTON } from "./ui";

export function IndeedJobButton({
  posting,
  onFound,
  onMissing,
  showError,
}: {
  posting: IndeedPosting;
  onFound: (job: PopupJob) => void;
  onMissing: () => void;
  showError: (message: string) => void;
}) {
  const pending = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => () => pending.current?.abort(), []);

  async function open() {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setChecking(true);
    try {
      const job = await findJobForListing(posting, request.signal);
      if (request.signal.aborted) return;
      if (job) onFound(job);
      else onMissing();
    } catch {
      if (!request.signal.aborted) showError(copy.addForm.indeedLookupFailed);
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setChecking(false);
    }
  }

  return (
    <button
      className={`mt-2.5 ${PRIMARY_BUTTON} ${FOCUS}`}
      type="button"
      disabled={checking}
      onClick={() => void open()}
    >
      {checking ? copy.addForm.checkingIndeedJob : copy.addForm.saveIndeedJob}
    </button>
  );
}
