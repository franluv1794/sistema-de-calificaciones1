// Ajusta los reportes justo antes de imprimir para que cada uno quepa
// completo en una hoja y los boletines se repartan de forma pareja.

const MM = 96 / 25.4;

// Área útil de la hoja (tamaño menos márgenes de @page), en mm.
const HOJA_BOLETIN = { ancho: 200, alto: 286, separacion: 3 }; // A4 vertical
const HOJA_ANUAL = { ancho: 269, alto: 205 }; // Carta horizontal

const SELECTOR_ANUAL =
  ".reporte-primaria-anual, .reporte-secundaria-anual, .reporte-politecnico-anual";

const PROPIEDADES = ["width", "height", "zoom", "margin-bottom", "break-after", "page-break-after"];

const fijar = (el: HTMLElement, prop: string, valor: string) =>
  el.style.setProperty(prop, valor, "important");

const saltoDePagina = (el: HTMLElement) => {
  fijar(el, "break-after", "page");
  fijar(el, "page-break-after", "always");
  fijar(el, "margin-bottom", "0");
};

// Reduce el reporte con zoom si no cabe en el alto disponible,
// ensanchándolo antes para que, ya reducido, ocupe todo el ancho.
const escalar = (el: HTMLElement, ancho: number, alto: number) => {
  fijar(el, "width", `${ancho}mm`);
  const altoNatural = el.offsetHeight / MM;
  if (altoNatural <= alto) return;

  let zoom = alto / altoNatural;
  fijar(el, "width", `${ancho / zoom}mm`);
  zoom = Math.min(zoom, alto / (el.offsetHeight / MM));
  fijar(el, "zoom", String(zoom));
};

const ajustarBoletines = (area: HTMLElement) => {
  const boletines = Array.from(area.querySelectorAll<HTMLElement>(".reporte-estudiante"));
  if (boletines.length === 0) return;

  const { ancho, alto, separacion } = HOJA_BOLETIN;
  const altoMax = Math.max(...boletines.map((b) => b.offsetHeight)) / MM;

  if (altoMax > alto) {
    boletines.forEach((b) => {
      escalar(b, ancho, alto);
      saltoDePagina(b);
    });
    return;
  }

  const porPagina = Math.max(1, Math.floor((alto + separacion) / (altoMax + separacion)));
  const altoBoletin = (alto - separacion * (porPagina - 1)) / porPagina;

  boletines.forEach((b, i) => {
    fijar(b, "height", `${altoBoletin}mm`);
    fijar(b, "margin-bottom", `${separacion}mm`);
    if ((i + 1) % porPagina === 0) saltoDePagina(b);
  });
};

const ajustarAnuales = (area: HTMLElement) => {
  area.querySelectorAll<HTMLElement>(SELECTOR_ANUAL).forEach((r) => {
    escalar(r, HOJA_ANUAL.ancho, HOJA_ANUAL.alto);
  });
};

export const prepararImpresion = () => {
  const area = document.getElementById("area-impresion");
  if (!area) return;

  limpiarImpresion();
  area.classList.add("preparado-impresion");
  ajustarBoletines(area);
  ajustarAnuales(area);
};

export const limpiarImpresion = () => {
  const area = document.getElementById("area-impresion");
  if (!area) return;

  area.classList.remove("preparado-impresion");
  area
    .querySelectorAll<HTMLElement>(`.reporte-estudiante, ${SELECTOR_ANUAL}`)
    .forEach((el) => PROPIEDADES.forEach((p) => el.style.removeProperty(p)));
};
