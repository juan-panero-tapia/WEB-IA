import { useState, useRef, useEffect, useCallback } from "react";
import {
  MessageCircle,
  X,
  Send,
  Loader2,
  FileDown,
  Plus,
  ChevronLeft,
  Bot,
  Trash2,
} from "lucide-react";
import { useAuthStore } from "@/shared/auth.store";
import {
  useSendMessage,
  useChatSessions,
  useChatMessages,
  useCloseSession,
  useTokenUsage,
} from "@/modules/ai_chat/hooks/useAiChat";
import type { ChatMessage } from "@/modules/ai_chat/types";

type StrengthExerciseInput = {
  title: string;
  focus: string;
  reps: string;
  notes: string;
  youtubeUrl: string;
};

const STRENGTH_IMPORT_EVENT = "strength:add-exercises";

function parseStrengthExercisesFromText(text: string): StrengthExerciseInput[] {
  const normalized = text.replace(/\r/g, "").trim();
  if (!normalized) return [];

  const chunks = normalized.split(/\n\s*\n/);
  const exercises: StrengthExerciseInput[] = [];

  for (const chunk of chunks) {
    const lines = chunk.split("\n").map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;

    let title = "";
    let focus = "";
    let reps = "";
    let notes = "";
    let youtubeUrl = "";

    for (const line of lines) {
      const clean = line.replace(/^[-*•]\s*/, "");

      if (!title) {
        const explicitTitle = clean.match(/^(?:ejercicio|exercise)\s*:\s*(.+)$/i);
        const numberedTitle = clean.match(/^\d+[.)-]?\s+(.+)$/);
        if (explicitTitle) {
          title = explicitTitle[1].trim();
          continue;
        }
        if (numberedTitle) {
          title = numberedTitle[1].trim();
          continue;
        }
      }

      const focusMatch = clean.match(/^(?:foco|focus|objetivo|zona)\s*:\s*(.+)$/i);
      if (focusMatch) {
        focus = focusMatch[1].trim();
        continue;
      }

      const repsMatch = clean.match(/^(?:series|reps|repeticiones|dosis|volumen)\s*:\s*(.+)$/i);
      if (repsMatch) {
        reps = repsMatch[1].trim();
        continue;
      }

      const notesMatch = clean.match(/^(?:notas|notes|detalle|indicaciones)\s*:\s*(.+)$/i);
      if (notesMatch) {
        notes = notesMatch[1].trim();
        continue;
      }

      const youtubeMatch = clean.match(/^(?:youtube|video|enlace|link)\s*:\s*(.+)$/i);
      if (youtubeMatch) {
        youtubeUrl = youtubeMatch[1].trim();
      }
    }

    if (!title && lines.length >= 4) {
      title = lines[0].replace(/^[-*•]\s*/, "").replace(/^\d+[.)-]?\s+/, "").trim();
    }

    if (title) exercises.push({ title, focus, reps, notes, youtubeUrl });
  }

  return exercises.filter((exercise) => exercise.title);
}

// ── Draggable position hook ─────────────────────────────────────────────────

function useDraggable(initialPos: { x: number; y: number }) {
  const [pos, setPos] = useState(initialPos);
  const dragging = useRef(false);
  const offset = useRef({ x: 0, y: 0 });

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    dragging.current = true;
    offset.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, [pos]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging.current) return;
    const newX = Math.max(0, Math.min(window.innerWidth - 56, e.clientX - offset.current.x));
    const newY = Math.max(0, Math.min(window.innerHeight - 56, e.clientY - offset.current.y));
    setPos({ x: newX, y: newY });
  }, []);

  const onPointerUp = useCallback(() => {
    dragging.current = false;
  }, []);

  return { pos, onPointerDown, onPointerMove, onPointerUp, wasDragging: dragging };
}

// ── Markdown-light renderer ─────────────────────────────────────────────────

function renderMarkdown(text: string) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Headers
    if (line.startsWith("### ")) {
      elements.push(
        <h4 key={i} className="font-semibold text-sm mt-2 mb-1">
          {line.slice(4)}
        </h4>
      );
      continue;
    }
    if (line.startsWith("## ")) {
      elements.push(
        <h3 key={i} className="font-semibold text-sm mt-3 mb-1">
          {line.slice(3)}
        </h3>
      );
      continue;
    }

    // Bold
    line = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    // Inline code
    line = line.replace(/`(.+?)`/g, '<code class="bg-muted px-1 rounded text-xs">$1</code>');

    // List items
    if (line.startsWith("- ") || line.startsWith("• ")) {
      elements.push(
        <li
          key={i}
          className="ml-4 text-sm list-disc"
          dangerouslySetInnerHTML={{ __html: line.slice(2) }}
        />
      );
      continue;
    }

    // Numbered list
    const numMatch = line.match(/^(\d+)\.\s(.+)/);
    if (numMatch) {
      elements.push(
        <li
          key={i}
          className="ml-4 text-sm list-decimal"
          dangerouslySetInnerHTML={{ __html: numMatch[2] }}
        />
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      elements.push(<div key={i} className="h-1" />);
      continue;
    }

    // Normal paragraph
    elements.push(
      <p
        key={i}
        className="text-sm"
        dangerouslySetInnerHTML={{ __html: line }}
      />
    );
  }
  return elements;
}

// ── Download button ─────────────────────────────────────────────────────────

function ReportDownloadButton({
  reportId,
  filename,
}: {
  reportId: number;
  filename: string;
}) {
  const [loading, setLoading] = useState(false);

  const handleDownload = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`/api/v1/ai-chat/reports/${reportId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Error");
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleDownload}
      disabled={loading}
      className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
    >
      {loading ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <FileDown className="h-3 w-3" />
      )}
      {loading ? "Descargando…" : `Descargar PDF`}
    </button>
  );
}

// ── Message bubble ──────────────────────────────────────────────────────────

function MessageBubble({ msg, onImportStrength }: { msg: ChatMessage; onImportStrength?: (content: string) => void }) {
  const isUser = msg.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"} mb-3`}>
      <div
        className={`max-w-[85%] rounded-xl px-3 py-2 ${
          isUser
            ? "bg-primary text-primary-foreground rounded-br-sm"
            : "bg-muted rounded-bl-sm"
        }`}
      >
        {isUser ? (
          <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
        ) : (
          <div className="space-y-0.5">{renderMarkdown(msg.content)}</div>
        )}
        {msg.report_id && msg.report_filename && (
          <ReportDownloadButton
            reportId={msg.report_id}
            filename={msg.report_filename}
          />
        )}
        {msg.action_result?.status === "success" && (
          <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <p className="font-medium">Entrenamiento creado en Garmin</p>
            {msg.action_result.workout_name && <p>{msg.action_result.workout_name}</p>}
            {msg.action_result.summary && <p className="mt-0.5 opacity-90">{msg.action_result.summary}</p>}
            {msg.action_result.scheduled_date && <p className="mt-0.5">Programado para {msg.action_result.scheduled_date}</p>}
          </div>
        )}
        {!isUser && onImportStrength && (
          <button
            onClick={() => onImportStrength(msg.content)}
            className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Plus className="h-3 w-3" />
            Anadir a Fuerza
          </button>
        )}
      </div>
    </div>
  );
}

// ── Session list ────────────────────────────────────────────────────────────

function SessionList({
  onSelect,
  onNew,
  onClose,
}: {
  onSelect: (id: number) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const { data: sessions, isLoading } = useChatSessions();
  const closeSession = useCloseSession();

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <h3 className="text-sm font-semibold">Conversaciones</h3>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-accent"
          aria-label="Cerrar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <button
        onClick={onNew}
        className="mx-3 mt-2 flex items-center gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground hover:bg-accent transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
        Nueva conversación
      </button>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </div>
        ) : !sessions?.length ? (
          <p className="text-center text-xs text-muted-foreground py-8">
            Sin conversaciones
          </p>
        ) : (
          sessions.map((s) => (
            <div
              key={s.id}
              className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent cursor-pointer"
            >
              <button
                onClick={() => onSelect(s.id)}
                className="flex-1 text-left min-w-0"
              >
                <p className="text-xs font-medium truncate">
                  {s.last_message || `Sesión #${s.id}`}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {new Date(s.updated_at).toLocaleString("es-ES", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  closeSession.mutate(s.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-all"
                aria-label="Eliminar"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ── Main ChatBot component ──────────────────────────────────────────────────

export default function AiChatBot() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === "admin";

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"chat" | "sessions">("chat");
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [pendingMessages, setPendingMessages] = useState<ChatMessage[]>([]);
  const [strengthNotice, setStrengthNotice] = useState("");
  const [sendError, setSendError] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const clickStart = useRef<{ x: number; y: number } | null>(null);

  const { data: messages } = useChatMessages(sessionId);
  const { data: tokenUsage } = useTokenUsage();
  const sendMessage = useSendMessage();

  const allMessages = [
    ...(messages ?? []),
    ...pendingMessages,
  ];

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [allMessages.length]);

  // Focus input when chat opens
  useEffect(() => {
    if (open && view === "chat") {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, view]);

  // Draggable button
  const { pos, onPointerDown, onPointerMove, onPointerUp } = useDraggable({
    x: typeof window !== "undefined" ? window.innerWidth - 72 : 0,
    y: typeof window !== "undefined" ? window.innerHeight - 72 : 0,
  });

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sendMessage.isPending) return;

    const tempUserMsg: ChatMessage = {
      id: -Date.now(),
      role: "user",
      content: text,
      report_id: null,
      report_filename: null,
      created_at: new Date().toISOString(),
    };

    setPendingMessages((prev) => [...prev, tempUserMsg]);
    setInput("");
    setSendError("");

    try {
      const response = await sendMessage.mutateAsync({
        message: text,
        session_id: sessionId,
      });
      setSessionId(response.session_id);
      setPendingMessages([]);
    } catch (err: unknown) {
      // No tragamos el error en silencio: se lo mostramos al usuario.
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      const msg =
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
          ? detail.map((d: { msg?: string }) => d?.msg).filter(Boolean).join(". ")
          : err instanceof Error
          ? err.message
          : "Error desconocido";
      setSendError(
        `No se pudo completar la consulta: ${msg}`.trim()
      );
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleNewChat = () => {
    setSessionId(null);
    setPendingMessages([]);
    setView("chat");
    setStrengthNotice("");
  };

  const handleSelectSession = (id: number) => {
    setSessionId(id);
    setPendingMessages([]);
    setView("chat");
    setStrengthNotice("");
  };

  const handleImportStrength = (content: string) => {
    const exercises = parseStrengthExercisesFromText(content);
    if (!exercises.length) {
      setStrengthNotice("No se detectaron ejercicios importables. Pide al coach que use el formato: Ejercicio, Foco, Series, Notas y YouTube.");
      return;
    }

    window.dispatchEvent(new CustomEvent(STRENGTH_IMPORT_EVENT, { detail: { exercises } }));
    setStrengthNotice(`Se anadieron ${exercises.length} ejercicio(s) al bloque sugerido por IA en Fuerza.`);
  };

  // Distinguish drag from click
  const handleFabPointerDown = (e: React.PointerEvent) => {
    clickStart.current = { x: e.clientX, y: e.clientY };
    onPointerDown(e);
  };

  const handleFabPointerUp = (e: React.PointerEvent) => {
    onPointerUp();
    if (clickStart.current) {
      const dx = Math.abs(e.clientX - clickStart.current.x);
      const dy = Math.abs(e.clientY - clickStart.current.y);
      if (dx < 5 && dy < 5) {
        setOpen((v) => !v);
      }
    }
    clickStart.current = null;
  };

  if (!user) return null;

  const usagePct = tokenUsage
    ? tokenUsage.is_admin
      ? 0
      : Math.min(100, Math.round((tokenUsage.used_today / tokenUsage.daily_limit) * 100))
    : 0;

  return (
    <>
      {/* Floating Action Button */}
      {!open && (
        <button
          onPointerDown={handleFabPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={handleFabPointerUp}
          style={{
            position: "fixed",
            left: pos.x,
            top: pos.y,
            zIndex: 50,
            touchAction: "none",
          }}
          className="h-12 w-12 rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl hover:scale-105 transition-all flex items-center justify-center"
          aria-label="Abrir Coach IA"
        >
          <Bot className="h-5 w-5" />
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div
          className="fixed bottom-4 right-4 z-50 flex flex-col bg-card border rounded-xl shadow-2xl overflow-hidden"
          style={{ width: 380, height: 560, maxHeight: "calc(100vh - 32px)" }}
        >
          {view === "sessions" ? (
            <SessionList
              onSelect={handleSelectSession}
              onNew={handleNewChat}
              onClose={() => setOpen(false)}
            />
          ) : (
            <>
              {/* Header */}
              <div className="flex items-center justify-between px-3 py-2 border-b bg-primary/5 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setView("sessions")}
                    className="p-1 rounded hover:bg-accent"
                    aria-label="Conversaciones"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <Bot className="h-4 w-4 text-primary" />
                  <div>
                    <h3 className="text-xs font-semibold leading-tight">
                      Coach IA
                    </h3>
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      Tu entrenador personal
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={handleNewChat}
                    className="p-1 rounded hover:bg-accent"
                    aria-label="Nueva conversación"
                    title="Nueva conversación"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setOpen(false)}
                    className="p-1 rounded hover:bg-accent"
                    aria-label="Cerrar"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Token usage bar (non-admin only) */}
              {tokenUsage && !tokenUsage.is_admin && (
                <div className="px-3 py-1 border-b bg-muted/30 shrink-0">
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>Uso diario</span>
                    <span>{usagePct}%</span>
                  </div>
                  <div className="h-1 bg-muted rounded-full mt-0.5">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usagePct > 80
                          ? "bg-destructive"
                          : usagePct > 50
                            ? "bg-amber-500"
                            : "bg-primary"
                      }`}
                      style={{ width: `${usagePct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-3 py-3">
                {allMessages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <MessageCircle className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">
                        ¡Hola! Soy tu Coach IA
                      </p>
                       <p className="text-xs text-muted-foreground mt-1 max-w-[250px]">
                         Pregúntame sobre tu rendimiento, pídeme un informe o
                         solicita un plan de entrenamiento.
                       </p>
                       <p className="text-[11px] text-muted-foreground mt-2 max-w-[260px]">
                         Tambien puedes pedirme ejercicios de fuerza y enviarlos al apartado de Fuerza.
                       </p>
                     </div>
                     <div className="space-y-1 w-full">
                        {[
                          "¿Cuáles son mis debilidades?",
                          "Analiza mis últimas actividades",
                          "Dame un plan de entrenamiento semanal",
                          "Crea un entrenamiento Garmin: 4x3 min a 200W con 4 min de recuperación y 10 min de calentamiento a 90W",
                          "Dame 3 ejercicios de fuerza para ciclista en formato: Ejercicio:, Foco:, Series:, Notas:, YouTube:",
                        ].map((suggestion) => (
                        <button
                          key={suggestion}
                          onClick={() => {
                            setInput(suggestion);
                            inputRef.current?.focus();
                          }}
                          className="w-full text-left px-3 py-1.5 rounded-md text-xs border hover:bg-accent transition-colors"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {allMessages.map((msg) => (
                  <MessageBubble key={msg.id} msg={msg} onImportStrength={handleImportStrength} />
                ))}
                {sendMessage.isPending && (
                  <div className="flex justify-start mb-3">
                    <div className="bg-muted rounded-xl rounded-bl-sm px-3 py-2">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Analizando…
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div className="border-t px-3 py-2 bg-card shrink-0">
                {strengthNotice && <p className="text-xs text-muted-foreground mb-1">{strengthNotice}</p>}
                {sendError && (
                  <p className="text-xs text-destructive mb-1" role="alert">
                    {sendError}
                  </p>
                )}
                {sendMessage.isError && (
                  <p className="text-xs text-destructive mb-1">
                    Error al enviar. Inténtalo de nuevo.
                  </p>
                )}
                <div className="flex items-end gap-2">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Escribe tu pregunta…"
                    rows={1}
                    className="flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring max-h-24 min-h-[36px]"
                    style={{
                      height: "auto",
                      overflowY: input.split("\n").length > 3 ? "auto" : "hidden",
                    }}
                    onInput={(e) => {
                      const t = e.currentTarget;
                      t.style.height = "auto";
                      t.style.height = Math.min(t.scrollHeight, 96) + "px";
                    }}
                  />
                  <button
                    onClick={handleSend}
                    disabled={!input.trim() || sendMessage.isPending}
                    className="shrink-0 h-9 w-9 rounded-md bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    aria-label="Enviar"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
