"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type BaseSyntheticEvent,
} from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  get,
  useForm,
  type DefaultValues,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from "react-hook-form";
import type { ZodType } from "zod";
import type { DeferredSchema } from "./defer-schema";
import { NO_FORM_ERRORS, type FormErrors } from "../form-errors/form-errors";

/**
 * A form that validates in the browser against the contract and submits to a Server
 * Action — the shape every form here has except the login one, which has to work before
 * React has hydrated and therefore stays a plain `action={...}` submit.
 *
 * What it buys over that plain submit is the round trip an obvious mistake no longer
 * costs: the same schema Nest validates the body with runs on a field as it is left, so a
 * password that is too short is refused where it was typed rather than a request later.
 * The action still parses everything it is handed — it is an endpoint of its own, and
 * nothing about a payload assembled in a browser is evidence.
 *
 * The three pieces it ties together, none of which knows about the other two:
 *
 * - `useForm` holds the values and the refusals the schema can decide here;
 * - `useActionState` holds what came back from the server, and whether it is still out;
 * - `setError` puts the second of those under the fields of the first, so a refusal from
 *   the API and one from the schema reach the screen through the same line of markup.
 *
 * What it costs is the one thing the login form may not spend: with the submit handled
 * here, the values travel as an object rather than as `FormData`, and a page whose script
 * never arrived has no submit left. A form that ends up in that state has to say so in its
 * markup — `method="post"`, or the browser falls back to a `GET` of its own URL and writes
 * every box into the address bar. See `register-form.tsx`, where that is a password.
 */
export function useActionForm<
  Values extends FieldValues,
  Output extends FieldValues = Values,
>({
  action,
  schema,
  defaultValues,
  bound,
  onSuccess,
}: {
  /**
   * Already bound to whatever the screen decides — an id, a `?next=`. It is handed what the
   * schema parsed the boxes into, which is the boxes themselves unless the schema converts.
   */
  action: (state: FormErrors, values: Output) => Promise<FormErrors>;
  /**
   * The contract schema. The action validates against the same one. A form whose boxes hold
   * something else than the contract — a price typed in the currency, sent in cents — hands
   * a schema that converts and then pipes into the contract's (`Output`), so every rule and
   * every word is still the contract's. A form on a page most visitors only read hands a
   * `deferSchema` and puts its `preload` on the `<form>`: a box left waits for the schema,
   * and a form sent before it is here goes to the action unchecked, whose refusals land
   * under the same boxes.
   */
  schema: ZodType<Output, Values> | DeferredSchema<Output, Values>;
  /**
   * Every box of the form, and nothing else: these keys are also what tells a message the
   * server sent back apart from one about a field this form does not draw.
   */
  defaultValues: DefaultValues<Values>;
  /**
   * What the schema needs and no box holds — the listing a booking is taken against, bound
   * by the page it was made from. The form carries it so the browser can parse against the
   * whole contract schema rather than a narrower copy of it, and it stays out of
   * `defaultValues` because those name the boxes: a refusal about a field with nothing on
   * the screen is dropped rather than given a message nobody will read and the focus of the
   * one they could fix. The action binds the same value again and overwrites what arrives.
   */
  bound?: DefaultValues<Values>;
  /**
   * What the form does once the action answered with nothing to refuse — the
   * `NO_FORM_ERRORS` of an action that does not redirect. An action that ends in a redirect
   * never gets here: the navigation takes the place of its answer.
   */
  onSuccess?: (form: UseFormReturn<Values, unknown, Output>) => void;
}): {
  form: UseFormReturn<Values, unknown, Output>;
  /** The `onSubmit` of the `<form>`: validate, then hand the values to the action. */
  submit: (event?: BaseSyntheticEvent) => Promise<void>;
  pending: boolean;
  /** What the whole form was refused for, when it was not one field's fault. */
  message: string | null;
} {
  // Whether the check under way is the submit's own — see `resolver`.
  const sending = useRef(false);

  const form = useForm<Values, unknown, Output>({
    resolver: async (values, context, options) => {
      if (!("load" in schema)) {
        return zodResolver(schema)(values, context, options);
      }

      // A download that failed leaves the box unjudged until the next one asks again.
      const loading = schema.load().catch(() => null);
      // A press never waits for it: the action parses by the same schema.
      const ready = sending.current ? schema.loaded() : await loading;

      return ready === null
        ? { values: schema.unchecked(values), errors: {} }
        : zodResolver(ready)(values, context, options);
    },
    // What the form holds, which is not the same as what it draws: the bound values go in
    // so the schema has the whole payload to judge, and only `defaultValues` goes into
    // `fields` below.
    defaultValues: { ...defaultValues, ...bound },
    // A box is judged when it is left rather than as it is typed in — a password refused
    // at the first character is a message that stays wrong for as long as it takes to
    // type a right one — and from then on it is judged again on every keystroke, so the
    // message goes away at the moment the mistake does.
    mode: "onBlur",
    reValidateMode: "onChange",
    // A field can break more than one rule at once, and `FieldError` already draws a list.
    criteriaMode: "all",
  });

  // The latest callback, read when the answer arrives rather than when the action began.
  const succeeded = useRef(onSuccess);

  useEffect(() => {
    succeeded.current = onSuccess;
  });

  const [errors, dispatch, pending] = useActionState<FormErrors, Output>(
    async (state, values) => {
      let answer: FormErrors;

      try {
        answer = await action(state, values);
      } catch (error) {
        // What an action throws on the server — a drift from the contract, a 500 — still
        // reaches the error boundary, and a `redirect()` arrives as a rejection the router
        // handles: both are rethrown. Only the call itself failing is this form's to say.
        if (!isConnectionLost(error)) throw error;

        return CONNECTION_LOST;
      }

      if (answer.message === null && Object.keys(answer.fields).length === 0) {
        succeeded.current?.(form);
      }

      return answer;
    },
    NO_FORM_ERRORS,
  );

  const { getValues, setError } = form;

  // The boxes of a form do not change while it is on the screen, while `defaultValues`
  // is an object literal that is new on every render. Reading the names once is what
  // keeps the effect below reacting to an answer from the server and to nothing else —
  // re-running it per render would put a refusal back under a field the visitor has
  // since corrected.
  const [fields] = useState(defaultValues);

  useEffect(() => {
    // The server keys its messages by the dotted path of a field, and a path is a string
    // until something says it is one of this form's boxes. A path whose group has nothing
    // on the screen is dropped rather than stored where nothing renders it. One deeper than
    // the boxes go — a rule about a whole row of a list, a row added since the form opened
    // — sits under the nearest group the form holds, which is where a list draws its own.
    const isGroupOfThisForm = (name: string): name is Path<Values> =>
      name in fields;

    const values = getValues();

    const isHeld = (name: string): name is Path<Values> =>
      get(values, name) !== undefined;

    const boxOf = (path: string): Path<Values> | null => {
      const segments = path.split(".");
      const [group] = segments;

      if (group === undefined || !isGroupOfThisForm(group)) return null;

      for (let length = segments.length; length > 1; length -= 1) {
        const name = segments.slice(0, length).join(".");

        if (isHeld(name)) return name;
      }

      return group;
    };

    let unfocused = true;

    for (const [path, messages] of Object.entries(errors.fields)) {
      const name = boxOf(path);

      if (name === null) continue;

      const [message] = messages;

      if (message === undefined) continue;

      // The first refusal takes the focus, and only the first: a page that scrolled to
      // the last of them would leave the visitor above the one they have to fix.
      setError(
        name,
        {
          type: "server",
          message,
          // A rule about a pair of fields is reported under each of them, and a field can
          // collect more than one message either way. `message` is the first of them
          // because that is the one field state carries; the rest travel here.
          types: Object.fromEntries(
            messages.map((text, index) => [`server-${String(index)}`, text]),
          ),
        },
        { shouldFocus: unfocused },
      );

      unfocused = false;
    }
  }, [errors, fields, getValues, setError]);

  // `handleSubmit` calls back after an awaited validation, outside the event's own
  // transition, so the dispatch opens one itself — without it `pending` never turns on.
  const send = form.handleSubmit((values) => {
    startTransition(() => {
      dispatch(values);
    });
  });

  return {
    form,
    submit: async (event) => {
      sending.current = true;

      try {
        await send(event);
      } finally {
        sending.current = false;
      }
    },
    pending,
    message: errors.message,
  };
}

/**
 * The browser never got an answer from this server: the action's `fetch` rejected, which
 * Next passes on as it is — a `TypeError` in every browser ("Failed to fetch", "Load
 * failed", "NetworkError when attempting to fetch resource"). Whether the request reached
 * the server before the connection went is not known, so the message does not say that
 * nothing happened: a retry of a write that did land is refused by the API in its own words.
 */
function isConnectionLost(error: unknown): boolean {
  return error instanceof TypeError;
}

const CONNECTION_LOST: FormErrors = {
  message:
    "The connection was lost before an answer came back. Check it and try again.",
  fields: {},
};
