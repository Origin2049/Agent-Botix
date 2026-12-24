import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

export const MAX_CAPABILITY_ARCHIVE_BYTES = 20 * 1024 * 1024;
export const MAX_CAPABILITY_UNZIPPED_BYTES = 48 * 1024 * 1024;
export const MAX_CAPABILITY_FILES = 3000;
export const MAX_CAPABILITY_SKILLS = 100;
export const MAX_CAPABILITY_PLUGINS = 30;

const MAX_SKILL_INSTRUCTIONS = 100_000;
const ACCENTS = ['#6F8FF8', '#DF9B4A', '#38A278', '#8F7EE8', '#D97891', '#2CA6B6', '#C4A445'];
const IGNORED_ARCHIVE_PATHS = [
  /(^|\/)__MACOSX(\/|$)/i,
  /(^|\/)\.DS_Store$/i,
  /(^|\/)Thumbs\.db$/i,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
];

const PLUGIN_MANIFEST_NAMES = new Set(['package.json', 'plugin.json', 'dsh-plugin.json']);

export class CapabilityImportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'CapabilityImportError';
    this.status = status;
  }
}

export function ensureCapabilityState(db) {
  if (!db || typeof db !== 'object') return false;
  let changed = false;
  if (!Array.isArray(db.managedPlugins)) {
    db.managedPlugins = [];
    changed = true;
  }
  return changed;
}

/**
 * This is the single capability allow-list used by model context. A tool must
 * exist in Skill management, be enabled, and be selected by the agent. Any id
 * the agent happens to carry that is not in that registry is ignored.
 */
export function getAllowedSkillsForAgent(db, agent) {
  const selected = new Set(Array.isArray(agent?.tools) ? agent.tools : []);
  return (db.tools || []).filter((tool) => selected.has(tool.id) && tool.enabled === true);
}

export function getAllowedPlugins(db, agent) {
  ensureCapabilityState(db);
  const selected = new Set(Array.isArray(agent?.plugins) ? agent.plugins : []);
  return db.managedPlugins.filter((plugin) => plugin.enabled === true && selected.has(plugin.id));
}

function oneLine(value, maxLength = 600) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function safeSourceLabel(value) {
  const base = String(value ?? '').replace(/\\/g, '/').split('/').pop() || '上传的压缩包.zip';
  return oneLine(base, 180) || '上传的压缩包.zip';
}

function slugify(value) {
  const text = String(value ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  if (text) return text;
  return crypto.createHash('sha1').update(String(value ?? '')).digest('hex').slice(0, 10);
}

function uniqueId(taken, prefix, value) {
  const base = `${prefix}-${slugify(value)}`;
  if (!taken.has(base)) return base;
  for (let index = 2; index < 500; index += 1) {
    const candidate = `${base}-${index}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

export function decodeCapabilityArchive(data) {
  if (typeof data !== 'string' || !data.trim()) {
    throw new CapabilityImportError('没有收到压缩包内容，请重新选择文件。');
  }
  const comma = data.startsWith('data:') ? data.indexOf(',') : -1;
  const encoded = (comma >= 0 ? data.slice(comma + 1) : data).replace(/\s+/g, '');
  if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new CapabilityImportError('压缩包内容格式不正确，请重新选择文件。');
  }
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  const decodedSize = Math.floor((encoded.length * 3) / 4) - padding;
  if (decodedSize > MAX_CAPABILITY_ARCHIVE_BYTES) {
    throw new CapabilityImportError('压缩包超过 20MB 上限，请精简内容后重试。', 413);
  }
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length) throw new CapabilityImportError('没有收到压缩包内容，请重新选择文件。');
  return buffer;
}

function normalizeArchivePath(rawPath) {
  const normalized = String(rawPath ?? '').replace(/\\/g, '/').replace(/\0/g, '');
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new CapabilityImportError('压缩包中包含非法路径，已取消导入。');
  }
  const parts = [];
  for (const segment of normalized.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') throw new CapabilityImportError('压缩包中包含路径穿越内容，已取消导入。');
    parts.push(segment);
  }
  if (!parts.length) return '';
  return parts.join('/');
}

function stripCommonRoot(files) {
  if (!files.length) return files;
  const first = files[0].path.split('/')[0];
  if (!first) return files;
  const prefix = `${first}/`;
  if (files.every((file) => file.path.startsWith(prefix))) {
    return files.map((file) => ({ ...file, path: file.path.slice(prefix.length) }));
  }
  return files;
}

async function extractZipFiles(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new CapabilityImportError('无法读取这个压缩包。请确认它是有效的 .zip 文件后重试。');
  }
  const entries = Object.values(zip.files);
  if (entries.length > MAX_CAPABILITY_FILES * 3) {
    throw new CapabilityImportError('压缩包中的文件数量过多，请缩小项目范围后重试。', 413);
  }
  const files = [];
  let totalBytes = 0;
  let ignoredFiles = 0;
  for (const entry of entries) {
    if (entry.dir) continue;
    const relativePath = normalizeArchivePath(entry.name);
    if (!relativePath) continue;
    if (IGNORED_ARCHIVE_PATHS.some((pattern) => pattern.test(relativePath))) {
      ignoredFiles += 1;
      continue;
    }
    if (typeof entry.unixPermissions === 'number' && (entry.unixPermissions & 0o170000) === 0o120000) {
      ignoredFiles += 1;
      continue;
    }
    const declaredSize = Number(entry?._data?.uncompressedSize);
    if (Number.isFinite(declaredSize) && totalBytes + declaredSize > MAX_CAPABILITY_UNZIPPED_BYTES) {
      throw new CapabilityImportError('压缩包解压后超过 48MB 上限，请缩小项目范围后重试。', 413);
    }
    let data;
    try {
      data = await entry.async('nodebuffer');
    } catch {
      throw new CapabilityImportError('压缩包中有损坏的文件，无法完成解压。');
    }
    totalBytes += data.length;
    if (totalBytes > MAX_CAPABILITY_UNZIPPED_BYTES) {
      throw new CapabilityImportError('压缩包解压后超过 48MB 上限，请缩小项目范围后重试。', 413);
    }
    files.push({ path: relativePath, data });
    if (files.length > MAX_CAPABILITY_FILES) {
      throw new CapabilityImportError('压缩包中的文件数量过多，请缩小项目范围后重试。', 413);
    }
  }
  if (!files.length) throw new CapabilityImportError('压缩包里没有可导入的文件。');
  return { files: stripCommonRoot(files), totalBytes, ignoredFiles };
}

/**
 * Minimal YAML frontmatter reader for the two string fields skills need.
 * Handles quoted values and the common `description: >-` / `|` blocks.
 */
function parseFrontmatter(text) {
  const normalized = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  if (lines[0]?.trim() !== '---') return { data: {}, body: normalized.trim() };
  let end = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---' || lines[index].trim() === '...') {
      end = index;
      break;
    }
  }
  if (end < 0) return { data: {}, body: normalized.trim() };
  const data = {};
  let index = 1;
  while (index < end) {
    const match = lines[index].match(/^([A-Za-z0-9_-]+):(?:\s*(.*))?$/);
    if (!match) {
      index += 1;
      continue;
    }
    const key = match[1].toLowerCase();
    const inline = (match[2] || '').trim();
    index += 1;
    if (['|', '>', '|-', '>-', '|+', '>+'].includes(inline)) {
      const block = [];
      while (index < end && (/^\s+/.test(lines[index]) || lines[index].trim() === '')) {
        block.push(lines[index].replace(/^\s{1,2}/, ''));
        index += 1;
      }
      data[key] = block.join(inline.startsWith('>') ? ' ' : '\n').trim();
    } else if (!inline) {
      // Nested mapping or list: not needed by the Skill contract.
      while (index < end && (/^\s+/.test(lines[index]) || lines[index].trim() === '')) index += 1;
    } else {
      data[key] = inline.replace(/^(['"])(.*)\1$/, '$2').trim();
    }
  }
  return { data, body: lines.slice(end + 1).join('\n').trim() };
}

function descriptionFromSkillBody(body) {
  const plain = String(body || '')
    .split('\n')
    .map((line) => line.replace(/^#{1,6}\s*/, '').replace(/[*_`>\[\]]/g, '').trim())
    .filter(Boolean);
  return oneLine(plain[0] || '从压缩包或 GitHub 项目导入的 Skill。', 500);
}

function detectSkills(files) {
  const found = [];
  for (const file of files) {
    if (file.path.split('/').pop()?.toLowerCase() !== 'skill.md') continue;
    const text = file.data.toString('utf8');
    const { data, body } = parseFrontmatter(text);
    const directory = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
    const directoryName = directory.split('/').pop() || '';
    const name = oneLine(data.name || directoryName || '未命名 Skill', 80) || '未命名 Skill';
    const description = oneLine(data.description || descriptionFromSkillBody(body), 500);
    const instructions = body.slice(0, MAX_SKILL_INSTRUCTIONS);
    const fileCount = files.filter((item) => (directory ? item.path.startsWith(`${directory}/`) : true)).length;
    found.push({ name, description, instructions, path: file.path, fileCount });
  }
  return found;
}

function parseJsonData(data) {
  try {
    return JSON.parse(data.toString('utf8'));
  } catch {
    return null;
  }
}

function joinRelativePath(directory, relative) {
  if (!relative || typeof relative !== 'string') return null;
  const candidate = path.posix.normalize(path.posix.join(directory || '.', relative));
  if (candidate.startsWith('..') || path.posix.isAbsolute(candidate)) return null;
  return candidate.replace(/^\.\//, '');
}

function readLocaleMeta(filesByPath, directory) {
  for (const locale of ['zh.json', 'zh-CN.json', 'en.json']) {
    const raw = filesByPath.get(joinRelativePath(directory, `locale/${locale}`));
    if (!raw) continue;
    const parsed = parseJsonData(raw.data);
    const meta = parsed?.meta && typeof parsed.meta === 'object' ? parsed.meta : parsed;
    const title = oneLine(meta?.title || '', 120);
    const description = oneLine(meta?.description || '', 600);
    if (title || description) return { title, description };
  }
  return {};
}

function detectPlugins(files) {
  const filesByPath = new Map(files.map((file) => [file.path, file]));
  const found = [];
  const seen = new Set();
  for (const file of files) {
    const basename = file.path.split('/').pop() || '';
    if (!PLUGIN_MANIFEST_NAMES.has(basename)) continue;
    const manifest = parseJsonData(file.data);
    if (!manifest || typeof manifest !== 'object') continue;
    const directory = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
    if (basename === 'package.json') {
      const hasDshMarker = Boolean(manifest.dsh && typeof manifest.dsh === 'object' && (manifest.dsh.bundle || manifest.dsh.client || manifest.dsh.skills));
      const hasPatch = Boolean(filesByPath.get(joinRelativePath(directory, 'cordis.patch.yml')));
      if (!hasDshMarker && !hasPatch) continue;
    } else if (!manifest.name) {
      continue;
    }
    const key = `${directory}:${basename}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const localeMeta = readLocaleMeta(filesByPath, directory);
    const packageName = oneLine(manifest.name || directory.split('/').pop() || '未命名插件', 160);
    const title = oneLine(
      localeMeta.title || manifest.meta?.title || manifest.displayName || manifest.title || packageName.split('/').pop(),
      120,
    );
    const description = oneLine(
      localeMeta.description || manifest.meta?.description || manifest.description || '从压缩包或 GitHub 项目导入的插件。',
      600,
    );
    found.push({
      packageName,
      title: title || packageName || '未命名插件',
      description,
      version: oneLine(manifest.version || '', 40),
      manifestPath: file.path,
      format: manifest.dsh?.bundle ? 'dsh-bundle' : 'plugin-manifest',
      directory,
    });
  }
  return found;
}

function writeExtractedFiles(dataDir, batchId, files) {
  const root = path.resolve(dataDir, 'capabilities', 'packages', batchId);
  for (const file of files) {
    const destination = path.resolve(root, file.path);
    if (destination !== root && !destination.startsWith(`${root}${path.sep}`)) {
      throw new CapabilityImportError('压缩包路径不安全，已取消导入。');
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, file.data);
  }
  return path.relative(dataDir, root).replace(/\\/g, '/');
}

function registerArchive(db, archive, { source, sourceLabel, sourceUrl, subdir }, dataDir) {
  ensureCapabilityState(db);
  const normSubdir = subdir ? normalizeArchivePath(subdir).replace(/\/+$/, '') : '';
  let files = archive.files;
  if (normSubdir) {
    const prefix = `${normSubdir}/`;
    files = files.filter((file) => file.path.startsWith(prefix)).map((file) => ({
      ...file,
      path: file.path.slice(prefix.length),
    }));
    if (!files.length) {
      throw new CapabilityImportError(`仓库里没有找到子目录「${normSubdir}」中的文件。`, 404);
    }
    files = stripCommonRoot(files);
  }
  const skills = detectSkills(files);
  const plugins = detectPlugins(files);
  if (!skills.length && !plugins.length) {
    throw new CapabilityImportError(
      '没有找到可导入的 Skill 或插件。压缩包中需要包含 SKILL.md（推荐放在 <名称>/SKILL.md），或包含声明 dsh.bundle 的 package.json 插件包。',
    );
  }
  if (skills.length > MAX_CAPABILITY_SKILLS) {
    throw new CapabilityImportError(`一次最多导入 ${MAX_CAPABILITY_SKILLS} 个 Skill，请缩小项目范围后重试。`, 413);
  }
  if (plugins.length > MAX_CAPABILITY_PLUGINS) {
    throw new CapabilityImportError(`一次最多导入 ${MAX_CAPABILITY_PLUGINS} 个插件，请缩小项目范围后重试。`, 413);
  }
  // Some real skill repositories ship the same frontmatter name in two
  // categories. Keep both entries importable and disambiguate only the label.
  skills.sort((left, right) => left.path.localeCompare(right.path));
  const usedSkillNames = new Set();
  for (const skill of skills) {
    const base = skill.name;
    let candidate = base;
    let suffix = 2;
    while (usedSkillNames.has(candidate.toLowerCase())) {
      candidate = `${base} (${suffix})`;
      suffix += 1;
    }
    skill.name = candidate;
    usedSkillNames.add(candidate.toLowerCase());
  }
  plugins.sort((left, right) => left.manifestPath.localeCompare(right.manifestPath));
  const pluginNames = new Set(plugins.map((plugin) => plugin.packageName.toLowerCase()));
  if (pluginNames.size !== plugins.length) {
    throw new CapabilityImportError('项目里存在重名插件，请先重命名后再导入。');
  }

  const batchId = `cap-${crypto.randomUUID().slice(0, 8)}`;
  const storedPath = writeExtractedFiles(dataDir, batchId, files);
  const now = new Date().toISOString();
  const importedSkills = [];
  const importedPlugins = [];
  const updatedSkillIds = [];
  const updatedPluginIds = [];

  for (const skill of skills) {
    let existing = db.tools.find(
      (tool) => tool.source && String(tool.name).toLowerCase() === String(skill.name).toLowerCase(),
    );
    if (!existing) {
      const taken = new Set(db.tools.map((tool) => tool.id));
      const id = uniqueId(taken, 'skill', skill.name);
      existing = {
        id,
        name: skill.name,
        description: skill.description,
        category: 'imported',
        icon: 'sparkles',
        enabled: true,
        calls: 0,
        accent: ACCENTS[db.tools.length % ACCENTS.length],
      };
      db.tools.push(existing);
    } else {
      updatedSkillIds.push(existing.id);
    }
    Object.assign(existing, {
      name: skill.name,
      description: skill.description,
      instructions: skill.instructions,
      source,
      sourceLabel,
      ...(sourceUrl ? { sourceUrl } : { sourceUrl: '' }),
      importedAt: now,
      fileCount: skill.fileCount,
      importBatch: batchId,
      storagePath: storedPath,
    });
    importedSkills.push({
      id: existing.id,
      name: existing.name,
      description: existing.description,
      updated: updatedSkillIds.includes(existing.id),
    });
  }

  for (const plugin of plugins) {
    let existing = db.managedPlugins.find(
      (item) => String(item.packageName).toLowerCase() === plugin.packageName.toLowerCase(),
    );
    if (!existing) {
      const taken = new Set(db.managedPlugins.map((item) => item.id));
      const id = uniqueId(taken, 'plugin', plugin.packageName);
      existing = {
        id,
        enabled: true,
        accent: ACCENTS[(db.managedPlugins.length + 2) % ACCENTS.length],
      };
      db.managedPlugins.push(existing);
    } else {
      updatedPluginIds.push(existing.id);
    }
    Object.assign(existing, {
      packageName: plugin.packageName,
      title: plugin.title,
      description: plugin.description,
      version: plugin.version,
      manifestPath: plugin.manifestPath,
      format: plugin.format,
      source,
      sourceLabel,
      sourceUrl: sourceUrl || '',
      importedAt: now,
      fileCount: plugin.directory
        ? files.filter((file) => file.path.startsWith(`${plugin.directory}/`) || file.path === plugin.manifestPath).length
        : files.length,
      importBatch: batchId,
      storagePath: storedPath,
    });
    importedPlugins.push({
      id: existing.id,
      title: existing.title,
      version: existing.version || '',
      updated: updatedPluginIds.includes(existing.id),
    });
  }

  return {
    source,
    sourceLabel,
    ...(sourceUrl ? { sourceUrl } : {}),
    skills: importedSkills,
    plugins: importedPlugins,
    files: files.length,
    bytes: archive.totalBytes,
    ignoredFiles: archive.ignoredFiles,
    storagePath: storedPath,
  };
}

export async function importSkillsAndPluginsFromZip(db, { data, fileName }, dataDir) {
  const buffer = decodeCapabilityArchive(data);
  const archive = await extractZipFiles(buffer);
  return registerArchive(
    db,
    archive,
    { source: 'zip', sourceLabel: safeSourceLabel(fileName), sourceUrl: '', subdir: '' },
    dataDir,
  );
}

function parseGitHubUrl(rawUrl) {
  let text = String(rawUrl ?? '').trim();
  if (!text) throw new CapabilityImportError('请填写 GitHub 项目链接。');
  if (text.length > 500) throw new CapabilityImportError('GitHub 链接太长了，请检查后重试。');
  if (/^git@github\.com:/i.test(text)) text = `https://github.com/${text.replace(/^git@github\.com:/i, '')}`;
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new CapabilityImportError('GitHub 链接格式不正确，请粘贴 https://github.com/owner/repo。');
  }
  if (!['https:', 'http:'].includes(url.protocol)) throw new CapabilityImportError('GitHub 链接格式不正确。');
  const host = url.hostname.toLowerCase();
  let parts;
  try {
    parts = url.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
  } catch {
    throw new CapabilityImportError('GitHub 链接里的编码格式不正确，请粘贴项目主页链接。');
  }
  if (host === 'api.github.com') {
    if (parts[0] !== 'repos' || parts.length < 3) throw new CapabilityImportError('请粘贴 GitHub 项目主页链接，例如 https://github.com/owner/repo。');
    parts.splice(0, 1);
  } else if (!['github.com', 'www.github.com'].includes(host)) {
    throw new CapabilityImportError('目前只支持 GitHub 项目链接（github.com）。');
  }
  const owner = parts[0];
  const repo = String(parts[1] || '').replace(/\.git$/i, '');
  if (!owner || !repo || !/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new CapabilityImportError('GitHub 链接里没有有效的 owner/repo，请检查后重试。');
  }
  let ref = '';
  let subdir = '';
  if (parts[2] === 'tree' && parts[3]) {
    ref = parts[3];
    subdir = parts.slice(4).join('/');
  }
  if (subdir && normalizeArchivePath(subdir).startsWith('..')) {
    throw new CapabilityImportError('GitHub 链接中的子目录路径不安全。');
  }
  return {
    owner,
    repo,
    ref,
    subdir,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
    displayName: `${owner}/${repo}`,
  };
}

function githubErrorText(status, payload) {
  if (status === 404) return 'GitHub 仓库不存在，或它是没有公开访问权限的私有仓库。';
  if (status === 403) return 'GitHub 拒绝了访问（可能是匿名 API 调用达到限额）。请稍后在 GitHub 网页确认项目公开可读后再试。';
  if (status === 401) return 'GitHub 拒绝访问，请确认项目是公开仓库。';
  const message = oneLine(payload?.message || '', 200);
  return `GitHub 返回错误（${status}）${message ? `：${message}` : ''}。`;
}

async function fetchGithubJson(url) {
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'agent-bot-workbench',
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new CapabilityImportError('连接 GitHub 超时，请稍后重试。', 504);
    }
    throw new CapabilityImportError('无法连接 GitHub，请检查网络后重试。', 502);
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // Keep the HTTP status as the useful error detail.
  }
  if (!response.ok) throw new CapabilityImportError(githubErrorText(response.status, payload), response.status === 404 ? 404 : 502);
  return payload;
}

async function fetchGithubZip(url) {
  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/zip', 'User-Agent': 'agent-bot-workbench' },
      redirect: 'follow',
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new CapabilityImportError('下载 GitHub 项目超时，请稍后重试。', 504);
    }
    throw new CapabilityImportError('无法下载 GitHub 项目，请检查网络后重试。', 502);
  }
  if (!response.ok) throw new CapabilityImportError(githubErrorText(response.status, null), 502);
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_CAPABILITY_ARCHIVE_BYTES) {
    throw new CapabilityImportError('这个 GitHub 项目压缩包超过 20MB 上限，请改用包含所需 Skill/插件的子目录链接。', 413);
  }
  if (!response.body) throw new CapabilityImportError('GitHub 没有返回可读取的项目压缩包。', 502);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_CAPABILITY_ARCHIVE_BYTES) {
        await reader.cancel();
        throw new CapabilityImportError('这个 GitHub 项目压缩包超过 20MB 上限，请改用包含所需 Skill/插件的子目录链接。', 413);
      }
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    if (error instanceof CapabilityImportError) throw error;
    throw new CapabilityImportError('下载 GitHub 项目时连接中断，请稍后重试。', 502);
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) throw new CapabilityImportError('GitHub 项目压缩包是空的。', 502);
  return buffer;
}

export async function importSkillsAndPluginsFromGitHub(db, { url: rawUrl, ref: explicitRef }, dataDir) {
  ensureCapabilityState(db);
  const repo = parseGitHubUrl(rawUrl);
  if (explicitRef && !repo.ref) {
    const candidate = String(explicitRef).trim();
    if (!/^[A-Za-z0-9_./-]{1,160}$/.test(candidate) || candidate.includes('..')) {
      throw new CapabilityImportError('分支或标签名称格式不正确。');
    }
    repo.ref = candidate;
  }
  const metadata = await fetchGithubJson(`https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`);
  const ref = repo.ref || metadata?.default_branch || 'main';
  const zipUrl = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/zipball/${ref
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')}`;
  const buffer = await fetchGithubZip(zipUrl);
  const archive = await extractZipFiles(buffer);
  const label = oneLine(`${repo.displayName}${repo.subdir ? ` · ${repo.subdir}` : ''}`, 180);
  const result = registerArchive(
    db,
    archive,
    {
      source: 'github',
      sourceLabel: label,
      sourceUrl: repo.canonicalUrl,
      subdir: repo.subdir,
    },
    dataDir,
  );
  result.github = { owner: repo.owner, repo: repo.repo, ref };
  return result;
}

/**
 * Build the model-visible capability section from the governed registry only.
 * Imported Skill bodies are included only when the Skill is enabled and this
 * agent selected it, which makes the Skill/Plugin management pages the
 * authoritative call allow-list.
 */
export function buildCapabilityPromptSection(db, agent) {
  const allowedSkills = getAllowedSkillsForAgent(db, agent);
  const allowedPlugins = getAllowedPlugins(db, agent);
  let text =
    '\n\n## 工作区已授权能力（调用白名单）\n' +
    '只有下面列出的 Skill 与插件属于本工作区允许调用的范围。未列出、已停用或未授权给本 Bot 的项目都不可调用；不要假装调用它们。';
  if (!allowedSkills.length) {
    text += '\n当前没有授权给本 Bot 的 Skill。';
  } else {
    text += `\n\n### 已授权 Skill\n${allowedSkills
      .map((tool) => `- ${tool.name}：${tool.description || '已登记的工作区 Skill'}`)
      .join('\n')}`;
  }
  if (allowedPlugins.length) {
    text += `\n\n### 已授权插件\n${allowedPlugins
      .map((plugin) => `- ${plugin.title || plugin.packageName}：${plugin.description || '已登记的工作区插件'}`)
      .join('\n')}\n这些插件来自插件管理；仅在任务需要时使用，不要声称调用了未提供的能力。`;
  }
  const withInstructions = allowedSkills.filter((tool) => tool.instructions && tool.instructions.trim());
  if (withInstructions.length) {
    let budget = 12_000;
    const sections = [];
    for (const skill of withInstructions) {
      if (budget <= 200) break;
      const full = String(skill.instructions).trim();
      const clip = full.slice(0, Math.min(6_000, budget));
      budget -= clip.length;
      sections.push(`### ${skill.name}\n${clip}${clip.length < full.length ? '\n（Skill 说明过长，已截断。）' : ''}`);
    }
    if (sections.length) {
      text += `\n\n### 已授权 Skill 指令\n以下是 Skill 管理中启用并由本 Bot 选用的 Skill 说明，请按需遵循：\n\n${sections.join('\n\n')}`;
    }
  }
  return text;
}
