import React from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { LogoIdeally } from '../Cotizaciones/LogoIdeally';
import { CambiarPasswordForm } from './CambiarPasswordForm';
import { supabase } from '../../utils/supabase/client';

/**
 * Pantalla que no se puede saltar: la persona entró con una contraseña temporal y debe poner la suya.
 */
export const PrimerIngresoPassword: React.FC<{
  email?: string;
  onGuardado: () => void | Promise<void>;
}> = ({ email, onGuardado }) => {
  return (
    <main className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-3">
          <LogoIdeally size={36} className="text-foreground" />
          <h1 className="font-bold text-xl text-foreground">Cotizador</h1>
        </div>

        <div className="bg-card/50 border border-border/50 rounded-2xl p-8 space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <KeyRound className="h-6 w-6 text-accent-blue" />
              Pon tu contraseña
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Entraste con una contraseña temporal. Escribe esa contraseña como actual y elige la tuya para continuar.
            </p>
            {email && <p className="mt-1 text-xs font-mono text-muted-foreground break-all">{email}</p>}
          </div>

          <CambiarPasswordForm
            idPrefijo="primer-ingreso"
            etiquetaActual="Contraseña temporal (actual)"
            onGuardado={onGuardado}
          />
        </div>

        <button
          type="button"
          onClick={() => supabase.auth.signOut()}
          className="mx-auto flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>
      </div>
    </main>
  );
};
