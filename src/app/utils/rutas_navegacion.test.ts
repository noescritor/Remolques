import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";

declare const Deno: any;

function listarArchivosRecursivo(dir: string): string[] {
  const res: string[] = [];
  for (const entry of Deno.readDirSync(dir)) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory) {
      res.push(...listarArchivosRecursivo(full));
    } else if (entry.isFile && /\.(ts|tsx)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) {
      res.push(full);
    }
  }
  return res;
}

function normalizarPatronRuta(pathStr: string): RegExp {
  const sinQuery = pathStr.split("?")[0].replace(/\/+$/, "") || "/";
  const escaped = sinQuery
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) return "[^/]+";
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return new RegExp(`^${escaped}$`);
}

function normalizarDestinoNavigate(raw: string): string {
  const sinQuery = raw.split("?")[0];
  // Reemplazar interpolaciones ${...} por un segmento de prueba
  const conSeg = sinQuery.replace(/\$\{[^}]+\}/g, "PARAM");
  return conSeg.replace(/\/+$/, "") || "/";
}

Deno.test("Navegación: toda ruta usada en navigate(...) existe en las rutas declaradas de App.tsx", () => {
  const appSource = Deno.readTextFileSync("src/app/App.tsx");
  const rutasDeclaradas: string[] = [];
  const routeRegex = /<Route\s+[^>]*path=["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = routeRegex.exec(appSource)) !== null) {
    if (m[1] !== "*") {
      rutasDeclaradas.push(m[1]);
    }
  }

  const patrones = rutasDeclaradas.map((r) => ({ ruta: r, regex: normalizarPatronRuta(r) }));
  const archivos = listarArchivosRecursivo("src/app");
  const rotas: Array<{ archivo: string; destino: string }> = [];

  // Capturar navigate('/...') y navigate(`/...`)
  const navRegex = /\bnavigate\(\s*(['"`])(\/[^'"`]*)\1/g;

  for (const archivo of archivos) {
    const contenido = Deno.readTextFileSync(archivo);
    let nm: RegExpExecArray | null;
    while ((nm = navRegex.exec(contenido)) !== null) {
      const rawDestino = nm[2];
      // Ignorar interpolaciones dinámicas de la raíz como `/${pagina}` en manejarNavegacion
      if (rawDestino.startsWith("/${")) continue;
      const normalizado = normalizarDestinoNavigate(rawDestino);
      const coincide = patrones.some((p) => p.regex.test(normalizado));
      if (!coincide) {
        rotas.push({ archivo, destino: rawDestino });
      }
    }
  }

  assertEquals(
    rotas,
    [],
    `Se encontraron llamadas a navigate(...) hacia rutas no declaradas en App.tsx: ${JSON.stringify(rotas)}`
  );
});
