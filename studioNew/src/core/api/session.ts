/**
 * In-memory bearer token holder.
 *
 * The API client needs a synchronous token supplier (fetch headers cannot await), while account
 * state lives in a Pinia store and persistence is asynchronous. This module is the bridge: the
 * auth store writes the token here on login/restore and clears it on logout/401.
 */
let currentToken: string | null = null

export function getSessionToken(): string | null {
  return currentToken
}

export function setSessionToken(token: string | null): void {
  currentToken = token
}

export function clearSessionToken(): void {
  currentToken = null
}
