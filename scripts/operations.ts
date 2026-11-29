// Curated statistical operations of INE Uruguay.
//
// INE publishes no catalogue of operations, so this file is it: one entry per operation, with
// the rule that assigns each published spreadsheet to it. Rules are tried in order and the first
// match wins; `file` is tested against the decoded file URL (INE's folder names are the most
// stable signal), `page` against the gub.uy page the link was found on. A spreadsheet that no
// rule claims lands in an operation named after its page, so nothing INE publishes is dropped.

export interface OperationRule {
  code: string;
  name: string;
  description: string;
  /** gub.uy page with the operation's methodology and downloads. */
  page: string;
  file?: RegExp;
  pageMatch?: RegExp;
}

const P = "https://www.gub.uy/instituto-nacional-estadistica";

export const OPERATIONS: OperationRule[] = [
  {
    code: "IPC",
    name: "Índice de Precios del Consumo (IPC), base octubre 2022 = 100",
    description:
      "Inflación de Uruguay. Índice general y variaciones (mensual, acumulada del año, últimos 12 meses, trimestre, semestre) desde julio de 1937 empalmado; por región (Total país, Montevideo, Interior); por división, grupo, clase, subclase y producto; inflación subyacente, transables y no transables. Mensual.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ipc-base-octubre-2022100`,
    file: /\/IPC\/Base Octubre 2022/i,
  },
  {
    code: "IPC-B10",
    name: "IPC base diciembre 2010 = 100 (serie histórica)",
    description:
      "Índice de Precios del Consumo en la base anterior, de diciembre de 2010 a octubre de 2022: general, rubros, divisiones, grupos y clases, por Total país, Montevideo e Interior. Para períodos recientes usar la operación IPC.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ipc-base-diciembre-2010100`,
    file: /\/IPC\/Base Diciembre 2010/i,
  },
  {
    code: "IPC-B97",
    name: "IPC base marzo 1997 = 100 (serie histórica)",
    description:
      "Índice de Precios del Consumo en base marzo 1997, hasta diciembre de 2010: índice general mensual y anual, variaciones e inflación por rubro.",
    page: `${P}/datos-y-estadisticas/datos/series-historicas-ipc-base-marzo-1997100`,
    file: /\/IPC\/Base Marzo 1997/i,
    pageMatch: /ipc-base-marzo-1997/,
  },
  {
    code: "IMS",
    name: "Índice Medio de Salarios (IMS, IMSN, IMSR), base julio 2008 = 100",
    description:
      "Salarios de Uruguay. Índice medio de salarios nominal y real, total y por sector (privado, público), ramas de actividad del sector privado y subsectores públicos; variaciones mensual, acumulada y en 12 meses. Mensual desde 1968 (empalmado).",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-indice-medio-salarios-ims-base-julio-2008100`,
    file: /\/IMS\/(?!.*(Salario M[ií]nimo|Empalme))/i,
  },
  {
    code: "SMN",
    name: "Salario Mínimo Nacional",
    description:
      "Importe mensual del salario mínimo nacional para mayores de 18 años, en pesos uruguayos, por fecha de vigencia desde diciembre de 1969. Fuente original: MTSS, publicado por el INE.",
    page: `${P}/indice-medio-salarios`,
    file: /Salario M[ií]nimo|IMS Empalme/i,
  },
  {
    code: "ECH-AED",
    name: "Actividad, empleo y desempleo (Encuesta Continua de Hogares)",
    description:
      "Mercado de trabajo. Tasas de actividad, empleo y desempleo (desocupación) por sexo, tramo de edad, región (Total país, Montevideo, Interior urbano, localidades pequeñas y rural), departamento, nivel educativo y rama; subempleo y no registro. Mensual, trimestre móvil y anual, desde 2004/2006.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-actividad-empleo-desempleo`,
    file: /\/ECH\/Series hist[oó]ricas\/Actividad/i,
    pageMatch: /actividad-empleo-desempleo/,
  },
  {
    code: "ECH-ING",
    name: "Ingresos de las personas y los hogares (Encuesta Continua de Hogares)",
    description:
      "Ingreso medio y mediano de los hogares y de las personas (con y sin valor locativo), per cápita, por región y quintil, en pesos corrientes y constantes; ingreso de los ocupados. Anual, semestral y trimestre móvil.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ech-ingresos-personas-hogares`,
    file: /\/ECH\/Series hist[oó]ricas\/Ingresos/i,
    pageMatch: /ech-ingresos/,
  },
  {
    code: "POBREZA",
    name: "Líneas de pobreza e indigencia y Canasta Básica Alimentaria (metodología 2017)",
    description:
      "Valor mensual per cápita de la Canasta Básica Alimentaria (CBA, línea de indigencia) y de la línea de pobreza, por región (Montevideo, Interior urbano, rural disperso), en pesos uruguayos. Mensual.",
    page: `${P}/pobreza`,
    file: /\/ECH\/Series hist[oó]ricas\/Pobreza/i,
  },
  {
    code: "IAI-ALQ",
    name: "Indicadores de Actividad Inmobiliaria: alquileres",
    description:
      "Alquiler promedio y mediano y cantidad de contratos nuevos de alquiler, por barrio de Montevideo, departamento, localidad y tipo de vivienda (apartamento, casa), con y sin garantía, en pesos uruguayos. Mensual desde 2019.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-indicadores-actividad-inmobiliaria-iai-alquileres`,
    pageMatch: /iai-alquileres/,
  },
  {
    code: "IAI-CV",
    name: "Indicadores de Actividad Inmobiliaria: compraventa",
    description:
      "Inscripciones de compraventa de inmuebles por departamento y tipo de movimiento, altas de compraventa y mediana del precio por región. Mensual desde 2017.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-indicadores-actividad-inmobiliaria-iai-compra-venta`,
    pageMatch: /iai-compra-venta/,
  },
  {
    code: "ICCV",
    name: "Índice de Costo de la Construcción de Vivienda (ICCV), base junio 2023 = 100",
    description:
      "Costo de construir vivienda en Uruguay: índice general y por componente (materiales, mano de obra, gastos generales) y rubro de obra, con series empalmadas desde 1999. Mensual.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-indice-costo-construccion-vivienda-iccv-base`,
    file: /\/ICC\/.*B(ase)?\s*(Junio )?2023|ICC C\d B23/i,
    pageMatch: /iccv-base/,
  },
  {
    code: "ICC-B99",
    name: "Índice de Costo de la Construcción (ICC), base diciembre 1999 = 100 (serie histórica)",
    description: "Índice de Costo de la Construcción en la base anterior: general, variaciones, materiales y mano de obra. Mensual.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-indice-costo-construccion-icc-base-diciembre-1999100`,
    pageMatch: /icc-base-diciembre-1999/,
    file: /B99/i,
  },
  {
    code: "ICCV-MET",
    name: "ICCV: recálculos y tablas metodológicas",
    description: "Series recalculadas del costo de la construcción por rubro de obra y tablas de apoyo metodológico publicadas con el ICCV.",
    page: `${P}/indice-costo-construccion`,
    pageMatch: /^\/instituto-nacional-estadistica\/indice-costo-construccion$/,
  },
  {
    code: "IVFC",
    name: "Índice de Volumen Físico de la Construcción de Viviendas (IVFC), base 1990 = 100",
    description: "Volumen físico de la construcción de viviendas nuevas, valor bruto de producción y precio del metro cuadrado. Semestral.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-indice-volumen-fisico-construccion-viviendas-ivfc`,
    pageMatch: /ivfc/,
  },
  {
    code: "IVFIM",
    name: "Índice de Volumen Físico de la Industria Manufacturera (IVFIM), base 2018 = 100",
    description:
      "Producción industrial de Uruguay: índices de volumen físico (IVF), personal ocupado (IPO), horas trabajadas (IHT) y productividad (IPP) por división, agrupación y clase de actividad (CIIU Rev. 4), con y sin refinería. Mensual desde 2018.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ivfim-base-2018100`,
    pageMatch: /ivfim-base-2018/,
  },
  {
    code: "IVFIM-B06",
    name: "IVFIM base 2006 = 100 (serie histórica)",
    description: "Índices de volumen físico, personal ocupado, horas trabajadas y productividad de la industria manufacturera, base 2006. Mensual 2006–2021.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ivfim-base-2006100`,
    pageMatch: /ivfim-base-2006/,
  },
  {
    code: "IVFIM-B02",
    name: "IVFIM base 2002 = 100 (serie histórica)",
    description: "Índices de la industria manufacturera en base 2002, por división y agrupación. Mensual.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ivfim-base-2002100`,
    pageMatch: /ivfim-base-2002/,
  },
  {
    code: "IVFIM-B88",
    name: "IVFIM base 1988 = 100 (serie histórica)",
    description: "Índices de la industria manufacturera en base 1988 (Encuesta Industrial Trimestral). Mensual 1993–2003.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ivfim-base-1988100`,
    pageMatch: /ivfim-base-1988/,
  },
  {
    code: "IPPN",
    name: "Índice de Precios al Productor de Productos Nacionales (IPPN), base octubre 2024 = 100",
    description: "Precios mayoristas de la producción nacional: nivel general, por sección, división y agrupación, destino plaza y exportación. Mensual.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ippn-base-octubre-2024100`,
    pageMatch: /ippn-base-octubre-2024/,
  },
  {
    code: "IPPN-B10",
    name: "IPPN base marzo 2010 = 100 (serie histórica)",
    description: "Índice de Precios al Productor de Productos Nacionales en base marzo 2010: general, variaciones y divisiones. Mensual.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ippn-base-marzo-2010100`,
    pageMatch: /ippn-base-marzo-2010/,
  },
  {
    code: "UI",
    name: "Unidad Indexada (UI)",
    description: "Valor diario de la Unidad Indexada en pesos uruguayos desde junio de 2002 (se publica por adelantado hasta el mes siguiente). Se ajusta por el IPC.",
    page: `${P}/unidad-indexada`,
    file: /\/UI\//,
  },
  {
    code: "UP",
    name: "Unidad Previsional (UP)",
    description: "Valor diario de la Unidad Previsional en pesos uruguayos desde abril de 2018. Se ajusta por el Índice Medio de Salarios Nominal.",
    page: `${P}/unidad-previsional`,
    file: /\/UP\//,
  },
  {
    code: "BPC",
    name: "Base de Prestaciones y Contribuciones (BPC)",
    description: "Valor de la BPC en pesos uruguayos por fecha de vigencia desde 2005 (Ley 17.856).",
    page: `${P}/datos-y-estadisticas`,
    file: /\/BPC\//,
  },
  {
    code: "UR",
    name: "Unidad Reajustable (UR)",
    description: "Valor mensual de la Unidad Reajustable en pesos uruguayos desde septiembre de 1968 (fuente BHU).",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-ur-ura-coeficiente-alquileres`,
    pageMatch: /series-historicas-ur-ura/,
  },
  {
    code: "URA",
    name: "Unidad Reajustable de Alquileres (URA)",
    description: "Valor mensual de la Unidad Reajustable de Alquileres en pesos uruguayos desde diciembre de 1979.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-unidad-reajustable-alquileres-ura`,
    pageMatch: /unidad-reajustable-alquileres-ura/,
  },
  {
    code: "CAA",
    name: "Coeficiente de ajuste de alquileres",
    description: "Coeficiente mensual para el reajuste anual de los alquileres (Ley 14.219), según la variación del IPC y del IMS.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-coeficiente-ajuste-alquileres`,
    pageMatch: /coeficiente-ajuste-alquileres/,
  },
  {
    code: "COTIZ",
    name: "Cotizaciones al público de las principales monedas (BROU)",
    description: "Cotización diaria de compra y venta al público del BROU desde octubre de 2001: dólar, dólar eBROU, euro, peso argentino y real.",
    page: `${P}/datos-y-estadisticas/estadisticas/series-historicas-cotizacion%20monedas`,
    pageMatch: /cotizacion/,
  },
  {
    code: "EEE",
    name: "Encuesta de Expectativas Empresariales",
    description: "Expectativas de las empresas industriales sobre producción, ventas, exportaciones, precios y empleo. Mensual.",
    page: `${P}/encuesta-expectativas-empresariales`,
    pageMatch: /expectativas-empresariales/,
  },
  {
    code: "PROY",
    name: "Estimaciones y proyecciones de población, revisión 2025",
    description:
      "Población de Uruguay proyectada por sexo y edad simple 2024–2070 (departamentos 2024–2045), indicadores de crecimiento (nacimientos, defunciones, migración) y de estructura (envejecimiento, dependencia), tablas de mortalidad.",
    page: `${P}/proyeccionesrev2025`,
    pageMatch: /proyeccionesrev2025|estimaciones2025|estimaciones_proyecciones/,
    file: /Revisi[oó]n 2025|proyecci[oó]n revisi[oó]n 2025/i,
  },
  {
    code: "DEMO",
    name: "Indicadores demográficos",
    description: "Fecundidad (tasa global, edad media de la madre), mortalidad infantil y otros indicadores demográficos. Anual.",
    page: `${P}/indicadorfecundidad`,
    pageMatch: /indicadorfecundidad|indicadoresmortalidad|indicadores-demograficos/,
  },
  {
    code: "VITALES",
    name: "Estadísticas vitales",
    description: "Nacimientos, defunciones, matrimonios y divorcios registrados.",
    page: `${P}/datos-y-estadisticas/estadisticas/estadisticas-vitales-0`,
    pageMatch: /estadisticas-vitales/,
  },
  {
    code: "CENSOS",
    name: "Cuadros censales comparativos (1852–2023)",
    description: "Población, viviendas y hogares por departamento, sexo y localidad en los censos nacionales.",
    page: `${P}/datos-y-estadisticas/estadisticas/cuadros-censales-comparativos`,
    pageMatch: /cuadros-censales|localidades-censales/,
  },
  {
    code: "ENERGIA",
    name: "Energía, gas y agua (anuario estadístico)",
    description: "Abastecimiento y consumo de energía por fuente, energía eléctrica generada y facturada, gas y agua potable. Anual.",
    page: `${P}/datos-y-estadisticas/estadisticas/energia-gas-agua`,
    pageMatch: /energia-gas-agua/,
  },
  {
    code: "TURISMO",
    name: "Turismo (anuario estadístico)",
    description: "Visitantes ingresados por nacionalidad, motivo y zona de destino; ingresos y egresos de divisas por turismo. Anual.",
    page: `${P}/datos-y-estadisticas/estadisticas/turismo`,
    pageMatch: /turismo/,
  },
  {
    code: "PERMISOS",
    name: "Permisos de construcción (anuario estadístico)",
    description: "Superficie y número de permisos de construcción otorgados, por tipo de obra. Anual.",
    page: `${P}/datos-y-estadisticas/estadisticas/permisos-construccion`,
    pageMatch: /permisos-construccion/,
  },
  {
    code: "DIRECTORIO",
    name: "Directorio de Empresas y Establecimientos",
    description: "Empresas y entidades jurídicas con actividad económica por tramo de personal ocupado y división de actividad. Un cuadro por año.",
    page: `${P}/datos-y-estadisticas/estadisticas/directorio-empresas-establecimientos`,
    pageMatch: /directorio-empresas/,
  },
];

/** Extra spreadsheets INE publishes on pages the crawler cannot reach. */
export const SEEDS: { url: string; page: string }[] = [
  {
    url: "https://www5.ine.gub.uy/documents/DemografíayEESS/SERIES Y OTROS/ECH/Series históricas/Pobreza/CBA_LP_LI M2017.xls",
    page: "/instituto-nacional-estadistica/pobreza",
  },
];

/** gub.uy pages the crawler starts from (the sitemap does not list the statistics pages). */
export const START_PAGES = [
  "/instituto-nacional-estadistica/estadisticas",
  "/instituto-nacional-estadistica/tematica/series",
  "/instituto-nacional-estadistica/datos-y-estadisticas",
  "/instituto-nacional-estadistica/visualizadores",
  "/instituto-nacional-estadistica/estadisticas-economicas",
  "/instituto-nacional-estadistica/estadisticas-sociodemograficas",
  "/instituto-nacional-estadistica/indice-precios-consumo",
  "/instituto-nacional-estadistica/encuesta-continua-hogares",
  "/instituto-nacional-estadistica/pobreza",
  "/instituto-nacional-estadistica/indice-medio-salarios",
  "/instituto-nacional-estadistica/indice-volumen-fisico-industria-manufacturera",
  "/instituto-nacional-estadistica/indice-costo-construccion",
  "/instituto-nacional-estadistica/indice-precios-productor-productos-nacionales",
  "/instituto-nacional-estadistica/indicadores-alquileres-compraventa",
  "/instituto-nacional-estadistica/unidad-indexada",
  "/instituto-nacional-estadistica/unidad-previsional",
  "/instituto-nacional-estadistica/encuesta-expectativas-empresariales",
  "/instituto-nacional-estadistica/indice-volumen-fisico-construccion-viviendas-nuevas",
  "/instituto-nacional-estadistica/estimaciones_proyecciones",
  "/instituto-nacional-estadistica/unidad_demografia",
];
