import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  FileArchive,
  Link2,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import { Drawer } from './Overlays';
import { useApp } from '../state';
import { useToast } from '../toast';
import type { CapabilityImportSummary } from '../types';
import { cn } from '../utils';

interface CapabilityImportDrawerProps {
  open: boolean;
  onClose: () => void;
  onImported?: (summary: CapabilityImportSummary) => void;
}

function fileSizeLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取压缩包失败，请重新选择文件。'));
    reader.readAsDataURL(file);
  });
}

function resultSummary(summary: CapabilityImportSummary) {
  const parts: string[] = [];
  if (summary.skills.length) parts.push(`${summary.skills.length} 个 Skill`);
  if (summary.plugins.length) parts.push(`${summary.plugins.length} 个插件`);
  return parts.join('、');
}

export function CapabilityImportDrawer({ open, onClose, onImported }: CapabilityImportDrawerProps) {
  const { applyState } = useApp();
  const { toast } = useToast();
  const [tab, setTab] = useState<'zip' | 'github'>('zip');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [ref, setRef] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [result, setResult] = useState<CapabilityImportSummary | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab('zip');
    setFile(null);
    setUrl('');
    setRef('');
    setError('');
    setBusy(false);
    setDragActive(false);
    setResult(null);
  }, [open]);

  const close = () => {
    if (busy) return;
    onClose();
  };

  const chooseFile = (nextFile: File | null) => {
    setError('');
    if (!nextFile) return;
    if (!nextFile.name.toLowerCase().endsWith('.zip')) {
      setError('请选择 .zip 格式的压缩包。');
      return;
    }
    if (nextFile.size > 20 * 1024 * 1024) {
      setError('压缩包超过 20MB 上限，请精简内容后重试。');
      return;
    }
    setFile(nextFile);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    chooseFile(event.dataTransfer.files?.[0] || null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (tab === 'zip') {
      if (!file) {
        setError('请先选择一个 .zip 压缩包。');
        return;
      }
    } else if (!url.trim()) {
      setError('请填写 GitHub 项目链接。');
      return;
    }
    setBusy(true);
    try {
      const response =
        tab === 'zip'
          ? await api.importCapabilities({
              source: 'zip',
              fileName: file!.name,
              data: await readFileAsDataUrl(file!),
            })
          : await api.importCapabilities({
              source: 'github',
              url: url.trim(),
              ...(ref.trim() ? { ref: ref.trim() } : {}),
            });
      applyState(response);
      setResult(response.import);
      onImported?.(response.import);
      toast(`已导入 ${resultSummary(response.import)}，并纳入调用白名单`, 'success');
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : '导入失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };

  const footer = result ? (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          setResult(null);
          setFile(null);
          setUrl('');
          setRef('');
          setError('');
          setTab('zip');
          if (inputRef.current) inputRef.current.value = '';
        }}
      >
        继续导入
      </button>
      <button type="button" className="btn btn-primary" onClick={onClose}>
        <CheckCircle2 size={16} />
        完成
      </button>
    </>
  ) : (
    <>
      <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>
        取消
      </button>
      <button
        type="submit"
        form="capability-import-form"
        className="btn btn-primary"
        disabled={busy || (tab === 'zip' ? !file : !url.trim())}
      >
        {busy ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
        {busy ? (tab === 'github' ? '正在拉取 GitHub 项目…' : '正在识别与解压…') : '识别并导入'}
      </button>
    </>
  );

  return (
    <Drawer
      open={open}
      onClose={close}
      title="导入 Skill 与插件"
      subtitle="上传 ZIP 压缩包或粘贴 GitHub 项目链接，自动识别并配置到对应的管理页。"
      width="lg"
      footer={<div className="drawer-footer-row"><div />{<div className="drawer-footer-actions">{footer}</div>}</div>}
    >
      {result ? (
        <div className="capability-import-result">
          <span className="capability-import-result-icon">
            <CheckCircle2 size={24} />
          </span>
          <h3>导入完成</h3>
          <p>
            {result.source === 'github' ? 'GitHub' : '压缩包'}「{result.sourceLabel}」已解析并写入工作区能力目录。
          </p>
          <div className="capability-import-result-counts">
            {result.skills.length > 0 && <span>{result.skills.length} 个 Skill → Skill 管理</span>}
            {result.plugins.length > 0 && <span>{result.plugins.length} 个插件 → 插件管理</span>}
          </div>
          {result.skills.length > 0 && (
            <div className="capability-import-result-group">
              <strong>已识别的 Skill</strong>
              {result.skills.map((skill) => (
                <span key={skill.id}>
                  {skill.name}
                  {skill.updated ? '（已更新）' : ''}
                </span>
              ))}
            </div>
          )}
          {result.plugins.length > 0 && (
            <div className="capability-import-result-group">
              <strong>已识别的插件</strong>
              {result.plugins.map((plugin) => (
                <span key={plugin.id}>
                  {plugin.title}
                  {plugin.updated ? '（已更新）' : ''}
                </span>
              ))}
            </div>
          )}
          <p className="capability-import-result-note">
            <ShieldCheck size={15} />
            已纳入工作区调用白名单。Skill 仍需在对应 Bot 的配置中勾选后才能被该 Bot 使用。
          </p>
        </div>
      ) : (
        <form id="capability-import-form" className="form-stack" onSubmit={submit}>
          <div className="capability-source-tabs" role="tablist" aria-label="选择导入来源">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'zip'}
              className={cn('capability-source-tab', tab === 'zip' && 'is-active')}
              onClick={() => {
                setTab('zip');
                setError('');
              }}
            >
              <FileArchive size={19} />
              <span>
                <strong>上传压缩包</strong>
                <small>.zip · 最大 20MB</small>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'github'}
              className={cn('capability-source-tab', tab === 'github' && 'is-active')}
              onClick={() => {
                setTab('github');
                setError('');
              }}
            >
              <Link2 size={19} />
              <span>
                <strong>GitHub 项目链接</strong>
                <small>公开仓库，自动下载识别</small>
              </span>
            </button>
          </div>

          {tab === 'zip' ? (
            <div
              className={cn('capability-dropzone', dragActive && 'is-drag', file && 'has-file')}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                hidden
                onChange={(event) => chooseFile(event.target.files?.[0] || null)}
              />
              {file ? (
                <>
                  <span className="capability-dropzone-icon is-ready">
                    <FileArchive size={25} />
                  </span>
                  <div>
                    <strong>{file.name}</strong>
                    <span>{fileSizeLabel(file.size)} · 已选择，等待识别</span>
                  </div>
                  <button type="button" className="text-link" onClick={() => inputRef.current?.click()}>
                    更换文件
                  </button>
                </>
              ) : (
                <>
                  <span className="capability-dropzone-icon">
                    <Upload size={24} />
                  </span>
                  <div>
                    <strong>把 ZIP 压缩包拖到这里</strong>
                    <span>或点击选择文件 · 最大 20MB</span>
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()}>
                    选择压缩包
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="capability-github-fields">
              <label className="field">
                <span className="field-label">
                  GitHub 项目链接 <i>*</i>
                </span>
                <input
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="https://github.com/owner/repo"
                  autoFocus
                />
                <span className="field-help">
                  支持仓库主页，或粘贴带 <code>/tree/&lt;分支&gt;/&lt;子目录&gt;</code> 的链接只导入其中一个子目录。
                </span>
              </label>
              <label className="field">
                <span className="field-label">
                  分支或标签 <small>可选，默认使用默认分支</small>
                </span>
                <input
                  value={ref}
                  onChange={(event) => setRef(event.target.value)}
                  placeholder="例如：main"
                  maxLength={160}
                />
              </label>
            </div>
          )}

          <div className="capability-import-detect">
            <Sparkles size={18} />
            <div>
              <strong>会自动识别这两类项目</strong>
              <p>
                含 <code>SKILL.md</code> 的目录会注册为 Skill；含 <code>dsh.bundle</code> 的{' '}
                <code>package.json</code> 或 <code>plugin.json</code> 会注册为插件。
              </p>
            </div>
          </div>
          <div className="capability-import-safety">
            <ShieldCheck size={16} />
            <span>
              导入只做解压、解析与工作区配置，不会执行压缩包或仓库里的代码。只有登记并启用的项目才会进入 Bot 的调用白名单。
            </span>
          </div>
          {error && (
            <p className="capability-import-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </Drawer>
  );
}
