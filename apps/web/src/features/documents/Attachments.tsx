import { useState } from "react";
import { useUploadFiles } from "./queries";
import { copy } from "./copy";

export function Attachments({ jobId }: { jobId: string }) {
  const upload = useUploadFiles();
  const [files, setFiles] = useState<File[]>([]);
  const tooLarge = files.some((f) => !f.size || f.size > 5 * 1024 * 1024);
  return (
    <div className="flex flex-col gap-1 text-xs text-ink-soft">
      <label>
        {copy.documents.attachFiles}
        <input
          type="file"
          multiple
          className="block w-full cursor-pointer"
          disabled={upload.isPending}
          onChange={(event) => {
            setFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
            upload.reset();
          }}
        />
      </label>
      {files.length > 0 && (
        <>
          <p className="break-words">{files.map((file) => file.name).join(", ")}</p>
          <p>{copy.documents.fileStorage}</p>
          <button
            type="button"
            className="self-start rounded border border-line px-2 py-1 text-ink"
            disabled={tooLarge || upload.isPending}
            onClick={() => upload.mutate({ jobId, files }, { onSuccess: setFiles })}
          >
            {upload.isPending ? copy.documents.uploading : copy.documents.upload}
          </button>
        </>
      )}
      {tooLarge && <p role="alert">{copy.documents.fileSize}</p>}
      {upload.data?.length ? <p role="alert">{copy.documents.failedFiles}</p> : null}
    </div>
  );
}
