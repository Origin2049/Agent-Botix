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
  LoaderCircle,
  Megaphone,
  Plus,
  Search,
  Sparkles,
  Trash2,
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

  if (!state) return null;
  const { documents } = state;

  const openNew = () => {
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

  const clearFilters = () => {
    setQuery('');
    setCategory('all');
  };

  return (
    <div className="page knowledge-page">
      <PageHeader
        eyebrow="KNOWLEDGE BASE"
        title="知识库"
        subtitle="把团队共享的事实、规范与经验沉淀下来，支持直接导入 Markdown、Word、PDF 与 Excel 文档。"
      >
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
      </PageHeader>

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
            <EmptyState
              icon={BookOpen}
              title="知识库还是空的"
              description="创建第一份知识文档，或直接导入 Markdown、Word（.docx）、PDF、Excel（.xlsx / .xls）与纯文本文件。"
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
                  <span className="doc-source">
                    {document.source === 'import'
                      ? document.importFormat
                        ? `${document.importFormat} 导入`
                        : '导入文件'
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
          <button type="button" className="doc-add-card" onClick={openNew}>
            <span>
              <Plus size={23} />
            </span>
            <strong>新建知识文档</strong>
            <small>写下一条团队共用的知识</small>
          </button>
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={editingDocument ? '编辑知识文档' : '新建知识文档'}
        subtitle={editingDocument ? '修改保存后会立即更新本地索引。' : '支持 Markdown 格式，写清事实与边界，让引用更准确。'}
        width="lg"
        footer={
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
                  {editingDocument?.source === 'import'
                    ? editingDocument.importFormat
                      ? `${editingDocument.importFormat} 导入`
                      : '来自导入文件'
                    : '手动创建'}
                  {' · '}
                  最近更新 {relativeTime(editingDocument?.updatedAt || new Date().toISOString())}
                </p>
              </div>
            </div>
            <div className="form-grid-2">
              <label className="field">
                <span className="field-label">文档标题 <i>*</i></span>
                <input
                  value={form.title}
                  onChange={(event) => updateForm('title', event.target.value)}
                  placeholder="例如：品牌语调与写作规范"
                  maxLength={100}
                  autoFocus
                />
              </label>
              <label className="field">
                <span className="field-label">分类</span>
                <span className="select-wrap">
                  <select value={form.category} onChange={(event) => updateForm('category', event.target.value)}>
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
              />
            </label>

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
    </div>
  );
}
