import type { ArtifactType } from './types';

export const ARTIFACT_TYPE_ORDER: ArtifactType[] = ['document', 'code', 'image', 'video'];

export const ARTIFACT_TYPE_LABELS: Record<ArtifactType, string> = {
  document: '文档',
  code: '代码',
  image: '图片',
  video: '视频',
};

export const ARTIFACT_TYPE_HINTS: Record<ArtifactType, string> = {
  document: 'Markdown、文本、PDF、Word、表格、演示文稿',
  code: 'JS / TS、Python、JSON、SQL 等源码与配置',
  image: 'PNG、JPG、WebP、GIF、SVG',
  video: 'MP4、WebM、MOV、M4V、OGV',
};

export const ARTIFACT_ACCEPT =
  '.md,.markdown,.txt,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,' +
  '.js,.mjs,.cjs,.jsx,.ts,.tsx,.json,.html,.htm,.css,.scss,.py,.ipynb,.java,.kt,.go,.rs,.c,.h,.cpp,.cs,.php,.rb,.swift,.sql,.sh,.bash,.ps1,.bat,.yml,.yaml,.xml,.toml,.vue,.svelte,.dart,.lua,.r,' +
  '.png,.jpg,.jpeg,.gif,.webp,.svg,.bmp,.avif,.ico,' +
  '.mp4,.webm,.mov,.m4v,.ogv';

export function formatArtifactSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function artifactTypeFromName(name: string): ArtifactType | null {
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')).toLowerCase() : '';
  if (!extension) return null;
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif', '.ico'].includes(extension)) return 'image';
  if (['.mp4', '.webm', '.mov', '.m4v', '.ogv'].includes(extension)) return 'video';
  if (
    [
      '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.json', '.html', '.htm', '.css', '.scss', '.py', '.ipynb',
      '.java', '.kt', '.go', '.rs', '.c', '.h', '.cpp', '.cs', '.php', '.rb', '.swift', '.sql', '.sh', '.bash',
      '.ps1', '.bat', '.yml', '.yaml', '.xml', '.toml', '.vue', '.svelte', '.dart', '.lua', '.r',
    ].includes(extension)
  ) {
    return 'code';
  }
  if (
    ['.md', '.markdown', '.txt', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.csv'].includes(
      extension,
    )
  ) {
    return 'document';
  }
  return null;
}
