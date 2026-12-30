import { Attachments } from "./Attachments";
import { copy } from "./copy";
import { useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import type { DocumentCreate, DocumentUpdate, JobDocument } from "@job-tracker/shared/api";
import { formKeys } from "../../shared/forms";
import { useAddDocument, useDeleteDocument, useUpdateDocument } from "./queries";
import { fmtDate } from "@job-tracker/shared/time";
import { ExpandableText } from "../../shared/ui/ExpandableText";
import { IconButton } from "../../shared/ui/IconButton";
import { InlineConfirm } from "../../shared/ui/InlineConfirm";
import { MetaLine } from "../jobs/MetaLine";
import { CollapsibleSection, type SectionDisclosure } from "../../shared/ui/CollapsibleSection";

const DOC_TYPES = ["cover_letter", "motivation_letter", "cv", "other"];

const DOC_TYPE_LABEL: Record<string, string> = {
  cover_letter: copy.documents.coverLetter,
  motivation_letter: copy.documents.motivationLetter,
  cv: copy.documents.cV,
  other: copy.documents.other,
};

const docLabel = (type: string) => DOC_TYPE_LABEL[type] ?? type;

// Timeline owns the distinction between dated activity and standing facts.
const HELP = copy.documents.deliverablesYouSendCVCoverLetterMotivationLetter;

// Empty selection represents wire null.
const REQUESTED = [
  { value: "", label: copy.documents.notSpecified },
  { value: "required", label: copy.documents.required },
  { value: "optional", label: copy.documents.optional },
];

const inputCls = "rounded border border-line bg-surface px-2 py-1 text-xs text-ink";

interface Draft {
  type: string;
  requested: string;
  provided: boolean;
  content: string;
}

function toDraft(d: JobDocument): Draft {
  return {
    type: d.type,
    requested: d.requested ?? "",
    provided: d.provided,
    content: d.content ?? "",
  };
}

const emptyDraft: Draft = { type: "cover_letter", requested: "", provided: false, content: "" };

function DraftFields({
  draft,
  onChange,
}: {
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={copy.documents.documentType}
          value={draft.type}
          onChange={(e) => onChange({ type: e.target.value })}
          className={inputCls}
        >
          {DOC_TYPES.map((t) => (
            <option key={t} value={t}>
              {docLabel(t)}
            </option>
          ))}
        </select>
        <select
          aria-label={copy.documents.requestedByTheEmployer}
          value={draft.requested}
          onChange={(e) => onChange({ requested: e.target.value })}
          className={inputCls}
        >
          {REQUESTED.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs text-ink-soft">
          <input
            type="checkbox"
            checked={draft.provided}
            onChange={(e) => onChange({ provided: e.target.checked })}
          />
          {copy.documents.provided}
        </label>
      </div>
      <textarea
        value={draft.content}
        onChange={(e) => onChange({ content: e.target.value })}
        aria-label={copy.documents.documentContentOrNotesOptional}
        placeholder={copy.documents.contentNotesOptional}
        rows={3}
        className={inputCls}
      />
    </>
  );
}

function DocumentCard({ jobId, doc }: { jobId: string; doc: JobDocument }) {
  const updateDoc = useUpdateDocument();
  const deleteDoc = useDeleteDocument();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => toDraft(doc));

  const content = doc.content?.trim() ?? "";

  const save = () => {
    // Select options constrain the string draft to valid wire enum values.
    const body: DocumentUpdate = {
      type: draft.type as DocumentUpdate["type"],
      requested: (draft.requested || null) as DocumentUpdate["requested"],
      provided: draft.provided,
      content: draft.content || null,
    };
    updateDoc.mutate({ documentId: doc.id, body, jobId }, { onSuccess: () => setEditing(false) });
  };

  if (editing) {
    return (
      <div
        className="flex flex-col gap-2 rounded border border-line bg-surface p-3"
        onKeyDown={formKeys(save, () => {
          setDraft(toDraft(doc));
          setEditing(false);
        })}
      >
        <DraftFields draft={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
        <div className="flex gap-2">
          <button
            disabled={updateDoc.isPending}
            onClick={save}
            className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-1 text-micro font-medium text-white hover:bg-violet-700 disabled:opacity-50"
          >
            <Check size={12} />
            {copy.documents.save}
          </button>
          <button
            onClick={() => {
              setDraft(toDraft(doc));
              setEditing(false);
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-micro text-ink-muted hover:text-ink"
          >
            <X size={12} />
            {copy.documents.cancel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="group flex flex-col gap-1 rounded border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink">{docLabel(doc.type)}</span>
        <span className="flex items-center gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
          <IconButton
            size="sm"
            onClick={() => setEditing(true)}
            label={copy.documents.editDocument}
            className="text-ink-faint hover:text-ink-soft"
          >
            <Pencil size={13} />
          </IconButton>
          <InlineConfirm
            trigger={<Trash2 size={13} />}
            triggerLabel={copy.documents.deleteDocument}
            confirmLabel={copy.documents.deleteDocument2}
            onConfirm={() => deleteDoc.mutate({ documentId: doc.id, jobId })}
          />
        </span>
      </div>
      <MetaLine
        items={[
          doc.requested,
          doc.provided && (
            <span
              key="provided"
              className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400"
            >
              <Check size={11} />
              {copy.documents.provided2}
            </span>
          ),
          copy.documents.added(fmtDate(doc.created_at)),
        ]}
      />
      {doc.filename && (
        <a
          className="break-words text-sm underline"
          href={`/api/documents/${doc.id}/file`}
          download
        >
          {doc.filename}
        </a>
      )}
      {content && (
        <ExpandableText text={content} className="text-prose leading-relaxed text-ink-soft" />
      )}
    </div>
  );
}

export function Documents({
  jobId,
  documents,
  disclosure,
}: {
  jobId: string;
  documents: JobDocument[];
  disclosure?: SectionDisclosure;
}) {
  const addDoc = useAddDocument();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);

  const close = () => {
    setAdding(false);
    setDraft(emptyDraft);
  };

  const add = () => {
    addDoc.mutate(
      {
        jobId,
        body: {
          type: draft.type as DocumentCreate["type"],
          requested: (draft.requested || null) as DocumentCreate["requested"],
          provided: draft.provided,
          content: draft.content || null,
        },
      },
      { onSuccess: close },
    );
  };

  return (
    <CollapsibleSection
      title={copy.documents.documents}
      count={documents.length}
      help={HELP}
      add={{
        label: copy.addActions.documents,
        cancelLabel: copy.addActions.cancelDocuments,
        open: adding,
        onToggle: () => (adding ? close() : setAdding(true)),
      }}
      disclosure={disclosure}
    >
      <div className="flex flex-col gap-2">
        <Attachments key={jobId} jobId={jobId} />
        {adding && (
          <div
            className="flex flex-col gap-2 rounded border border-line bg-surface p-3"
            onKeyDown={formKeys(add, close)}
          >
            <DraftFields
              draft={draft}
              onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
            />
            <div className="flex gap-2">
              <button
                disabled={addDoc.isPending}
                onClick={add}
                className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-1 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"
              >
                <Plus size={13} />
                {copy.documents.add}
              </button>
              <button
                onClick={close}
                className="rounded px-2 py-1 text-xs text-ink-muted hover:text-ink"
              >
                {copy.documents.cancel2}
              </button>
            </div>
          </div>
        )}
        {documents.map((d) => (
          <DocumentCard key={d.id} jobId={jobId} doc={d} />
        ))}

        {/* SectionHeader already supplies the empty count and add action. */}
      </div>
    </CollapsibleSection>
  );
}
