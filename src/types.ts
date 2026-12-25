export type AgentStatus = 'online' | 'paused';

export interface AgentStats {
  conversations: number;
  successRate: number;
  avgResponse: number;
  tokens: number;
}

export type KnowledgeScope = 'selected' | 'all';

export interface Agent {
  id: string;
  name: string;
  role: string;
  description: string;
  systemPrompt: string;
  model: string;
  modelConfigId?: string;
  imageModelConfigId?: string;
  videoModelConfigId?: string;
  color: string;
  icon: string;
  status: AgentStatus;
  kind?: 'assistant';
  tools: string[];
  plugins: string[];
  knowledgeIds: string[];
  knowledgeScope?: KnowledgeScope;
  temperature: number;
  createdAt: string;
  stats: AgentStats;
}

export type TaskStatus = 'todo' | 'progress' | 'done';
export type TaskPriority = 'high' | 'medium' | 'low';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  agentId: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due: string;
  progress: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ToolItem {
  id: string;
  name: string;
  description: string;
  category: 'research' | 'data' | 'creative' | 'automation' | 'productivity' | 'system' | string;
  icon: string;
  enabled: boolean;
  calls: number;
  accent: string;
  source?: 'zip' | 'github';
  sourceLabel?: string;
  sourceUrl?: string;
  importedAt?: string;
  instructions?: string;
  fileCount?: number;
  importBatch?: string;
  storagePath?: string;
}

export interface ManagedPlugin {
  id: string;
  packageName: string;
  title: string;
  description: string;
  version: string;
  enabled: boolean;
  accent?: string;
  source: 'zip' | 'github';
  sourceLabel: string;
  sourceUrl?: string;
  importedAt: string;
  manifestPath: string;
  format: string;
  fileCount?: number;
  importBatch?: string;
  storagePath?: string;
}

export interface KBDocument {
  id: string;
  title: string;
  category: string;
  content: string;
  source: 'manual' | 'import' | 'folder';
  importFormat?: string;
  folderRelativePath?: string;
  folderFileSize?: number;
  folderFileModifiedAt?: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeFolderSource {
  path: string;
  lastSyncedAt: string;
  fingerprint?: string;
  maxFiles?: number;
  fileCount: number;
  totalChars: number;
  failures: string[];
  lastError: string | null;
}

export interface KnowledgeCitation {
  documentId: string;
  title: string;
  chunkIndex: number;
  excerpt: string;
  score: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  demo?: boolean;
  error?: boolean;
  citations?: KnowledgeCitation[];
}

export interface ChatSession {
  id: string;
  agentId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export type WorkgroupStatus = 'working' | 'awaiting_approval' | 'completed';

export interface WorkgroupAssignment {
  id: string;
  agentId: string;
  title: string;
  instruction: string;
  status: 'assigned' | 'submitted';
  submission?: string;
  submittedAt?: string;
}

export interface WorkgroupRound {
  id: string;
  number: number;
  batch: number;
  indexInBatch: number;
  stage: string;
  assignments: WorkgroupAssignment[];
  createdAt: string;
  completedAt?: string | null;
}

export interface WorkgroupMessage {
  id: string;
  role: 'assistant' | 'member' | 'user' | 'system';
  authorId?: string;
  content: string;
  kind?: 'plan' | 'assignment' | 'submission' | 'review' | 'report' | 'approval' | 'status';
  round?: number;
  createdAt: string;
}

export interface WorkgroupReport {
  id: string;
  batch: number;
  afterRound: number;
  title: string;
  summary: string;
  highlights: string[];
  nextFocus: string[];
  createdAt: string;
}

export interface WorkGroup {
  id: string;
  title: string;
  brief: string;
  assistantId: string;
  memberIds: string[];
  status: WorkgroupStatus;
  roundInBatch: number;
  totalRounds: number;
  batchesApproved: number;
  createdAt: string;
  updatedAt: string;
  artifactSpaceId?: string;
  rounds: WorkgroupRound[];
  messages: WorkgroupMessage[];
  reports: WorkgroupReport[];
}

export type ArtifactType = 'document' | 'code' | 'image' | 'video';

export interface ArtifactItem {
  id: string;
  spaceId: string;
  type: ArtifactType;
  name: string;
  fileName: string;
  mime: string;
  size: number;
  diskName?: string;
  description?: string;
  createdByAgentId?: string;
  workgroupId?: string;
  source?: 'manual' | 'workgroup';
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactSpace {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  artifacts: ArtifactItem[];
  workgroupId?: string;
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  level: LogLevel;
  event: string;
  message: string;
  agentId: string | null;
  duration: number | null;
  createdAt: string;
}

export interface Settings {
  workspaceName: string;
  workspaceTagline: string;
  ownerName: string;
  provider: 'deepseek' | 'openai' | 'custom';
  baseUrl: string;
  model: string;
  demoMode: boolean;
  hasApiKey: boolean;
  apiKeyHint: string;
  modelConfigs: ModelConfig[];
  defaultModelConfigId: string | null;
  defaultModelConfigIds: Record<ModelModality, string | null>;
}

export type ModelModality = 'text' | 'image' | 'video';

export interface ModelConfig {
  id: string;
  name: string;
  modality: ModelModality;
  apiProtocol?: string;
  provider: 'deepseek' | 'openai' | 'custom';
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyHint: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DailyMetric {
  date: string;
  runs: number;
}

export interface AppState {
  settings: Settings;
  agents: Agent[];
  tasks: TaskItem[];
  tools: ToolItem[];
  managedPlugins: ManagedPlugin[];
  documents: KBDocument[];
  knowledgeFolder?: KnowledgeFolderSource | null;
  sessions: ChatSession[];
  workgroups: WorkGroup[];
  artifactSpaces: ArtifactSpace[];
  logs: LogEntry[];
  metrics: { daily: DailyMetric[] };
  seededAt: string | null;
}

export type StateResponse = AppState & { id?: string };

export interface ImportDocumentResponse extends StateResponse {
  import: {
    title: string;
    label: string;
    chars: number;
    truncated: boolean;
    pages?: number;
    sheets?: number;
  };
}

export interface KnowledgeFolderSyncSummary {
  added: number;
  updated: number;
  removed: number;
  fileCount: number;
  skipped: number;
  replaced?: number;
}

export interface KnowledgeFolderSyncResponse extends StateResponse {
  knowledgeFolderSync: KnowledgeFolderSyncSummary;
}

export interface CapabilityImportSummary {
  source: 'zip' | 'github';
  sourceLabel: string;
  sourceUrl?: string;
  skills: Array<{ id: string; name: string; description: string; updated: boolean }>;
  plugins: Array<{ id: string; title: string; version: string; updated: boolean }>;
  files: number;
  bytes: number;
  ignoredFiles: number;
  storagePath?: string;
  github?: { owner: string; repo: string; ref: string };
}

export interface ImportCapabilityResponse extends StateResponse {
  import: CapabilityImportSummary;
}

export interface HostPluginInfo {
  name: string;
  title: string;
  description: string;
  version?: string;
  enabled: boolean;
  installed: boolean;
  official: boolean;
  rowCount?: number;
  error?: string;
}

export interface HostPluginsResponse {
  available: boolean;
  reason?: string;
  plugins: HostPluginInfo[];
  refreshedAt?: string;
}

export const TASK_COLUMNS: Array<{
  id: TaskStatus;
  label: string;
  hint: string;
  color: string;
}> = [
  { id: 'todo', label: '待处理', hint: '等待开始', color: '#8A9690' },
  { id: 'progress', label: '进行中', hint: '智能体正在推进', color: '#E69C42' },
  { id: 'done', label: '已完成', hint: '已交付的结果', color: '#38A278' },
];

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: '高优先级',
  medium: '中优先级',
  low: '低优先级',
};

export const PROVIDER_PRESETS: Record<
  'deepseek' | 'openai' | 'custom',
  { label: string; description: string; baseUrl: string; model: string }
> = {
  deepseek: {
    label: 'DeepSeek',
    description: '性价比出色的中文推理与对话模型',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
  },
  openai: {
    label: 'OpenAI',
    description: '兼容标准 OpenAI Chat Completions 协议',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  custom: {
    label: '自定义接口',
    description: '连接自建网关、Ollama 或其他兼容服务',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: '',
  },
};

export const MODEL_LABELS: Record<string, string> = {
  'deepseek-chat': 'DeepSeek Chat',
  'deepseek-reasoner': 'DeepSeek Reasoner',
  'gpt-4o': 'GPT-4o',
  'gpt-4o-mini': 'GPT-4o mini',
  'claude-sonnet-4-5': 'Claude Sonnet 4.5',
};

export const DOCUMENT_CATEGORIES = ['品牌', '研究', '产品', '运营', '其他'];
