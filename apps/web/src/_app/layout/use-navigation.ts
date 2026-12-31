"use client";

import {
  useEffect,
  useReducer,
  useRef,
  useTransition,
  type RefObject,
} from "react";
import { ROUTER_TRANSITION_START } from "#shared/config";

/**
 * Whether the router is on its way somewhere, and the address of the last navigation it
 * started. The router announces each one — a link, `router.push`, the way back — through
 * `instrumentation-client.ts`, so no link has to ask for it.
 *
 * What it waits for is the router's own transition. The announcement is made in the event
 * that starts the navigation, so an update made here in a transition is rendered with the
 * router's and is pending for exactly as long: until the page is there, or its skeleton
 * where the route has a `loading.tsx`. The address would not do — a navigation to the one
 * already open never changes it.
 *
 * The target is a ref: a state set in the router's transition would only be seen after it.
 */
export function useNavigation(): {
  pending: boolean;
  target: RefObject<string | null>;
} {
  const [pending, startTransition] = useTransition();
  const [, follow] = useReducer((count: number) => count + 1, 0);
  const target = useRef<string | null>(null);

  useEffect(() => {
    const onStart = ({
      detail,
    }: WindowEventMap[typeof ROUTER_TRANSITION_START]) => {
      target.current = detail.href;
      startTransition(follow);
    };

    window.addEventListener(ROUTER_TRANSITION_START, onStart);

    return () => window.removeEventListener(ROUTER_TRANSITION_START, onStart);
  }, []);

  return { pending, target };
}
