import React, { useEffect, useState } from 'react';
import { Mail, UserPlus, Trash2, Shield, User, Building, PlusCircle, KeyRound, Shuffle, Ban, RotateCcw, UserCheck } from 'lucide-react';
import { useSupabaseData } from '../../hooks/useSupabaseData';
import { AREAS_OPERATIVAS, AreaOperativa, avisosApi } from '../Avisos/avisosApi';
import { toast } from 'sonner';
import { supabase } from '../../utils/supabase/client';
import { cuentasApi } from '../../utils/cuentasApi';
import { generarPasswordTemporal } from '../../utils/passwordTemporal';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}> = ({ checked, onChange, disabled }) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`
        relative inline-flex h-6.5 w-12 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent 
        transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-accent-blue focus:ring-offset-2
        ${checked ? 'bg-accent-blue' : 'bg-white/10'}
        ${disabled ? 'opacity-50 cursor-not-allowed' : ''}
        align-middle
      `}
    >
      <span
        aria-hidden="true"
        className={`
          pointer-events-none inline-block h-5.5 w-5.5 transform rounded-full bg-white shadow ring-0 
          transition duration-200 ease-in-out
          ${checked ? 'translate-x-5.5' : 'translate-x-0'}
        `}
      />
    </button>
  );
};

export const EquipoManager: React.FC<{
  token: string;
  rolActual?: string;
  errorRol?: string | null;
  onReintentarRol?: () => void;
}> = ({ token, rolActual = 'usuario', errorRol, onReintentarRol }) => {
  const { 
    equipo, 
    invitaciones, 
    crearInvitacion, 
    eliminarInvitacion,
    crearOrganizacionConInvitacion,
    isSuperAdmin,
    organizacionesList,
    actualizarModulosOrganizacion,
    loadData,
  } = useSupabaseData(token);

  const rolNorm = String(rolActual || 'usuario').trim().toLowerCase();
  const puedeAdministrar = rolNorm === 'admin' || rolNorm === 'propietario';
  const puedeSuperAdmin = Boolean(isSuperAdmin) && puedeAdministrar;

  // Estados para invitación a mi organización
  const [email, setEmail] = useState('');
  const [rol, setRol] = useState<'admin' | 'usuario'>('usuario');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Alta de cuenta con contraseña temporal (solo admin / propietario)
  const [altaNombre, setAltaNombre] = useState('');
  const [altaEmail, setAltaEmail] = useState('');
  const [altaRol, setAltaRol] = useState<'admin' | 'usuario'>('usuario');
  const [altaArea, setAltaArea] = useState('');
  const [altaPassword, setAltaPassword] = useState('');
  const [altaCargando, setAltaCargando] = useState(false);
  const [altaError, setAltaError] = useState('');
  const [altaExito, setAltaExito] = useState('');

  // Acciones sobre una cuenta: restablecer contraseña / desactivar / reactivar (con confirmación)
  const [accion, setAccion] = useState<{ tipo: 'restablecer' | 'desactivar' | 'reactivar'; miembro: any } | null>(null);
  const [accionPassword, setAccionPassword] = useState('');
  const [accionError, setAccionError] = useState('');
  const [accionCargando, setAccionCargando] = useState(false);
  const [miUsuarioId, setMiUsuarioId] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setMiUsuarioId(data.session?.user?.id || ''));
  }, [token]);

  const handleAltaCuenta = async (e: React.FormEvent) => {
    e.preventDefault();
    setAltaCargando(true);
    setAltaError('');
    setAltaExito('');
    try {
      await cuentasApi.altaCuenta({
        nombre: altaNombre.trim(),
        email: altaEmail.trim(),
        rol: altaRol,
        area_operativa: altaArea || null,
        password_temporal: altaPassword,
      });
      setAltaExito('Cuenta creada. Comparte la contraseña temporal; la persona la cambia al entrar.');
      setAltaNombre('');
      setAltaEmail('');
      setAltaRol('usuario');
      setAltaArea('');
      setAltaPassword('');
      await loadData();
    } catch (err: any) {
      setAltaError(
        err?.codigo === 'invitacion_duplicada'
          ? 'Ya hay una invitación pendiente para ese correo. Cancélala en "Invitaciones Pendientes" y vuelve a intentar.'
          : err?.message || 'No se pudo crear la cuenta.',
      );
    } finally {
      setAltaCargando(false);
    }
  };

  const abrirAccion = (tipo: 'restablecer' | 'desactivar' | 'reactivar', miembro: any) => {
    setAccion({ tipo, miembro });
    setAccionPassword(tipo === 'restablecer' ? generarPasswordTemporal() : '');
    setAccionError('');
  };

  const confirmarAccion = async () => {
    if (!accion) return;
    const uid = String(accion.miembro.usuario_id || '');
    setAccionCargando(true);
    setAccionError('');
    try {
      if (accion.tipo === 'restablecer') {
        await cuentasApi.restablecerPassword(uid, accionPassword);
        toast.success(`Contraseña temporal de ${accion.miembro.email} restablecida. Compártela con la persona.`);
      } else if (accion.tipo === 'desactivar') {
        await cuentasApi.desactivar(uid);
        toast.success(`Cuenta de ${accion.miembro.email} desactivada`);
      } else {
        await cuentasApi.reactivar(uid);
        toast.success(`Cuenta de ${accion.miembro.email} reactivada`);
      }
      setAccion(null);
      setAccionPassword('');
      await loadData();
    } catch (err: any) {
      setAccionError(err?.message || 'No se pudo completar la acción.');
    } finally {
      setAccionCargando(false);
    }
  };

  // Estados para crear nueva organización e invitar
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgEmail, setNewOrgEmail] = useState('');
  const [loadingOrg, setLoadingOrg] = useState(false);
  const [errorOrg, setErrorOrg] = useState('');
  const [successOrg, setSuccessOrg] = useState('');

  // Estados para cambio de área operativa por miembro (solo admin/propietario)
  const [areasLocales, setAreasLocales] = useState<Record<string, string>>({});
  const [guardandoAreaId, setGuardandoAreaId] = useState<string | null>(null);

  const handleCambiarArea = async (miembro: any, valor: string) => {
    const uid = String(miembro.usuario_id || '');
    if (!uid) return;
    const areaNueva = (valor.trim() || null) as AreaOperativa | null;
    const prevValor = areasLocales[uid] ?? (miembro.area_operativa || '');
    setAreasLocales((prev) => ({ ...prev, [uid]: valor }));
    setGuardandoAreaId(uid);
    try {
      await avisosApi.actualizarAreaMiembro(uid, areaNueva);
      toast.success(
        areaNueva
          ? `Área de ${miembro.email} actualizada a ${areaNueva}`
          : `Área de ${miembro.email} dejada sin asignar`,
      );
    } catch (err: any) {
      setAreasLocales((prev) => ({ ...prev, [uid]: prevValor }));
      toast.error(err?.message || 'No se pudo actualizar el área del miembro');
    } finally {
      setGuardandoAreaId(null);
    }
  };

  const handleInvitar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setError('');
    setSuccess('');
    
    try {
      await crearInvitacion(email, rol);
      setSuccess('Invitación registrada. No se envía correo: falta crear la cuenta.');
      setEmail('');
      setRol('usuario');
    } catch (err: any) {
      setError(err.message || 'Error al registrar invitación');
    } finally {
      setLoading(false);
    }
  };

  const handleCrearNuevaOrganizacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName || !newOrgEmail) return;
    setLoadingOrg(true);
    setErrorOrg('');
    setSuccessOrg('');

    try {
      await crearOrganizacionConInvitacion(newOrgName, newOrgEmail);
      setSuccessOrg(`Organización "${newOrgName}" creada con éxito e invitación registrada para ${newOrgEmail} como Propietario.`);
      setNewOrgName('');
      setNewOrgEmail('');
    } catch (err: any) {
      setErrorOrg(err.message || 'Error al crear la organización');
    } finally {
      setLoadingOrg(false);
    }
  };

  const handleEliminarInvitacion = async (id: string) => {
    if (!confirm('¿Estás seguro de eliminar esta invitación?')) return;
    try {
      await eliminarInvitacion(id);
    } catch (err: any) {
      setError(err.message || 'Error al eliminar invitación');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Equipo y Accesos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {puedeAdministrar
            ? 'Consulta los miembros de tu organización y registra invitaciones de acceso.'
            : 'Consulta los miembros activos de tu organización.'}
        </p>
      </div>

      {errorRol && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 p-3 rounded-lg text-sm flex items-center justify-between gap-3">
          <span>No se pudo verificar tu rol ({errorRol}). Se muestra en modo solo lectura.</span>
          {onReintentarRol && (
            <button
              type="button"
              onClick={onReintentarRol}
              className="px-3 py-1 rounded-md border border-border bg-card text-foreground hover:bg-muted text-xs font-medium shrink-0"
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {puedeAdministrar && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Formulario 1: Invitar a mi organización (Solo admin / propietario) */}
        <div className="bg-card shadow rounded-lg overflow-hidden border border-border/50 p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-lg leading-6 font-medium text-foreground flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-accent-blue" />
              Invitar Miembro a Mi Organización
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Registra una invitación para que el correo pueda darse de alta en tu organización. Compartirán cotizaciones, clientes e inventario.
            </p>

            {error && (
              <div className="mt-4 bg-accent-red/10 text-accent-red p-3 rounded-md text-sm border border-accent-red/20">
                {error}
              </div>
            )}

            {success && (
              <div className="mt-4 bg-accent-green/10 text-accent-green p-3 rounded-md text-sm border border-accent-green/20">
                {success}
              </div>
            )}

            <form onSubmit={handleInvitar} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Correo Electrónico
                </label>
                <div className="relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="block w-full pl-9 sm:text-sm rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground placeholder:text-muted-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Rol del Usuario
                </label>
                <select
                  value={rol}
                  onChange={(e) => setRol(e.target.value as 'admin' | 'usuario')}
                  className="block w-full pl-3 pr-10 py-2 text-base sm:text-sm rounded-md border border-border bg-white/[0.04] text-foreground focus:outline-none focus:ring-accent-blue focus:border-accent-blue"
                >
                  <option value="usuario">Usuario Regular</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center px-4 py-2 border border-transparent shadow-sm font-medium rounded-md text-foreground bg-accent-blue hover:bg-accent-blue/80 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-accent-blue text-sm disabled:opacity-50 transition-colors mt-2"
              >
                <UserPlus className="-ml-1 mr-2 h-4 w-4" />
                {loading ? 'Enviando...' : 'Invitar a mi Organización'}
              </button>
            </form>
          </div>
        </div>

        {/* Formulario: Dar de alta una cuenta con contraseña temporal (Solo admin / propietario) */}
        <section
          aria-labelledby="titulo-dar-de-alta"
          className="bg-card shadow rounded-lg overflow-hidden border border-border/50 p-5 flex flex-col justify-between"
        >
          <div>
            <h3 id="titulo-dar-de-alta" className="text-lg leading-6 font-medium text-foreground flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-accent-blue" />
              Dar de alta
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Crea la cuenta con una contraseña temporal. La persona entra y pone la suya.
            </p>

            {altaError && (
              <div role="alert" className="mt-4 bg-accent-pink/10 text-accent-pink p-3 rounded-md text-sm border border-accent-pink/20">
                {altaError}
              </div>
            )}
            {altaExito && (
              <div role="status" className="mt-4 bg-accent-green/10 text-accent-green p-3 rounded-md text-sm border border-accent-green/20">
                {altaExito}
              </div>
            )}

            <form onSubmit={handleAltaCuenta} className="mt-5 space-y-4">
              <div>
                <label htmlFor="alta-nombre" className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Nombre
                </label>
                <input
                  id="alta-nombre"
                  type="text"
                  required
                  autoComplete="off"
                  value={altaNombre}
                  onChange={(e) => setAltaNombre(e.target.value)}
                  className="block w-full sm:text-sm rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground placeholder:text-muted-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                  placeholder="Nombre de la persona"
                />
              </div>

              <div>
                <label htmlFor="alta-email" className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Correo
                </label>
                <div className="relative rounded-md shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <input
                    id="alta-email"
                    type="email"
                    required
                    autoComplete="off"
                    value={altaEmail}
                    onChange={(e) => setAltaEmail(e.target.value)}
                    className="block w-full pl-9 sm:text-sm rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground placeholder:text-muted-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                    placeholder="nombre@leolca.internal"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="alta-rol" className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                    Rol
                  </label>
                  <select
                    id="alta-rol"
                    value={altaRol}
                    onChange={(e) => setAltaRol(e.target.value as 'admin' | 'usuario')}
                    className="block w-full pl-3 pr-10 py-2 text-base sm:text-sm rounded-md border border-border bg-white/[0.04] text-foreground focus:outline-none focus:ring-accent-blue focus:border-accent-blue"
                  >
                    <option value="usuario">Usuario Regular</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="alta-area" className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                    Área
                  </label>
                  <select
                    id="alta-area"
                    value={altaArea}
                    onChange={(e) => setAltaArea(e.target.value)}
                    className="block w-full pl-3 pr-10 py-2 text-base sm:text-sm rounded-md border border-border bg-white/[0.04] text-foreground focus:outline-none focus:ring-accent-blue focus:border-accent-blue"
                  >
                    <option value="">Sin área</option>
                    {AREAS_OPERATIVAS.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="alta-password" className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                  Contraseña temporal
                </label>
                <div className="flex gap-2">
                  <input
                    id="alta-password"
                    type="text"
                    required
                    minLength={8}
                    autoComplete="off"
                    spellCheck={false}
                    value={altaPassword}
                    onChange={(e) => setAltaPassword(e.target.value)}
                    aria-describedby="alta-password-ayuda"
                    className="block w-full sm:text-sm font-mono rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground placeholder:text-muted-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                    placeholder="Mínimo 8 caracteres"
                  />
                  <Button type="button" variant="outline" onClick={() => setAltaPassword(generarPasswordTemporal())}>
                    <Shuffle className="h-4 w-4" />
                    Generar
                  </Button>
                </div>
                <p id="alta-password-ayuda" className="mt-1 text-xs text-muted-foreground">
                  Cópiala antes de crear la cuenta: no se vuelve a mostrar.
                </p>
              </div>

              <button
                type="submit"
                disabled={altaCargando}
                className="w-full inline-flex items-center justify-center px-4 py-2 border border-transparent shadow-sm font-medium rounded-md text-foreground bg-accent-blue hover:bg-accent-blue/80 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-accent-blue text-sm disabled:opacity-50 transition-colors mt-2"
              >
                <UserPlus className="-ml-1 mr-2 h-4 w-4" />
                {altaCargando ? 'Creando...' : 'Crear cuenta'}
              </button>
            </form>
          </div>
        </section>

        {/* Formulario 2: Crear nueva organización e invitar (Solo Super Admin) */}
        {puedeSuperAdmin && (
          <div className="bg-white/[0.03] shadow rounded-lg overflow-hidden border border-border/50 p-5 flex flex-col justify-between">
            <div>
              <h3 className="text-lg leading-6 font-medium text-foreground flex items-center gap-2">
                <Building className="h-5 w-5 text-accent-blue" />
                Crear Nueva Organización e Invitar
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Crea una nueva organización limpia e invita a un nuevo propietario. Iniciará desde cero con bases de datos vacías.
              </p>

              {errorOrg && (
                <div className="mt-4 bg-accent-red/10 text-accent-red p-3 rounded-md text-sm border border-accent-red/20">
                  {errorOrg}
                </div>
              )}

              {successOrg && (
                <div className="mt-4 bg-accent-green/10 text-accent-green p-3 rounded-md text-sm border border-accent-green/20">
                  {successOrg}
                </div>
              )}

              <form onSubmit={handleCrearNuevaOrganizacion} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                    Nombre de la Nueva Organización
                  </label>
                  <div className="relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Building className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <input
                      type="text"
                      required
                      value={newOrgName}
                      onChange={(e) => setNewOrgName(e.target.value)}
                      className="block w-full pl-9 sm:text-sm rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground placeholder:text-muted-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                      placeholder="Ej. Empresa Cliente S.A."
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">
                    Correo Electrónico del Nuevo Propietario
                  </label>
                  <div className="relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <input
                      type="email"
                      required
                      value={newOrgEmail}
                      onChange={(e) => setNewOrgEmail(e.target.value)}
                      className="block w-full pl-9 sm:text-sm rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground placeholder:text-muted-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                      placeholder="propietario@cliente.com"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loadingOrg}
                  className="w-full inline-flex items-center justify-center px-4 py-2 border border-transparent shadow-sm font-medium rounded-md text-foreground bg-accent-blue hover:bg-accent-blue/80 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-accent-blue text-sm disabled:opacity-50 transition-colors mt-2"
                >
                  <PlusCircle className="-ml-1 mr-2 h-4 w-4" />
                  {loadingOrg ? 'Creando...' : 'Crear Organización e Invitar'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Miembros Activos (de mi organización) */}
        <div className="bg-white/[0.03] shadow rounded-lg border border-border/50 overflow-hidden">
          <div className="px-4 py-5 border-b border-border/50 sm:px-6 flex justify-between items-center bg-card/50">
            <h3 className="text-lg leading-6 font-medium text-foreground">Miembros Activos (Mi Org)</h3>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-accent-green/20 text-accent-green">
              {equipo.length}
            </span>
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {equipo.length === 0 ? (
              <li className="p-4 text-sm text-muted-foreground text-center">No hay miembros registrados</li>
            ) : (
              equipo.map((miembro: any) => {
                const uid = String(miembro.usuario_id || miembro.id || '');
                const areaActual = areasLocales[uid] !== undefined ? areasLocales[uid] : (miembro.area_operativa || '');
                const desactivada = miembro.activo === false;
                const debeCambiar = miembro.debe_cambiar_password === true;
                const esYo = Boolean(miUsuarioId) && uid === miUsuarioId;
                const esPropietario = miembro.rol === 'propietario';
                const puedeTocar = puedeAdministrar && !esYo && !(esPropietario && rolNorm !== 'propietario');
                return (
                <li key={miembro.id} className={`p-4 hover:bg-muted/50 transition-colors ${desactivada ? 'opacity-60 grayscale' : ''}`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center min-w-0">
                      <div className="flex-shrink-0">
                        <div className="h-10 w-10 rounded-full bg-accent-blue/20 flex items-center justify-center text-accent-blue font-bold">
                          {miembro.email?.charAt(0).toUpperCase() || 'U'}
                        </div>
                      </div>
                      <div className="ml-4 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{miembro.email}</p>
                        <div className="flex items-center flex-wrap gap-2 mt-1">
                          <span className="inline-flex items-center">
                            {miembro.rol === 'propietario' || miembro.rol === 'admin' ? (
                              <Shield className="flex-shrink-0 mr-1.5 h-4 w-4 text-accent-blue" />
                            ) : (
                              <User className="flex-shrink-0 mr-1.5 h-4 w-4 text-muted-foreground" />
                            )}
                            <span className="text-xs text-muted-foreground capitalize">{miembro.rol}</span>
                          </span>
                          {!puedeAdministrar && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-muted text-foreground border border-border">
                              {areaActual || 'Sin área'}
                            </span>
                          )}
                          {desactivada && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono uppercase bg-white/10 text-muted-foreground border border-border">
                              Desactivada
                            </span>
                          )}
                          {debeCambiar && !desactivada && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono uppercase bg-accent-yellow/10 text-accent-yellow border border-accent-yellow/20">
                              Debe cambiar contraseña
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {puedeAdministrar && (
                      <div className="flex items-center gap-2 sm:shrink-0">
                        <label
                          htmlFor={`area-miembro-${uid}`}
                          className="text-xs text-muted-foreground whitespace-nowrap"
                        >
                          Área:
                        </label>
                        <select
                          id={`area-miembro-${uid}`}
                          aria-label={`Área operativa de ${miembro.email}`}
                          value={areaActual}
                          disabled={guardandoAreaId === uid}
                          onChange={(e) => handleCambiarArea(miembro, e.target.value)}
                          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
                        >
                          <option value="">Sin área</option>
                          {AREAS_OPERATIVAS.map((area) => (
                            <option key={area} value={area}>
                              {area}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {puedeTocar && (
                    <div className="mt-3 flex flex-wrap gap-2 sm:ml-14">
                      <Button type="button" variant="outline" size="sm" onClick={() => abrirAccion('restablecer', miembro)}>
                        <KeyRound className="h-3.5 w-3.5" />
                        Restablecer contraseña
                      </Button>
                      {desactivada ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => abrirAccion('reactivar', miembro)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reactivar
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-accent-pink border-accent-pink/30 hover:text-accent-pink"
                          onClick={() => abrirAccion('desactivar', miembro)}
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Desactivar
                        </Button>
                      )}
                    </div>
                  )}
                </li>
                );
              })
            )}
          </ul>
        </div>

        {/* Invitaciones Pendientes (de mi organización) */}
        <div className="bg-white/[0.03] shadow rounded-lg border border-border/50 overflow-hidden">
          <div className="px-4 py-5 border-b border-border/50 sm:px-6 flex justify-between items-center bg-card/50">
            <h3 className="text-lg leading-6 font-medium text-foreground">Invitaciones Pendientes (Mi Org)</h3>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-400/20 text-orange-400">
              {invitaciones.length}
            </span>
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {invitaciones.length === 0 ? (
              <li className="p-4 text-sm text-muted-foreground text-center">No hay invitaciones pendientes en esta organización</li>
            ) : (
              invitaciones.map((inv) => (
                <li key={inv.id} className="p-4 hover:bg-muted/50 transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-foreground">{inv.email}</p>
                      <p className="text-xs text-muted-foreground mt-1 capitalize flex items-center">
                        {inv.rol === 'admin' ? <Shield className="h-3 w-3 mr-1 text-accent-blue"/> : <User className="h-3 w-3 mr-1"/>}
                        {inv.rol}
                      </p>
                    </div>
                    {puedeAdministrar && (
                      <button
                        onClick={() => handleEliminarInvitacion(inv.id)}
                        className="text-accent-red hover:text-accent-red/80 p-2 rounded-full hover:bg-accent-red/10 transition-colors"
                        title="Cancelar invitación"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      {/* Confirmación de acciones sobre una cuenta */}
      <Dialog open={accion !== null} onOpenChange={(abierto) => { if (!abierto && !accionCargando) setAccion(null); }}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>
              {accion?.tipo === 'restablecer' && 'Restablecer contraseña'}
              {accion?.tipo === 'desactivar' && 'Desactivar cuenta'}
              {accion?.tipo === 'reactivar' && 'Reactivar cuenta'}
            </DialogTitle>
            <DialogDescription>
              {accion?.tipo === 'restablecer' &&
                `Escribe la contraseña temporal de ${accion?.miembro?.email}. La persona deberá cambiarla al entrar.`}
              {accion?.tipo === 'desactivar' &&
                `${accion?.miembro?.email} ya no podrá entrar al sistema. No se borra nada de lo que capturó y puedes reactivarla cuando quieras.`}
              {accion?.tipo === 'reactivar' && `${accion?.miembro?.email} podrá volver a entrar al sistema.`}
            </DialogDescription>
          </DialogHeader>

          {accion?.tipo === 'restablecer' && (
            <div className="space-y-2">
              <label htmlFor="restablecer-password" className="block text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Contraseña temporal
              </label>
              <div className="flex gap-2">
                <input
                  id="restablecer-password"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  minLength={8}
                  value={accionPassword}
                  onChange={(e) => setAccionPassword(e.target.value)}
                  className="block w-full sm:text-sm font-mono rounded-md py-2 px-3 border border-border bg-white/[0.04] text-foreground focus:ring-accent-blue focus:border-accent-blue focus:outline-none"
                />
                <Button type="button" variant="outline" onClick={() => setAccionPassword(generarPasswordTemporal())}>
                  <Shuffle className="h-4 w-4" />
                  Generar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Mínimo 8 caracteres. Cópiala antes de confirmar: no se vuelve a mostrar.</p>
            </div>
          )}

          {accionError && (
            <div role="alert" className="bg-accent-pink/10 text-accent-pink p-3 rounded-md text-sm border border-accent-pink/20">
              {accionError}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={accionCargando} onClick={() => setAccion(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={accionCargando || (accion?.tipo === 'restablecer' && accionPassword.length < 8)}
              onClick={confirmarAccion}
            >
              {accion?.tipo === 'reactivar' ? <UserCheck className="h-4 w-4" /> : accion?.tipo === 'desactivar' ? <Ban className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
              {accionCargando
                ? 'Procesando...'
                : accion?.tipo === 'restablecer'
                  ? 'Restablecer'
                  : accion?.tipo === 'desactivar'
                    ? 'Desactivar'
                    : 'Reactivar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Administración de Organizaciones y Módulos (Solo Super-Admin) */}
      {puedeSuperAdmin && (
        <div className="bg-white/[0.03] shadow rounded-lg border border-border/50 overflow-hidden mt-6">
          <div className="px-4 py-5 border-b border-border/50 sm:px-6 flex justify-between items-center bg-card/50">
            <div>
              <h3 className="text-lg leading-6 font-medium text-foreground flex items-center gap-2">
                <Building className="h-5 w-5 text-accent-blue" />
                Módulos de Organizaciones (Super-Admin)
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Controla qué módulos (características) están activos en las organizaciones de tus clientes.
              </p>
            </div>
          </div>
          
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-white/[0.06]">
              <thead className="bg-white/[0.01]">
                <tr>
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Organización
                  </th>
                  <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Cotizaciones
                  </th>
                  <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Clientes
                  </th>
                  <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Productos
                  </th>
                  <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Calculadora
                  </th>
                  <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Inventario
                  </th>
                  <th scope="col" className="px-6 py-3 text-center text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Notas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {organizacionesList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-sm text-muted-foreground">
                      No hay organizaciones cliente registradas.
                    </td>
                  </tr>
                ) : (
                  organizacionesList.map((org: any) => {
                    const modulos = {
                      cotizaciones: true,
                      clientes: true,
                      productos: true,
                      calculadora: true,
                      inventario: true,
                      notas: true,
                      ...(org.modulos || {})
                    };
                    
                    const handleToggleModulo = async (moduloKey: string) => {
                      const nuevosModulos = {
                        ...modulos,
                        [moduloKey]: !modulos[moduloKey as keyof typeof modulos]
                      };
                      try {
                        await actualizarModulosOrganizacion(org.id, nuevosModulos);
                      } catch (err: any) {
                        alert(err.message || 'Error al actualizar módulos');
                      }
                    };

                    return (
                      <tr key={org.id} className="hover:bg-white/[0.01] transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="text-sm font-medium text-foreground">{org.nombre}</span>
                            <span className="text-xs text-muted-foreground font-mono">{org.id}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center">
                          <ToggleSwitch 
                            checked={modulos.cotizaciones} 
                            onChange={() => handleToggleModulo('cotizaciones')} 
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center">
                          <ToggleSwitch 
                            checked={modulos.clientes} 
                            onChange={() => handleToggleModulo('clientes')} 
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center">
                          <ToggleSwitch 
                            checked={modulos.productos} 
                            onChange={() => handleToggleModulo('productos')} 
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center">
                          <ToggleSwitch 
                            checked={modulos.calculadora} 
                            onChange={() => handleToggleModulo('calculadora')} 
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center">
                          <ToggleSwitch 
                            checked={modulos.inventario} 
                            onChange={() => handleToggleModulo('inventario')} 
                          />
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-center">
                          <ToggleSwitch 
                            checked={modulos.notas} 
                            onChange={() => handleToggleModulo('notas')} 
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
