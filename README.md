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
Un `.xlsx` no se reconstruye: solo se editan las celdas reparadas (y su estilo)
dentro del archivo original. ExcelJS se usa únicamente para crear el libro
cuando la entrada es texto (CSV/TSV/.xls de texto).

## Desarrollo

```bash
npm install
npm run dev        # desarrollo
npm test           # Vitest
npm run typecheck
npm run build      # genera dist/
```

Stack: Vite + React + TypeScript, JSZip para editar el .xlsx, ExcelJS para crearlo desde texto,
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
4. El dominio real ya está aplicado en canonical, Open Graph, JSON-LD,
   `public/robots.txt` y `public/sitemap.xml`:
   https://excel-repair-text.vercel.app/
5. Opcional: enlázala desde el hub añadiendo su entrada al catálogo, y
   envía el sitemap en Google Search Console (la etiqueta de verificación
   ya va en las cuatro páginas).

La CI de GitHub ejecuta en cada push y PR: `npm ci`, auditoría de
dependencias de producción, typecheck, tests y build. Dependabot propone
solo actualizaciones menores y parches (nunca saltos mayores).

## Tracker de visitas y privacidad

La página de Privacidad es la política del autor (analítica privada en
Cloudflare Workers, sin cookies de terceros), con una sección añadida que
deja claro que los archivos se procesan en el navegador y no se suben.
El script del tracker del dashboard (`data-app="excel-repair-text"`) va
insertado tal cual en las cuatro páginas, y la CSP de `vercel.json` permite
su origen en `script-src` y `connect-src`. Solo cuenta visitas: nunca ve
el archivo que reparas.

## Licencia

MIT — Copyright (c) 2026 Aitor Sánchez Gutiérrez.
