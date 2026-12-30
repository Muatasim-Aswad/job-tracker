import { request } from "../../infra/http";
import type {
  FileUpload,
  DocumentCreate,
  DocumentUpdate,
  JobDocument,
} from "@job-tracker/shared/api";

export const api = {
  uploadFile: (jobId: string, body: FileUpload): Promise<JobDocument> =>
    request(`/jobs/${jobId}/documents/files`, { method: "POST", body: JSON.stringify(body) }),

  addDocument: (jobId: string, body: DocumentCreate): Promise<JobDocument> =>
    request(`/jobs/${jobId}/documents`, { method: "POST", body: JSON.stringify(body) }),

  updateDocument: (documentId: number, body: DocumentUpdate): Promise<JobDocument> =>
    request(`/documents/${documentId}`, { method: "PATCH", body: JSON.stringify(body) }),

  deleteDocument: (documentId: number): Promise<void> =>
    request(`/documents/${documentId}`, { method: "DELETE" }),
};
