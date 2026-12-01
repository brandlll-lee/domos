import type { Attachment } from "@domos/agent/attachments";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/client.ts", () => ({ client: {} }));
vi.mock("../src/features/files/card-preview.ts", () => ({
  readCardPreview: vi.fn(),
}));

beforeEach(() => vi.stubGlobal("window", new EventTarget()));
afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("retains active file summaries during Bot directory updates", async () => {
  const { clearFiles, fileSummary } = await import(
    "../src/features/files/file-state.ts"
  );
  const { readCardPreview } = await import(
    "../src/features/files/card-preview.ts"
  );
  const result = Promise.withResolvers<{ pages: number; thumbnail: string }>();
  vi.mocked(readCardPreview).mockReturnValue(result.promise);
  const file: Attachment = {
    id: "pdf",
    name: "report.pdf",
    path: "report.pdf",
    size: 851,
    mimeType: "application/pdf",
  };
  const current = fileSummary(1, file);
  const removed = fileSummary(2, file);
  const changed = vi.fn();
  current.subscribe(changed);
  const reading = current.load();
  await vi.waitFor(() => expect(readCardPreview).toHaveBeenCalledOnce());
  const signal = vi.mocked(readCardPreview).mock.calls[0]?.[2];

  clearFiles(new Set([1]));
  expect(signal?.aborted).toBe(false);
  expect(fileSummary(1, file)).toBe(current);
  expect(fileSummary(2, file)).not.toBe(removed);
  const summary = { pages: 2, thumbnail: "data:image/webp;base64,preview" };
  result.resolve(summary);
  await reading;
  expect(current.snapshot().data).toEqual(summary);
  expect(changed).toHaveBeenCalledTimes(3);

  clearFiles();
  expect(signal?.aborted).toBe(true);
  expect(fileSummary(1, file)).not.toBe(current);
});
