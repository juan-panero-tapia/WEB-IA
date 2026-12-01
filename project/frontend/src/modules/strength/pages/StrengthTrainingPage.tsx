import { FormEvent, useEffect, useMemo, useState } from "react";
import { GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { useAuthStore } from "@/shared/auth.store";

type Exercise = {
  id: string;
  title: string;
  focus: string;
  reps: string;
  notes: string;
  youtubeUrl: string;
};

type Block = {
  id: string;
  title: string;
  description: string;
  exercises: Exercise[];
};

type ExerciseInput = Omit<Exercise, "id">;

const IMPORT_EVENT = "strength:add-exercises";
const AI_BLOCK_ID = "ai-imports";

function storageKey(userId: number) {
  return `strength-training-blocks-${userId}`;
}

const emptyForm: ExerciseInput = {
  title: "",
  focus: "",
  reps: "",
  notes: "",
  youtubeUrl: "",
};

const weeklyGuidelines = [
  "2 sesiones por semana en periodos de carga normal.",
  "Reduce volumen si hay fatiga alta o bloque intenso de bici.",
  "Prioriza tecnica, rango limpio y progresion gradual de carga.",
];

const defaultBlocks: Block[] = [
  {
    id: "lower-body",
    title: "Pierna y cadena posterior",
    description: "Base de fuerza para ciclistas centrada en estabilidad, produccion de fuerza y control postural.",
    exercises: [
      {
        id: "goblet-squat",
        title: "Sentadilla goblet",
        focus: "Cuadriceps y core",
        reps: "3 x 10-12",
        notes: "Carga controlada y bajada estable, priorizando rango limpio.",
        youtubeUrl: "https://www.youtube.com/watch?v=MeIiIdhvXT4",
      },
      {
        id: "romanian-deadlift",
        title: "Peso muerto rumano",
        focus: "Gluteo e isquios",
        reps: "3 x 8-10",
        notes: "Mantener espalda neutra y tension continua en toda la fase excéntrica.",
        youtubeUrl: "https://www.youtube.com/watch?v=2SHsk9AzdjA",
      },
      {
        id: "reverse-lunge",
        title: "Zancada atras",
        focus: "Estabilidad unilateral",
        reps: "3 x 8 por lado",
        notes: "Ideal para corregir asimetrias y reforzar control de rodilla.",
        youtubeUrl: "https://www.youtube.com/watch?v=wrwwXE_x-pQ",
      },
    ],
  },
  {
    id: "core-control",
    title: "Core y control lumbo-pelvico",
    description: "Trabajo complementario para estabilizar la posicion sobre la bici y mejorar transferencia de fuerza.",
    exercises: [
      {
        id: "dead-bug",
        title: "Dead bug",
        focus: "Core profundo",
        reps: "3 x 10 por lado",
        notes: "Respira durante el movimiento y evita arquear la zona lumbar.",
        youtubeUrl: "https://www.youtube.com/watch?v=g_BYB0R-4Ws",
      },
      {
        id: "side-plank",
        title: "Plancha lateral",
        focus: "Oblicuos y cadera",
        reps: "3 x 30-40 s",
        notes: "Mantener alineacion hombro-cadera-tobillo.",
        youtubeUrl: "https://www.youtube.com/watch?v=K2VljzCC16g",
      },
      {
        id: "glute-bridge",
        title: "Puente de gluteo",
        focus: "Gluteo y estabilidad",
        reps: "3 x 12-15",
        notes: "Pausa arriba 1-2 segundos antes de bajar.",
        youtubeUrl: "https://www.youtube.com/watch?v=wPM8icPu6H8",
      },
    ],
  },
  {
    id: AI_BLOCK_ID,
    title: "Ejercicios sugeridos por IA",
    description: "Rutinas o ejercicios importados desde el chat de IA para revisarlos y adaptarlos.",
    exercises: [],
  },
];

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function ensureAiBlock(blocks: Block[]) {
  return blocks.some((block) => block.id === AI_BLOCK_ID) ? blocks : [...blocks, defaultBlocks[2]];
}

function loadBlocks(userId: number): Block[] {
  if (typeof window === "undefined" || !userId) return defaultBlocks;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    return raw ? ensureAiBlock(JSON.parse(raw) as Block[]) : defaultBlocks;
  } catch {
    return defaultBlocks;
  }
}

function embedUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes("youtu.be")) return `https://www.youtube.com/embed/${url.pathname.slice(1)}`;
    const id = url.searchParams.get("v");
    return id ? `https://www.youtube.com/embed/${id}` : "";
  } catch {
    return `https://www.youtube.com/embed/${trimmed}`;
  }
}

export default function StrengthTrainingPage() {
  const userId = useAuthStore((s) => s.user?.id ?? 0);
  const [blocks, setBlocks] = useState<Block[]>(defaultBlocks);
  const [selectedBlockId, setSelectedBlockId] = useState(defaultBlocks[0].id);
  const [editing, setEditing] = useState<{ blockId: string; exerciseId: string } | null>(null);
  const [form, setForm] = useState<ExerciseInput>(emptyForm);
  const [dragging, setDragging] = useState<{ blockId: string; exerciseId: string } | null>(null);
  const options = useMemo(() => blocks.map((block) => ({ id: block.id, title: block.title })), [blocks]);

  useEffect(() => {
    setBlocks(loadBlocks(userId));
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    window.localStorage.setItem(storageKey(userId), JSON.stringify(blocks));
  }, [blocks, userId]);

  useEffect(() => {
    if (!blocks.some((block) => block.id === selectedBlockId)) {
      setSelectedBlockId(blocks[0]?.id ?? defaultBlocks[0].id);
    }
  }, [blocks, selectedBlockId]);

  useEffect(() => {
    const onImport = (event: Event) => {
      const detail = (event as CustomEvent<{ exercises?: ExerciseInput[] }>).detail;
      const exercises = detail?.exercises ?? [];
      if (!exercises.length) return;
      setBlocks((prev) =>
        ensureAiBlock(prev).map((block) =>
          block.id !== AI_BLOCK_ID
            ? block
            : {
                ...block,
                exercises: [...block.exercises, ...exercises.map((exercise) => ({ id: createId("ai"), ...exercise }))],
              }
        )
      );
      setSelectedBlockId(AI_BLOCK_ID);
    };

    window.addEventListener(IMPORT_EVENT, onImport as EventListener);
    return () => window.removeEventListener(IMPORT_EVENT, onImport as EventListener);
  }, []);

  function resetForm(blockId?: string) {
    setEditing(null);
    setForm(emptyForm);
    if (blockId) setSelectedBlockId(blockId);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBlocks((prev) =>
      prev.map((block) => {
        if (editing && block.id === editing.blockId) {
          return {
            ...block,
            exercises: block.exercises.map((exercise) =>
              exercise.id !== editing.exerciseId ? exercise : { ...exercise, ...form }
            ),
          };
        }
        if (!editing && block.id === selectedBlockId) {
          return {
            ...block,
            exercises: [...block.exercises, { id: createId("manual"), ...form }],
          };
        }
        return block;
      })
    );
    resetForm(selectedBlockId);
  }

  function startEdit(blockId: string, exercise: Exercise) {
    setSelectedBlockId(blockId);
    setEditing({ blockId, exerciseId: exercise.id });
    setForm({
      title: exercise.title,
      focus: exercise.focus,
      reps: exercise.reps,
      notes: exercise.notes,
      youtubeUrl: exercise.youtubeUrl,
    });
  }

  function removeExercise(blockId: string, exerciseId: string) {
    setBlocks((prev) =>
      prev.map((block) =>
        block.id !== blockId
          ? block
          : { ...block, exercises: block.exercises.filter((exercise) => exercise.id !== exerciseId) }
      )
    );
    if (editing?.exerciseId === exerciseId) resetForm(blockId);
  }

  function moveExerciseToIndex(blockId: string, exerciseId: string, targetIndex: number) {
    setBlocks((prev) =>
      prev.map((block) => {
        if (block.id !== blockId) return block;

        const index = block.exercises.findIndex((exercise) => exercise.id === exerciseId);
        if (index < 0) return block;
        if (targetIndex < 0 || targetIndex >= block.exercises.length) return block;
        if (targetIndex === index) return block;

        const nextExercises = [...block.exercises];
        const [current] = nextExercises.splice(index, 1);
        nextExercises.splice(targetIndex, 0, current);

        return { ...block, exercises: nextExercises };
      })
    );
  }

  function handleDragStart(blockId: string, exerciseId: string) {
    setDragging({ blockId, exerciseId });
  }

  function handleDrop(blockId: string, targetIndex: number) {
    if (!dragging || dragging.blockId !== blockId) return;
    moveExerciseToIndex(blockId, dragging.exerciseId, targetIndex);
    setDragging(null);
  }

  function handleDragEnd() {
    setDragging(null);
  }

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-[1.75rem] border border-border bg-[radial-gradient(circle_at_top_left,_rgba(245,158,11,0.12),_transparent_28%),radial-gradient(circle_at_85%_16%,_rgba(34,211,238,0.12),_transparent_22%)] p-5 md:p-6">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
        <div className="relative space-y-4">
          <span className="inline-flex items-center rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">Strength Lab</span>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Gestion de entrenamiento de fuerza</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Consulta ejercicios prefijados, revisa la tecnica con video, edita rutinas y anade sugerencias directamente desde el chat de IA.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-border bg-background/70 px-3 py-1.5 font-medium">Pierna</span>
            <span className="rounded-full border border-border bg-background/70 px-3 py-1.5 font-medium">Core</span>
            <span className="rounded-full border border-border bg-background/70 px-3 py-1.5 font-medium">Tecnica en video</span>
            <span className="rounded-full border border-border bg-background/70 px-3 py-1.5 font-medium">Editor manual</span>
            <span className="rounded-full border border-border bg-background/70 px-3 py-1.5 font-medium">Importacion desde IA</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          {blocks.map((block) => (
            <Card key={block.id} className="border-border/70 bg-background/80 shadow-none">
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">{block.title}</h2>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{block.description}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => resetForm(block.id)}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Anadir ejercicio
                  </Button>
                </div>

                <div className="mt-5 grid gap-4 lg:grid-cols-2">
                  {block.exercises.map((exercise, index) => (
                    <div
                      key={exercise.id}
                      draggable
                      onDragStart={() => handleDragStart(block.id, exercise.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDrop(block.id, index)}
                      onDragEnd={handleDragEnd}
                      className={`rounded-2xl border border-border bg-card/80 p-4 ${dragging?.exerciseId === exercise.id ? "opacity-60" : "opacity-100"}`}
                    >
                      {embedUrl(exercise.youtubeUrl) ? (
                        <div className="aspect-video overflow-hidden rounded-xl border border-border bg-black">
                          <iframe className="h-full w-full" src={embedUrl(exercise.youtubeUrl)} title={exercise.title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
                        </div>
                      ) : (
                        <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 text-sm text-muted-foreground">Sin video enlazado</div>
                      )}

                      <div className="mt-4 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-base font-semibold text-foreground">{exercise.title}</h3>
                          <div className="flex gap-2">
                            <div className="rounded-md border border-border p-2 text-muted-foreground" title="Arrastrar para reordenar">
                              <GripVertical className="h-4 w-4" />
                            </div>
                            <button className="rounded-md border border-border p-2 text-muted-foreground transition hover:text-foreground" onClick={() => startEdit(block.id, exercise)}>
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button className="rounded-md border border-red-200 p-2 text-red-500 transition hover:border-red-300 hover:text-red-600" onClick={() => removeExercise(block.id, exercise.id)}>
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs">
                          <span className="rounded-full border border-border bg-muted/40 px-2.5 py-1 font-medium">{exercise.focus}</span>
                          <span className="rounded-full border border-border bg-muted/40 px-2.5 py-1 font-medium">{exercise.reps}</span>
                        </div>
                        <p className="text-sm leading-6 text-muted-foreground">{exercise.notes}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Card className="border-border/70 bg-background/80 shadow-none">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Editor de ejercicios</p>
                  <h2 className="mt-2 text-lg font-semibold text-foreground">{editing ? "Editar ejercicio" : "Anadir ejercicio manual"}</h2>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">Tambien puedes importarlos desde el chat de IA usando el boton de anadir en las respuestas del coach.</p>
                </div>
                {editing && <Button variant="outline" size="sm" onClick={() => resetForm(selectedBlockId)}>Cancelar</Button>}
              </div>

              <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
                <div className="space-y-2">
                  <Label htmlFor="strength-block">Bloque</Label>
                  <select id="strength-block" value={selectedBlockId} onChange={(e) => setSelectedBlockId(e.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                    {options.map((block) => <option key={block.id} value={block.id}>{block.title}</option>)}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="strength-title">Ejercicio</Label>
                  <Input id="strength-title" value={form.title} onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))} required />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="strength-focus">Foco</Label>
                    <Input id="strength-focus" value={form.focus} onChange={(e) => setForm((prev) => ({ ...prev, focus: e.target.value }))} placeholder="Gluteo, core, estabilidad..." />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="strength-reps">Series / repeticiones</Label>
                    <Input id="strength-reps" value={form.reps} onChange={(e) => setForm((prev) => ({ ...prev, reps: e.target.value }))} placeholder="3 x 10" />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="strength-video">URL o ID de YouTube</Label>
                  <Input id="strength-video" value={form.youtubeUrl} onChange={(e) => setForm((prev) => ({ ...prev, youtubeUrl: e.target.value }))} placeholder="https://www.youtube.com/watch?v=..." />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="strength-notes">Notas</Label>
                  <textarea id="strength-notes" value={form.notes} onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} rows={4} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Indicaciones tecnicas, progresion, observaciones..." />
                </div>

                <Button type="submit" className="w-full">{editing ? "Guardar cambios" : "Guardar ejercicio"}</Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-border/70 bg-background/80 shadow-none">
            <CardContent className="p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Guia semanal</p>
              <div className="mt-4 space-y-3">
                {weeklyGuidelines.map((item, index) => (
                  <div key={item} className="flex gap-3 rounded-2xl border border-border bg-card/70 p-4">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-xs font-semibold text-slate-950">0{index + 1}</div>
                    <p className="text-sm leading-6 text-muted-foreground">{item}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
