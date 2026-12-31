import type { ZodType } from "zod";

/**
 * A schema of a form that is on the screen of a visitor who may never touch it. The
 * contract's schemas bring zod, so the form names where its schema is instead of importing
 * it, and the browser downloads it when the focus first enters the form (`preload`), so it
 * is usually here by the time a box is left or the form is sent (`useActionForm`).
 */
export type DeferredSchema<Output, Values> = {
  /** The schema once it is here, `null` until then. */
  loaded: () => ZodType<Output, Values> | null;
  /** Asks for the schema, once for every caller; a download that failed is asked for again. */
  load: () => Promise<ZodType<Output, Values>>;
  /** The `onFocus` of the `<form>`: asks ahead of the first check and says nothing of a failure. */
  preload: () => void;
  /** What the form sends when the schema is not here to parse it. */
  unchecked: (values: Values) => Output;
};

/**
 * Only for a schema that converts nothing, `Values` in and `Values` out: a form sent before
 * the schema arrived sends its boxes as they are, for the action to check by the same one.
 */
export function deferSchema<Values>(
  read: () => Promise<ZodType<Values, Values>>,
): DeferredSchema<Values, Values> {
  let schema: ZodType<Values, Values> | null = null;
  let reading: Promise<ZodType<Values, Values>> | null = null;

  const load = () =>
    (reading ??= read().then(
      (read) => (schema = read),
      (error: unknown) => {
        reading = null;
        throw error;
      },
    ));

  return {
    loaded: () => schema,
    load,
    preload: () => {
      load().catch(() => undefined);
    },
    unchecked: (values) => values,
  };
}
