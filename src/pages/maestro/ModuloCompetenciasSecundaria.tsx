import { useEffect, useMemo, useState } from "react";

import api from "../../api/axiosConfig";

import { toast } from "react-toastify";

import "../../Styles/ModuloCompetenciasSecundaria.css";
import { confirmar } from "../../Componentes/Notificaciones/Notificaciones";

import {
  CeldaCompetencia,
  armarPayloads,
  clave,
  esNotaValida,
  estadoRecuperacion,
  guardarNotasYRecuperaciones,
  leerCalificaciones,
  type CalificacionGuardada,
} from "./recuperacionCompetencias";

interface Props {

  idAsignacionDocente: number;

  idGrado: number;

  idMateria: number;

  idPeriodo: string;

  estudiantes: any[];

}

interface Competencia {

  idCompetencia: number;

  codigo: string;

  nombre: string;

}

interface Estudiante {

  idEstudiante: number;

  matricula?: string;

  nombres: string;

  apellidos: string;

}

const ModuloCompetenciasSecundaria = ({

  idAsignacionDocente,

  idPeriodo,

}: Props) => {

  const [competencias, setCompetencias] = useState<Competencia[]>([]);

  const [listaEstudiantes, setListaEstudiantes] = useState<Estudiante[]>([]);

  const [notas, setNotas] = useState<Record<string, string>>({});

  const [recuperaciones, setRecuperaciones] = useState<Record<string, string>>({});

  const [guardadas, setGuardadas] = useState<Record<string, CalificacionGuardada>>({});

  const [puedeEditar, setPuedeEditar] = useState(false);

  const [cargando, setCargando] = useState(false);

  const [guardando, setGuardando] = useState(false);

  const [materia, setMateria] = useState("");

  const [periodo, setPeriodo] = useState("");

  const cargarCaptura = async () => {

    if (!idAsignacionDocente || !idPeriodo) return;

    setCargando(true);

    try {

      const res = await api.get(

        "/CalificacionesCompetenciasPeriodo/captura-directa",

        {

          params: {

            idAsignacionDocente,

            idPeriodoPublicacion: Number(idPeriodo),

          },

        }

      );

      const data = res.data;

      const competenciasApi: Competencia[] = (

        data.competencias ?? data.Competencias ?? []

      ).map((c: any) => ({

        idCompetencia: c.idCompetencia ?? c.IdCompetencia,

        codigo: c.codigo ?? c.Codigo ?? "",

        nombre: c.nombre ?? c.Nombre ?? "",

      }));

      const estudiantesApi: Estudiante[] = (

        data.estudiantes ?? data.Estudiantes ?? []

      ).map((e: any) => ({

        idEstudiante: e.idEstudiante ?? e.IdEstudiante,

        matricula: e.matricula ?? e.Matricula ?? "",

        nombres: e.nombres ?? e.Nombres ?? "",

        apellidos: e.apellidos ?? e.Apellidos ?? "",

      }));

      const calificaciones = leerCalificaciones(

        data.calificaciones ?? data.Calificaciones ?? []

      );

      const notasIniciales: Record<string, string> = {};

      const recuperacionesIniciales: Record<string, string> = {};

      Object.entries(calificaciones).forEach(([k, c]) => {

        notasIniciales[k] = c.nota;

        recuperacionesIniciales[k] = c.notaRecuperacion;

      });

      setCompetencias(competenciasApi);

      setListaEstudiantes(
        [...estudiantesApi].sort((a: Estudiante, b: Estudiante) =>
          `${a.apellidos} ${a.nombres}`.localeCompare(`${b.apellidos} ${b.nombres}`, "es", { sensitivity: "base" })
        )
      );

      setNotas(notasIniciales);

      setRecuperaciones(recuperacionesIniciales);

      setGuardadas(calificaciones);

      setPuedeEditar(Boolean(data.puedeEditar ?? data.PuedeEditar));

      setMateria(data.materia ?? data.Materia ?? "");

      setPeriodo(data.periodo ?? data.Periodo ?? "");

    } catch (error: any) {

      console.error("Error cargando captura directa de secundaria:", error);

      toast.error(

        typeof error.response?.data === "string"

          ? error.response.data

          : error.response?.data?.mensaje ??

              "No se pudo cargar la captura directa de competencias."

      );

    } finally {

      setCargando(false);

    }

  };

  useEffect(() => {

    void cargarCaptura();

    // Los identificadores determinan la captura que se carga.

    // eslint-disable-next-line react-hooks/exhaustive-deps

  }, [idAsignacionDocente, idPeriodo]);

  const cantidadNotas = useMemo(

    () => Object.values(notas).filter((valor) => valor.trim() !== "").length,

    [notas]

  );

  const cambiarNota = (

    idEstudiante: number,

    idCompetencia: number,

    valor: string

  ) => {

    if (!esNotaValida(valor, 100)) return;

    setNotas((actuales) => ({

      ...actuales,

      [clave(idEstudiante, idCompetencia)]: valor,

    }));

  };

  const cambiarRecuperacion = (

    idEstudiante: number,

    idCompetencia: number,

    valor: string

  ) => {

    const k = clave(idEstudiante, idCompetencia);

    const { maximo } = estadoRecuperacion(notas[k] ?? "", guardadas[k]);

    if (!esNotaValida(valor, maximo)) return;

    setRecuperaciones((actuales) => ({ ...actuales, [k]: valor }));

  };

  const guardarNotas = async () => {

    if (!puedeEditar) {

      toast.warning("Este período no permite editar calificaciones.");

      return;

    }

    if (!competencias.length || !listaEstudiantes.length) {

      toast.warning("No hay estudiantes o competencias para guardar.");

      return;

    }

    const { payloadNotas, payloadRecuperaciones, errores } = armarPayloads(

      listaEstudiantes.map((e) => e.idEstudiante),

      competencias.map((c) => c.idCompetencia),

      notas,

      recuperaciones,

      guardadas

    );

    if (!payloadNotas.length) {

      toast.warning("Introduce al menos una nota antes de guardar.");

      return;

    }

    if (errores.length) {

      toast.warning(`Hay ${errores.length} recuperación(es) por encima del máximo permitido. Corrígelas antes de guardar.`);

      return;

    }

    setGuardando(true);

    try {

      const ok = await guardarNotasYRecuperaciones({

        idAsignacionDocente,

        idPeriodoPublicacion: Number(idPeriodo),

        notas: payloadNotas,

        recuperaciones: payloadRecuperaciones,

      });

      if (ok) {

        toast.success("Calificaciones de secundaria guardadas correctamente.");

        await cargarCaptura();

      }

    } finally {

      setGuardando(false);

    }

  };
  const publicarCalificaciones = async () => {
  if (!puedeEditar) {
    toast.warning("Este período no permite publicar calificaciones.");
    return;
  }

  const confirmado = await confirmar({
    titulo: "Publicar calificaciones",
    mensaje: "¿Deseas publicar las calificaciones de este período? Los estudiantes podrán verlas.",
    textoConfirmar: "Sí, publicar",
    tipo: "info",
  });

  if (!confirmado) return;

  try {
    setGuardando(true);

    await api.put(
      "/CalificacionesCompetenciasPeriodo/publicar",
      null,
      {
        params: {
          idAsignacionDocente,
          idPeriodoPublicacion: Number(idPeriodo),
        },
      }
    );

    toast.success("Calificaciones publicadas correctamente.");
    await cargarCaptura();
  } catch (error: any) {
    toast.error(
      typeof error.response?.data === "string"
        ? error.response.data
        : error.response?.data?.mensaje ||
          "No se pudieron publicar las calificaciones."
    );
  } finally {
    setGuardando(false);
  }
};

  return (

    <div className="modulo-competencias">


      <div className="modulo-competencias-header">

        <div>

          <h2>Calificaciones directas por competencias</h2>

          <p>{materia}{periodo ? ` · ${periodo}` : ""}</p>

        </div>

        <button

          type="button"

          onClick={() => void cargarCaptura()}

          disabled={cargando || guardando}

        >

          Actualizar

        </button>

      </div>

      {cargando ? (

        <p>Cargando estudiantes y competencias...</p>

      ) : !competencias.length || !listaEstudiantes.length ? (

        <p>No hay estudiantes o competencias configuradas para esta asignación y período.</p>

      ) : (

        <>

          <div className="captura-directa-info">

            <span>Estudiantes: {listaEstudiantes.length}</span>

            <span>Competencias: {competencias.length}</span>

            <span>Notas introducidas: {cantidadNotas}</span>

            <span>{puedeEditar ? "Edición habilitada" : "Solo lectura"}</span>

          </div>

          <div className="tabla-calificaciones-directas-wrapper">

            <table className="tabla-calificaciones-directas">

              <thead>

                <tr>

                  <th>Estudiante</th>

                  {competencias.map((competencia) => (

                    <th

                      key={competencia.idCompetencia}

                      title={competencia.nombre}

                    >

                      <strong>{competencia.codigo}</strong>

                      <small>{competencia.nombre}</small>

                    </th>

                  ))}

                </tr>

              </thead>

              <tbody>

                {listaEstudiantes.map((estudiante, posicion) => (

                  <tr key={estudiante.idEstudiante}>

                    <td>
                      <span className="numero-estudiante">{posicion + 1}</span>

                      <strong>

                        {estudiante.apellidos}, {estudiante.nombres}

                      </strong>

                      {estudiante.matricula && (

                        <small>{estudiante.matricula}</small>

                      )}

                    </td>

                    {competencias.map((competencia) => {

                      const k = clave(estudiante.idEstudiante, competencia.idCompetencia);

                      return (

                        <td key={competencia.idCompetencia}>

                          <CeldaCompetencia

                            etiqueta={`${estudiante.nombres} ${estudiante.apellidos} en ${competencia.codigo}`}

                            nota={notas[k] ?? ""}

                            recuperacion={recuperaciones[k] ?? ""}

                            guardada={guardadas[k]}

                            deshabilitada={!puedeEditar || guardando}

                            onNota={(v) => cambiarNota(estudiante.idEstudiante, competencia.idCompetencia, v)}

                            onRecuperacion={(v) => cambiarRecuperacion(estudiante.idEstudiante, competencia.idCompetencia, v)}

                          />

                        </td>

                      );

                    })}

                  </tr>

                ))}

              </tbody>

            </table>

          </div>

          <p className="captura-directa-ayuda">

            Introduce una nota entre 0 y 100 por competencia. Si la nota es

            menor que 70 se habilita la recuperación (RP), que vale como máximo

            100 − nota. Deja en blanco las notas que todavía no deseas registrar.

          </p>

          <div className="captura-directa-acciones">
            <button
              type="button"
              
                 className="btn-publicar-calificaciones"
              onClick={() => void guardarNotas()}
              disabled={!puedeEditar || guardando}
            >
              {guardando ? "Procesando..." : "Guardar calificaciones"}
            </button>

            <button
              type="button"
               className="btn-publicar-calificaciones"
              onClick={() => void publicarCalificaciones()}
              disabled={!puedeEditar || guardando}
            >
              {guardando ? "Procesando..." : "Publicar calificaciones"}
            </button>
          </div>

        </>

      )}

    </div>

  );

};

export default ModuloCompetenciasSecundaria;
