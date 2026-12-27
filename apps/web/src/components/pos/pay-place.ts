import { createContext } from "react";

/** Goes on with `then` once the payment is left; it asks first when money was taken. */
export type LeavePayment = (then: () => void) => void;

/**
 * Where a payment stands in the till (ADR-109): in place of the page, between the sidebar and the
 * right edge, whichever screen started it. The top bar and the sidebar stay and still work, so
 * they ask the payment to leave before they do anything else.
 */
export interface PayPlace {
  readonly host: HTMLElement | null;
  /** The payment says it is there; the answer takes it away again. */
  readonly claim: (leave: LeavePayment) => () => void;
  /** What the till has to say meanwhile: a scan is not an item while a payment is open. */
  readonly note: string | null;
}

export const PayPlaceContext = createContext<PayPlace>({ host: null, claim: () => () => {}, note: null });
