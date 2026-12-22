/**
 * DSH Host half of Agent Bot workbench.
 *
 * The existing Express API is mounted under a dedicated auth-required route
 * on the running DSH web server. Data lives outside the package, in a DSH
 * home directory, so updating the plugin does not overwrite the workspace.
 */
import os from 'node:os';
import path from 'node:path';
import { createApiApp } from '../server/api.js';
import { configureStore, getStorageInfo } from '../server/store.js';

export const inject = ['webServer'];

/** Route prefix used by the browser half for fetch and streaming chat. */
export const API_PREFIX = '/agent-bot-workbench';

function localizedText(value) {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  for (const key of ['zh-CN', 'zh_cn', 'zh', 'en']) {
    if (typeof value[key] === 'string' && value[key].trim()) return value[key].trim();
  }
  return Object.values(value).find((item) => typeof item === 'string' && item.trim())?.trim() || '';
}

function toHostPlugin(bundle) {
  const fallbackName = String(bundle.name || '').replace(/^@deepseek-ai\//, '');
  return {
    name: String(bundle.name || fallbackName),
    title: localizedText(bundle.meta?.title) || fallbackName || '未命名插件',
    description: localizedText(bundle.meta?.description) || String(bundle.description || ''),
    ...(bundle.version ? { version: String(bundle.version) } : {}),
    enabled: Boolean(bundle.enabled),
    installed: Boolean(bundle.installed),
    official: Boolean(bundle.official),
    rowCount: Array.isArray(bundle.rows) ? bundle.rows.length : 0,
    ...(bundle.error
      ? { error: String(bundle.error.diagnostic || bundle.error.code || '插件状态异常') }
      : {}),
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ dataDir?: string }} [config]
 */
export function apply(ctx, config = {}) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const dataDir = config.dataDir
    ? path.resolve(config.dataDir)
    : path.join(home, 'agent-bot-workbench');
  configureStore({ dataDir });

  const apiApp = createApiApp({
    hostPlugins: async () => {
      let manager;
      try {
        manager = typeof ctx.get === 'function' ? ctx.get('pluginManager') : ctx.pluginManager;
      } catch {
        manager = undefined;
      }
      if (!manager || typeof manager.listBundles !== 'function') {
        return {
          available: false,
          reason: '当前运行环境没有可用的 DSH 插件管理器。请在 DSH 主面板中打开 Agent Bot 工作台查看插件列表。',
          plugins: [],
        };
      }
      const bundles = await manager.listBundles();
      const plugins = (Array.isArray(bundles) ? bundles : [])
        .filter((bundle) => bundle?.enabled || bundle?.installed)
        .map(toHostPlugin)
        .sort(
          (left, right) =>
            Number(right.enabled) - Number(left.enabled) ||
            left.title.localeCompare(right.title, 'zh-CN'),
        );
      return { available: true, plugins, refreshedAt: new Date().toISOString() };
    },
  });
  const handler = (req, res) => {
    const rawUrl = req.url || '/';
    const queryIndex = rawUrl.indexOf('?');
    const pathname = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
    const query = queryIndex === -1 ? '' : rawUrl.slice(queryIndex);

    if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) {
      sendJson(res, 404, { error: '接口不存在。' });
      return;
    }

    let nextPath = pathname.slice(API_PREFIX.length) || '/';
    if (!nextPath.startsWith('/')) nextPath = `/${nextPath}`;
    req.url = `${nextPath}${query}`;

    try {
      apiApp(req, res, (error) => {
        if (res.headersSent) {
          res.end();
          return;
        }
        if (error) {
          console.error('[agent-bot-workbench] API fallback error', error);
          sendJson(res, 500, { error: '服务暂时不可用，请稍后重试。' });
        } else {
          sendJson(res, 404, { error: '接口不存在。' });
        }
      });
    } catch (error) {
      console.error('[agent-bot-workbench] API dispatch error', error);
      if (!res.headersSent) sendJson(res, 500, { error: '服务暂时不可用，请稍后重试。' });
      else res.end();
    }
  };

  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler }),
    'agent-bot-workbench: HTTP API',
  );

  // The product UI shows its own storage note; this is for Host logs only.
  const storage = getStorageInfo();
  ctx.logger?.info?.(`Agent Bot workbench API ready at ${API_PREFIX} · ${storage.dbPath}`);
}
