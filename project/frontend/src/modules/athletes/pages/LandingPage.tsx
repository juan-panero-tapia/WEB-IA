import { Link, Navigate } from "react-router-dom";
import { useAuthStore } from "@/shared/auth.store";

export default function LandingPage() {
  const user = useAuthStore((s) => s.user);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-[linear-gradient(135deg,_#050d1a_0%,_#0a1628_40%,_#0d1f35_70%,_#080e1c_100%)] text-slate-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md space-y-8">

        {/* Title */}
        <div className="space-y-3">
          <h1 className="text-3xl font-bold text-white">Acceso a la plataforma</h1>
          <p className="text-lg text-slate-300 leading-relaxed">
            Entrena con mas contexto, menos intuicion.
          </p>
          <p className="text-sm text-slate-400 leading-relaxed">
            Accede al panel para revisar rendimiento, lanzar informes, ajustar la planificacion y enviar entrenos a Garmin Connect.
          </p>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <Link
            to="/login"
            className="flex-1 text-center rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:from-cyan-300 hover:to-blue-400 transition"
          >
            Iniciar sesion
          </Link>
          <Link
            to="/register"
            className="flex-1 text-center rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10 transition"
          >
            Crear cuenta
          </Link>
        </div>

        {/* Includes */}
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Incluye</p>
          <ul className="space-y-2 text-sm text-slate-300">
            {[
              "Metricas de entrenamiento y recuperacion.",
              "Informes e interpretacion asistida por IA.",
              "Planificacion de series y exportacion a Garmin.",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
