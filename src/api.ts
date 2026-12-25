import type {
  AppState,
  ChatMessage,
  HostPluginsResponse,
  ImportCapabilityResponse,
  ImportDocumentResponse,
  KnowledgeCitation,
  KnowledgeFolderSyncResponse,
  StateResponse,
} from './types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let apiBase = '/api';

/** The DSH client half points this at its Host route; standalone keeps `/api`. */
export function setApiBase(base: string): void {
  apiBase = base.replace(/\/+$/, '') || '/api';
}

function apiUrl(path: string): string {
  return path.startsWith('/api') ? `${apiBase}${path.slice(4)}` : path;
}

export function artifactFileUrl(id: string, download = false): string {
  return apiUrl(`/api/artifacts/${encodeURIComponent(id)}/content${download ? '?download=1' : ''}`);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('无法连接本地服务，请确认服务正在运行。', 0);
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Keep data empty and rely on the HTTP status below.
  }
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `请求失败（${response.status}）`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

function jsonBody(data: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(data) };
}

export interface ChatStreamHandlers {
  onMeta?: (data: { sessionId: string; agentId: string; title: string; userMessage: ChatMessage }) => void;
  onStatus?: (data: { text: string }) => void;
  onDelta?: (data: { content: string }) => void;
  onSources?: (data: {
    citations: KnowledgeCitation[];
    scope: 'selected' | 'all';
    totalDocuments: number;
  }) => void;
  onDone?: (data: { message: ChatMessage; title: string }) => void;
  onError?: (data: { message: string; messageRecord?: ChatMessage }) => void;
}

export async function streamChat(
  payload: { sessionId: string; agentId: string; content: string },
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(apiUrl('/api/chat'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('无法连接本地服务，请确认服务正在运行。', 0);
  }
  if (!response.ok) {
    let message = `请求失败（${response.status}）`;
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      // Ignore malformed error body.
    }
    throw new ApiError(message, response.status);
  }
  if (!response.body) throw new ApiError('当前环境不支持流式读取。', 500);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleBlock = (block: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    let data: any;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    if (event === 'meta') handlers.onMeta?.(data);
    else if (event === 'status') handlers.onStatus?.(data);
    else if (event === 'delta') handlers.onDelta?.(data);
    else if (event === 'sources') handlers.onSources?.(data);
    else if (event === 'done') handlers.onDone?.(data);
    else if (event === 'error') handlers.onError?.(data);
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleBlock(block);
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleBlock(buffer);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('回复流已中断，请刷新后重试。', 500);
  } finally {
    reader.releaseLock();
  }
}

export const api = {
  getState: () => request<AppState>('/api/state'),
  getHostPlugins: () => request<HostPluginsResponse>('/api/host/plugins'),

  createAgent: (data: Record<string, unknown>) =>
    request<StateResponse>('/api/agents', jsonBody(data)),
  updateAgent: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/agents/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAgent: (id: string) => request<StateResponse>(`/api/agents/${id}`, { method: 'DELETE' }),

  createTask: (data: Record<string, unknown>) => request<StateResponse>('/api/tasks', jsonBody(data)),
  updateTask: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteTask: (id: string) => request<StateResponse>(`/api/tasks/${id}`, { method: 'DELETE' }),

  updateTool: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/tools/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  importCapabilities: (
    data:
      | { source: 'zip'; fileName: string; data: string }
      | { source: 'github'; url: string; ref?: string },
  ) => request<ImportCapabilityResponse>('/api/capabilities/import', jsonBody(data)),
  updateManagedPlugin: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/managed-plugins/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCapability: (id: string) =>
    request<StateResponse>(`/api/capabilities/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createArtifactSpace: (data: { name: string; description: string }) =>
    request<StateResponse & { id: string }>('/api/artifact-spaces', jsonBody(data)),
  updateArtifactSpace: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/artifact-spaces/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteArtifactSpace: (id: string) =>
    request<StateResponse>(`/api/artifact-spaces/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addArtifact: (spaceId: string, data: { fileName: string; data: string; description?: string }) =>
    request<StateResponse & { id: string }>(`/api/artifact-spaces/${encodeURIComponent(spaceId)}/artifacts`, jsonBody(data)),
  deleteArtifact: (id: string) =>
    request<StateResponse>(`/api/artifacts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createWorkgroup: (data: { title: string; brief: string }) =>
    request<StateResponse & { id: string }>('/api/workgroups', jsonBody(data)),
  advanceWorkgroup: (id: string) =>
    request<StateResponse>(`/api/workgroups/${encodeURIComponent(id)}/advance`, { method: 'POST' }),
  approveWorkgroup: (id: string) =>
    request<StateResponse>(`/api/workgroups/${encodeURIComponent(id)}/approve`, { method: 'POST' }),
  completeWorkgroup: (id: string) =>
    request<StateResponse>(`/api/workgroups/${encodeURIComponent(id)}/complete`, { method: 'POST' }),

  createDocument: (data: Record<string, unknown>) =>
    request<StateResponse>('/api/documents', jsonBody(data)),
  importDocument: (data: { name: string; data: string }) =>
    request<ImportDocumentResponse>('/api/documents/import', jsonBody(data)),
  updateDocument: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/documents/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDocument: (id: string) => request<StateResponse>(`/api/documents/${id}`, { method: 'DELETE' }),
  connectKnowledgeFolder: (path: string) =>
    request<KnowledgeFolderSyncResponse>('/api/knowledge-folder', jsonBody({ path })),
  syncKnowledgeFolder: () =>
    request<KnowledgeFolderSyncResponse>('/api/knowledge-folder/sync', { method: 'POST' }),
  disconnectKnowledgeFolder: () =>
    request<StateResponse>('/api/knowledge-folder', { method: 'DELETE' }),

  createSession: (data: Record<string, unknown>) => request<StateResponse>('/api/sessions', jsonBody(data)),
  updateSession: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/sessions/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSession: (id: string) => request<StateResponse>(`/api/sessions/${id}`, { method: 'DELETE' }),

  updateSettings: (data: Record<string, unknown>) =>
    request<StateResponse>('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),
  createModelConfig: (data: Record<string, unknown>) =>
    request<StateResponse & { id: string }>('/api/model-configs', jsonBody(data)),
  updateModelConfig: (id: string, data: Record<string, unknown>) =>
    request<StateResponse>(`/api/model-configs/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  setDefaultModelConfig: (id: string) =>
    request<StateResponse>(`/api/model-configs/${encodeURIComponent(id)}/default`, { method: 'POST' }),
  deleteModelConfig: (id: string) =>
    request<StateResponse>(`/api/model-configs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testModelConfig: (data: Record<string, unknown>) =>
    request<{ ok: boolean; demo: boolean; latency: number; message: string }>(
      '/api/model-configs/test',
      jsonBody(data),
    ),
  testSettings: (data: Record<string, unknown>) =>
    request<{ ok: boolean; demo: boolean; latency: number; message: string }>(
      '/api/settings/test',
      jsonBody(data),
    ),

  reset: () => request<StateResponse>('/api/reset', jsonBody({})),
};
