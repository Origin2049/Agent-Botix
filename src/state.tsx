import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from './api';
import type { AppState, StateResponse } from './types';

interface AppContextValue {
  state: AppState | null;
  loading: boolean;
  error: string | null;
  refresh: (silent?: boolean) => Promise<void>;
  applyState: (response: AppState | StateResponse) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function stripResponse(response: AppState | StateResponse): AppState {
  const copy: Record<string, unknown> = { ...(response as unknown as Record<string, unknown>) };
  delete copy.id;
  return copy as unknown as AppState;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedOnce = useRef(false);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const next = await api.getState();
      setState(next);
      setError(null);
      loadedOnce.current = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : '加载工作区时出现错误。';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyState = useCallback((response: AppState | StateResponse) => {
    setState(stripResponse(response));
    setError(null);
    loadedOnce.current = true;
  }, []);

  const value = useMemo(
    () => ({ state, loading, error, refresh, applyState }),
    [state, loading, error, refresh, applyState],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppStateProvider');
  return context;
}
