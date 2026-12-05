export const ROUTER_TRANSITION_START = "staydesk:router-transition-start";

export type RouterTransitionType = "push" | "replace" | "traverse";

declare global {
  interface WindowEventMap {
    [ROUTER_TRANSITION_START]: CustomEvent<{
      href: string;
      type: RouterTransitionType;
    }>;
  }
}
