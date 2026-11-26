import api from "../../api/axiosConfig";
import { toast } from "react-toastify";
import { mensajeError } from "../../Componentes/Notificaciones/Notificaciones";
import "../../Styles/RecuperacionCompetencias.css";

/* =====================================================
   Recuperación de competencias (captura directa).
   El backend es la fuente de verdad: aquí solo se decide,
   para la interfaz, si la casilla RP se habilita y su máximo
   mientras el maestro edita notas que aún no ha guardado.
===================================================== */

export const NOTA_MINIMA_APROBATORIA = 70;

export interface CalificacionGuardada {
  nota: string;
  requiereRecuperacion: boolean;
  valorMaximoRecuperacion: number;
  notaRecuperacion: string;
  notaFinal: number | null;
}

export const clave = (idEstudiante: number, idCompetencia: number) =>
  `${idEstudiante}-${idCompetencia}`;

const texto = (valor: unknown) => (valor == null ? "" : String(valor));

// Convierte `calificaciones` de captura-directa en un mapa por estudiante-competencia.
export const leerCalificaciones = (calificaciones: any[]) => {
  const guardadas: Record<string, CalificacionGuardada> = {};

  calificaciones.forEach((n: any) => {
    const idEstudiante = n.idEstudiante ?? n.IdEstudiante;
    const idCompetencia = n.idCompetencia ?? n.IdCompetencia;

    guardadas[clave(idEstudiante, idCompetencia)] = {
      nota: texto(n.nota ?? n.Nota ?? n.promedio ?? n.Promedio),
      requiereRecuperacion: Boolean(n.requiereRecuperacion ?? n.RequiereRecuperacion),
      valorMaximoRecuperacion: Number(n.valorMaximoRecuperacion ?? n.ValorMaximoRecuperacion ?? 0),
      notaRecuperacion: texto(n.notaRecuperacion ?? n.NotaRecuperacion),
      notaFinal: n.notaFinal ?? n.NotaFinal ?? null,
    };
  });

  return guardadas;
};

// Si la nota no ha cambiado se usa lo que dijo el backend; si cambió en pantalla,
// se aplica la regla solo para la interfaz (nota < 70 → máximo 100 − nota).
export const estadoRecuperacion = (
  notaEnPantalla: string,
  guardada?: CalificacionGuardada
) => {
  if (guardada && notaEnPantalla === guardada.nota) {
    return {
      habilitada: guardada.requiereRecuperacion,
      maximo: guardada.valorMaximoRecuperacion,
    };
  }

  if (notaEnPantalla.trim() === "") return { habilitada: false, maximo: 0 };

  const nota = Number(notaEnPantalla);
  const habilitada = nota < NOTA_MINIMA_APROBATORIA;

  return {
    habilitada,
    maximo: habilitada ? Math.round((100 - nota) * 100) / 100 : 0,
  };
};

export const formatoNota = (valor: number) =>
  Number.isInteger(valor) ? String(valor) : valor.toFixed(2).replace(/\.?0+$/, "");

export const esNotaValida = (valor: string, maximo: number) =>
  valor === "" ||
  (/^\d+(\.\d{0,2})?$/.test(valor) && Number(valor) >= 0 && Number(valor) <= maximo);

/* =====================================================
   GUARDAR: primero notas, después recuperaciones
===================================================== */

interface NotaPayload {
  idEstudiante: number;
  idCompetencia: number;
  nota: number;
}

interface RecuperacionPayload {
  idEstudiante: number;
  idCompetencia: number;
  notaRecuperacion: number | null;
}

interface GuardarParams {
  idAsignacionDocente: number;
  idPeriodoPublicacion: number;
  notas: NotaPayload[];
  recuperaciones: RecuperacionPayload[];
}

const mostrarErroresRecuperacion = (mensaje: string, errores: string[]) => {
  toast.error(
    <div>
      <strong>{mensaje}</strong>
      <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
        {errores.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </div>,
    { autoClose: false }
  );
};

// Devuelve true si todo se guardó. Si las notas se guardan pero las
// recuperaciones no, avisa y devuelve false para no perder lo escrito.
export const guardarNotasYRecuperaciones = async ({
  idAsignacionDocente,
  idPeriodoPublicacion,
  notas,
  recuperaciones,
}: GuardarParams) => {
  try {
    const res = await api.put("/CalificacionesCompetenciasPeriodo/guardar-directas", {
      idAsignacionDocente,
      idPeriodoPublicacion,
      notas,
    });

    const eliminadas = Number(res.data?.recuperacionesEliminadas ?? res.data?.RecuperacionesEliminadas ?? 0);
    if (eliminadas > 0) {
      toast.info(
        `Se eliminaron ${eliminadas} ${eliminadas === 1 ? "recuperación" : "recuperaciones"} porque la nota cambió y ya no aplican.`,
        { autoClose: 6000 }
      );
    }
  } catch (error: any) {
    console.error("Error guardando notas directas:", error);
    toast.error(mensajeError(error, "No se pudieron guardar las notas."));
    return false;
  }

  if (!recuperaciones.length) return true;

  try {
    await api.put("/CalificacionesCompetenciasPeriodo/guardar-recuperaciones", {
      idAsignacionDocente,
      idPeriodoPublicacion,
      recuperaciones,
    });
    return true;
  } catch (error: any) {
    console.error("Error guardando recuperaciones:", error);
    const errores = error.response?.data?.errores ?? error.response?.data?.Errores;

    if (Array.isArray(errores) && errores.length) {
      mostrarErroresRecuperacion(
        `Las notas se guardaron, pero ${String(
          error.response.data.mensaje ?? "No se guardó ninguna recuperación."
        ).toLowerCase()}`,
        errores
      );
    } else {
      toast.error(
        `Las notas se guardaron, pero no las recuperaciones: ${mensajeError(error, "error desconocido.")}`
      );
    }
    return false;
  }
};

/* =====================================================
   CELDA: nota + RP + final
===================================================== */

interface CeldaProps {
  etiqueta: string;
  nota: string;
  recuperacion: string;
  guardada?: CalificacionGuardada;
  deshabilitada: boolean;
  onNota: (valor: string) => void;
  onRecuperacion: (valor: string) => void;
}

export const CeldaCompetencia = ({
  etiqueta,
  nota,
  recuperacion,
  guardada,
  deshabilitada,
  onNota,
  onRecuperacion,
}: CeldaProps) => {
  const { habilitada, maximo } = estadoRecuperacion(nota, guardada);
  const sinGuardar =
    nota !== (guardada?.nota ?? "") ||
    (habilitada && recuperacion !== (guardada?.notaRecuperacion ?? ""));
  const excedeMaximo = habilitada && recuperacion !== "" && Number(recuperacion) > maximo;

  return (
    <div className="celda-competencia">
      <input
        aria-label={`Nota de ${etiqueta}`}
        type="number"
        min="0"
        max="100"
        step="0.01"
        placeholder="—"
        value={nota}
        disabled={deshabilitada}
        onChange={(e) => onNota(e.target.value)}
      />

      <label className={`celda-rp ${habilitada ? "activa" : ""}`}>
        <span>RP</span>
        <input
          aria-label={`Recuperación de ${etiqueta}`}
          type="number"
          min="0"
          max={maximo}
          step="0.01"
          placeholder={habilitada ? "0" : "—"}
          value={habilitada ? recuperacion : ""}
          disabled={deshabilitada || !habilitada}
          className={excedeMaximo ? "invalida" : ""}
          onChange={(e) => onRecuperacion(e.target.value)}
        />
        {habilitada && <small>máx. {formatoNota(maximo)}</small>}
      </label>

      <span
        className={`celda-final ${sinGuardar ? "pendiente" : ""}`}
        title={sinGuardar ? "La nota final se actualiza al guardar" : "Nota final (nota + recuperación)"}
      >
        Final: {sinGuardar || guardada?.notaFinal == null ? "—" : formatoNota(Number(guardada.notaFinal))}
      </span>
    </div>
  );
};

// Arma los payloads a partir de lo que hay en pantalla.
// Solo se envían las recuperaciones que cambiaron; vacía → null (borra).
export const armarPayloads = (
  idsEstudiantes: number[],
  idsCompetencias: number[],
  notas: Record<string, string>,
  recuperaciones: Record<string, string>,
  guardadas: Record<string, CalificacionGuardada>
) => {
  const payloadNotas: NotaPayload[] = [];
  const payloadRecuperaciones: RecuperacionPayload[] = [];
  const errores: string[] = [];

  idsEstudiantes.forEach((idEstudiante) =>
    idsCompetencias.forEach((idCompetencia) => {
      const k = clave(idEstudiante, idCompetencia);
      const nota = (notas[k] ?? "").trim();
      if (nota === "") return;

      payloadNotas.push({ idEstudiante, idCompetencia, nota: Number(nota) });

      const { habilitada, maximo } = estadoRecuperacion(nota, guardadas[k]);
      const rp = (recuperaciones[k] ?? "").trim();
      if (!habilitada) return;

      if (rp !== "" && Number(rp) > maximo) {
        errores.push(k);
        return;
      }

      if (rp === (guardadas[k]?.notaRecuperacion ?? "")) return;

      payloadRecuperaciones.push({
        idEstudiante,
        idCompetencia,
        notaRecuperacion: rp === "" ? null : Number(rp),
      });
    })
  );

  return { payloadNotas, payloadRecuperaciones, errores };
};
