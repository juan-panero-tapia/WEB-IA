import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";
import type {
  ChatResponse,
  ChatSession,
  ChatMessage,
  AiReport,
  AiUsageRow,
  TokenUsage,
} from "@/modules/ai_chat/types";

// ── Send message ──────────────────────────────────────────────────────────────

export function useSendMessage() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      message: string;
      session_id?: number | null;
      target_user_id?: number | null;
    }) => {
      const { data } = await api.post<ChatResponse>("/ai-chat/message", {
        message: params.message,
        session_id: params.session_id ?? null,
        target_user_id: params.target_user_id ?? null,
      });
      return data;
    },
    onSuccess: (_data, variables) => {
      if (variables.session_id) {
        qc.invalidateQueries({ queryKey: ["ai-chat-messages", variables.session_id] });
      }
      qc.invalidateQueries({ queryKey: ["ai-chat-sessions"] });
      qc.invalidateQueries({ queryKey: ["ai-chat-reports"] });
      qc.invalidateQueries({ queryKey: ["ai-chat-token-usage"] });
    },
  });
}

// ── Sessions ──────────────────────────────────────────────────────────────────

export function useChatSessions() {
  return useQuery({
    queryKey: ["ai-chat-sessions"],
    queryFn: async () => {
      const { data } = await api.get<{ data: ChatSession[] }>("/ai-chat/sessions");
      return data.data;
    },
  });
}

export function useChatMessages(sessionId: number | null) {
  return useQuery({
    queryKey: ["ai-chat-messages", sessionId],
    queryFn: async () => {
      if (!sessionId) return [];
      const { data } = await api.get<{ data: ChatMessage[] }>(
        `/ai-chat/sessions/${sessionId}/messages`
      );
      return data.data;
    },
    enabled: !!sessionId,
  });
}

export function useCloseSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: number) => {
      await api.delete(`/ai-chat/sessions/${sessionId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-chat-sessions"] });
    },
  });
}

// ── Reports ───────────────────────────────────────────────────────────────────

export function useAiReports(userId?: number | null) {
  return useQuery({
    queryKey: ["ai-chat-reports", userId ?? "me"],
    queryFn: async () => {
      const path = userId ? `/ai-chat/reports/user/${userId}` : "/ai-chat/reports";
      const { data } = await api.get<{ data: AiReport[] }>(path);
      return data.data;
    },
  });
}

export function useDeleteAiReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (reportId: number) => {
      await api.delete(`/ai-chat/reports/${reportId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-chat-reports"] });
    },
  });
}

export function useDownloadAiReport() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async (reportId: number, filename: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`/api/v1/ai-chat/reports/${reportId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Error descargando (${res.status})`);
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setIsLoading(false);
    }
  };

  return { download, isLoading, error };
}

// ── Token usage ───────────────────────────────────────────────────────────────

export function useTokenUsage() {
  return useQuery({
    queryKey: ["ai-chat-token-usage"],
    queryFn: async () => {
      const { data } = await api.get<{ data: TokenUsage }>("/ai-chat/token-usage");
      return data.data;
    },
    refetchInterval: 60000,
  });
}

export function useAiUsage(date?: string) {
  return useQuery({
    queryKey: ["ai-chat-usage", date ?? "today"],
    queryFn: async () => {
      const { data } = await api.get<{ data: AiUsageRow[] }>("/ai-chat/usage", {
        params: date ? { date } : undefined,
      });
      return data.data;
    },
  });
}
