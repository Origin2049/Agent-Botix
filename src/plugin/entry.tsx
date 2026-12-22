import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App';
import { setApiBase } from '../api';
import { PortalTargetContext } from '../portal';
import { setEmbedded } from '../runtime';
import { AppStateProvider } from '../state';
import { ToastProvider } from '../toast';
import pluginCss from 'virtual:agent-bot-css';

const PACKAGE_ID = 'agent-bot-workbench';
const PANEL_ID = 'agent-bot-workbench';
const API_BASE = '/agent-bot-workbench/api';
const LOCALE_NAMESPACE = 'agentBotWorkbench';

const LOCALES: Record<string, Record<string, string>> = {
  zh: { panel: 'Agent Bot 工作台', label: 'Agent Bot' },
  en: { panel: 'Agent Bot workbench', label: 'Agent Bot' },
};

function AgentBotPanelIcon({ size }: { size?: number }) {
  const edge = size || 20;
  return (
    <svg width={edge} height={edge} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4.2" y="7.1" width="15.6" height="12.4" rx="4.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 4.1v3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="8.9" cy="12.5" r="1.25" fill="currentColor" />
      <circle cx="15.1" cy="12.5" r="1.25" fill="currentColor" />
      <path d="M9.1 16.1h5.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M19.2 3.3l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5.5-1.3Z" fill="#e79b43" />
    </svg>
  );
}

function AgentBotWorkbench() {
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  return (
    <div className="abw-host" data-agent-bot-workbench="">
      <style>{pluginCss}</style>
      <div className="abw-root">
        <PortalTargetContext.Provider value={portalTarget}>
          <MemoryRouter initialEntries={['/']}>
            <AppStateProvider>
              <ToastProvider>
                <AppRoutes />
              </ToastProvider>
            </AppStateProvider>
          </MemoryRouter>
        </PortalTargetContext.Provider>
        <div className="abw-portal-layer" ref={setPortalTarget} />
      </div>
    </div>
  );
}

setApiBase(API_BASE);
setEmbedded(true);

const plugin = {
  inject: ['slots', 'locale', 'layout'],
  apply(ctx: any) {
    ctx.effect(
      () => ctx.locale.register(LOCALE_NAMESPACE, LOCALES),
      'agent-bot-workbench: locale dictionaries',
    );
    const t = ctx.locale.bind(LOCALE_NAMESPACE);

    ctx.slots.inject('main', () =>
      ctx.slots.register(
        {
          name: 'main',
          key: PANEL_ID,
          locale: LOCALE_NAMESPACE,
        },
        AgentBotWorkbench,
      ),
    );

    ctx.slots.inject('sidebar.panellist', () =>
      ctx.slots.register(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: -20,
          label: () => t('panel'),
          locale: LOCALE_NAMESPACE,
        },
        AgentBotPanelIcon,
      ),
    );
  },
};

export default plugin;
export { PACKAGE_ID, PANEL_ID, AgentBotWorkbench, AgentBotPanelIcon };
