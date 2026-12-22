import { createContext, useContext } from 'react';

/**
 * Overlays normally portal to document.body in the standalone app. Inside DSH
 * they portal to a node kept under the scoped `.abw-root`, so the scoped
 * stylesheet and the panel's containing block apply as well.
 */
export const PortalTargetContext = createContext<HTMLElement | null>(null);

export function usePortalTarget(): HTMLElement {
  return useContext(PortalTargetContext) ?? document.body;
}
