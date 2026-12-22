let embedded = false;

/** Switches window-level layout effects off when the app runs inside a DSH slot. */
export function setEmbedded(next: boolean): void {
  embedded = next;
}

export function isEmbedded(): boolean {
  return embedded;
}
