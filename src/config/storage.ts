/** Browser storage keys, one prefix per site so two local projects on the same host never read each other's wallet choice. */
export const storageKey = (name: string) => `debtrix:${name}`;
