import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Code2, FileText, Film, FolderKanban, ImageIcon, LoaderCircle, Plus } from 'lucide-react';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { Drawer } from '../components/Overlays';
import { PageHeader } from '../components/PageHeader';
import { ARTIFACT_TYPE_LABELS, ARTIFACT_TYPE_ORDER } from '../artifactMeta';
import { useApp } from '../state';
import { useToast } from '../toast';
import type { ArtifactType } from '../types';
import { cn, relativeTime } from '../utils';

export const ARTIFACT_TYPE_ICONS: Record<ArtifactType, typeof FileText> = {
  document: FileText,
  code: Code2,
  image: ImageIcon,
  video: Film,
};

export function ArtifactsPage() {
  const { state, applyState } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const spaces = useMemo(
    () => [...(state?.artifactSpaces || [])].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    [state?.artifactSpaces],
  );
  const allArtifacts = spaces.flatMap((space) => space.artifacts);
  const typeCounts = ARTIFACT_TYPE_ORDER.reduce<Record<ArtifactType, number>>(
    (counts, type) => ({ ...counts, [type]: allArtifacts.filter((item) => item.type === type).length }),
    { document: 0, code: 0, image: 0, video: 0 },
  );

  if (!state) return null;

  const openCreate = () => {
    setName('');
    setDescription('');
    setError('');
    setOpen(true);
  };

  const closeCreate = () => {
    if (saving) return;
    setOpen(false);
    setError('');
  };

  const createSpace = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError('请填写产物空间名称，建议使用项目名称。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await api.createArtifactSpace({ name: name.trim(), description: description.trim() });
      applyState(response);
      setSaving(false);
      setOpen(false);
      toast(`已创建产物空间「${name.trim()}」`);
      if (response.id) navigate(`/artifacts/${response.id}`);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : '创建产物空间失败，请稍后重试。');
      setSaving(false);
    }
  };

  return (
    <div className="page artifacts-page">
      <PageHeader
        eyebrow="PROJECT ARTIFACT SPACES"
        title="产物空间"
        subtitle="按项目规划产物空间，把项目产出的文档、代码、图片和视频统一归档、预览和交付。"
      >
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          新建产物空间
        </button>
      </PageHeader>

      {spaces.length > 0 && (
        <>
          <div className="artifact-type-stats">
            {ARTIFACT_TYPE_ORDER.map((type) => {
              const Icon = ARTIFACT_TYPE_ICONS[type];
              return (
                <article key={type} className={cn('artifact-type-stat', `is-${type}`)}>
                  <span className="artifact-type-stat-icon">
                    <Icon size={18} />
                  </span>
                  <div>
                    <strong>{typeCounts[type]}</strong>
                    <span>{ARTIFACT_TYPE_LABELS[type]}</span>
                  </div>
                </article>
              );
            })}
            <span className="artifact-type-total">
              共 {spaces.length} 个项目产物空间 · {allArtifacts.length} 个产物
            </span>
          </div>
          <div className="artifact-space-grid">
            {spaces.map((space) => (
              <Link
                key={space.id}
                to={`/artifacts/${space.id}`}
                className="artifact-space-card"
                aria-label={`打开产物空间：${space.name}`}
              >
                <div className="artifact-space-card-top">
                  <span className="artifact-space-mark">
                    <FolderKanban size={23} />
                  </span>
                  <span className="artifact-space-updated">{relativeTime(space.updatedAt)}更新</span>
                </div>
                <h2>{space.name}</h2>
                <p>{space.description || '还没有项目说明。'}</p>
                <div className="artifact-space-type-row">
                  {ARTIFACT_TYPE_ORDER.map((type) => {
                    const count = space.artifacts.filter((item) => item.type === type).length;
                    return (
                      <span key={type} className={cn('artifact-type-chip', count === 0 && 'is-empty')}>
                        {ARTIFACT_TYPE_LABELS[type]}
                        <b>{count}</b>
                      </span>
                    );
                  })}
                </div>
                <div className="artifact-space-card-foot">
                  <span>{space.artifacts.length} 个产物</span>
                  <span>进入空间 →</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {spaces.length === 0 && (
        <div className="card">
          <EmptyState
            icon={FolderKanban}
            title="为项目创建第一个产物空间"
            description="一个项目一个空间，存放它的文档、代码、图片和视频。可以先建空间，再按类别添加项目产出物。"
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} />
                新建产物空间
              </button>
            }
          />
        </div>
      )}

      <Drawer
        open={open}
        onClose={closeCreate}
        title="新建产物空间"
        subtitle="按项目建立空间，项目的文档、代码、图片与视频都会归档在这个空间里。"
        width="md"
        footer={
          <div className="drawer-footer-row">
            <div />
            <div className="drawer-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={closeCreate} disabled={saving}>
                取消
              </button>
              <button type="submit" form="artifact-space-form" className="btn btn-primary" disabled={saving}>
                {saving ? <LoaderCircle size={16} className="spin" /> : <Plus size={16} />}
                {saving ? '正在创建…' : '创建产物空间'}
              </button>
            </div>
          </div>
        }
      >
        <form id="artifact-space-form" className="form-stack" onSubmit={createSpace}>
          <label className="field">
            <span className="field-label">
              产物空间名称 <i>*</i>
            </span>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError('');
              }}
              placeholder="例如：新品发布项目"
              maxLength={60}
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">
              项目说明 <small>可选</small>
            </span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="写一句这个项目的目标和交付范围，方便团队找到对应产出物。"
              rows={4}
              maxLength={300}
            />
            <span className="field-help">{description.length} / 300 字</span>
          </label>
          <p className="form-hint">一个项目一个产物空间。创建后可以添加文档、代码、图片与视频，并随时预览或下载交付。</p>
          {error && <p className="form-error">{error}</p>}
        </form>
      </Drawer>
    </div>
  );
}
