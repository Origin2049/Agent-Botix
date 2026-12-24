import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CircleAlert,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  LoaderCircle,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, artifactFileUrl } from '../api';
import {
  ARTIFACT_ACCEPT,
  ARTIFACT_TYPE_HINTS,
  ARTIFACT_TYPE_LABELS,
  ARTIFACT_TYPE_ORDER,
  artifactTypeFromName,
  formatArtifactSize,
} from '../artifactMeta';
import { EmptyState } from '../components/EmptyState';
import { Markdown } from '../components/Markdown';
import { ConfirmDialog, Drawer } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../state';
import { useToast } from '../toast';
import type { ArtifactItem, ArtifactType } from '../types';
import { cn, relativeTime } from '../utils';
import { ARTIFACT_TYPE_ICONS } from './Artifacts';

type ArtifactFilter = 'all' | ArtifactType;

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`读取「${file.name}」失败，请重新选择文件。`));
    reader.readAsDataURL(file);
  });
}

function isTextArtifact(artifact: ArtifactItem) {
  return artifact.type === 'code' || artifact.mime.startsWith('text/') || artifact.mime.includes('json');
}

export function ArtifactSpaceDetailPage() {
  const { spaceId } = useParams();
  const [searchParams] = useSearchParams();
  const focusArtifactId = searchParams.get('artifact');
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<ArtifactFilter>('all');
  const [query, setQuery] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [selected, setSelected] = useState<ArtifactItem | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ArtifactItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteSpaceOpen, setDeleteSpaceOpen] = useState(false);
  const [deletingSpace, setDeletingSpace] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handledFocusRef = useRef<string | null>(null);

  const space = state?.artifactSpaces.find((item) => item.id === spaceId) || null;
  const agentById = new Map((state?.agents || []).map((agent) => [agent.id, agent]));
  const manifest = useMemo(() => space?.artifacts || [], [space]);
  const counts = useMemo(() => {
    const next: Record<ArtifactFilter, number> = { all: manifest.length, document: 0, code: 0, image: 0, video: 0 };
    for (const item of manifest) next[item.type] += 1;
    return next;
  }, [manifest]);
  const visibleArtifacts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return manifest
      .filter((item) => {
        if (filter !== 'all' && item.type !== filter) return false;
        if (!needle) return true;
        return `${item.name} ${item.fileName}`.toLowerCase().includes(needle);
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }, [filter, manifest, query]);

  useEffect(() => {
    setFilter('all');
    setQuery('');
    setSelected(null);
    setUploadOpen(false);
    setUploadFiles([]);
    setUploadError('');
    setRemoveTarget(null);
    handledFocusRef.current = null;
  }, [spaceId]);

  useEffect(() => {
    if (!focusArtifactId || handledFocusRef.current === focusArtifactId) return;
    const target = manifest.find((item) => item.id === focusArtifactId);
    if (!target) return;
    handledFocusRef.current = focusArtifactId;
    setSelected(target);
  }, [focusArtifactId, manifest]);

  useEffect(() => {
    if (!selected) {
      setPreviewText('');
      setPreviewLoading(false);
      return;
    }
    if (!isTextArtifact(selected)) {
      setPreviewText('');
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewText('');
    fetch(artifactFileUrl(selected.id))
      .then((response) => {
        if (!response.ok) throw new Error('读取产物失败。');
        return response.text();
      })
      .then((text) => {
        if (!cancelled) setPreviewText(text.slice(0, 250_000));
      })
      .catch(() => {
        if (!cancelled) setPreviewText('');
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const resetUpload = () => {
    setUploadFiles([]);
    setUploadError('');
    setDragActive(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openUpload = () => {
    resetUpload();
    setUploadOpen(true);
  };

  const addUploadFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const nextFiles = Array.from(list);
    const errors: string[] = [];
    const accepted: File[] = [];
    for (const file of nextFiles) {
      if (!artifactTypeFromName(file.name)) {
        errors.push(`「${file.name}」的格式不在支持范围内`);
      } else if (file.size > 25 * 1024 * 1024) {
        errors.push(`「${file.name}」超过 25MB 上限`);
      } else if (file.size === 0) {
        errors.push(`「${file.name}」是空文件`);
      } else {
        accepted.push(file);
      }
    }
    setUploadFiles((current) => {
      const seen = new Set(current.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
      return [...current, ...accepted.filter((file) => !seen.has(`${file.name}:${file.size}:${file.lastModified}`))];
    });
    setUploadError(errors.join('；'));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onUploadDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    addUploadFiles(event.dataTransfer.files);
  };

  const uploadArtifacts = async (event: FormEvent) => {
    event.preventDefault();
    if (!space || uploading) return;
    if (!uploadFiles.length) {
      setUploadError('请先选择要添加到产物空间的文件。');
      return;
    }
    setUploading(true);
    setUploadError('');
    let added = 0;
    try {
      for (const file of uploadFiles) {
        const data = await readFileAsDataUrl(file);
        const response = await api.addArtifact(space.id, { fileName: file.name, data });
        applyState(response);
        added += 1;
      }
      toast(`已将 ${uploadFiles.length} 个产物添加到「${space.name}」`);
      setUploadOpen(false);
      resetUpload();
      setFilter('all');
      setQuery('');
    } catch (uploadFailure) {
      const message = uploadFailure instanceof Error ? uploadFailure.message : '添加产物失败，请稍后重试。';
      setUploadError(added ? `已添加 ${added} 个，其余失败：${message}` : message);
    } finally {
      setUploading(false);
    }
  };

  const confirmDeleteArtifact = async () => {
    if (!removeTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await api.deleteArtifact(removeTarget.id);
      applyState(response);
      if (selected?.id === removeTarget.id) setSelected(null);
      setRemoveTarget(null);
      toast(`已移除「${removeTarget.name}」`, 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '移除产物失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteSpace = async () => {
    if (!space || deletingSpace) return;
    setDeletingSpace(true);
    try {
      const response = await api.deleteArtifactSpace(space.id);
      applyState(response);
      toast(`已删除产物空间「${space.name}」`, 'info');
      navigate('/artifacts');
    } catch (error) {
      toast(error instanceof Error ? error.message : '删除产物空间失败，请重试。', 'error');
    } finally {
      setDeletingSpace(false);
      setDeleteSpaceOpen(false);
    }
  };

  if (!state) return null;
  if (!space) {
    return (
      <div className="page artifact-detail-page">
        <div className="card">
          <EmptyState
            icon={FolderKanban}
            title="找不到这个产物空间"
            description="它可能已经被删除，或者链接不正确。请返回产物空间列表重新选择。"
            action={
              <Link to="/artifacts" className="btn btn-primary">
                返回产物空间
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const filters: Array<[ArtifactFilter, string]> = [
    ['all', '全部'],
    ['document', '文档'],
    ['code', '代码'],
    ['image', '图片'],
    ['video', '视频'],
  ];
  const selectedIsPdf = Boolean(selected && selected.type === 'document' && /\.pdf$/i.test(selected.fileName));
  const selectedIcon = selected ? ARTIFACT_TYPE_ICONS[selected.type] : null;
  const SelectedIcon = selectedIcon;

  return (
    <div className="page artifact-detail-page">
      <Link to="/artifacts" className="back-link">
        <ArrowLeft size={15} />
        所有产物空间
      </Link>
      <PageHeader
        eyebrow="PROJECT ARTIFACT SPACE"
        title={space.name}
        subtitle={space.description || '按项目归档文档、代码、图片与视频产出物。'}
      >
        <button type="button" className="btn btn-secondary artifact-danger-btn" onClick={() => setDeleteSpaceOpen(true)}>
          <Trash2 size={15} />
          删除空间
        </button>
        <button type="button" className="btn btn-primary" onClick={openUpload}>
          <Plus size={16} />
          添加产物
        </button>
      </PageHeader>

      <div className="artifact-detail-summary">
        <span className="artifact-detail-total">
          <FolderKanban size={16} />
          共 {manifest.length} 个产物
        </span>
        {ARTIFACT_TYPE_ORDER.map((type) => {
          const Icon = ARTIFACT_TYPE_ICONS[type];
          return (
            <span key={type} className={cn('artifact-detail-count', counts[type] === 0 && 'is-empty')}>
              <Icon size={14} />
              {ARTIFACT_TYPE_LABELS[type]} <b>{counts[type]}</b>
            </span>
          );
        })}
        <span className="artifact-detail-updated">{relativeTime(space.updatedAt)}更新</span>
      </div>

      <div className="tool-toolbar artifact-toolbar">
        <div className="tool-category-tabs" role="tablist" aria-label="按产物类型筛选">
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={filter === id ? 'is-active' : ''}
              onClick={() => setFilter(id)}
            >
              {label}
              <span>{counts[id]}</span>
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索产物…"
            aria-label="搜索产物"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={14} />
            </button>
          )}
        </label>
      </div>

      {manifest.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={FolderKanban}
            title="这个产物空间还是空的"
            description="把项目的文档、代码、图片或视频添加进来。一个项目一个空间，所有交付物都在这里归档。"
            action={
              <button type="button" className="btn btn-primary" onClick={openUpload}>
                <Upload size={16} />
                添加第一个产物
              </button>
            }
          />
        </div>
      ) : visibleArtifacts.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Search}
            title="没有找到符合条件的产物"
            description="换一个类型筛选或关键词，或者清空搜索。"
            action={
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setFilter('all');
                  setQuery('');
                }}
              >
                清除筛选
              </button>
            }
          />
        </div>
      ) : (
        <div className="artifact-grid">
          {visibleArtifacts.map((item) => {
            const Icon = ARTIFACT_TYPE_ICONS[item.type];
            const creator = item.createdByAgentId ? agentById.get(item.createdByAgentId) : null;
            return (
              <button
                key={item.id}
                type="button"
                className={cn('artifact-card', `is-${item.type}`)}
                onClick={() => setSelected(item)}
                aria-label={`预览${ARTIFACT_TYPE_LABELS[item.type]}：${item.name}`}
              >
                <span className="artifact-card-visual">
                  {item.type === 'image' ? (
                    <img src={artifactFileUrl(item.id)} alt="" loading="lazy" />
                  ) : item.type === 'video' ? (
                    <>
                      <video src={artifactFileUrl(item.id)} muted preload="metadata" />
                      <span className="artifact-play-mark">▶</span>
                    </>
                  ) : (
                    <span className="artifact-file-mark">
                      <Icon size={28} />
                      <small>{item.fileName.split('.').pop()?.toUpperCase() || item.type}</small>
                    </span>
                  )}
                </span>
                <span className="artifact-card-copy">
                  <span className="artifact-card-type">{ARTIFACT_TYPE_LABELS[item.type]}</span>
                  <strong>{item.name}</strong>
                  <small>
                    {creator ? `${creator.name} · ` : ''}
                    {formatArtifactSize(item.size)} · {relativeTime(item.createdAt)}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Drawer
        open={uploadOpen}
        onClose={() => {
          if (uploading) return;
          setUploadOpen(false);
          resetUpload();
        }}
        title="添加产物"
        subtitle={`把文件添加到「${space.name}」，系统会按扩展名归入文档、代码、图片或视频。`}
        width="lg"
        footer={
          <div className="drawer-footer-row">
            <div />
            <div className="drawer-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setUploadOpen(false)} disabled={uploading}>
                取消
              </button>
              <button type="submit" form="artifact-upload-form" className="btn btn-primary" disabled={uploading || !uploadFiles.length}>
                {uploading ? <LoaderCircle size={16} className="spin" /> : <Upload size={16} />}
                {uploading ? '正在加入…' : uploadFiles.length ? `加入 ${uploadFiles.length} 个产物` : '选择文件'}
              </button>
            </div>
          </div>
        }
      >
        <form id="artifact-upload-form" className="form-stack" onSubmit={uploadArtifacts}>
          <div
            className={cn('capability-dropzone artifact-dropzone', dragActive && 'is-drag')}
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onUploadDrop}
          >
            <input
              ref={fileInputRef}
              type="file"
              hidden
              multiple
              accept={ARTIFACT_ACCEPT}
              onChange={(event) => addUploadFiles(event.target.files)}
            />
            <span className="capability-dropzone-icon">
              <Upload size={24} />
            </span>
            <div>
              <strong>把项目产出物拖到这里</strong>
              <span>也可以点击选择文件，支持一次添加多个 · 单个文件最大 25MB</span>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
              选择文件
            </button>
          </div>
          {uploadFiles.length > 0 && (
            <ul className="artifact-upload-list">
              {uploadFiles.map((file) => {
                const type = artifactTypeFromName(file.name);
                const Icon = type ? ARTIFACT_TYPE_ICONS[type] : FileText;
                return (
                  <li key={`${file.name}:${file.size}:${file.lastModified}`}>
                    <span className="artifact-upload-icon">
                      <Icon size={16} />
                    </span>
                    <span className="artifact-upload-name">
                      <strong>{file.name}</strong>
                      <small>
                        {type ? ARTIFACT_TYPE_LABELS[type] : '不支持'} · {formatArtifactSize(file.size)}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="icon-btn subtle"
                      aria-label={`移除待上传文件 ${file.name}`}
                      onClick={() => setUploadFiles((current) => current.filter((item) => item !== file))}
                    >
                      <X size={15} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="artifact-format-note">
            {ARTIFACT_TYPE_ORDER.map((type) => (
              <span key={type}>
                <strong>{ARTIFACT_TYPE_LABELS[type]}</strong>
                {ARTIFACT_TYPE_HINTS[type]}
              </span>
            ))}
          </div>
          {uploadError && (
            <p className="capability-import-error" role="alert">
              {uploadError}
            </p>
          )}
          <p className="form-hint">只会保存文件本身，不会执行代码文件；未支持的文件类型会在选择时被拦截。</p>
        </form>
      </Drawer>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || '产物预览'}
        subtitle={selected ? `${ARTIFACT_TYPE_LABELS[selected.type]} · ${formatArtifactSize(selected.size)} · ${relativeTime(selected.createdAt)}` : undefined}
        width="lg"
        footer={
          selected ? (
            <div className="drawer-footer-row">
              <div>
                <button type="button" className="btn btn-text-danger" onClick={() => setRemoveTarget(selected)}>
                  <Trash2 size={15} />
                  移除产物
                </button>
              </div>
              <div className="drawer-footer-actions">
                <a className="btn btn-secondary" href={artifactFileUrl(selected.id, true)}>
                  <Download size={15} />
                  下载
                </a>
                <a className="btn btn-primary" href={artifactFileUrl(selected.id)} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={15} />
                  新窗口打开
                </a>
              </div>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="artifact-preview-body">
            <div className="artifact-preview-meta">
              {SelectedIcon && <SelectedIcon size={16} />}
              <span>{selected.fileName}</span>
              <span>{selected.mime}</span>
            </div>
            {selected.createdByAgentId && (
              <div className="artifact-preview-origin">
                <span />
                {agentById.get(selected.createdByAgentId)?.name || '团队成员'}
                {selected.source === 'workgroup' ? ' 在协作项目中自动提交的作品' : ' 的专属产物'}
              </div>
            )}
            {selected.type === 'image' ? (
              <img className="artifact-preview-image" src={artifactFileUrl(selected.id)} alt={selected.name} />
            ) : selected.type === 'video' ? (
              <video className="artifact-preview-video" src={artifactFileUrl(selected.id)} controls playsInline preload="metadata" />
            ) : selectedIsPdf ? (
              <iframe className="artifact-preview-pdf" src={artifactFileUrl(selected.id)} title={selected.name} />
            ) : isTextArtifact(selected) ? (
              previewLoading ? (
                <div className="artifact-preview-loading">
                  <LoaderCircle size={18} className="spin" />
                  正在读取产物内容…
                </div>
              ) : previewText ? (
                selected.type === 'document' ? (
                  <Markdown content={previewText} />
                ) : (
                  <pre className="artifact-code-preview">
                    <code>{previewText}</code>
                  </pre>
                )
              ) : (
                <div className="artifact-preview-unavailable">无法读取文本预览，请下载后查看。</div>
              )
            ) : (
              <div className="artifact-preview-unavailable">
                <FileText size={30} />
                <strong>这种文档格式暂不支持在线预览</strong>
                <span>可以点击下方「下载」保存文件，或使用「新窗口打开」交给浏览器查看。</span>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="移除这个产物？"
        description={`「${removeTarget?.name || ''}」会从产物空间中移除，对应的文件也会一起删除。`}
        confirmLabel={deleting ? '正在移除…' : '移除产物'}
        loading={deleting}
        onConfirm={() => void confirmDeleteArtifact()}
        onClose={() => {
          if (!deleting) setRemoveTarget(null);
        }}
      />
      <ConfirmDialog
        open={deleteSpaceOpen}
        title={`删除产物空间「${space.name}」？`}
        description={`这个空间内的 ${manifest.length} 个产物（文档、代码、图片、视频）都会一起删除，无法撤销。`}
        confirmLabel={deletingSpace ? '正在删除…' : '删除空间'}
        loading={deletingSpace}
        onConfirm={() => void confirmDeleteSpace()}
        onClose={() => {
          if (!deletingSpace) setDeleteSpaceOpen(false);
        }}
      />
    </div>
  );
}
