/**
 * src/ibkr/request-ids.js
 *
 * IBKR's error event carries a single number that is either an order ID or a
 * data-request ID, with nothing to say which. Fane keeps the two ranges apart
 * so an error can be attributed: every data request takes its ID from here,
 * and an order is never placed with an ID in this range.
 */

export const REQUEST_ID_BASE = 1_000_000_000;

let next = REQUEST_ID_BASE;

export function nextRequestId() {
  return next++;
}

export function isRequestId(id) {
  return id >= REQUEST_ID_BASE;
}
