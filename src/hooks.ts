import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { useApp } from './state';
import { useToast } from './toast';

export function useStartChat() {
  const { applyState } = useApp();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [creatingAgentId, setCreatingAgentId] = useState<string | null>(null);

  const startChat = useCallback(
    async (agentId: string) => {
      if (creatingAgentId) return;
      setCreatingAgentId(agentId);
      try {
        const response = await api.createSession({ agentId });
        applyState(response);
        if (response.id) navigate(`/chat?session=${response.id}`);
      } catch (error) {
        toast(error instanceof Error ? error.message : '创建对话失败，请重试。', 'error');
      } finally {
        setCreatingAgentId(null);
      }
    },
    [applyState, creatingAgentId, navigate, toast],
  );

  return { startChat, creatingAgentId };
}
