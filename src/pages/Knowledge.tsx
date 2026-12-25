import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  Compass,
  FilePlus2,
  FileText,
  FolderOpen,
  LoaderCircle,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Clock3,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../api';
import { ConfirmDialog, Drawer } from '../components/Overlays';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { Switch } from '../components/Switch';
import { useApp } from '../state';
import { useToast } from '../toast';
import {
  DOCUMENT_CATEGORIES,
  type KBDocument,
} from '../types';
import {
  cn,
  formatNumber,
  markdownPreview,
  relativeTime,
} from '../utils';

const CATEGORY_VISUALS: Record<string, { color: string; icon: LucideIcon }> = {
  品牌: { color: '#E79B43', icon: Sparkles },
  研究: { color: '#8E7CF6', icon: Compass },
  产品: { color: '#5B8FF9', icon: BookOpen },
  运营: { color: '#20A88A', icon: Megaphone },
  其他: { color: '#7B8B82', icon: FileText },
};

const IMPORT_ACCEPT = [
  '.md',
  '.markdown',
  '.txt',
  '.docx',
  '.pdf',
  '.xlsx',
  '.xls',
  '.xlsm',
  'text/markdown',
  'text/plain',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
].join(',');
const IMPORT_NAME_PATTERN = /\.(md|markdown|txt|docx|pdf|xlsx|xls|xlsm)$/i;
const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取文件，请确认文件未被占用后重试。'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      if (comma < 0) {
        reject(new Error('无法读取文件，请确认文件未被占用后重试。'));
        return;
      }
      resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

interface DocumentFormState {
  title: string;
  category: string;
  content: string;
  enabled: boolean;
}

function blankDocumentForm(category?: string): DocumentFormState {
  return { title: '', category: category && category !== 'all' ? category : '其他', content: '', enabled: true };
}

function formFromDocument(document: KBDocument): DocumentFormState {
  return {
    title: document.title,
    category: document.category,
    content: document.content,
    enabled: document.enabled,
  };
}

export function KnowledgePage() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingDocument, setEditingDocument] = useState<KBDocument | null>(null);
  const [form, setForm] = useState<DocumentFormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [folderEditing, setFolderEditing] = useState(false);
  const [folderPath, setFolderPath] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [pendingFolderPath, setPendingFolderPath] = useState<string | null>(null);
  const [disconnectFolderOpen, setDisconnectFolderOpen] = useState(false);

  if (!state) return null;
  const { documents } = state;
  const knowledgeFolder = state.knowledgeFolder || null;
  const folderConnected = Boolean(knowledgeFolder?.path);
  const documentReadOnly = folderConnected && Boolean(editingDocument);

  const openNew = () => {
    if (folderConnected) {
      toast('知识库当前由文件夹同步管理；请修改源文件后同步文件夹。', 'info');
      return;
    }
    setEditingDocument(null);
    setForm(blankDocumentForm(category));
    setFormError('');
    setDrawerOpen(true);
  };

  const openDocument = (document: KBDocument) => {
    setEditingDocument(document);
    setForm(formFromDocument(document));
    setFormError('');
    setDrawerOpen(true);
  };

  useEffect(() => {
    const wantsNew = searchParams.get('new') === '1';
    const docId = searchParams.get('doc');
    if (!wantsNew && !docId) return;
    if (wantsNew) openNew();
    else if (docId) {
      const target = documents.find((document) => document.id === docId);
      if (target) openDocument(target);
      else toast('这份文档可能已被删除。', 'info');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    next.delete('doc');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, documents]);

  useEffect(() => {
    if (state?.knowledgeFolder?.path) setFolderPath(state.knowledgeFolder.path);
  }, [state?.knowledgeFolder?.path]);

  const closeDrawer = () => {
    if (saving) return;
    setDrawerOpen(false);
    setEditingDocument(null);
    setForm(null);
    setFormError('');
  };

  const categories = Array.from(new Set([...DOCUMENT_CATEGORIES, ...documents.map((doc) => doc.category)]));
  const enabledCount = documents.filter((document) => document.enabled).length;
  const totalChars = documents.reduce((sum, document) => sum + document.content.length, 0);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { all: documents.length };
    for (const document of documents) {
      map[document.category] = (map[document.category] || 0) + 1;
    }
    return map;
  }, [documents]);

  const visibleDocuments = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...documents]
      .filter((document) => {
        if (category !== 'all' && document.category !== category) return false;
        if (!needle) return true;
        return `${document.title} ${document.content}`.toLowerCase().includes(needle);
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [category, documents, query]);

  const updateForm = <K extends keyof DocumentFormState>(key: K, value: DocumentFormState[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    if (formError) setFormError('');
  };

  const saveDocument = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    if (documentReadOnly) {
      setFormError('这份文档来自已连接的知识库文件夹，请修改源文件并同步。');
      return;
    }
    const title = form.title.trim();
    if (!title) {
      setFormError('请填写文档标题。');
      return;
    }
    if (!form.content.trim()) {
      setFormError('文档内容不能为空，把值得沉淀的知识写下来吧。');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        title,
        category: form.category,
        content: form.content,
        enabled: form.enabled,
      };
      const response = editingDocument
        ? await api.updateDocument(editingDocument.id, payload)
        : await api.createDocument(payload);
      applyState(response);
      toast(editingDocument ? `《${title}》已保存` : `《${title}》已加入知识库`);
      setSaving(false);
      setDrawerOpen(false);
      setEditingDocument(null);
      setForm(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : '保存失败，请稍后重试。');
      setSaving(false);
    }
  };

  const toggleDocument = async (document: KBDocument, enabled: boolean) => {
    if (togglingId) return;
    setTogglingId(document.id);
    try {
      const response = await api.updateDocument(document.id, { enabled });
      applyState(response);
      toast(enabled ? `已启用《${document.title}》` : `已停用《${document.title}》`, enabled ? 'success' : 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '文档状态更新失败，请重试。', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDeleteDocument = async () => {
    if (!editingDocument || deleting) return;
    setDeleting(true);
    try {
      const response = await api.deleteDocument(editingDocument.id);
      applyState(response);
      toast(`已移除《${editingDocument.title}》`, 'info');
      setDeleteOpen(false);
      setDrawerOpen(false);
      setEditingDocument(null);
      setForm(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : '删除文档失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      toast('文件超过 20MB，建议拆分后再导入。', 'error');
      return;
    }
    if (/\.doc$/i.test(file.name)) {
      toast('旧版 .doc 暂不支持，请在 Word 中另存为 .docx 后导入。', 'error');
      return;
    }
    if (!IMPORT_NAME_PATTERN.test(file.name)) {
      toast('支持 Markdown、纯文本、Word（.docx）、PDF 和 Excel（.xlsx / .xls）文件。', 'error');
      return;
    }
    setImporting(true);
    try {
      const data = await readFileAsBase64(file);
      const response = await api.importDocument({ name: file.name, data });
      applyState(response);
      const meta = response.import;
      const detail = meta.pages
        ? `${formatNumber(meta.pages)} 页`
        : meta.sheets
          ? `${formatNumber(meta.sheets)} 个工作表`
          : `${formatNumber(meta.chars)} 字`;
      toast(
        `已导入《${meta.title}》（${meta.label}，${detail}）${meta.truncated ? '；内容超出 20 万字，已截取前 20 万字' : ''}，并在知识库中启用`,
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : '导入失败，请稍后重试。', 'error');
    } finally {
      setImporting(false);
    }
  };

  const connectFolder = async (rawPath: string) => {
    const pathValue = rawPath.trim();
    if (!pathValue || folderBusy) return;
    setFolderBusy(true);
    setFolderError('');
    try {
      const response = await api.connectKnowledgeFolder(pathValue);
      applyState(response);
      const summary = response.knowledgeFolderSync;
      setFolderEditing(false);
      setPendingFolderPath(null);
      setFolderPath(response.knowledgeFolder?.path || pathValue);
      toast(
        `已连接知识库文件夹，同步 ${summary.fileCount} 篇文档${summary.skipped ? `（跳过 ${summary.skipped} 个文件）` : ''}；之后知识库只从该文件夹读取`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '连接文件夹失败，请检查路径后重试。';
      setFolderError(message);
      setPendingFolderPath(null);
      setFolderEditing(true);
      toast(message, 'error');
    } finally {
      setFolderBusy(false);
    }
  };

  const handleFolderSubmit = (event: FormEvent) => {
    event.preventDefault();
    const pathValue = folderPath.trim();
    if (!pathValue) {
      setFolderError('请填写知识库文件夹的路径。');
      return;
    }
    if (documents.length > 0) {
      setPendingFolderPath(pathValue);
      return;
    }
    void connectFolder(pathValue);
  };

  const syncFolder = async () => {
    if (!knowledgeFolder?.path || folderBusy) return;
    setFolderBusy(true);
    setFolderError('');
    try {
      const response = await api.syncKnowledgeFolder();
      applyState(response);
      const summary = response.knowledgeFolderSync;
      const changed = summary.added + summary.updated + summary.removed;
      toast(
        changed
          ? `已同步文件夹：新增 ${summary.added} 篇、更新 ${summary.updated} 篇、移除 ${summary.removed} 篇`
          : `文件夹没有变化，${summary.fileCount} 篇文档已是最新${summary.skipped ? `（跳过 ${summary.skipped} 个文件）` : ''}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '同步文件夹失败，请稍后重试。';
      setFolderError(message);
      toast(message, 'error');
      try {
        applyState(await api.getState());
      } catch {
        // Keep the existing state if the error response is already unavailable.
      }
    } finally {
      setFolderBusy(false);
    }
  };

  const disconnectFolder = async () => {
    if (folderBusy) return;
    setFolderBusy(true);
    setFolderError('');
    try {
      const response = await api.disconnectKnowledgeFolder();
      applyState(response);
      setDisconnectFolderOpen(false);
      setFolderEditing(false);
      toast(`已断开知识库文件夹，保留了 ${documents.length} 篇已同步文档作为当前快照`, 'info');
    } catch (error) {
      const message = error instanceof Error ? error.message : '断开文件夹失败，请稍后重试。';
      setFolderError(message);
      toast(message, 'error');
    } finally {
      setFolderBusy(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setCategory('all');
  };

  return (
    <div className="page knowledge-page">
      <PageHeader
        eyebrow="KNOWLEDGE BASE"
        title="知识库"
        subtitle="把团队共享的事实、规范与经验沉淀下来。可以直接导入文档，也可以连接本机知识库文件夹，让知识内容全部从同一个文件夹自动读取。"
      >
        {folderConnected ? (
          <span className="kb-folder-connected-pill">
            <FolderOpen size={15} />
            文件夹知识源
            <i>已连接</i>
          </span>
        ) : (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={IMPORT_ACCEPT}
              className="visually-hidden"
              onChange={(event) => void handleImportFile(event)}
              aria-label="导入知识文档（Markdown、纯文本、Word、PDF、Excel）"
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              title="支持 Markdown、纯文本、Word（.docx）、PDF、Excel（.xlsx / .xls）"
            >
              {importing ? <LoaderCircle size={16} className="spin" /> : <Upload size={16} />}
              {importing ? '正在导入…' : '导入文档'}
            </button>
            <button type="button" className="btn btn-primary" onClick={openNew}>
              <FilePlus2 size={16} />
              新建文档
            </button>
          </>
        )}
      </PageHeader>

      <section className={cn('kb-folder-panel', folderConnected && 'is-connected')}>
        <div className="kb-folder-head">
          <span className="kb-folder-icon">
            <FolderOpen size={22} />
          </span>
          <div className="kb-folder-copy">
            <span className="kb-kicker">LOCAL KNOWLEDGE SOURCE</span>
            <h2>{folderConnected ? '知识库文件夹已连接' : '把本机文件夹设为知识库来源'}</h2>
            {folderConnected ? (
              <>
                <code className="kb-folder-path">{knowledgeFolder?.path}</code>
                <div className="kb-folder-meta">
                  <span>
                    <Check size={13} />
                    已同步 {knowledgeFolder?.fileCount || 0} 篇 · {formatNumber(knowledgeFolder?.totalChars || 0)} 字
                  </span>
                  <span>
                    <Clock3 size={13} />
                    上次同步 {knowledgeFolder?.lastSyncedAt ? relativeTime(knowledgeFolder.lastSyncedAt) : '尚未同步'}
                  </span>
                  {(knowledgeFolder?.failures?.length || 0) > 0 && (
                    <span
                      className="is-warning"
                      title={(knowledgeFolder?.failures || []).join('\n')}
                    >
                      跳过 {knowledgeFolder?.failures?.length} 个文件
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p>
                设置一个文件夹路径后，里面的 Markdown、TXT、Word、PDF 和 Excel 会成为知识库的全部内容。
                后续新增、修改或删除文件，会自动反映到知识库。
              </p>
            )}
          </div>
          <div className="kb-folder-actions">
            {folderConnected ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void syncFolder()}
                  disabled={folderBusy}
                >
                  {folderBusy ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
                  {folderBusy ? '正在同步…' : '同步文件夹'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFolderPath(knowledgeFolder?.path || '');
                    setFolderError('');
                    setFolderEditing((current) => !current);
                  }}
                  disabled={folderBusy}
                >
                  <FolderOpen size={15} />
                  更改路径
                </button>
                <button
                  type="button"
                  className="btn btn-text-danger"
                  onClick={() => setDisconnectFolderOpen(true)}
                  disabled={folderBusy}
                >
                  <Unlink size={15} />
                  断开
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setFolderError('');
                  setFolderEditing(true);
                }}
              >
                <FolderOpen size={15} />
                连接本地文件夹
              </button>
            )}
          </div>
        </div>

        {folderEditing && (
          <form className="kb-folder-form" onSubmit={handleFolderSubmit}>
            <label className="field">
              <span className="field-label">
                文件夹路径
                <small>支持子文件夹 · 默认最多 5,000 篇 · 单文件 20MB</small>
              </span>
              <div className="kb-folder-input-row">
                <input
                  value={folderPath}
                  onChange={(event) => {
                    setFolderPath(event.target.value);
                    if (folderError) setFolderError('');
                  }}
                  placeholder="例如：D:/知识库/短剧项目"
                  spellCheck={false}
                  autoFocus={!folderConnected}
                  aria-label="知识库文件夹路径"
                />
                <button type="submit" className="btn btn-primary" disabled={folderBusy || !folderPath.trim()}>
                  {folderBusy ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}
                  {folderBusy ? '正在同步…' : folderConnected ? '连接并替换' : '连接并同步'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFolderEditing(false);
                    setFolderError('');
                    setFolderPath(knowledgeFolder?.path || '');
                  }}
                  disabled={folderBusy}
                >
                  取消
                </button>
              </div>
            </label>
            <p className="field-help">
              支持 .md / .markdown、.txt、.docx、.pdf、.xlsx / .xls / .xlsm；忽略隐藏文件夹、node_modules 和超过 20MB 的文件。
              连接后用该文件夹的文档替换当前知识库，源文件不会被修改。
            </p>
          </form>
        )}

        {(folderError || knowledgeFolder?.lastError) && (
          <div className="kb-folder-error">{folderError || knowledgeFolder?.lastError}</div>
        )}
      </section>

      <section className="kb-summary-banner">
        <div className="kb-summary-copy">
          <span className="kb-kicker">TEAM BRAIN</span>
          <h2>让团队的知识，随叫随到。</h2>
          <p>
            已启用 {enabledCount} / {documents.length} 篇文档，共沉淀 {formatNumber(totalChars)} 字。
            对话时，智能体会优先检索已启用的内容。
          </p>
        </div>
        <div className="kb-summary-visual" aria-hidden="true">
          <div className="kb-paper kb-paper-back">
            <span />
            <span />
            <span />
            <i />
          </div>
          <div className="kb-paper kb-paper-mid">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="kb-paper kb-paper-front">
            <span className="kb-paper-tag">KNOWLEDGE</span>
            <span />
            <span />
            <span />
            <i />
          </div>
        </div>
        <div className="kb-summary-metrics">
          <div>
            <strong>{documents.length}</strong>
            <span>篇文档</span>
          </div>
          <i />
          <div>
            <strong>{enabledCount}</strong>
            <span>篇已启用</span>
          </div>
          <i />
          <div>
            <strong>{formatNumber(totalChars)}</strong>
            <span>字知识沉淀</span>
          </div>
        </div>
      </section>

      <div className="kb-toolbar">
        <div className="kb-category-tabs" role="tablist" aria-label="按分类筛选文档">
          {['all', ...categories].map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={category === key}
              className={category === key ? 'is-active' : ''}
              onClick={() => setCategory(key)}
            >
              {key === 'all' ? '全部文档' : key}
              <span>{categoryCounts[key] || 0}</span>
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题或内容…"
            aria-label="搜索知识文档"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={14} />
            </button>
          )}
        </label>
      </div>

      {visibleDocuments.length === 0 ? (
        <div className="card">
          {documents.length === 0 ? (
            folderConnected ? (
              <EmptyState
                icon={FolderOpen}
                title="文件夹里还没有可读的知识文档"
                description="把 Markdown、TXT、Word（.docx）、PDF 或 Excel 文件放进已连接的文件夹，再点「同步文件夹」；子文件夹也会被读取。"
                action={
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void syncFolder()}
                    disabled={folderBusy}
                  >
                    <RefreshCw size={16} />
                    同步文件夹
                  </button>
                }
              />
            ) : (
              <EmptyState
                icon={BookOpen}
                title="知识库还是空的"
                description="创建第一份知识文档，或直接导入 Markdown、Word（.docx）、PDF、Excel（.xlsx / .xls）与纯文本文件；也可以在上方连接本机知识库文件夹。"
                action={
                  <div className="empty-dual-actions">
                    <button type="button" className="btn btn-primary" onClick={openNew}>
                      <Plus size={16} />
                      新建文档
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={16} />
                      导入文件
                    </button>
                  </div>
                }
              />
            )
          ) : (
            <EmptyState
              icon={Search}
              title="没有找到匹配的知识"
              description="试试更换关键词，或查看其他分类下的文档。"
              action={
                <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                  清除筛选
                </button>
              }
            />
          )}
        </div>
      ) : (
        <div className="kb-grid">
          {visibleDocuments.map((document) => {
            const visual = CATEGORY_VISUALS[document.category] || CATEGORY_VISUALS['其他'];
            const DocIcon = visual.icon;
            return (
              <article
                key={document.id}
                className={cn('doc-card', !document.enabled && 'is-off')}
                onClick={() => openDocument(document)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openDocument(document);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`打开文档：${document.title}`}
                style={{ '--doc-color': visual.color } as React.CSSProperties}
              >
                <div className="doc-card-top">
                  <span className="doc-card-icon" style={{ color: visual.color, background: `${visual.color}18` }}>
                    <DocIcon size={21} />
                  </span>
                  <span className="doc-category-tag">{document.category}</span>
                  <span className="doc-updated">{relativeTime(document.updatedAt)}</span>
                  <Switch
                    checked={document.enabled}
                    onChange={(checked) => void toggleDocument(document, checked)}
                    label={`${document.title} 启用状态`}
                    disabled={togglingId === document.id}
                    size="sm"
                  />
                </div>
                <h3>{document.title}</h3>
                <p className="doc-excerpt">{markdownPreview(document.content, 132) || '暂无内容预览'}</p>
                <div className="doc-card-foot">
                  <span>
                    <FileText size={13} />
                    {formatNumber(document.content.length)} 字
                  </span>
                  <span
                    className="doc-source"
                    title={
                      document.source === 'folder'
                        ? document.folderRelativePath || '来自已连接的知识库文件夹'
                        : undefined
                    }
                  >
                    {document.source === 'import'
                      ? document.importFormat
                        ? `${document.importFormat} 导入`
                        : '导入文件'
                      : document.source === 'folder'
                        ? '文件夹同步'
                      : '手动创建'}
                  </span>
                  <span className={cn('doc-status-text', document.enabled ? 'is-on' : 'is-off')}>
                    <i />
                    {document.enabled ? '可被引用' : '已停用'}
                  </span>
                </div>
              </article>
            );
          })}
          {!folderConnected && (
            <button type="button" className="doc-add-card" onClick={openNew}>
              <span>
                <Plus size={23} />
              </span>
              <strong>新建知识文档</strong>
              <small>写下一条团队共用的知识</small>
            </button>
          )}
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={
          editingDocument
            ? documentReadOnly
              ? '查看知识文档'
              : '编辑知识文档'
            : '新建知识文档'
        }
        subtitle={
          editingDocument
            ? documentReadOnly
              ? '这份文档由知识库文件夹自动同步，内容以源文件为准。'
              : '修改保存后会立即更新本地索引。'
            : '支持 Markdown 格式，写清事实与边界，让引用更准确。'
        }
        width="lg"
        footer={
          documentReadOnly ? (
            <div className="drawer-footer-row">
              <div />
              <div className="drawer-footer-actions">
                <button type="button" className="btn btn-secondary" onClick={closeDrawer}>
                  关闭
                </button>
              </div>
            </div>
          ) : (
            <div className="drawer-footer-row">
              <div>
                {editingDocument && (
                  <button
                    type="button"
                    className="btn btn-text-danger"
                    onClick={() => setDeleteOpen(true)}
                    disabled={saving}
                  >
                    <Trash2 size={15} />
                    删除文档
                  </button>
                )}
              </div>
              <div className="drawer-footer-actions">
                <button type="button" className="btn btn-secondary" onClick={closeDrawer} disabled={saving}>
                  取消
                </button>
                <button type="submit" form="document-form" className="btn btn-primary" disabled={saving || !form}>
                  {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                  {saving ? '正在保存…' : editingDocument ? '保存修改' : '加入知识库'}
                </button>
              </div>
            </div>
          )
        }
      >
        {form && (
          <form id="document-form" className="form-stack" onSubmit={saveDocument}>
            <div className="doc-editor-head">
              <span
                className="doc-editor-icon"
                style={{
                  color: (CATEGORY_VISUALS[form.category] || CATEGORY_VISUALS['其他']).color,
                  background: `${(CATEGORY_VISUALS[form.category] || CATEGORY_VISUALS['其他']).color}18`,
                }}
              >
                {(() => {
                  const Icon = (CATEGORY_VISUALS[form.category] || CATEGORY_VISUALS['其他']).icon;
                  return <Icon size={22} />;
                })()}
              </span>
              <div>
                <span className="form-preview-kicker">文档编辑</span>
                <p>
                  {editingDocument?.source === 'folder'
                    ? `文件夹同步${editingDocument.folderRelativePath ? ` · ${editingDocument.folderRelativePath}` : ''}`
                    : editingDocument?.source === 'import'
                      ? editingDocument.importFormat
                        ? `${editingDocument.importFormat} 导入`
                        : '来自导入文件'
                      : '手动创建'}
                  {' · '}
                  最近更新 {relativeTime(editingDocument?.updatedAt || new Date().toISOString())}
                </p>
              </div>
            </div>
            {documentReadOnly && editingDocument && (
              <div className="kb-folder-readonly">
                <FolderOpen size={16} />
                <span>
                  这份文档来自已连接的知识库文件夹，内容以源文件为准，此处只读。请修改文件夹里的源文件后点击「同步文件夹」；
                  卡片右上角的开关仍可决定它是否可被对话引用。
                </span>
              </div>
            )}
            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">文档标题 <i>*</i></span>
                <input
                  value={form.title}
                  onChange={(event) => updateForm('title', event.target.value)}
                  placeholder="例如：品牌语调与写作规范"
                  maxLength={100}
                  autoFocus
                  disabled={documentReadOnly}
                />
              </label>
              <label className="field">
                <span className="field-label">分类</span>
                <span className="select-wrap">
                  <select
                    value={form.category}
                    onChange={(event) => updateForm('category', event.target.value)}
                    disabled={documentReadOnly}
                  >
                    {categories.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </span>
              </label>
            </div>

            <label className="field">
              <span className="field-label">
                文档内容 <i>*</i>
                <small>支持 Markdown 标题、列表与表格</small>
                <b className="field-count">{formatNumber(form.content.length)} 字</b>
              </span>
              <textarea
                className="doc-content-input"
                value={form.content}
                onChange={(event) => updateForm('content', event.target.value)}
                placeholder={'# 文档标题\n\n在这里写下团队共享的事实、规范或经验…'}
                rows={17}
                disabled={documentReadOnly}
              />
            </label>

            {!documentReadOnly && (
              <div className="doc-availability">
                <div>
                  <strong>允许智能体在对话中引用</strong>
                  <p>关闭后文档会保留在知识库中，但不会被检索或引用。</p>
                </div>
                <Switch
                  checked={form.enabled}
                  onChange={(checked) => updateForm('enabled', checked)}
                  label="允许引用这份文档"
                />
              </div>
            )}

            {formError && <div className="form-error-banner">{formError}</div>}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteOpen}
        title="从知识库移除这份文档？"
        description={`《${editingDocument?.title || ''}》将从团队知识库中永久移除，之后智能体无法再引用它。`}
        confirmLabel={deleting ? '正在删除…' : '删除文档'}
        loading={deleting}
        onConfirm={() => void confirmDeleteDocument()}
        onClose={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingFolderPath)}
        title="用这个文件夹替换当前知识库？"
        description={`连接后会替换当前 ${documents.length} 篇知识文档，并把该文件夹作为唯一知识来源。文件夹中的原文件不会被修改。`}
        confirmLabel={folderBusy ? '正在同步…' : '连接并替换'}
        loading={folderBusy}
        onConfirm={() => {
          if (pendingFolderPath) void connectFolder(pendingFolderPath);
        }}
        onClose={() => {
          if (!folderBusy) setPendingFolderPath(null);
        }}
      />

      <ConfirmDialog
        open={disconnectFolderOpen}
        title="断开知识库文件夹？"
        description={`断开后不再自动读取文件夹。当前已同步的 ${documents.length} 篇文档会保留为知识库快照，并恢复手动编辑。`}
        confirmLabel={folderBusy ? '正在断开…' : '断开连接'}
        loading={folderBusy}
        onConfirm={() => void disconnectFolder()}
        onClose={() => {
          if (!folderBusy) setDisconnectFolderOpen(false);
        }}
      />
    </div>
  );
}
