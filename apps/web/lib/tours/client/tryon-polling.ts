import { getVirtualTryOnJob, type TryOnJob } from "./api";

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function waitForTryOn(
  jobId: string,
  signal: AbortSignal,
  onProgress: (job: TryOnJob) => void,
  dependencies = { getJob: getVirtualTryOnJob, pause, now: Date.now },
): Promise<TryOnJob> {
  // A new timeout per GET, plus an overall bound; never re-POST on network errors.
  const deadline = dependencies.now() + 12 * 60_000;
  let failures = 0;
  while (dependencies.now() < deadline) {
    signal.throwIfAborted();
    let job: TryOnJob;
    try {
      job = await dependencies.getJob(jobId, signal);
      failures = 0;
    } catch (error) {
      if (signal.aborted || ++failures >= 5) throw error;
      await dependencies.pause(3_000, signal);
      continue;
    }
    onProgress(job);
    if (job.status === "failed") throw new Error(job.message);
    if (job.status === "completed") {
      if (!job.resultImageUrl) throw new Error("Tác vụ đã xong nhưng chưa có ảnh kết quả.");
      return job;
    }
    await dependencies.pause(3_000, signal);
  }
  throw new Error("Quá thời gian chờ kết quả. Bạn có thể tải lại trang để kiểm tra tác vụ hiện tại.");
}
