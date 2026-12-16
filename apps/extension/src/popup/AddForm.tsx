import { copy } from "./copy";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createListing, getJobForListing } from "./api.js";
import type { IndeedPosting } from "./indeedPosting";
import type { PopupJob } from "./types";
import { BUTTON, FOCUS, INPUT, PRIMARY_BUTTON } from "./ui";

export interface AddFormHandle {
  submit: () => void;
}

interface AddFormProps {
  indeedPosting?: IndeedPosting;
  onCreated: (job: PopupJob) => void;
  onCancel: () => void;
  showOk: () => void;
  showError: (text: string) => void;
}

export const AddForm = forwardRef<AddFormHandle, AddFormProps>(function AddForm(
  { indeedPosting, onCreated, onCancel, showOk, showError },
  ref,
) {
  const [title, setTitle] = useState(indeedPosting?.suggestedTitle ?? "");
  const [company, setCompany] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const url = indeedPosting?.url ?? manualUrl;
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    titleRef.current?.focus();
    return () => pending.current?.abort();
  }, []);

  async function save() {
    if (pending.current) return;
    const t = title.trim();
    const c = company.trim();
    if (indeedPosting && !t) {
      showError(copy.addForm.indeedTitleRequired);
      return;
    }
    if (!t && !c) {
      showError(copy.addForm.giveTheJobAtLeastATitleOrA);
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setSaving(true);
    const listing = {
      platform: indeedPosting?.platform ?? "manual",
      platform_id: indeedPosting?.platform_id ?? crypto.randomUUID(),
      url: url.trim() || undefined,
    };
    try {
      const res = await createListing({
        ...listing,
        capture_kind: "partial",
        via: "manual",
        title: t || undefined,
        company: c || undefined,
        apply_type: indeedPosting ? undefined : "external",
        // meta.description is the JD, rendered as prose in the app like a capture.
        meta: desc.trim() ? { description: desc.trim() } : undefined,
      });
      if (request.signal.aborted) return;
      const job = indeedPosting
        ? await getJobForListing(res.job_id, listing, request.signal)
        : {
            id: res.job_id,
            title: t || null,
            company: c || null,
            status: "new",
            primary_listing: listing,
          };
      if (request.signal.aborted) return;
      onCreated(job);
      showOk();
    } catch {
      if (!request.signal.aborted) showError(copy.addForm.couldnTAddTheJobIsTheTrackerRunning);
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setSaving(false);
    }
  }

  useImperativeHandle(ref, () => ({
    submit() {
      void save();
    },
  }));

  return (
    <div id="add-form" className="mt-2.5">
      <div className="mb-2">
        <label className="mb-1 block text-[11px] text-popup-muted">{copy.addForm.title}</label>
        <input
          ref={titleRef}
          className={INPUT}
          placeholder={copy.addForm.eGSeniorBackendEngineer}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="mb-2">
        <label className="mb-1 block text-[11px] text-popup-muted">{copy.addForm.company}</label>
        <input
          className={INPUT}
          placeholder={copy.addForm.eGExampleCompany}
          value={company}
          onChange={(e) => setCompany(e.target.value)}
        />
      </div>
      <div className="mb-2">
        <label className="mb-1 block text-[11px] text-popup-muted">{copy.addForm.postingURL}</label>
        <input
          className={INPUT}
          type="url"
          placeholder={copy.addForm.httpsOptional}
          value={url}
          readOnly={!!indeedPosting}
          onChange={(e) => setManualUrl(e.target.value)}
        />
      </div>
      <div className="mb-2">
        <label className="mb-1 block text-[11px] text-popup-muted">
          {copy.addForm.jobDescription}
        </label>
        <textarea
          className={INPUT + " resize-y"}
          rows={4}
          placeholder={copy.addForm.pasteTheJDOptional}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />
      </div>
      <div className="mt-1.5 flex gap-1.5 [&>button]:flex-1">
        <button
          className={PRIMARY_BUTTON + " " + FOCUS}
          disabled={saving}
          onClick={() => void save()}
        >
          {indeedPosting ? copy.addForm.saveIndeedJob : copy.addForm.addJob}
        </button>
        <button className={BUTTON + " " + FOCUS} onClick={onCancel}>
          {copy.addForm.cancel}
        </button>
      </div>
    </div>
  );
});
