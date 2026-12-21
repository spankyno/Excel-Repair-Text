import {
  CalendarDays,
  Coins,
  Eye,
  FileSpreadsheet,
  Hash,
  Layers,
  ListChecks,
  Lock,
  Percent,
  ShieldCheck,
} from 'lucide-react';

export function AcercaDe() {
  return (
    <div className="about-split">
      <aside className="about-sticky">
        <p className="eyebrow">Acerca de</p>
        <h1>
          Excel <span className="accent">Repair</span> Text
        </h1>
        <p className="lede">
          El reparador inteligente de hojas de cálculo: encuentra los números y fechas
          guardados como texto y los convierte de verdad, sin romper tu libro y sin
          que tu archivo salga del navegador.
        </p>
        <img
          className="og-preview"
          src="/og-image.png"
          alt="Excel Repair Text: repara archivos Excel y convierte texto en números"
          width={1200}
          height={630}
          fetchPriority="high"
          decoding="async"
        />
        <ul className="about-facts">
          <li>
            <Lock size={16} /> 100 % local: nada se sube
          </li>
          <li>
            <ShieldCheck size={16} /> Identificadores protegidos
          </li>
          <li>
            <Eye size={16} /> Vista previa antes de tocar nada
          </li>
        </ul>
        <p className="about-author">
          Una herramienta gratuita de <strong>Aitor Sánchez Gutiérrez</strong>, parte
          de <a href="https://aitorhub.vercel.app/">Aitor Hub</a>.{' '}
          <a href="https://aitorsanchez.pages.dev/">Blog</a> ·{' '}
          <a href="https://aitorsanchez.pages.dev/contacto/">Contacto</a> ·{' '}
          <a href="/privacidad/">Privacidad</a> · <a href="/licencia/">Licencia</a>
        </p>
      </aside>

      <div className="about-scroll">
        <section>
          <p className="section-number">01</p>
          <h2>El problema</h2>
          <p>
            Exportas de una aplicación, descargas de una administración o pegas desde
            otro sitio, y Excel recibe los importes como texto: alineados a la
            izquierda, con el triángulo verde y sumando cero. Convertirlos a mano hoja
            a hoja es lento, y las herramientas rápidas suelen procesar solo la
            primera hoja, perder estilos y fórmulas, guardar 15 % como 15 y destrozar
            los códigos con ceros iniciales.
          </p>
        </section>

        <section>
          <p className="section-number">02</p>
          <h2>Qué hace</h2>
          <ul className="feature-list">
            <li>
              <Layers size={18} /> Todas las hojas del libro, tocando solo las celdas
              reparadas: estilos, anchos, combinadas, formatos, fórmulas y comentarios
              se conservan.
            </li>
            <li>
              <FileSpreadsheet size={18} /> Entradas .xlsx, .xls defectuoso de texto
              tabulado (UTF-16 con o sin BOM, ANSI, UTF-8) y CSV/TSV con detección de
              separador y codificación.
            </li>
            <li>
              <ListChecks size={18} /> Perfilado por columna (importe, cantidad,
              porcentaje, fecha, identificador, texto) según la cabecera y el patrón
              de los valores, con el formato es-ES o en-US detectado en cada columna.
            </li>
            <li>
              <ShieldCheck size={18} /> Identificadores protegidos por defecto: ceros
              iniciales y números de más de 15 dígitos no se convierten.
            </li>
            <li>
              <Percent size={18} /> Porcentaje real: 15 % se guarda como 0,15 con
              formato %, listo para operar.
            </li>
            <li>
              <Coins size={18} /> Negativos contables (378,38) y 378,38-, moneda,
              espacios de miles, apóstrofo inicial y notación científica.
            </li>
            <li>
              <CalendarDays size={18} /> Fechas en texto (21/12/2026, 2026-12-21, 21
              de diciembre de 2026) a fecha real de Excel.
            </li>
            <li>
              <Eye size={18} /> Vista previa con diff antes/después por celda,
              totales de columna antes y después, celdas dudosas señaladas y
              posibilidad de desmarcar cualquier conversión.
            </li>
            <li>
              <Hash size={18} /> Informe de reparación descargable con cada decisión:
              convertida, protegida o dudosa, y su motivo.
            </li>
            <li>
              <Lock size={18} /> Todo en tu navegador, con progreso y cancelación. Sin
              registro, sin cuentas y sin subir el archivo a ningún servidor.
            </li>
          </ul>
        </section>

        <section>
          <p className="section-number">03</p>
          <h2>Cómo funciona</h2>
          <p>
            Al soltar el archivo, Excel Repair Text detecta qué es de verdad (un libro
            .xlsx, un texto disfrazado de .xls o un CSV), perfila cada columna y
            decide celda a celda. Lo ambiguo —por ejemplo 1.234 sin contexto en su
            columna, que puede ser mil doscientos treinta y cuatro o uno coma
            doscientos treinta y cuatro— no se adivina: se marca como dudoso y decides
            tú en la vista previa. Al aplicar, se genera un .xlsx nuevo; tu original
            no se toca.
          </p>
        </section>

        <section>
          <p className="section-number">04</p>
          <h2>Stack tecnológico</h2>
          <dl className="stack-list">
            <div>
              <dt>Interfaz</dt>
              <dd>Vite, React y TypeScript, con iconos Lucide y tema claro/oscuro.</dd>
            </div>
            <div>
              <dt>Libro Excel</dt>
              <dd>
                ExcelJS para leer y escribir el .xlsx conservando el resto del libro.
              </dd>
            </div>
            <div>
              <dt>Procesamiento</dt>
              <dd>
                Web Worker dedicado con progreso y cancelación, para que la página no
                se congele con archivos grandes.
              </dd>
            </div>
            <div>
              <dt>Calidad</dt>
              <dd>
                Vitest con casos reales de formatos españoles e ingleses, CI en
                GitHub Actions y Dependabot solo con actualizaciones menores y
                parches.
              </dd>
            </div>
            <div>
              <dt>Despliegue</dt>
              <dd>
                Sitio estático en Vercel, sin variables de entorno ni APIs de pago.
              </dd>
            </div>
          </dl>
        </section>

        <section>
          <p className="section-number">05</p>
          <h2>Privacidad</h2>
          <p>
            Tus archivos se analizan y reparan íntegramente en tu navegador: no se
            envían a ningún servidor ni se guarda su contenido. La visita a la página
            se contabiliza con la analítica privada del autor, descrita en la{' '}
            <a href="/privacidad/">política de privacidad</a>, sin cookies de terceros
            ni seguimiento publicitario.
          </p>
        </section>

        <section>
          <p className="section-number">06</p>
          <h2>Límites honestos</h2>
          <p>
            Un .xls binario antiguo de verdad y los libros con macros (.xlsm/.xlsb) no
            se procesan, para no perder macros ni datos: guárdalos antes como .xlsx
            desde Excel o LibreOffice. En un .xlsx con gráficos o imágenes
            incrustados, esos elementos pueden no sobrevivir a la reparación; el
            resto del libro se conserva y la vista previa te dice exactamente qué
            celdas cambian.
          </p>
        </section>

        <section>
          <p className="section-number">07</p>
          <h2>Autor y contacto</h2>
          <p>
            Excel Repair Text es una herramienta gratuita de Aitor Sánchez Gutiérrez,
            parte de <a href="https://aitorhub.vercel.app/">Aitor Hub</a>, su
            colección de herramientas web prácticas. Puedes leer sus reflexiones en{' '}
            <a href="https://aitorsanchez.pages.dev/">su blog</a> o escribirle desde{' '}
            <a href="https://aitorsanchez.pages.dev/contacto/">contacto</a>. El código
            se publica bajo <a href="/licencia/">licencia MIT</a>.
          </p>
        </section>

        <section>
          <p className="section-number">08</p>
          <h2>Preguntas frecuentes</h2>
          <h3>¿Por qué Excel no suma mis números?</h3>
          <p>
            Porque están guardados como texto, algo frecuente al exportar desde SAP
            u otros programas. Excel Repair Text los detecta por columna y los
            convierte en números de verdad, con vista previa antes de aplicar.
          </p>
          <h3>¿Se sube mi archivo a algún servidor?</h3>
          <p>
            No. Todo el procesamiento ocurre en tu navegador: el archivo no sale de
            tu equipo, no hay registro y no se almacena su contenido.
          </p>
          <h3>¿Qué formatos acepta?</h3>
          <p>
            Archivos .xlsx, el .xls defectuoso que en realidad es texto tabulado
            (UTF-16, ANSI o UTF-8, típico de SAP) y CSV o TSV con detección
            automática de separador y codificación.
          </p>
          <h3>¿Se pierden los estilos o las fórmulas?</h3>
          <p>
            No: se conservan estilos, anchos, celdas combinadas, formatos, fórmulas
            y comentarios, y solo se tocan las celdas reparadas. Los códigos con
            ceros iniciales y las cuentas contables se protegen para que no se
            conviertan.
          </p>
          <h3>¿Es gratis?</h3>
          <p>
            Sí, es gratuito y sin registro, y forma parte de Aitor Hub, la
            colección de herramientas web de Aitor Sánchez Gutiérrez.
          </p>
        </section>
      </div>
    </div>
  );
}

export function Privacidad() {
  return (
    <article className="info-page">
      <p className="eyebrow">Privacidad</p>
      <h1>Política de Privacidad</h1>
      <p className="lede">Última actualización: 25/11/2026</p>

      <h2>1. Responsable del tratamiento</h2>
      <p>El responsable del tratamiento de los datos personales es:</p>
      <p>
        <strong>Aitor Sánchez Gutiérrez</strong>
        <br />
        Correo electrónico de contacto:{' '}
        <a href="mailto:blog.cottage627@passinbox.com">
          blog.cottage627@passinbox.com
        </a>
        <br />
        Sitio web:{' '}
        <a href="https://aitorsanchez.pages.dev/contacto">
          https://aitorsanchez.pages.dev/contacto
        </a>
      </p>

      <h2>2. Tus archivos no salen de tu equipo</h2>
      <p>
        Las hojas de cálculo que analizas y reparas con Excel Repair Text se procesan
        íntegramente en tu navegador. Su contenido no se envía a ningún servidor, no
        se almacena y desaparece de la memoria al cerrar la pestaña. El archivo
        reparado y el informe se generan también en tu equipo.
      </p>

      <h2>3. Datos que recogemos</h2>
      <p>
        Cuando visitas este sitio web, se recoge la siguiente información mediante el
        script de analítica privada alojado en Cloudflare Workers:
      </p>
      <ul>
        <li>Dirección IP</li>
        <li>Navegador y sistema operativo (extraídos del User-Agent)</li>
        <li>URL de la página visitada</li>
        <li>Fecha y hora de la visita / última actividad</li>
        <li>
          Identificador de sesión generado a partir de un hash (SHA-256 de{' '}
          <code>app_id + IP + User-Agent</code>)
        </li>
      </ul>
      <p>
        No se recogen nombres, correos electrónicos, datos de formularios ni ninguna
        otra información identificativa directa, salvo que el usuario la facilite
        voluntariamente a través de formularios de contacto u otros medios.
      </p>

      <h2>4. Finalidad del tratamiento</h2>
      <p>Los datos se tratan exclusivamente con las siguientes finalidades:</p>
      <ul>
        <li>
          Elaborar estadísticas de uso del sitio web (número de visitas, páginas más
          vistas, navegadores, sistemas operativos y países de origen).
        </li>
        <li>Detectar y prevenir abusos o usos indebidos.</li>
        <li>Mejorar el funcionamiento y la experiencia del sitio.</li>
      </ul>
      <p>No se utilizan con fines publicitarios ni se venden a terceros.</p>

      <h2>5. Base legal</h2>
      <p>
        El tratamiento se basa en el <strong>interés legítimo</strong> del responsable
        (artículo 6.1.f del RGPD) para conocer el uso de su sitio web y mejorar el
        servicio, siempre que no prevalezcan los derechos e intereses del interesado.
      </p>
      <p>
        Si en el futuro se implementara un banner de cookies o se solicitara
        consentimiento explícito, se indicará en esta política.
      </p>

      <h2>6. Conservación de los datos</h2>
      <p>
        Los datos de visitas se conservan durante el tiempo necesario para cumplir las
        finalidades descritas y, como máximo, <strong>24 meses</strong> desde la
        última actividad registrada. Transcurrido ese plazo se eliminan o se
        anonimizan de forma irreversible.
      </p>

      <h2>7. Destinatarios y encargados del tratamiento</h2>
      <p>
        Los datos se almacenan y procesan en la infraestructura de{' '}
        <strong>Cloudflare, Inc.</strong> (Workers y base de datos D1), que actúa como
        encargado del tratamiento.
      </p>
      <p>
        Cloudflare cuenta con las garantías adecuadas conforme al RGPD (incluidas
        Cláusulas Contractuales Tipo y medidas de seguridad técnicas y
        organizativas).
      </p>
      <p>No se ceden datos a otros terceros, salvo obligación legal.</p>

      <h2>8. Transferencias internacionales</h2>
      <p>
        Cloudflare tiene servidores en Estados Unidos y en otros países. Las
        transferencias se realizan con las garantías previstas en el RGPD (Cláusulas
        Contractuales Tipo de la Comisión Europea y demás medidas complementarias).
      </p>

      <h2>9. Derechos de los interesados</h2>
      <p>Puedes ejercer en cualquier momento los siguientes derechos:</p>
      <ul>
        <li>Acceso</li>
        <li>Rectificación</li>
        <li>Supresión («derecho al olvido»)</li>
        <li>Limitación del tratamiento</li>
        <li>Oposición</li>
        <li>Portabilidad</li>
      </ul>
      <p>
        Para ejercerlos, envía un correo a{' '}
        <a href="mailto:blog.cottage627@passinbox.com">
          blog.cottage627@passinbox.com
        </a>{' '}
        indicando el derecho que deseas ejercer y aportando la información necesaria
        para localizar tus datos (por ejemplo, la dirección IP o el periodo aproximado
        de la visita).
      </p>
      <p>
        También tienes derecho a presentar una reclamación ante la Agencia Española de
        Protección de Datos (<a href="https://www.aepd.es/">www.aepd.es</a>).
      </p>

      <h2>10. Cookies y tecnologías similares</h2>
      <p>
        Este sitio utiliza un script de seguimiento propio que se carga desde el
        dominio del panel de analítica. Este script no instala cookies de terceros ni
        realiza seguimiento publicitario.
      </p>
      <p>
        Si el navegador tiene activado el bloqueo de scripts o se utiliza una
        extensión de privacidad, el seguimiento puede no ejecutarse.
      </p>

      <h2>11. Seguridad</h2>
      <p>
        Se aplican medidas técnicas y organizativas adecuadas para proteger los datos
        contra el acceso no autorizado, la pérdida o la alteración (incluyendo el uso
        de API keys de alta entropía, sentencias preparadas, rate limiting y cabeceras
        de seguridad).
      </p>

      <h2>12. Cambios en la política</h2>
      <p>
        Nos reservamos el derecho a modificar esta Política de Privacidad para
        adaptarla a cambios legislativos o de funcionamiento. La versión actualizada
        se publicará en esta misma página con la fecha de la última revisión.
      </p>
    </article>
  );
}

export function Licencia() {
  return (
    <article className="info-page">
      <p className="eyebrow">Licencia</p>
      <h1>Licencia MIT</h1>
      <p>Copyright (c) 2026 Aitor Sánchez Gutiérrez</p>
      <p>
        Se concede permiso, de forma gratuita, a cualquier persona que obtenga una
        copia de este software y de los archivos de documentación asociados, para usar,
        copiar, modificar, fusionar, publicar, distribuir, sublicenciar y/o vender
        copias del software, y para permitir a las personas a las que se les
        proporcione el software que hagan lo mismo, sujeto a las siguientes
        condiciones:
      </p>
      <p>
        El aviso de copyright anterior y este aviso de permiso se incluirán en todas
        las copias o partes sustanciales del software.
      </p>
      <p>
        EL SOFTWARE SE PROPORCIONA «TAL CUAL», SIN GARANTÍA DE NINGÚN TIPO, EXPRESA O
        IMPLÍCITA, INCLUIDAS, ENTRE OTRAS, LAS GARANTÍAS DE COMERCIALIZACIÓN, IDONEIDAD
        PARA UN PROPÓSITO PARTICULAR Y NO INFRACCIÓN. EN NINGÚN CASO LOS AUTORES O
        TITULARES DEL COPYRIGHT SERÁN RESPONSABLES DE NINGUNA RECLAMACIÓN, DAÑO U OTRA
        RESPONSABILIDAD, YA SEA EN UNA ACCIÓN CONTRACTUAL, EXTRACONTRACTUAL O DE OTRO
        TIPO, DERIVADA DE, O EN RELACIÓN CON, EL SOFTWARE O SU USO U OTROS TRATOS EN EL
        SOFTWARE.
      </p>
      <h2>Librerías de código abierto</h2>
      <p>
        Excel Repair Text usa ExcelJS, React y Lucide, todas bajo licencia MIT. Su
        texto completo acompaña a cada librería en el repositorio del proyecto.
      </p>
    </article>
  );
}
