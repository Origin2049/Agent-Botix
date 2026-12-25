import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DocumentImportError,
  MAX_IMPORT_BYTES,
  extractDocument,
  getImportFormat,
  importTitleFromName,
} from './document-import.js';

export const KNOWLEDGE_FOLDER_DEFAULT_MAX_FILES = 5000;
const MAX_FOLDER_DEPTH = 8;
const SKIP_DIRECTORIES = new Set(['node_modules', '.git', '.svn', '.hg', '__MACOSX']);

export function knowledgeFolderMaxFiles() {
  const configured = Number(process.env.AGENT_BOT_KNOWLEDGE_FOLDER_MAX_FILES);
  if (Number.isFinite(configured) && configured >= 1) return Math.floor(configured);
  return KNOWLEDGE_FOLDER_DEFAULT_MAX_FILES;
}

export class KnowledgeFolderError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'KnowledgeFolderError';
    this.status = status;
  }
}

export function resolveKnowledgeFolderPath(raw) {
  let value = String(raw ?? '').trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  if (!value) throw new KnowledgeFolderError('请填写知识库文件夹的路径。');
  value = value.replace(/%([^%]+)%/g, (match, key) => process.env[key] || match);
  if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) {
    value = path.join(os.homedir(), value.slice(1));
  }
  return path.resolve(value);
}

function fileFingerprint(entries) {
  return crypto
    .createHash('sha256')
    .update(entries.map((entry) => `${entry.relativePath}|${entry.size}|${entry.mtimeMs}`).join('\n'))
    .digest('hex');
}

async function collectFolderFiles(root) {
  const files = [];
  const failures = [];
  const maxFiles = knowledgeFolderMaxFiles();

  async function walk(directory, depth) {
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
      failures.push(`${path.relative(root, directory) || '.'}：${error.message}`);
      return;
    }
    entries.sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRECTORIES.has(entry.name)) continue;
        if (depth >= MAX_FOLDER_DEPTH) {
          failures.push(`${path.relative(root, fullPath)}：目录层级超过 ${MAX_FOLDER_DEPTH} 层，已跳过`);
          continue;
        }
        await walk(fullPath, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const format = getImportFormat(entry.name);
      if (!format) continue;
      if (files.length >= maxFiles) {
        throw new KnowledgeFolderError(
          `文件夹中的可导入文件超过当前上限 ${maxFiles} 篇。可以设置环境变量 AGENT_BOT_KNOWLEDGE_FOLDER_MAX_FILES（例如 10000）后重启 DSH 再连接。`,
        );
      }
      try {
        const stat = await fs.stat(fullPath);
        if (stat.size === 0) {
          failures.push(`${path.relative(root, fullPath)}：空文件，已跳过`);
          continue;
        }
        if (stat.size > MAX_IMPORT_BYTES) {
          failures.push(`${path.relative(root, fullPath)}：超过 20MB，已跳过`);
          continue;
        }
        files.push({
          fullPath,
          fileName: entry.name,
          relativePath: path.relative(root, fullPath).split(path.sep).join('/'),
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          label: format.label,
        });
      } catch (error) {
        failures.push(`${path.relative(root, fullPath)}：${error.message}`);
      }
    }
  }

  await walk(root, 0);
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'zh-CN'));
  return { files, failures };
}

/**
 * Scan a folder and make its supported files the complete knowledge base.
 * Existing folder-backed documents keep their ids when their relative path
 * still exists, so Bot knowledge selections and citations stay stable.
 */
export async function syncKnowledgeFolder(db, requestedPath, { force = true } = {}) {
  let root;
  try {
    root = requestedPath ? resolveKnowledgeFolderPath(requestedPath) : resolveKnowledgeFolderPath(db.knowledgeFolder?.path);
  } catch (error) {
    if (error instanceof KnowledgeFolderError) throw error;
    throw new KnowledgeFolderError('知识库文件夹路径不正确。');
  }
  let stat;
  try {
    stat = await fs.stat(root);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new KnowledgeFolderError(`找不到文件夹：「${root}」`);
    throw new KnowledgeFolderError(`无法读取文件夹「${root}」：${error.message}`);
  }
  if (!stat.isDirectory()) throw new KnowledgeFolderError(`这个路径不是文件夹：「${root}」`);

  const { files, failures } = await collectFolderFiles(root);
  const maxFiles = knowledgeFolderMaxFiles();
  const fingerprint = fileFingerprint(files);
  const previousFolder = db.knowledgeFolder || null;
  if (
    !force &&
    previousFolder?.path === root &&
    previousFolder?.fingerprint === fingerprint &&
    previousFolder?.maxFiles === maxFiles
  ) {
    return {
      changed: false,
      same: true,
      added: 0,
      updated: 0,
      removed: 0,
      fileCount: files.length,
      failures,
      folder: previousFolder,
    };
  }

  const now = new Date().toISOString();
  const existingByPath = new Map();
  for (const document of db.documents || []) {
    if (document.source === 'folder' && document.folderRelativePath) {
      existingByPath.set(document.folderRelativePath, document);
    }
  }

  const nextDocuments = [];
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  const usedIds = new Set();
  for (const file of files) {
    const existing = existingByPath.get(file.relativePath);
    try {
      const sameFile =
        existing &&
        existing.folderFileModifiedAt === file.mtimeMs &&
        existing.folderFileSize === file.size;
      const buffer = sameFile ? null : await fs.readFile(file.fullPath);
      const extracted = sameFile
        ? null
        : await extractDocument(file.fileName, buffer);
      const title = existing?.title || importTitleFromName(file.fileName);
      const content = extracted?.content ?? existing?.content ?? '';
      const changed =
        !existing ||
        existing.content !== content ||
        existing.folderFileModifiedAt !== file.mtimeMs ||
        existing.folderFileSize !== file.size;
      const document = {
        id: existing?.id || `doc-${crypto.randomUUID().slice(0, 8)}`,
        title,
        category: existing?.category || '其他',
        content,
        source: 'folder',
        importFormat: extracted?.label || existing?.importFormat || file.label,
        enabled: existing?.enabled ?? true,
        folderRelativePath: file.relativePath,
        folderFileSize: file.size,
        folderFileModifiedAt: file.mtimeMs,
        createdAt: existing?.createdAt || now,
        updatedAt: changed ? now : existing.updatedAt,
      };
      nextDocuments.push(document);
      usedIds.add(document.id);
      if (!existing) added += 1;
      else if (changed) updated += 1;
      else unchanged += 1;
    } catch (error) {
      failures.push(`${file.relativePath}：${error.message}`);
      if (existing) {
        nextDocuments.push(existing);
        usedIds.add(existing.id);
        unchanged += 1;
      }
    }
  }

  const removed = [...existingByPath.values()].filter((document) => !usedIds.has(document.id)).length;
  db.documents = nextDocuments;
  db.knowledgeFolder = {
    path: root,
    lastSyncedAt: now,
    fingerprint,
    maxFiles,
    fileCount: nextDocuments.length,
    totalChars: nextDocuments.reduce((sum, document) => sum + (document.content?.length || 0), 0),
    failures: failures.slice(0, 30),
    lastError: null,
  };
  return {
    changed: added > 0 || updated > 0 || removed > 0 || previousFolder?.path !== root,
    same: unchanged === nextDocuments.length && added === 0 && updated === 0 && removed === 0,
    added,
    updated,
    removed,
    fileCount: nextDocuments.length,
    failures,
    folder: db.knowledgeFolder,
  };
}

/**
 * Cheaply check whether the folder's supported file manifest changed. This is
 * called before chat/state reads, so newly added or edited files show up
 * without asking the user to press a refresh button.
 */
export async function syncKnowledgeFolderIfNeeded(db) {
  const folder = db.knowledgeFolder;
  if (!folder?.path) return { changed: false, skipped: true };
  try {
    const hadError = Boolean(folder.lastError);
    const result = await syncKnowledgeFolder(db, folder.path, { force: false });
    if (result.same) {
      folder.lastError = null;
      if (hadError) return { ...result, recovered: true };
    }
    return result;
  } catch (error) {
    if (error instanceof KnowledgeFolderError || error instanceof DocumentImportError) {
      folder.lastError = error.message;
      return { changed: false, error: error.message };
    }
    folder.lastError = '知识库文件夹同步失败，请检查路径和文件访问权限。';
    return { changed: false, error: folder.lastError };
  }
}

export function disconnectKnowledgeFolder(db) {
  const previous = db.knowledgeFolder || null;
  db.knowledgeFolder = null;
  return previous;
}
