/**
 * Tema de impresión HTML compartido (window.print) — Moodboard Kit 3.0, variante Light.
 * Las reglas viven en impresionTema.css; aquí van los ayudantes para usarlas:
 *  - <EstilosImpresion />: inserta el CSS (y las tipografías) junto a la hoja que se imprime;
 *  - <LogoLeolcaImpresion />: logo de Leolca en vector para el encabezado;
 *  - abrirVentanaImpresion(): ventana nueva con HTML armado a mano, que lleva dentro las
 *    fuentes, el CSS y el logo (la ventana no hereda nada de la aplicación).
 */
import React from 'react';
import cssImpresion from './impresionTema.css?inline';
import { LOGO_LEOLCA_PATH, LOGO_LEOLCA_PROPORCION, LOGO_LEOLCA_TRANSFORM, LOGO_LEOLCA_VIEWBOX } from './logoLeolca';
import dmSans400 from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url';
import dmSans500 from '@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff?url';
import dmSans700 from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url';
import dmMono400 from '@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff?url';
import dmMono500 from '@fontsource/dm-mono/files/dm-mono-latin-500-normal.woff?url';

export const CSS_IMPRESION: string = cssImpresion;

/** @font-face con URL absoluta (sirve también dentro de una ventana about:blank). */
export function cssFuentesImpresion(base?: string): string {
  const abs = (u: string) => {
    try {
      return new URL(u, base || (typeof window !== 'undefined' ? window.location.href : 'http://localhost/')).href;
    } catch {
      return u;
    }
  };
  const f = (familia: string, peso: number, url: string) =>
    `@font-face{font-family:'${familia}';font-weight:${peso};font-style:normal;src:url('${abs(url)}') format('woff');}`;
  return [
    f('DM Sans', 400, dmSans400),
    f('DM Sans', 500, dmSans500),
    f('DM Sans', 700, dmSans700),
    f('DM Mono', 400, dmMono400),
    f('DM Mono', 500, dmMono500),
  ].join('\n');
}

/** CSS completo para una ventana independiente: fuentes + tema (+ extra opcional). */
export function cssImpresionCompleto(extra = ''): string {
  return `${cssFuentesImpresion()}\n${cssImpresion}\n${extra}`;
}

/** CSS del tema; montarlo junto a la hoja que se imprime. `pagina` reemplaza el @page por defecto (carta). */
export function EstilosImpresion({ pagina }: { pagina?: string }) {
  return <style>{pagina ? `${cssImpresion}\n@page { ${pagina} }` : cssImpresion}</style>;
}

/** Logo de Leolca en vector (inline). Se pinta con el color de texto del tema. */
export function LogoLeolcaImpresion({ alto = 20, className = 'imp-logo' }: { alto?: number; className?: string }) {
  return (
    <svg
      className={className}
      viewBox={LOGO_LEOLCA_VIEWBOX}
      style={{ height: alto, width: alto * LOGO_LEOLCA_PROPORCION }}
      role="img"
      aria-label="Leolca"
    >
      <g transform={LOGO_LEOLCA_TRANSFORM}>
        <path d={LOGO_LEOLCA_PATH} fill="#1F1F1F" />
      </g>
    </svg>
  );
}

/** Mismo logo como texto HTML, para ventanas armadas a mano. */
export function logoLeolcaHtml(alto = 20): string {
  return (
    `<svg class="imp-logo" viewBox="${LOGO_LEOLCA_VIEWBOX}" style="height:${alto}px;width:${alto * LOGO_LEOLCA_PROPORCION}px" role="img" aria-label="Leolca">` +
    `<g transform="${LOGO_LEOLCA_TRANSFORM}"><path d="${LOGO_LEOLCA_PATH}" fill="#1F1F1F"/></g></svg>`
  );
}

export function escaparHtml(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Abre una ventana nueva con la hoja ya armada (HTML del cuerpo) y la imprime cuando
 * las tipografías están listas. Devuelve false si el navegador bloqueó la ventana.
 */
export function abrirVentanaImpresion(opciones: {
  titulo: string;
  cuerpoHtml: string;
  cssExtra?: string;
  cerrarAlTerminar?: boolean;
}): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${escaparHtml(opciones.titulo)}</title>
<style>${cssImpresionCompleto(opciones.cssExtra)}
html,body{margin:0;padding:0;background:#fff;}
</style>
</head>
<body>
${opciones.cuerpoHtml}
<script>
  (function () {
    var listo = function () { window.focus(); window.print();${opciones.cerrarAlTerminar ? ' window.close();' : ''} };
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(function () { setTimeout(listo, 50); }); }
    else { window.onload = listo; }
  })();
</script>
</body>
</html>`;
  w.document.write(html);
  w.document.close();
  return true;
}
