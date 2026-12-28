/**
 * How an uploaded photo is handed to the worker. Never throws: the photo is `PROCESSING` in
 * the database already, and the sweep finds one whose job never got written.
 */
export abstract class PhotoJobs {
  abstract process(photoId: string): Promise<void>;
}
