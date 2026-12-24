import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ARTIFACT_MAX_BYTES = 25 * 1024 * 1024;
export const ARTIFACT_TYPES = ['document', 'code', 'image', 'video'];

const ARTIFACT_FORMATS = {
  '.md': ['document', 'text/markdown; charset=utf-8'],
  '.markdown': ['document', 'text/markdown; charset=utf-8'],
  '.txt': ['document', 'text/plain; charset=utf-8'],
  '.pdf': ['document', 'application/pdf'],
  '.doc': ['document', 'application/msword'],
  '.docx': ['document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xls': ['document', 'application/vnd.ms-excel'],
  '.xlsx': ['document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.ppt': ['document', 'application/vnd.ms-powerpoint'],
  '.pptx': ['document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  '.csv': ['document', 'text/csv; charset=utf-8'],
  '.js': ['code', 'text/javascript; charset=utf-8'],
  '.mjs': ['code', 'text/javascript; charset=utf-8'],
  '.cjs': ['code', 'text/javascript; charset=utf-8'],
  '.jsx': ['code', 'text/jsx; charset=utf-8'],
  '.ts': ['code', 'text/typescript; charset=utf-8'],
  '.tsx': ['code', 'text/tsx; charset=utf-8'],
  '.json': ['code', 'application/json; charset=utf-8'],
  '.html': ['code', 'text/html; charset=utf-8'],
  '.htm': ['code', 'text/html; charset=utf-8'],
  '.css': ['code', 'text/css; charset=utf-8'],
  '.scss': ['code', 'text/scss; charset=utf-8'],
  '.py': ['code', 'text/x-python; charset=utf-8'],
  '.ipynb': ['code', 'application/x-ipynb+json'],
  '.java': ['code', 'text/plain; charset=utf-8'],
  '.kt': ['code', 'text/plain; charset=utf-8'],
  '.go': ['code', 'text/plain; charset=utf-8'],
  '.rs': ['code', 'text/plain; charset=utf-8'],
  '.c': ['code', 'text/plain; charset=utf-8'],
  '.h': ['code', 'text/plain; charset=utf-8'],
  '.cpp': ['code', 'text/plain; charset=utf-8'],
  '.cs': ['code', 'text/plain; charset=utf-8'],
  '.php': ['code', 'text/plain; charset=utf-8'],
  '.rb': ['code', 'text/plain; charset=utf-8'],
  '.swift': ['code', 'text/plain; charset=utf-8'],
  '.sql': ['code', 'text/plain; charset=utf-8'],
  '.sh': ['code', 'text/plain; charset=utf-8'],
  '.bash': ['code', 'text/plain; charset=utf-8'],
  '.ps1': ['code', 'text/plain; charset=utf-8'],
  '.bat': ['code', 'text/plain; charset=utf-8'],
  '.yml': ['code', 'text/yaml; charset=utf-8'],
  '.yaml': ['code', 'text/yaml; charset=utf-8'],
  '.xml': ['code', 'application/xml; charset=utf-8'],
  '.toml': ['code', 'text/plain; charset=utf-8'],
  '.vue': ['code', 'text/plain; charset=utf-8'],
  '.svelte': ['code', 'text/plain; charset=utf-8'],
  '.dart': ['code', 'text/plain; charset=utf-8'],
  '.lua': ['code', 'text/plain; charset=utf-8'],
  '.r': ['code', 'text/plain; charset=utf-8'],
  '.png': ['image', 'image/png'],
  '.jpg': ['image', 'image/jpeg'],
  '.jpeg': ['image', 'image/jpeg'],
  '.gif': ['image', 'image/gif'],
  '.webp': ['image', 'image/webp'],
  '.svg': ['image', 'image/svg+xml'],
  '.bmp': ['image', 'image/bmp'],
  '.avif': ['image', 'image/avif'],
  '.ico': ['image', 'image/x-icon'],
  '.mp4': ['video', 'video/mp4'],
  '.webm': ['video', 'video/webm'],
  '.mov': ['video', 'video/quicktime'],
  '.m4v': ['video', 'video/x-m4v'],
  '.ogv': ['video', 'video/ogg'],
};

export class ArtifactError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ArtifactError';
    this.status = status;
  }
}

export function ensureArtifactState(db) {
  let changed = false;
  if (!Array.isArray(db.artifactSpaces)) {
    db.artifactSpaces = [];
    changed = true;
  }
  for (const space of db.artifactSpaces) {
    if (!Array.isArray(space.artifacts)) {
      space.artifacts = [];
      changed = true;
    }
  }
  return changed;
}

export function getArtifactFormat(fileName) {
  const extension = path.extname(String(fileName || '')).toLowerCase();
  const entry = ARTIFACT_FORMATS[extension];
  if (!entry) return null;
  return { extension, type: entry[0], mime: entry[1] };
}

export function artifactTypesSummary(space) {
  const counts = { document: 0, code: 0, image: 0, video: 0 };
  for (const item of space.artifacts || []) {
    if (Object.prototype.hasOwnProperty.call(counts, item.type)) counts[item.type] += 1;
  }
  return counts;
}

function cleanText(value, maxLength) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function createArtifactSpace(db, { name, description } = {}) {
  ensureArtifactState(db);
  const cleanName = cleanText(name, 60);
  if (!cleanName) throw new ArtifactError('请填写产物空间名称（通常是项目名称）。');
  const timestamp = new Date().toISOString();
  const space = {
    id: `space-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    description: cleanText(description, 300),
    createdAt: timestamp,
    updatedAt: timestamp,
    artifacts: [],
  };
  db.artifactSpaces.unshift(space);
  return space;
}

export function updateArtifactSpace(db, space, { name, description } = {}) {
  if (name !== undefined) {
    const cleanName = cleanText(name, 60);
    if (!cleanName) throw new ArtifactError('请填写产物空间名称。');
    space.name = cleanName;
  }
  if (description !== undefined) space.description = cleanText(description, 300);
  space.updatedAt = new Date().toISOString();
  return space;
}

function decodeArtifactData(data) {
  if (typeof data !== 'string' || !data.trim()) {
    throw new ArtifactError('没有收到文件内容，请重新选择文件。');
  }
  const comma = data.startsWith('data:') ? data.indexOf(',') : -1;
  const encoded = (comma >= 0 ? data.slice(comma + 1) : data).replace(/\s+/g, '');
  if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new ArtifactError('文件内容格式不正确，请重新选择文件。');
  }
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  const decodedSize = Math.floor((encoded.length * 3) / 4) - padding;
  if (decodedSize > ARTIFACT_MAX_BYTES) {
    throw new ArtifactError('单个产物文件最大 25MB，请压缩或拆分后再上传。', 413);
  }
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length) throw new ArtifactError('文件是空的，请重新选择。');
  return buffer;
}

export function addArtifact(
  db,
  spaceId,
  { fileName, data, description, createdByAgentId, workgroupId, source } = {},
  dataDir,
) {
  ensureArtifactState(db);
  const space = db.artifactSpaces.find((item) => item.id === spaceId);
  if (!space) throw new ArtifactError('没有找到这个产物空间。', 404);
  const normalizedName = String(fileName || '').replace(/\\/g, '/').split('/').pop() || '';
  const safeName = cleanText(normalizedName.replace(/[\u0000-\u001f]/g, ''), 180);
  if (!safeName) throw new ArtifactError('缺少文件名，请重新选择文件。');
  const format = getArtifactFormat(safeName);
  if (!format) {
    throw new ArtifactError(
      '不支持这个文件类型。可添加文档（md、txt、pdf、docx、xlsx、pptx 等）、代码（js、ts、py、json 等）、图片（png、jpg、webp、svg 等）或视频（mp4、webm、mov、m4v、ogv）。',
    );
  }
  const buffer = decodeArtifactData(data);
  const id = `artifact-${crypto.randomUUID().slice(0, 8)}`;
  const diskName = `${id}${format.extension}`;
  const directory = path.resolve(dataDir, 'artifacts', space.id);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, diskName), buffer);
  const timestamp = new Date().toISOString();
  const artifact = {
    id,
    spaceId: space.id,
    type: format.type,
    name: safeName,
    fileName: safeName,
    mime: format.mime,
    size: buffer.length,
    diskName,
    ...(cleanText(description, 300) ? { description: cleanText(description, 300) } : {}),
    ...(createdByAgentId ? { createdByAgentId: String(createdByAgentId) } : {}),
    ...(workgroupId ? { workgroupId: String(workgroupId) } : {}),
    ...(source === 'workgroup' ? { source: 'workgroup' } : source === 'manual' ? { source: 'manual' } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  space.artifacts.push(artifact);
  space.updatedAt = timestamp;
  return artifact;
}

export function findArtifactSpace(db, spaceId) {
  return (db.artifactSpaces || []).find((space) => space.id === spaceId) || null;
}

export function findArtifact(db, artifactId) {
  for (const space of db.artifactSpaces || []) {
    const artifact = (space.artifacts || []).find((item) => item.id === artifactId);
    if (artifact) return { space, artifact };
  }
  return null;
}

export function artifactFilePath(dataDir, spaceId, artifact) {
  const root = path.resolve(dataDir, 'artifacts', spaceId);
  const filePath = path.resolve(root, artifact.diskName);
  if (!filePath.startsWith(`${root}${path.sep}`)) throw new ArtifactError('产物文件路径无效。', 400);
  return filePath;
}

export function deleteArtifact(db, artifactId, dataDir) {
  const found = findArtifact(db, artifactId);
  if (!found) throw new ArtifactError('没有找到这个产物。', 404);
  const { space, artifact } = found;
  space.artifacts = space.artifacts.filter((item) => item.id !== artifact.id);
  space.updatedAt = new Date().toISOString();
  try {
    fs.unlinkSync(artifactFilePath(dataDir, space.id, artifact));
  } catch {
    // A missing file should not block removing the metadata row.
  }
  return { space, artifact };
}

export function deleteArtifactSpace(db, spaceId, dataDir) {
  const space = findArtifactSpace(db, spaceId);
  if (!space) throw new ArtifactError('没有找到这个产物空间。', 404);
  db.artifactSpaces = db.artifactSpaces.filter((item) => item.id !== space.id);
  try {
    const root = path.resolve(dataDir, 'artifacts');
    const directory = path.resolve(root, space.id);
    if (directory.startsWith(`${root}${path.sep}`)) fs.rmSync(directory, { recursive: true, force: true });
  } catch {
    // Metadata removal is still valid if file cleanup fails.
  }
  return space;
}

export function contentDisposition(disposition, fileName) {
  const fallback = String(fileName || 'artifact')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/[\\"]/g, '_');
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(String(fileName || 'artifact'))}`;
}
