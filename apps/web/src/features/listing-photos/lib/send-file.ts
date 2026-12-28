/** The bucket did not take the file, or the connection to it was lost. */
export class FileNotSentError extends Error {
  constructor() {
    super(
      "The upload did not go through. Check your connection and try again.",
    );
    this.name = "FileNotSentError";
  }
}

/**
 * Sends a file to the address the API signed for it: the bucket's, on an origin of its own.
 * `XMLHttpRequest` rather than `fetch`, which does not say how much of a body has gone. The
 * type is part of what is signed, so the header has to repeat it; the browser states the
 * length by itself.
 */
export function sendFile(
  address: string,
  file: File,
  {
    onProgress,
    signal,
  }: { onProgress: (share: number) => void; signal: AbortSignal },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();

    const fail = () => {
      reject(new FileNotSentError());
    };

    request.upload.onprogress = ({ loaded, total }) => {
      if (total > 0) onProgress(loaded / total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else fail();
    };
    request.onerror = fail;
    request.onabort = fail;
    signal.addEventListener("abort", () => request.abort(), { once: true });

    request.open("PUT", address);
    request.setRequestHeader("Content-Type", file.type);
    request.send(file);
  });
}
