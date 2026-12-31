import { REQUEST_TIMEOUT_MS } from "../../config";

/**
 * A chunk a press waits for. The browser puts no deadline of ours on one, so a stalled
 * connection would hold the button on "Loading…". A chunk that arrives later still serves
 * the next press.
 */
export async function loadInTime<Module>(
  load: () => Promise<Module>,
): Promise<Module> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("The chunk did not load in time"));
    }, REQUEST_TIMEOUT_MS);
  });

  try {
    return await Promise.race([load(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
