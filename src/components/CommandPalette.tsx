import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Blocks,
  BookOpen,
  Bot,
  Command,
  CornerDownLeft,
  FilePlus2,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  MessagesSquare,
  Plus,
  Puzzle,
  ScrollText,
  Search,
  Settings2,
  UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../state';
import { getAgentIcon } from '../icons';
import { usePortalTarget } from '../portal';

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: LucideIcon;
  run: () => void;
  keywords?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { state } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const portalTarget = usePortalTarget();

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const go = (to: string) => () => navigate(to);
    const navigation: PaletteItem[] = [
      { id: 'nav-overview', label: '作战大屏', hint: '查看 Bot 在办工作、分工与项目作品', group: '前往', icon: LayoutDashboard, run: go('/'), keywords: 'dashboard 首页 概览 大屏 作战' },
      { id: 'nav-agents', label: '团队创建', hint: '组建团队，配置 Bot 成员的角色与准则', group: '前往', icon: Bot, run: go('/agents'), keywords: 'agents team bot 智能体' },
      { id: 'nav-chat', label: '对话测试', hint: '与智能体开始一段新对话', group: '前往', icon: MessagesSquare, run: go('/chat'), keywords: 'chat 对话' },
      { id: 'nav-tasks', label: '任务中心', hint: '查看与推进任务看板', group: '前往', icon: ListTodo, run: go('/tasks'), keywords: 'tasks 看板' },
      { id: 'nav-artifacts', label: '产物空间', hint: '按项目归档文档、代码、图片和视频', group: '前往', icon: FolderKanban, run: go('/artifacts'), keywords: 'artifacts 产物 空间 项目 文档 代码 图片 视频' },
      { id: 'nav-workgroups', label: '协作组', hint: '查看总经理拉起的团队协作', group: '前往', icon: UsersRound, run: go('/workgroups'), keywords: 'workgroups 协作组 团队' },
      { id: 'nav-tools', label: 'Skill 管理', hint: '开关工作区可用的 Skill', group: '前往', icon: Blocks, run: go('/tools'), keywords: 'skills tools 工具 能力' },
      { id: 'nav-plugins', label: '插件管理', hint: '查看当前 DSH 已安装插件', group: '前往', icon: Puzzle, run: go('/plugins'), keywords: 'plugins 插件' },
      { id: 'nav-knowledge', label: '知识库', hint: '管理团队共享文档', group: '前往', icon: BookOpen, run: go('/knowledge'), keywords: 'knowledge 文档' },
      { id: 'nav-logs', label: '运行日志', hint: '查看执行与系统记录', group: '前往', icon: ScrollText, run: go('/logs'), keywords: 'logs 日志' },
      { id: 'nav-settings', label: '设置', hint: '工作区与模型服务配置', group: '前往', icon: Settings2, run: go('/settings'), keywords: 'settings 模型' },
    ];
    const actions: PaletteItem[] = [
      { id: 'act-agent', label: '新建 Bot 成员', hint: '创建一位新的 AI 搭档', group: '快捷操作', icon: Plus, run: go('/agents?new=1'), keywords: 'create agent 智能体' },
      { id: 'act-task', label: '新建任务', hint: '把一件事交给智能体', group: '快捷操作', icon: FilePlus2, run: go('/tasks?new=1'), keywords: 'create task' },
      { id: 'act-doc', label: '新建知识文档', hint: '沉淀团队共享的知识', group: '快捷操作', icon: BookOpen, run: go('/knowledge?new=1'), keywords: 'create doc' },
    ];
    const agents: PaletteItem[] = (state?.agents || []).map((agent) => ({
      id: `agent-${agent.id}`,
      label: agent.name,
      hint: `${agent.role} · ${agent.status === 'online' ? '在线' : '已暂停'}`,
      group: '智能体',
      icon: getAgentIcon(agent.icon),
      run: go(`/agents?edit=${agent.id}`),
      keywords: `${agent.role} ${agent.description} ${agent.model}`,
    }));
    return [...navigation, ...actions, ...agents];
  }, [navigate, state?.agents]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      `${item.label} ${item.hint || ''} ${item.group} ${item.keywords || ''}`.toLowerCase().includes(needle),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const choose = (item: PaletteItem) => {
    onClose();
    item.run();
  };

  let previousGroup = '';
  return createPortal(
    <div
      className="palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="palette-panel" role="dialog" aria-modal="true" aria-label="命令面板">
        <div className="palette-search">
          <Search size={19} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((value) => Math.min(filtered.length - 1, value + 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((value) => Math.max(0, value - 1));
              } else if (event.key === 'Enter' && filtered[activeIndex]) {
                event.preventDefault();
                choose(filtered[activeIndex]);
              }
            }}
            placeholder="搜索页面、智能体或快捷操作…"
            aria-label="命令面板搜索"
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-results">
          {filtered.length === 0 ? (
            <div className="palette-empty">
              <Command size={25} strokeWidth={1.7} />
              <p>没有找到「{query}」相关的内容</p>
              <span>换个关键词试试，例如「任务」或「设置」</span>
            </div>
          ) : (
            filtered.map((item, index) => {
              const Icon = item.icon;
              const showGroup = item.group !== previousGroup;
              previousGroup = item.group;
              return (
                <div key={item.id}>
                  {showGroup && <div className="palette-group-label">{item.group}</div>}
                  <button
                    type="button"
                    className={`palette-item ${index === activeIndex ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(item)}
                  >
                    <span className="palette-icon">
                      <Icon size={17} />
                    </span>
                    <span className="palette-copy">
                      <strong>{item.label}</strong>
                      {item.hint && <small>{item.hint}</small>}
                    </span>
                    {index === activeIndex && <CornerDownLeft size={15} className="palette-enter" />}
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>↵</kbd> 打开</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </div>
      </div>
    </div>,
    portalTarget,
  );
}
