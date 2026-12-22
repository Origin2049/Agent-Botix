import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiApp } from './api.js';
import { configureStore, getStorageInfo } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';

configureStore();
const app = createApiApp();

// ───────────────────────────── Static app ─────────────────────────────

const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('*', (_req, res) => {
    res
      .status(200)
      .type('html')
      .send(
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>Agent Bot 工作台</title></head><body style="font-family:system-ui;padding:48px;background:#f4f6f1;color:#13211b"><h1>Agent Bot 工作台</h1><p>请先运行 <code>pnpm build</code> 构建前端，或使用 <code>pnpm dev</code> 同时启动开发服务。</p></body></html>',
      );
  });
}

const storage = getStorageInfo();
const server = app.listen(PORT, HOST, () => {
  console.log(`Agent Bot 工作台服务已启动：http://${HOST}:${PORT}`);
  console.log(`数据文件：${storage.dbPath}`);
  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    console.log('静态资源：已加载 dist/');
  } else {
    console.log('静态资源：尚未构建，开发模式请访问 Vite 地址（默认 http://127.0.0.1:5173）');
  }
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
