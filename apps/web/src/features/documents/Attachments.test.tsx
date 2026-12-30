import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Attachments } from "./Attachments";
import { api } from "./client";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("uploads on confirmation and only retries failed files", async () => {
  const upload = vi
    .spyOn(api, "uploadFile")
    .mockRejectedValueOnce(new Error("offline"))
    .mockImplementation(() => Promise.resolve({} as Awaited<ReturnType<typeof api.uploadFile>>));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Attachments jobId="one" />
    </QueryClientProvider>,
  );
  const picker = screen.getByLabelText(/Attach files/);
  fireEvent.change(picker, {
    target: { files: [new File(["a"], "cv.pdf"), new File(["b"], "job.pdf")] },
  });
  expect(upload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Upload selected files"));
  await screen.findByRole("alert");
  expect(upload).toHaveBeenCalledTimes(2);
  expect(upload).toHaveBeenCalledWith("one", { filename: "job.pdf", data: "Yg==" });
  fireEvent.click(screen.getByText("Upload selected files"));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  await waitFor(() => expect(upload).toHaveBeenCalledTimes(3));
  expect(upload).toHaveBeenLastCalledWith("one", { filename: "cv.pdf", data: "YQ==" });
});
