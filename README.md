<div align="center">

# INE Uruguay MCP

**Las estadísticas oficiales de Uruguay, leídas de la fuente, para cualquier asistente de IA.**

Un servidor [Model Context Protocol](https://modelcontextprotocol.io) para las estadísticas del
**Instituto Nacional de Estadística (INE)** de Uruguay.

[![npm](https://img.shields.io/npm/v/ine-uruguay-mcp?logo=npm)](https://www.npmjs.com/package/ine-uruguay-mcp)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-server-6E56CF)
![Transport](https://img.shields.io/badge/transporte-stdio%20%7C%20Streamable%20HTTP-0A7EA4)
![License: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)
![Read-only](https://img.shields.io/badge/tools-s%C3%B3lo%20lectura-lightgrey.svg)

**Español** · [English](README.en.md)

[Demo en vivo](https://cambio-uruguay.com/mcp-ine-uruguay) ·
[Inicio rápido](#inicio-rápido) ·
[Tools](#las-cinco-tools) ·
[Catálogo](Resources/Catalogo.md) ·
[Alternativas](#alternativas)

</div>

---

Preguntale a tu asistente *«¿cuál fue el desempleo en octubre?»*, *«¿cuánto subió el IPC en los
últimos 12 meses?»* o *«¿cuánto cuesta alquilar en Pocitos según el INE?»* y va a encontrar la
operación estadística, elegir la tabla, resolver los filtros y contestar con las cifras **y el
enlace a la planilla oficial del INE** de donde salieron.

| | |
| --- | --- |
| **Endpoint hosteado** | `https://mcp.cambio-uruguay.com/mcp/ine` (Streamable HTTP, sin autenticación) |
| **Local** | `npx -y ine-uruguay-mcp` (stdio) |
| **Cobertura** | 40 operaciones, 341 planillas publicadas, **228 legibles de punta a punta** ([catálogo](Resources/Catalogo.md)) |
| **Datos** | IPC desde 1937, IMS y salario mínimo, empleo y desempleo (ECH), ingresos de los hogares, líneas de pobreza, alquileres y compraventas (IAI), costo de la construcción, industria (IVFIM), precios al productor, UI/UP/UR/URA/BPC, cotizaciones del BROU desde 2001, proyecciones de población 2024–2070, censos, energía, turismo |
| **Idioma** | Descripciones de las tools en inglés; datos en español, como los publica el INE |

## Por qué existe

El 26 de noviembre de 2026 el [INE de España publicó su servidor MCP institucional](https://github.com/es-ine/mcp):
cinco tools que se llaman en orden, cada paso valida lo que devolvió el anterior y cada cifra
viene con su fuente. Es la mejor forma que vimos de que un asistente conteste estadísticas
oficiales sin inventarlas.

**El INE de Uruguay no tiene una API de sus cifras.** Publica sus series ya calculadas como
planillas Excel en gub.uy. (Su catálogo [ANDA](https://www4.ine.gub.uy/anda/index.php/api/catalog/search)
sí tiene una API REST, pero de metadatos y microdatos: filas por persona u hogar que hay que
ponderar, no las tasas e índices publicados; y su página de «datos abiertos» todavía remite a
Google Fusion Tables, cerrado en 2019.) Este
proyecto copia el diseño español tal cual —mismos nombres de tools, mismo orden obligatorio,
mismos errores `BLOCKED`, mismas consultas en lote, mismo `source` obligatorio y último período
por defecto— y pone debajo la API que falta: un catálogo armado rastreando el sitio del INE y un
lector que entiende los formatos de sus planillas.

> Inspirado en el [INE MCP](https://github.com/es-ine/mcp) del Instituto Nacional de Estadística
> de España (EUPL 1.2). No comparte código: es una reimplementación en TypeScript del mismo diseño
> sobre otra fuente. No es un producto oficial del INE de Uruguay.

## Inicio rápido

### Endpoint hosteado (recomendado)

| Cliente | Cómo |
| --- | --- |
| Claude Code | `claude mcp add --transport http ine-uruguay https://mcp.cambio-uruguay.com/mcp/ine` |
| Claude Desktop / claude.ai | Configuración → Conectores → Agregar conector personalizado → la URL de arriba |
| Cursor (`.cursor/mcp.json`) | `{"mcpServers":{"ine-uruguay":{"url":"https://mcp.cambio-uruguay.com/mcp/ine"}}}` |
| VS Code (`.vscode/mcp.json`) | `{"servers":{"ine-uruguay":{"type":"http","url":"https://mcp.cambio-uruguay.com/mcp/ine"}}}` |
| Cualquier cliente stdio | `npx -y mcp-remote https://mcp.cambio-uruguay.com/mcp/ine` |

O usalo sin instalar nada en el [asistente de cambio-uruguay.com](https://cambio-uruguay.com/asistente-ia).

### Local (stdio)

Necesita Node.js 20 o más.

```bash
claude mcp add ine-uruguay -- npx -y ine-uruguay-mcp
```

```json
{
  "mcpServers": {
    "ine-uruguay": { "command": "npx", "args": ["-y", "ine-uruguay-mcp"] }
  }
}
```

### Tu propio endpoint HTTP

```bash
git clone https://github.com/eduair94/ine-uruguay-mcp && cd ine-uruguay-mcp
npm install
MCP_TRANSPORT=http MCP_PORT=8790 node dist/index.js   # → http://127.0.0.1:8790/mcp
```

El modo HTTP es con estado: el SDK asigna un `mcp-session-id` en la inicialización y el orden de
los pasos se valida por sesión.

### Embeberlo en tu servidor MCP

```ts
import { registerIneTools } from "ine-uruguay-mcp";
registerIneTools(myMcpServer); // agrega las cinco tools y el recurso ine://instructions
```

Si tu servidor HTTP es sin estado (un `McpServer` por pedido), el estado del flujo vive en un
`SessionStore` por proceso; pasale `sessionKey` para decirle a qué sesión pertenece cada pedido.
Así está integrado en [cambio-uruguay.com](https://github.com/eduair94/cambio-uruguay/tree/main/mcp).

## Preguntas de ejemplo

- ¿Cuál fue la tasa de desempleo en octubre de 2026, total país y Montevideo?
- ¿Cuánto subió el IPC en los últimos 12 meses? ¿Y alimentos y bebidas?
- ¿Cuánto es el salario mínimo hoy y cuánto era hace diez años?
- ¿Cuánto cuesta un alquiler promedio en Pocitos según el INE?
- ¿Cuál es la línea de pobreza en Montevideo para una persona?
- Valor de la UI hoy y de la UR este mes.
- ¿Cuánta población proyecta el INE para Uruguay en 2050?

## Las cinco tools

Sólo lectura. Se llaman en orden y cada una resuelve varios pedidos a la vez.

| Paso | Tool | Qué hace |
| --- | --- | --- |
| 1 | `ine_select_operation` | Busca en el catálogo de operaciones (IPC, IMS, ECH, IAI…) por nombre y descripción. |
| 2 | `ine_select_multiple_tables` | Lista las tablas (planillas) de una o más operaciones, con período y variables. |
| 3 | `ine_select_multiple_table_groups` | Lee la planilla oficial y devuelve sus variables: `Serie`, `Periodicidad`, `Hoja`, `División`… |
| 4 | `ine_select_multiple_values` | Devuelve los valores de las variables elegidas, con su `FK_Variable` e `Id`. |
| 5 | `ine_select_multiple_table_data` | Extrae las observaciones con filtros `tv` (`FK_Variable:Id`) y un período. |

```mermaid
sequenceDiagram
    participant A as Asistente
    participant S as INE Uruguay MCP
    participant I as Planillas del INE (gub.uy)

    A->>S: 1 · ine_select_operation(["desempleo"])
    S-->>A: operaciones (Id, Codigo)
    A->>S: 2 · ine_select_multiple_tables(operation_id)
    S-->>A: tablas (Id, período, variables)
    A->>S: 3 · ine_select_multiple_table_groups(table_id)
    S->>I: descarga y lee la planilla
    S-->>A: variables (group Id)
    A->>S: 4 · ine_select_multiple_values(table_id, group_id)
    S-->>A: valores (FK_Variable, Id)
    A->>S: 5 · ine_select_multiple_table_data(table_id, tv, nult)
    S-->>A: observaciones + source (planilla oficial, página, filtros, período)
```

### Orden obligatorio

Se valida en código y no se puede apagar. Un pedido que llega antes de tiempo devuelve un error
que empieza con `BLOCKED`, nombra el paso que falta y dice qué llamar.

| Paso | Se acepta sólo si |
| --- | --- |
| 2 | La operación existe en el catálogo (por `Id` o `Codigo`). |
| 3 | La tabla fue devuelta por el paso 2 en esta sesión. |
| 4 | Las variables de la tabla se consultaron en el paso 3 y `group_id` es una de ellas. |
| 5 | Los pasos 2 a 4 están completos para la tabla y cada filtro `tv` tiene formato válido y coincide con un valor del paso 4. |

Sin `nult` ni `date`, el paso 5 devuelve el último período disponible (`nult=1`). Cada resultado
trae `source`: operación, tabla, **URL de la planilla oficial**, página de gub.uy, filtros y período.

## Cómo lee las planillas

No hay API, así que el servidor descarga la planilla oficial en el momento de la consulta (y la
reusa seis horas) y la convierte al modelo de variables, valores y series. Entiende los formatos
que el INE repite:

- **Filas**: un período por fila —fecha de Excel, año + mes, «Ene-2024», trimestres, «1° de
  Enero/2026», un año escrito una vez arriba de los doce meses— y una serie por columna,
  rotulada con los encabezados de una o varias filas.
- **Largo**: lo mismo, más una columna de códigos que se repite cada período (las divisiones del
  IPC): el código pasa a ser una variable, rotulada con la leyenda que el INE imprime abajo.
- **Columnas**: un período por columna y una serie por fila.
- Los meses sueltos, los **trimestres móviles** («Abril - Junio/07») y los totales anuales que la
  ECH mezcla en la misma columna quedan separados en la variable `Periodicidad`.
- Un libro con varias hojas legibles suma la variable `Hoja`.

Precisión antes que cobertura: una hoja que no se parece a ninguno de esos formatos se deja
afuera, nunca se adivina. Por eso 113 de las 341 planillas quedan listadas como pendientes, con
su motivo: 102 no son series temporales (diccionarios de variables, codificadores, cuadros de un
solo año) y 11 son enlaces que el propio INE devuelve con 404.

## Catálogo

`catalog/catalog.json` y [`Resources/Catalogo.md`](Resources/Catalogo.md) se generan con
`npm run catalog`, que rastrea las páginas del INE en gub.uy, baja cada planilla y la prueba con el
lector. Una acción de GitHub lo repite cada lunes y abre un PR si algo cambió (una tabla nueva, un
archivo renombrado, un formato que el lector dejó de entender). Los ids son estables: el de una
tabla sale de su URL y el de una operación de su código.

## Alternativas

Otras formas de llegar a estadísticas uruguayas desde un programa o un asistente, a noviembre de 2026:

Revisadas una por una el 29/11/2026 (GitHub, una llamada en vivo o `tools/list`). Ninguna lee las
tablas que el INE publica; varias son mejores que esta en lo suyo, y lo decimos:

| Proyecto | Qué es | Qué cubre de Uruguay | Dónde es mejor | Qué le falta |
| --- | --- | --- | --- | --- |
| [datosuruguay.com](https://datosuruguay.com/api) | API REST, CC BY 4.0 | 31 series: IPC, IMS, salario mínimo, mercado laboral, pobreza, deciles, UR, PBI, TPM, BROU | API simple y estable; PBI, tasa de política y BROU cada 10 minutos | No es MCP; no baja al detalle de cada tabla del INE |
| [manusabbath-arch/mcp-uruguay](https://github.com/manusabbath-arch/mcp-uruguay) | MCP en Python (stdio), MIT | BCU (cotizaciones, UI), Censo 2023 por localidad, ~1.260 indicadores del MIDES | Calidad cuidada: huella sha256 de cada archivo, evaluaciones, BCU diario | Sin las tablas de IPC, salarios ni empleo del INE; sólo stdio |
| [Ellweb3/uruguay-mcp](https://github.com/Ellweb3/uruguay-mcp) | MCP en Python (stdio, SSE), MIT | 17 módulos: BCU por SOAP, BPS, IMPO, IDE, CKAN | Cubre el BCU y cruza fuentes en una base local | Su módulo del INE llama a la ruta `/Anda5/` de ANDA, que hoy responde 403 (la `/anda/` funciona), y usa datos abiertos de 2018 |
| [okfn/mcp-datos-uruguay](https://github.com/okfn/mcp-datos-uruguay) (OKFN, AGESIC, CGU) | MCP con chat hosteado, alfa | Balance energético y compras públicas | El único con respaldo de gobierno (Abrelatam 2026) | Todavía sin datos del INE |
| [habla-con-tu-censo](https://github.com/caloisio1/habla-con-tu-censo) | Aplicación web | Microdatos de los censos 2011 y 2023 | Conteos exactos por barrio y segmento censal | No es MCP; sólo censos |
| [econuy](https://github.com/rxavier/econuy) | Biblioteca Python | Series del BCU, INE y MEF con transformaciones | Mucho más amplia en macro, con desestacionalización | No es MCP; sin cambios desde 2025 |
| [Datos UY/AR](https://datosuyar.dev/mcp), [latamref](https://latamref.dev) | MCP hosteados, pagos | BCU (UI, cotizaciones), feriados, IPC titular, BPC | Cero instalación, citas legales y recibos firmados (latamref) | De pago y sólo series titulares |

Para comparar Uruguay con otros países sirven los MCP del [Banco Mundial](https://github.com/anshumax/world_bank_mcp_server),
el [FMI](https://github.com/cyanheads/imf-mcp-server) o DBnomics, sin el detalle por departamento,
quintil o tabla del INE.

## Limitaciones

- Lee lo que el INE publica en planillas. Los microdatos (ANDA) y los tableros interactivos no
  están cubiertos.
- Cuando el INE cambia el formato o el nombre de un archivo, esa tabla falla hasta el próximo
  catálogo. El error lo dice; nunca devuelve un dato viejo como nuevo.
- Algunos nombres de tabla salen del nombre del archivo porque la planilla no trae título.
- Las cifras son las que publica el INE, con sus revisiones. Este proyecto no las corrige.

## Datos y atribución

Los datos son del Instituto Nacional de Estadística de Uruguay (y de las fuentes originales que el
INE cita en cada planilla: BHU para la UR, MTSS para el salario mínimo, BROU para las
cotizaciones). Citá siempre «Fuente: INE» y el enlace a la planilla que devuelve `source`. Este
proyecto no está afiliado al INE.

## Desarrollo

```bash
npm install
npm test          # lector de períodos, formatos de planilla y el flujo de cinco pasos
npm run smoke     # flujo completo contra el INE real
npm run catalog   # rearma el catálogo (rastreo + descarga + prueba de cada planilla)
npm run inspect   # MCP Inspector
```

Mantenido por [cambio-uruguay.com](https://cambio-uruguay.com). Issues y PRs bienvenidos,
sobre todo planillas pendientes que valga la pena leer.

## Licencia

MIT. Ver [LICENSE](LICENSE).
