import { buildCapabilityPromptSection } from './capabilities.js';
import { MODEL_MODALITY_META, modelModalityOf, resolveModelConfigForAgent } from './model-configs.js';
import { buildRetrievalQuery, retrieveKnowledge } from './knowledge-retrieval.js';

export class ProviderError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
  }
}

function buildApiEndpoint(baseUrl, pathname) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) throw new ProviderError('请先填写模型服务的 API 地址。', 400);
  if (base.toLowerCase().endsWith(pathname.toLowerCase())) return base;
  return `${base}${pathname}`;
}

function buildEndpoint(baseUrl) {
  return buildApiEndpoint(baseUrl, '/chat/completions');
}

function buildModelEndpoint(config) {
  const modality = modelModalityOf(config);
  return buildApiEndpoint(config.baseUrl, MODEL_MODALITY_META[modality].path);
}

function buildModelsEndpoint(baseUrl) {
  const base = String(baseUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(?:chat\/completions|images\/generations|videos)$/i, '');
  if (!base) throw new ProviderError('请先填写模型服务的 API 地址。', 400);
  return `${base}/models`;
}

function buildKnowledgePrompt(retrieval) {
  if (!retrieval) return '';
  const hits = Array.isArray(retrieval.hits) ? retrieval.hits : [];
  if (hits.length) {
    const chunks = hits
      .map(
        (hit, index) =>
          `[知识片段 ${index + 1}] 《${hit.title}》 · 第 ${hit.chunkIndex + 1} 段\n${hit.text}`,
      )
      .join('\n\n');
    return (
      `\n\n[知识库检索]\n本次通过本地 RAG 从该 Bot 的知识范围（候选 ${retrieval.totalDocuments ?? 0} 篇可用文档）中检索到 ${hits.length} 段相关片段。` +
      `请优先依据这些片段回答，并在相关结论后用《文档标题》标注来源；片段可能不完整，若不足以回答，请明确说明“知识库中未检索到足够信息”，不要编造。\n\n${chunks}`
    );
  }
  if ((retrieval.totalDocuments || 0) > 0) {
    return (
      `\n\n[知识库检索]\n已在当前 Bot 知识范围的 ${retrieval.totalDocuments} 篇已启用文档中检索，` +
      '但本次问题没有命中相关片段。请不要假定自己读过未提供的知识；如果知识库中没有答案，请明确说明。'
    );
  }
  return '';
}

function buildSystemPrompt(agent, db, retrieval) {
  const knowledge = buildKnowledgePrompt(retrieval);
  const capabilities = buildCapabilityPromptSection(db, agent);
  const managerGuard =
    agent.kind === 'assistant'
      ? '\n\n[团队创建边界]\n只有服务端内置的团队创建流程会真正新增 Bot。普通文字回复只能提出方案，不能声称已创建、已到位或已启动成员；没有收到创建结果时，必须如实说明尚未实际创建，并请用户确认岗位名单。'
      : '';
  return `${agent.systemPrompt || `你是${agent.name}，担任${agent.role}。`}${capabilities}${knowledge}${managerGuard}`;
}

export function buildMessages(agent, session, db, retrieval) {
  const knowledgeRetrieval =
    retrieval === undefined ? retrieveKnowledge(agent, db, buildRetrievalQuery(session)) : retrieval;
  const history = (session.messages || [])
    .filter((message) => !message.error && (message.role === 'user' || message.role === 'assistant'))
    .slice(-20)
    .map((message) => ({ role: message.role, content: message.content }));
  return [{ role: 'system', content: buildSystemPrompt(agent, db, knowledgeRetrieval) }, ...history];
}

function explainHttpError(status, rawBody) {
  let detail = '';
  try {
    const data = JSON.parse(rawBody);
    detail = data?.error?.message || data?.message || '';
  } catch {
    detail = String(rawBody || '').slice(0, 180);
  }
  let summary;
  if (status === 401 || status === 403) summary = 'API Key 无效或没有访问该模型的权限';
  else if (status === 404) summary = '接口地址或模型名称不正确';
  else if (status === 429) summary = '请求过于频繁，或账户额度不足';
  else if (status >= 500) summary = '模型服务暂时不可用';
  else summary = '模型服务返回了错误';
  return detail ? `${summary}：${detail}` : summary;
}

export async function streamFromProvider({ agent, session, db, onDelta, retrieval }) {
  const settings = db.settings || {};
  const config = resolveModelConfigForAgent(settings, agent);
  if (config && modelModalityOf(config) !== 'text') {
    throw new ProviderError(`「${config.name}」不是文本模型，不能用于对话。请为这个 Bot 选择文本模型。`, 400);
  }
  const apiKey = config?.apiKey || '';
  if (!apiKey) {
    throw new ProviderError(
      config
        ? `「${config.name}」还没有填写 API Key。请前往「设置 → 模型服务」为这个模型配置密钥，或在 Bot 配置里改选其他专属模型。`
        : '还没有可用的模型配置。请前往「设置 → 模型服务」添加模型并填写 API Key。',
      400,
    );
  }
  const knowledgeRetrieval =
    retrieval === undefined ? retrieveKnowledge(agent, db, buildRetrievalQuery(session)) : retrieval;
  const endpoint = buildModelEndpoint(config);
  const body = {
    model: config.model || agent.model || settings.model,
    messages: buildMessages(agent, session, db, knowledgeRetrieval),
    temperature: typeof agent.temperature === 'number' ? agent.temperature : 0.6,
    stream: true,
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ProviderError('模型服务响应超时，请稍后重试。', 504);
    }
    throw new ProviderError(`无法连接模型服务：${error?.cause?.message || error?.message || '网络错误'}`, 502);
  }

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw new ProviderError(explainHttpError(response.status, raw), response.status);
  }
  if (!response.body) throw new ProviderError('模型服务没有返回内容流。', 502);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let finished = false;

  const consumeLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') {
      if (data === '[DONE]') finished = true;
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    if (parsed?.error?.message) throw new ProviderError(`模型服务错误：${parsed.error.message}`, 502);
    const delta = parsed?.choices?.[0]?.delta?.content ?? parsed?.choices?.[0]?.message?.content;
    if (typeof delta === 'string' && delta.length) {
      content += delta;
      onDelta(delta);
    }
  };

  try {
    while (!finished) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex;
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newlineIndex).replace(/\r$/, '');
        buffer = buffer.slice(newlineIndex + 1);
        consumeLine(line);
        if (finished) break;
      }
    }
    if (buffer.trim()) consumeLine(buffer);
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(`读取模型回复时中断：${error?.message || '连接异常'}`, 502);
  } finally {
    reader.releaseLock();
  }

  if (!content.trim()) throw new ProviderError('模型没有返回文本内容，请检查模型配置后重试。', 502);
  return content;
}

export async function testProvider(settings) {
  if (settings.demoMode) {
    return {
      ok: true,
      demo: true,
      latency: 0,
      message: '演示模式运行中，无需外部模型连接。',
    };
  }
  if (!settings.apiKey) throw new ProviderError('请先填写 API Key，或开启演示模式。', 400);
  const modality = settings.modality || 'text';
  if (modality === 'image') return testImageProvider(settings);
  if (modality === 'video') return testVideoProvider(settings);
  if (modality !== 'text') throw new ProviderError('模型类型不正确。', 400);
  const endpoint = buildEndpoint(settings.baseUrl);
  const startedAt = Date.now();
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        messages: [{ role: 'user', content: '请只回复：ok' }],
        max_tokens: 8,
        temperature: 0,
        stream: false,
      }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ProviderError('连接超时（25 秒），请检查网络或接口地址。', 504);
    }
    throw new ProviderError(`无法连接模型服务：${error?.cause?.message || error?.message || '网络错误'}`, 502);
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw new ProviderError(explainHttpError(response.status, raw), response.status);
  }
  const data = await response.json().catch(() => null);
  if (!data) throw new ProviderError('接口返回了无法解析的内容，请确认它兼容 OpenAI Chat Completions 协议。', 502);
  if (data?.error?.message) throw new ProviderError(`模型服务错误：${data.error.message}`, 502);
  return {
    ok: true,
    demo: false,
    latency: Date.now() - startedAt,
    message: `连接成功，模型「${settings.model}」响应正常。`,
  };
}

async function fetchWithProviderTimeout(endpoint, options, timeout, timeoutMessage) {
  let response;
  try {
    response = await fetch(endpoint, {
      ...options,
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ProviderError(timeoutMessage, 504);
    }
    throw new ProviderError(`无法连接模型服务：${error?.cause?.message || error?.message || '网络错误'}`, 502);
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw new ProviderError(explainHttpError(response.status, raw), response.status);
  }
  return response;
}

async function testImageProvider(settings) {
  const endpoint = buildModelEndpoint({ ...settings, modality: 'image' });
  const startedAt = Date.now();
  const response = await fetchWithProviderTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        prompt: 'A single small green dot on a plain white square. Minimal, flat icon.',
        n: 1,
      }),
    },
    75_000,
    '图片模型响应超时（75 秒），请检查网络或接口地址。',
  );
  const data = await response.json().catch(() => null);
  if (!data) throw new ProviderError('接口返回了无法解析的内容，请确认它兼容 OpenAI Images 协议。', 502);
  if (data?.error?.message) throw new ProviderError(`图片模型错误：${data.error.message}`, 502);
  const outputs = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.images)
      ? data.images
      : Array.isArray(data.output)
        ? data.output
        : [];
  if (!outputs.length) {
    throw new ProviderError('接口返回成功，但没有图片结果字段（data / images）。请确认它兼容 OpenAI Images 协议。', 502);
  }
  return {
    ok: true,
    demo: false,
    latency: Date.now() - startedAt,
    probe: 'image-generation',
    message: `图片模型连接成功，模型「${settings.model}」已返回图片结果。`,
  };
}

async function testVideoProvider(settings) {
  const endpoint = buildModelsEndpoint(settings.baseUrl);
  const startedAt = Date.now();
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${settings.apiKey}` },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ProviderError('连接超时（20 秒），请检查网络或接口地址。', 504);
    }
    throw new ProviderError(`无法连接视频模型服务：${error?.cause?.message || error?.message || '网络错误'}`, 502);
  }
  if (response.ok) {
    const data = await response.json().catch(() => null);
    if (data?.error?.message) throw new ProviderError(`视频模型错误：${data.error.message}`, 502);
    return {
      ok: true,
      demo: false,
      latency: Date.now() - startedAt,
      probe: 'model-list',
      message: `视频模型服务可达，模型「${settings.model}」的配置已通过检查。未发起实际视频生成。`,
    };
  }
  if (response.status === 404 || response.status === 405) {
    return {
      ok: true,
      demo: false,
      latency: Date.now() - startedAt,
      probe: 'config-only',
      message: '该服务没有提供模型列表接口；本地配置校验通过，未发起实际视频生成。',
    };
  }
  const raw = await response.text().catch(() => '');
  throw new ProviderError(explainHttpError(response.status, raw), response.status);
}
