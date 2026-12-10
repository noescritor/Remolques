import React, { useState } from 'react';
import { KeyRound, AlertCircle } from 'lucide-react';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Button } from '../ui/button';
import { cuentasApi } from '../../utils/cuentasApi';

export const PASSWORD_MIN_LARGO = 8;

/** Validación local (el servidor vuelve a validar). Devuelve el mensaje de error o null. */
export function validarCambioPassword(actual: string, nueva: string, confirmar: string): string | null {
  if (!actual) return 'Escribe tu contraseña actual.';
  if (nueva.length < PASSWORD_MIN_LARGO) return `La contraseña nueva debe tener al menos ${PASSWORD_MIN_LARGO} caracteres.`;
  if (nueva === actual) return 'La contraseña nueva debe ser distinta de la actual.';
  if (nueva !== confirmar) return 'La confirmación no coincide con la contraseña nueva.';
  return null;
}

export const CambiarPasswordForm: React.FC<{
  onGuardado: () => void | Promise<void>;
  etiquetaActual?: string;
  idPrefijo?: string;
}> = ({ onGuardado, etiquetaActual = 'Contraseña actual', idPrefijo = 'cambiar-password' }) => {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const problema = validarCambioPassword(actual, nueva, confirmar);
    if (problema) {
      setError(problema);
      return;
    }
    setGuardando(true);
    setError('');
    try {
      await cuentasApi.cambiarPassword(actual, nueva);
      setActual('');
      setNueva('');
      setConfirmar('');
      await onGuardado();
    } catch (err: any) {
      setError(
        err?.codigo === 'password_actual_incorrecta'
          ? 'La contraseña actual es incorrecta.'
          : err?.message || 'No se pudo cambiar la contraseña.',
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefijo}-actual`}>{etiquetaActual}</Label>
        <Input
          id={`${idPrefijo}-actual`}
          type="password"
          autoComplete="current-password"
          value={actual}
          onChange={(e) => setActual(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefijo}-nueva`}>Contraseña nueva</Label>
        <Input
          id={`${idPrefijo}-nueva`}
          type="password"
          autoComplete="new-password"
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          aria-describedby={`${idPrefijo}-ayuda`}
        />
        <p id={`${idPrefijo}-ayuda`} className="text-xs text-muted-foreground">
          Mínimo {PASSWORD_MIN_LARGO} caracteres y distinta de la actual.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefijo}-confirmar`}>Confirmar contraseña nueva</Label>
        <Input
          id={`${idPrefijo}-confirmar`}
          type="password"
          autoComplete="new-password"
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 bg-accent-pink/10 text-accent-pink p-3 rounded-md text-sm border border-accent-pink/20"
        >
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Button type="submit" disabled={guardando} className="w-full">
        <KeyRound className="h-4 w-4" />
        {guardando ? 'Guardando...' : 'Guardar contraseña'}
      </Button>
    </form>
  );
};
