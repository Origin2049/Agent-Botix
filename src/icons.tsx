import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  ChartNoAxesCombined,
  Code2,
  Compass,
  FileText,
  Globe2,
  Headphones,
  ImageIcon,
  Mail,
  Megaphone,
  MousePointerClick,
  PenLine,
  Plug,
  Search,
  Sparkles,
  SquareTerminal,
  Workflow,
} from 'lucide-react';

export const agentIconMap: Record<string, LucideIcon> = {
  chart: BarChart3,
  'pen-line': PenLine,
  compass: Compass,
  code: Code2,
  headphones: Headphones,
  workflow: Workflow,
  search: Search,
  megaphone: Megaphone,
  sparkles: Sparkles,
};

export const agentIconOptions = [
  { id: 'sparkles', label: '通用' },
  { id: 'chart', label: '数据' },
  { id: 'pen-line', label: '内容' },
  { id: 'compass', label: '研究' },
  { id: 'code', label: '工程' },
  { id: 'headphones', label: '服务' },
  { id: 'workflow', label: '流程' },
  { id: 'megaphone', label: '运营' },
];

export const toolIconMap: Record<string, LucideIcon> = {
  globe: Globe2,
  'file-text': FileText,
  terminal: SquareTerminal,
  chart: ChartNoAxesCombined,
  image: ImageIcon,
  browser: MousePointerClick,
  calendar: CalendarDays,
  mail: Mail,
  plug: Plug,
  brain: BrainCircuit,
  book: BookOpen,
};

export function getAgentIcon(id: string | undefined): LucideIcon {
  return (id && agentIconMap[id]) || Sparkles;
}

export function getToolIcon(id: string | undefined): LucideIcon {
  return (id && toolIconMap[id]) || Sparkles;
}

export const AGENT_COLORS = [
  '#5B8FF9',
  '#F3A15B',
  '#8E7CF6',
  '#20A88A',
  '#E97E8E',
  '#8FAE4B',
  '#D98A2B',
  '#3A9BB8',
];
