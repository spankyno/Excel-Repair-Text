# Excel Repair Text

Reparador inteligente de hojas de cálculo: encuentra los números y fechas
guardados como texto y los convierte de verdad, en todas las hojas,
conservando estilos, anchos, celdas combinadas, formatos, fórmulas y
comentarios. Identificadores con ceros iniciales o de más de 15 dígitos
protegidos por defecto, porcentaje real (15 % → 0,15), vista previa con diff
antes/después, totales de columna e informe de reparación descargable.

Todo ocurre en el navegador (Web Worker con progreso y cancelación): el
archivo no se sube a ningún servidor, sin registro y sin APIs de pago.

**Entradas:** `.xlsx`, `.xls` defectuoso de texto tabulado (UTF-16 con o sin
BOM, ANSI, UTF-8) y CSV/TSV con detección de separador y codificación.

**Límites honestos:** un `.xls` binario antiguo de verdad y los libros con
macros (`.xlsm`/`.xlsb`) se rechazan con explicación, para no perder nada.
En un `.xlsx` con gráficos o imágenes incrustados, esos elementos pueden no
sobrevivir a la reparación (ExcelJS); el resto del libro se conserva.

## Desarrollo

```bash
npm install
npm run dev        # desarrollo
npm test           # Vitest (37 tests)
npm run typecheck
npm run build      # genera dist/
```

Stack: Vite + React + TypeScript, ExcelJS para leer/escribir el libro,
Lucide para iconos. Sin variables de entorno.

## Despliegue (GitHub + Vercel gratuitos)

1. Crea un repositorio nuevo en GitHub (por ejemplo `Excel-Repair-Text`), vacío,
   sin README ni .gitignore de plantilla.
2. Descomprime `Excel-Repair-Text.zip` y sube **todo el contenido** de la carpeta
   al repositorio, incluida la carpeta oculta `.github` (CI y Dependabot).
   Si subes desde la web de GitHub, comprueba después que `.github/workflows/ci.yml`
   y `.github/dependabot.yml` están en el repo: las subidas web a veces
   pierden las carpetas que empiezan por punto.
3. En Vercel: **Add New → Project**, importa el repositorio. Vercel detecta
   Vite solo (build `npm run build`, salida `dist`). No hay que definir
   ninguna variable de entorno. Pulsa **Deploy**.
4. Cuando tengas el dominio real (por ejemplo `excel-repair-text.vercel.app`),
   haz buscar y reemplazar de `excel-repair-text.example` por tu dominio en:
   `index.html`, `acerca-de/index.html`, `privacidad/index.html`,
   `licencia/index.html`, `public/robots.txt` y `public/sitemap.xml`.
   Es un marcador reservado (`.example` no pertenece a nadie) para que la
   canonical y la og-image no apunten a un sitio ajeno mientras tanto.
   Sube el cambio y Vercel redespliega solo.
5. Opcional: enlázala desde el hub añadiendo su entrada al catálogo, y
   envía el sitemap en Google Search Console.

La CI de GitHub ejecuta en cada push y PR: `npm ci`, auditoría de
dependencias de producción, typecheck, tests y build. Dependabot propone
solo actualizaciones menores y parches (nunca saltos mayores).

## Tracker de visitas y privacidad

La página de Privacidad es la política del autor (analítica privada en
Cloudflare Workers, sin cookies de terceros), con una sección añadida que
deja claro que los archivos se procesan en el navegador y no se suben.
Ojo: esta versión todavía **no lleva el script del tracker**, así que la
política describe una analítica que la app aún no ejecuta. Para cerrarlo,
pásame tu script (con su `data-app` y su clave) y lo inserto tal cual en
las cuatro páginas, permitiendo su dominio en la CSP de `vercel.json`; o,
si prefieres publicarla sin analítica, adapto la política a esa realidad.

## Licencia

MIT — Copyright (c) 2026 Aitor Sánchez Gutiérrez.
