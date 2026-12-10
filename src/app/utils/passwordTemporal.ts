/**
 * Contraseña temporal legible: 10 caracteres sin los que se confunden (0/O, 1/l/I).
 * Siempre incluye al menos una mayúscula, una minúscula y un dígito.
 */
export const LARGO_PASSWORD_TEMPORAL = 10;

const MAYUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin I ni O
const MINUSCULAS = 'abcdefghijkmnpqrstuvwxyz'; // sin l ni o
const DIGITOS = '23456789'; // sin 0 ni 1
const TODOS = MAYUSCULAS + MINUSCULAS + DIGITOS;

export const CARACTERES_CONFUSOS = ['0', 'O', 'o', '1', 'l', 'I'];

type FuenteAleatoria = (max: number) => number;

/** Entero uniforme en [0, max) con rechazo para evitar sesgo de módulo. */
function aleatorioSeguro(max: number): number {
  const limite = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let n: number;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= limite);
  return n % max;
}

export function generarPasswordTemporal(
  largo: number = LARGO_PASSWORD_TEMPORAL,
  azar: FuenteAleatoria = aleatorioSeguro,
): string {
  const elegir = (conjunto: string) => conjunto[azar(conjunto.length)];
  const caracteres = [elegir(MAYUSCULAS), elegir(MINUSCULAS), elegir(DIGITOS)];
  while (caracteres.length < largo) caracteres.push(elegir(TODOS));
  // Fisher-Yates para que los obligatorios no queden siempre al inicio
  for (let i = caracteres.length - 1; i > 0; i--) {
    const j = azar(i + 1);
    [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
  }
  return caracteres.join('');
}
