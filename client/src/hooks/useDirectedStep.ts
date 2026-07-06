/**
 * useDirectedStep
 *
 * Listens for admin-issued page directives via Firestore (directedStep field).
 * When the admin pushes a step from the dashboard, this hook fires the
 * provided `onStep` callback with the target page name so the visitor page
 * can navigate accordingly.
 *
 * Step → page mapping (ticket flow):
 *   1 → /registration
 *   2 → /booking
 *   3 → /checkout
 *   4 → /otp
 *   5 → /otp_verified  (handled as /otp with approved state)
 *   6 → /confirmation
 *
 * Step → page mapping (restaurant flow):
 *   1 → reserve_date   (internal step on /reserve/:id)
 *   2 → reserve_details
 *   3 → reserve_invoice
 *   4 → reserve_checkout
 *   5 → /otp
 *   6 → /confirmation
 */
import { useEffect } from "react";
import { listenForDirectedStep, clearDirectedStep } from "@/lib/firebase";

const TICKET_STEP_ROUTES: Record<number, string> = {
  1: "/registration",
  2: "/booking",
  3: "/checkout",
  4: "/otp",
  5: "/otp",
  6: "/confirmation",
};

const RESTAURANT_STEP_ROUTES: Record<number, string> = {
  1: "/reserve",   // caller must append /:id
  2: "/reserve",
  3: "/reserve",
  4: "/reserve",
  5: "/otp",
  6: "/confirmation",
};

export type DirectedStepCallback = (route: string, step: number, data: Record<string, any>) => void;

/**
 * @param onStep  Called with the resolved route when admin pushes a step.
 *                The caller is responsible for calling `navigate(route)`.
 * @param flow    "ticket" (default) or "restaurant"
 */
export function useDirectedStep(
  onStep: DirectedStepCallback,
  flow: "ticket" | "restaurant" = "ticket",
) {
  useEffect(() => {
    const unsubscribe = listenForDirectedStep((step, data) => {
      const map = flow === "restaurant" ? RESTAURANT_STEP_ROUTES : TICKET_STEP_ROUTES;
      const route = map[step];
      if (!route) return;
      // Clear the directive so it doesn't fire again on re-mount
      clearDirectedStep().catch(() => {});
      onStep(route, step, data);
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow]);
}
