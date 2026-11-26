import { useEffect, useMemo, useRef, useState } from "react";
import api from "../../api/axiosConfig";
import { toast } from "react-toastify";
import { Pencil, Trash2 } from "lucide-react";
import "../../Styles/ModuloRA.css";
import { confirmar, mensajeError } from "../../Componentes/Notificaciones/Notificaciones";

interface Props {
  idAsignacionDocente: number;
  estudiantes: any[];
}

interface RA {
  idResultadoAprendizaje: number;
  codigo: string;
  nombre: string;
  valorMaximo: number;
}

interface ActividadRA {
  idActividadCompetencia: number;
  idResultadoAprendizaje: number;
  ra: string;
  nombre: string;
}

interface EstadoRA {
  calculadas: number;
  publicadas: number;
  ultimoCalculo: string | null;
  ultimaPublicacion: string | null;
  calificaciones: {
    idEstudiante: number;
    notaFinal: number;
    publicada: boolean;
  }[];
}

const claveNota = (idActividad: number, idEstudiante: number) =>
  `${idActividad}-${idEstudiante}`;

// Los errores 400/403/404 llegan como texto plano; el 403 (Forbid) llega vacío.
const errorRA = (error: any, porDefecto: string) =>
  error?.response?.status === 403
    ? "No tienes permiso para modificar esta asignación."
    : mensajeError(error, porDefecto);

const formatearFecha = (fecha: string | null) =>
  fecha
    ? new Date(fecha).toLocaleString("es-DO", { dateStyle: "short", timeStyle: "short" })
    : null;

const ModuloRA = ({
  idAsignacionDocente,
  estudiantes,
}: Props) => {
  const [ras, setRas] = useState<RA[]>([]);
  const [actividades, setActividades] = useState<
    ActividadRA[]
  >([]);

  const [nombreRA, setNombreRA] = useState("");
  const [valorMaximo, setValorMaximo] = useState("");
  const [codigoRA, setCodigoRA] = useState("");
  const [aplicarATodos, setAplicarATodos] = useState(true);
  const [raEditando, setRaEditando] = useState<RA | null>(null);

  const [idRA, setIdRA] = useState("");
  const [nombreActividad, setNombreActividad] =
    useState("");

  // Notas en pantalla y las que hay guardadas en el backend (para saber qué cambió).
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [originales, setOriginales] = useState<Record<string, string>>({});
  const originalesRef = useRef<Record<string, string>>({});
  const [notasCargadas, setNotasCargadas] = useState(false);
  const [guardando, setGuardando] = useState(false);

  // Estado del cálculo RA (GET /CalificacionesRA/asignacion/{id}).
  const [estadoRA, setEstadoRA] = useState<EstadoRA | null>(null);

  // Edición / eliminación de actividades.
  const [actividadEditando, setActividadEditando] = useState<{
    id: number;
    nombre: string;
    idResultadoAprendizaje: string;
  } | null>(null);
  const [procesandoActividad, setProcesandoActividad] = useState<number | null>(null);

  const [total, setTotal] = useState(0);
  const [faltante, setFaltante] = useState(100);

  const [raSeleccionado, setRaSeleccionado] =
    useState<number | null>(null);

  const [busqueda, setBusqueda] = useState("");

  /* =====================================================
     ESTUDIANTES: ORDEN POR APELLIDO Y FILTRO
  ===================================================== */

  const normalizar = (texto: string) =>
    texto
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .trim();

  const estudiantesOrdenados = useMemo(
    () =>
      [...estudiantes].sort(
        (a, b) =>
          (a.apellidos ?? "").localeCompare(b.apellidos ?? "", "es", { sensitivity: "base" }) ||
          (a.nombres ?? "").localeCompare(b.nombres ?? "", "es", { sensitivity: "base" })
      ),
    [estudiantes]
  );

  const estudiantesVisibles = useMemo(() => {
    const termino = normalizar(busqueda);
    if (!termino) return estudiantesOrdenados;

    return estudiantesOrdenados.filter((e) =>
      normalizar(
        `${e.apellidos ?? ""} ${e.nombres ?? ""} ${e.nombres ?? ""} ${e.apellidos ?? ""} ${e.matricula ?? ""}`
      ).includes(termino)
    );
  }, [estudiantesOrdenados, busqueda]);

  /* =====================================================
     CARGAR RA
  ===================================================== */

  const cargarRA = async () => {
    try {
      const res = await api.get(
        `/ResultadosAprendizaje/asignacion/${idAsignacionDocente}`
      );

      const resultados = res.data.resultados ?? [];

      setRas(resultados);
      setTotal(res.data.total ?? 0);
      setFaltante(res.data.faltante ?? 100);

      if (
        resultados.length > 0 &&
        raSeleccionado === null
      ) {
        setRaSeleccionado(
          resultados[0].idResultadoAprendizaje
        );
      }
    } catch (error: any) {
      console.error(
        "Error cargando RA:",
        error
      );

      toast.error(
        "No se pudieron cargar los Resultados de Aprendizaje."
      );
    }
  };

  /* =====================================================
     CARGAR ACTIVIDADES
  ===================================================== */

  const cargarActividades = async () => {
    try {
      const res = await api.get(
        `/ActividadesCompetencias/ra/asignacion/${idAsignacionDocente}`
      );

      setActividades(res.data);
    } catch (error: any) {
      console.error(
        "Error cargando actividades:",
        error
      );

      toast.error(
        "No se pudieron cargar las actividades."
      );
    }
  };

  

  /* =====================================================
     CARGAR NOTAS
     conservarCambios: mantiene lo que el usuario escribió
     y aún no guardó (p. ej. al crear o eliminar una actividad).
  ===================================================== */

  const cargarNotas = async (conservarCambios = true) => {
    // Mientras carga no se permite guardar: se mandaría null y se borrarían notas.
    setNotasCargadas(false);

    try {
      const nuevasNotas: Record<string, string> = {};

      const respuestas = await Promise.all(
        actividades.map((actividad) =>
          api.get(
            `/NotasCompetencias/actividad/${actividad.idActividadCompetencia}`
          )
        )
      );

      respuestas.forEach((res, index) => {
        const actividad = actividades[index];

        (res.data ?? []).forEach((nota: any) => {
          nuevasNotas[claveNota(actividad.idActividadCompetencia, nota.idEstudiante)] =
            String(nota.nota);
        });
      });

      const anteriores = originalesRef.current;
      originalesRef.current = nuevasNotas;
      setOriginales(nuevasNotas);

      setNotas((prev) => {
        if (!conservarCambios) return nuevasNotas;

        const combinadas = { ...nuevasNotas };
        const idsVigentes = new Set(actividades.map((a) => String(a.idActividadCompetencia)));

        Object.entries(prev).forEach(([k, valor]) => {
          const editada = valor !== (anteriores[k] ?? "");
          if (editada && idsVigentes.has(k.split("-")[0])) combinadas[k] = valor;
        });

        return combinadas;
      });

      setNotasCargadas(true);
    } catch (error: any) {
      console.error("Error cargando notas:", error);
      setNotasCargadas(false);
      toast.error("No se pudieron cargar las notas guardadas.");
    }
  };

  /* =====================================================
     ESTADO DEL CÁLCULO RA
  ===================================================== */

  const cargarEstado = async () => {
    try {
      const res = await api.get(`/CalificacionesRA/asignacion/${idAsignacionDocente}`);
      setEstadoRA(res.data);
    } catch (error: any) {
      console.error("Error cargando estado RA:", error);
    }
  };

  /* =====================================================
     CARGAR DATOS
  ===================================================== */
  useEffect(() => {
    cargarRA();
    cargarActividades();
    cargarEstado();
  }, [idAsignacionDocente]);

  // Solo se recargan las notas cuando cambia el conjunto de actividades
  // (no al renombrar o mover una actividad de RA).
  const idsActividades = actividades
    .map((a) => a.idActividadCompetencia)
    .sort((a, b) => a - b)
    .join(",");

  useEffect(() => {
    cargarNotas();
  }, [idsActividades]);

  /* =====================================================
     CAMBIOS SIN GUARDAR
  ===================================================== */

  const cambiosPendientes = useMemo(() => {
    const claves = new Set([...Object.keys(notas), ...Object.keys(originales)]);
    let cantidad = 0;
    claves.forEach((k) => {
      if ((notas[k] ?? "").trim() !== (originales[k] ?? "")) cantidad++;
    });
    return cantidad;
  }, [notas, originales]);

  const hayCambios = cambiosPendientes > 0;

  useEffect(() => {
    if (!hayCambios) return;

    const alSalir = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    // Enlaces del menú (navegación interna): pedir confirmación antes de salir.
    const alHacerClic = (e: MouseEvent) => {
      const enlace = (e.target as HTMLElement)?.closest?.("a[href]");
      if (!enlace || enlace.getAttribute("target") === "_blank") return;

      if (!window.confirm("Tienes notas sin guardar. ¿Salir de todos modos?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener("beforeunload", alSalir);
    document.addEventListener("click", alHacerClic, true);

    return () => {
      window.removeEventListener("beforeunload", alSalir);
      document.removeEventListener("click", alHacerClic, true);
    };
  }, [hayCambios]);

  /* =====================================================
     CREAR / EDITAR RA
  ===================================================== */

  const limpiarFormularioRA = () => {
    setRaEditando(null);
    setCodigoRA("");
    setNombreRA("");
    setValorMaximo("");
    setAplicarATodos(true);
  };

  const iniciarEdicionRA = (ra: RA) => {
    setRaEditando(ra);
    setCodigoRA(ra.codigo);
    setNombreRA(ra.nombre);
    setValorMaximo(String(ra.valorMaximo));
    setAplicarATodos(true);

    document
      .querySelector(".ra-form")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // Resume en qué otros cursos se aplicó (u omitió) el cambio.
  const avisarOtrosCursos = (data: any) => {
    const aplicados: any[] = data?.aplicadoEn ?? [];
    const omitidos: any[] = data?.omitidos ?? [];

    if (aplicados.length > 0) {
      toast.info(
        `También se aplicó en: ${aplicados.map((a) => a.curso).join(", ")}.`
      );
    }

    if (omitidos.length > 0) {
      toast.warning(
        `No se aplicó en: ${omitidos
          .map((o) => `${o.curso} (${o.motivo})`)
          .join(", ")}`
      );
    }
  };

  const guardarRA = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    const valor = Number(valorMaximo);

    if (raEditando && !codigoRA.trim()) {
      toast.warning("Escribe el código del RA.");
      return;
    }

    if (!nombreRA.trim()) {
      toast.warning("Escribe el nombre del RA.");
      return;
    }

    if (isNaN(valor) || valor <= 0) {
      toast.warning("El valor debe ser mayor que 0.");
      return;
    }

    try {
      if (raEditando) {
        const cuerpo = {
          codigo: codigoRA.trim(),
          nombre: nombreRA.trim(),
          valorMaximo: valor,
          aplicarATodos,
        };
        const url = `/ResultadosAprendizaje/${raEditando.idResultadoAprendizaje}`;

        let res;

        try {
          res = await api.put(url, cuerpo);
        } catch (error: any) {
          // 409: hay estudiantes con notas acumuladas por encima del nuevo valor.
          if (error?.response?.status !== 409) throw error;

          const conflictos: any[] = error.response.data?.conflictos ?? [];
          const detalle = conflictos
            .map(
              (c) =>
                `${c.curso} – ${c.codigo}: ` +
                (c.estudiantes ?? [])
                  .map((s: any) => `${s.estudiante} (${s.notaAcumulada})`)
                  .join(", ")
            )
            .join("\n");

          const ok = await confirmar({
            tipo: "advertencia",
            titulo: "Hay notas por encima del nuevo valor",
            mensaje:
              `${mensajeError(error, "")}\n\n${detalle}`.trim(),
            textoConfirmar: "Guardar de todos modos",
            textoCancelar: "Cancelar",
          });

          if (!ok) return;

          res = await api.put(`${url}?confirmar=true`, cuerpo);
        }

        limpiarFormularioRA();
        await cargarRA();
        toast.success("Resultado de aprendizaje actualizado.");
        avisarOtrosCursos(res.data);
        return;
      }

      const res = await api.post(
        `/ResultadosAprendizaje/asignacion/${idAsignacionDocente}`,
        {
          nombre: nombreRA.trim(),
          valorMaximo: valor,
          aplicarATodos,
        }
      );

      limpiarFormularioRA();

      await cargarRA();

      toast.success(
        "Resultado de aprendizaje creado."
      );
      avisarOtrosCursos(res.data);
    } catch (error: any) {
      toast.error(
        mensajeError(
          error,
          raEditando ? "Error al editar RA." : "Error al crear RA."
        )
      );
    }
  };

  /* =====================================================
     CREAR ACTIVIDAD
  ===================================================== */

  const crearActividad = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (total !== 100) {
      toast.warning("Primero debes completar los RA hasta llegar a 100 puntos.");
      return;
    }

    if (!idRA) {
      toast.warning("Seleccione un Resultado de Aprendizaje.");
      return;
    }

    if (!nombreActividad.trim()) {
      toast.warning("Escribe el nombre de la actividad.");
      return;
    }

    try {
      await api.post(
        "/ActividadesCompetencias/ra",
        {
          idAsignacionDocente,

          idResultadoAprendizaje:
            Number(idRA),

          nombre: nombreActividad,
        }
      );

      setIdRA("");
      setNombreActividad("");

      await cargarActividades();

      toast.success(
        "Actividad creada correctamente."
      );
    } catch (error: any) {
      toast.error(
        mensajeError(error, "Error al crear actividad.")
      );
    }
  };

  /* =====================================================
     RA ACTUAL
  ===================================================== */

  const raActual = ras.find(
    (ra) =>
      ra.idResultadoAprendizaje ===
      raSeleccionado
  );

  /* =====================================================
     ACTIVIDADES DEL RA ACTUAL
  ===================================================== */

  const actividadesActuales =
    useMemo(() => {
      if (!raSeleccionado) {
        return [];
      }

      return actividades.filter(
        (actividad) =>
          actividad.idResultadoAprendizaje ===
          raSeleccionado
      );
    }, [
      actividades,
      raSeleccionado,
    ]);

  /* =====================================================
     OBTENER SUMA DEL ESTUDIANTE EN EL RA
  ===================================================== */

  const obtenerTotalEstudiante = (
    idEstudiante: number,
    excluirActividad?: number
  ) => {
    return actividadesActuales.reduce(
      (total, actividad) => {

        if (
          actividad.idActividadCompetencia ===
          excluirActividad
        ) {
          return total;
        }

        const key =
          `${actividad.idActividadCompetencia}-${idEstudiante}`;

        const valor = Number(notas[key]);

        if (isNaN(valor)) {
          return total;
        }

        return total + valor;
      },
      0
    );
  };

 

  const obtenerMaximoDisponible = (
    idEstudiante: number,
    idActividad: number
  ) => {
    if (!raActual) {
      return 100;
    }

    const totalOtrasActividades =
      obtenerTotalEstudiante(
        idEstudiante,
        idActividad
      );

    return Math.max(
      0,
      raActual.valorMaximo -
        totalOtrasActividades
    );
  };

  /* =====================================================
     CAMBIAR NOTA
  ===================================================== */
const cambiarNota = (
  idActividadCompetencia: number,
  idEstudiante: number,
  valor: string
) => {

  const key =
    `${idActividadCompetencia}-${idEstudiante}`;

  if (valor === "") {

    setNotas((prev) => ({
      ...prev,
      [key]: "",
    }));

    return;
  }

  const numero = Number(valor);

  if (isNaN(numero) || numero < 0 || numero > 100) {
    toast.warning("La nota debe estar entre 0 y 100.");
    return;
  }

  const maximo =
    obtenerMaximoDisponible(
      idEstudiante,
      idActividadCompetencia
    );

  if (numero > maximo) {

    toast.warning(
      `La nota máxima disponible es ${maximo} puntos.`
    );

    return;
  }

  setNotas((prev) => ({
    ...prev,
    [key]: valor,
  }));
};


  /* =====================================================
     GUARDAR (todas las casillas) Y CALCULAR
     POST /CalificacionesRA/guardar-y-calcular
     Se envían todas las actividades × todos los estudiantes;
     casilla vacía → null (el backend borra esa nota).
  ===================================================== */

  const guardarTodo = async () => {
    if (!notasCargadas) {
      toast.warning("Espera a que terminen de cargar las notas.");
      return;
    }

    const payload: { idActividadCompetencia: number; idEstudiante: number; nota: number | null }[] = [];
    let invalidas = 0;

    actividades.forEach((actividad) =>
      estudiantes.forEach((estudiante) => {
        const texto = (notas[claveNota(actividad.idActividadCompetencia, estudiante.idEstudiante)] ?? "").trim();
        const nota = texto === "" ? null : Number(texto);

        if (nota !== null && (isNaN(nota) || nota < 0 || nota > 100)) invalidas++;

        payload.push({
          idActividadCompetencia: actividad.idActividadCompetencia,
          idEstudiante: estudiante.idEstudiante,
          nota,
        });
      })
    );

    if (invalidas > 0) {
      toast.warning(`Hay ${invalidas} nota(s) fuera del rango 0 a 100. Corrígelas antes de guardar.`);
      return;
    }

    if (!payload.length) {
      toast.info("No hay actividades ni estudiantes para guardar.");
      return;
    }

    setGuardando(true);

    try {
      const res = await api.post("/CalificacionesRA/guardar-y-calcular", {
        idAsignacionDocente,
        notas: payload,
      });

      const data = res.data ?? {};

      if (data.calculado) {
        toast.success(data.mensaje ?? "Notas guardadas y calculadas.", { autoClose: 4000 });
      } else {
        // Las notas sí se guardaron; solo falló el cálculo (p. ej. los RA no suman 100).
        toast.warning(data.mensaje ?? "Notas guardadas, pero no se pudo calcular la nota RA.", {
          autoClose: 7000,
        });
      }

      if (Number(data.cambiosEnPublicadas) > 0) {
        toast.info(
          `Se actualizaron ${data.cambiosEnPublicadas} nota(s) RA que ya estaban publicadas.`,
          { autoClose: 7000 }
        );
      }

      await Promise.all([cargarNotas(false), cargarEstado()]);
    } catch (error: any) {
      console.error("Error guardando notas RA:", error);
      toast.error(errorRA(error, "No se pudieron guardar las notas."));
    } finally {
      setGuardando(false);
    }
  };

  /* =====================================================
     EDITAR ACTIVIDAD
     PUT /ActividadesCompetencias/ra/{id}
  ===================================================== */

  const avisarRecalculo = (data: any) => {
    if (data?.recalculado) {
      toast.info(data.mensajeCalculo ?? "Las notas RA se recalcularon.", { autoClose: 5000 });
    } else if (data?.mensajeCalculo) {
      toast.warning(data.mensajeCalculo, { autoClose: 7000 });
    }
  };

  const iniciarEdicionActividad = (actividad: ActividadRA) =>
    setActividadEditando({
      id: actividad.idActividadCompetencia,
      nombre: actividad.nombre,
      idResultadoAprendizaje: String(actividad.idResultadoAprendizaje),
    });

  const guardarActividad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actividadEditando) return;

    const nombre = actividadEditando.nombre.trim();

    if (!nombre) {
      toast.warning("El nombre de la actividad es obligatorio.");
      return;
    }

    setProcesandoActividad(actividadEditando.id);

    try {
      const res = await api.put(`/ActividadesCompetencias/ra/${actividadEditando.id}`, {
        nombre,
        idResultadoAprendizaje: Number(actividadEditando.idResultadoAprendizaje),
      });

      toast.success(res.data?.mensaje ?? "Actividad actualizada correctamente.");
      avisarRecalculo(res.data);

      setActividadEditando(null);
      await cargarActividades();
      if (res.data?.recalculado) await cargarEstado();
    } catch (error: any) {
      toast.error(errorRA(error, "No se pudo actualizar la actividad."));
    } finally {
      setProcesandoActividad(null);
    }
  };

  /* =====================================================
     ELIMINAR ACTIVIDAD
     DELETE /ActividadesCompetencias/ra/{id}
     409 → tiene notas → confirmar → ?confirmar=true
  ===================================================== */

  const eliminarActividad = async (actividad: ActividadRA) => {
    const ok = await confirmar({
      tipo: "peligro",
      titulo: "Eliminar actividad",
      mensaje: `¿Eliminar la actividad "${actividad.nombre}"? Esta acción es definitiva.`,
      textoConfirmar: "Eliminar",
      textoCancelar: "Cancelar",
    });

    if (!ok) return;

    const url = `/ActividadesCompetencias/ra/${actividad.idActividadCompetencia}`;
    setProcesandoActividad(actividad.idActividadCompetencia);

    try {
      let res;

      try {
        res = await api.delete(url);
      } catch (error: any) {
        if (error?.response?.status !== 409) throw error;

        const cantidad = error.response.data?.notas ?? 0;

        const confirmado = await confirmar({
          tipo: "peligro",
          titulo: "La actividad tiene notas",
          mensaje: `Esta actividad tiene ${cantidad} nota(s). Si la eliminas se borrarán también. ¿Continuar?`,
          textoConfirmar: "Eliminar actividad y notas",
          textoCancelar: "Cancelar",
        });

        if (!confirmado) return;

        res = await api.delete(`${url}?confirmar=true`);
      }

      const eliminadas = Number(res.data?.notasEliminadas ?? 0);
      toast.success(
        `${res.data?.mensaje ?? "Actividad eliminada correctamente."}` +
          (eliminadas > 0 ? ` Se borraron ${eliminadas} nota(s).` : "")
      );
      avisarRecalculo(res.data);

      if (actividadEditando?.id === actividad.idActividadCompetencia) setActividadEditando(null);

      // Al cambiar las actividades se recargan también las notas (efecto de idsActividades).
      await Promise.all([cargarActividades(), cargarEstado()]);
    } catch (error: any) {
      toast.error(errorRA(error, "No se pudo eliminar la actividad."));
    } finally {
      setProcesandoActividad(null);
    }
  };

  /* =====================================================
     PUBLICAR RA
  ===================================================== */
const publicarRA = async () => {
  if (hayCambios) {
    const seguir = await confirmar({
      tipo: "advertencia",
      titulo: "Hay notas sin guardar",
      mensaje: "Las notas que no has guardado no se incluirán en la publicación. ¿Publicar de todos modos?",
      textoConfirmar: "Publicar",
      textoCancelar: "Cancelar",
    });
    if (!seguir) return;
  }

  try {
    const res = await api.put(
      `/CalificacionesRA/publicar?idAsignacionDocente=${idAsignacionDocente}`
    );

    toast.success(
      res.data?.mensaje ?? "Calificaciones por RA publicadas correctamente.",
      { autoClose: 3500 }
    );
    await cargarEstado();
  } catch (error: any) {
    toast.error(
      errorRA(error, "No se pudieron publicar las notas RA.")
    );
  }
};

  // Nota RA final calculada por el backend, por estudiante.
  const notaFinalPorEstudiante = useMemo(() => {
    const mapa: Record<number, { notaFinal: number; publicada: boolean }> = {};
    (estadoRA?.calificaciones ?? []).forEach((c: any) => {
      mapa[c.idEstudiante ?? c.IdEstudiante] = {
        notaFinal: c.notaFinal ?? c.NotaFinal,
        publicada: Boolean(c.publicada ?? c.Publicada),
      };
    });
    return mapa;
  }, [estadoRA]);

  /* =====================================================
     NOTAS REGISTRADAS
  ===================================================== */

  const notasRegistradas =
    useMemo(() => {
      return actividadesActuales.reduce(
        (totalNotas, actividad) => {

          const cantidad =
            estudiantes.filter(
              (estudiante) => {

                const key =
                  `${actividad.idActividadCompetencia}-${estudiante.idEstudiante}`;

                return (
                  notas[key] !== undefined &&
                  notas[key] !== ""
                );
              }
            ).length;

          return totalNotas + cantidad;
        },
        0
      );
    }, [
      actividadesActuales,
      estudiantes,
      notas,
    ]);

  const totalNotas =
    actividadesActuales.length *
    estudiantes.length;

  /* =====================================================
     PORCENTAJE DISTRIBUCIÓN
  ===================================================== */

  const porcentaje =
    Math.min(total, 100);

  return (
    <div className="ra-page">

      {/* =================================================
          HEADER
      ================================================= */}

      <header className="ra-header">

        <div>

          <span className="ra-eyebrow">
            EVALUACIÓN ACADÉMICA
          </span>

          <h2>
            Evaluación anual por Resultados de Aprendizaje
          </h2>

          <p>
            Administra los RA, actividades y
            calificaciones de tus estudiantes.
          </p>

        </div>

      </header>


      {/* =================================================
          DISTRIBUCIÓN DE RA
      ================================================= */}

      <section className="ra-distribution">

        <div className="ra-distribution-header">

          <div>

            <span className="ra-section-label">
              DISTRIBUCIÓN DE RA
            </span>

            <strong>
              Distribución de los Resultados de Aprendizaje
            </strong>

            <p>
              Los RA deben completar exactamente
              100 puntos.
            </p>

          </div>

          <div className="ra-total">

            <strong>
              {total}
              <span> / 100</span>
            </strong>

            <small>
              puntos asignados
            </small>

          </div>

        </div>


        <div className="ra-progress-track">

          <div
            className={`ra-progress-fill ${
              total === 100
                ? "complete"
                : ""
            }`}
            style={{
              width: `${porcentaje}%`,
            }}
          />

        </div>


        <div className="ra-distribution-footer">

          {total === 100 ? (

            <div className="ra-status success">

              <span>✓</span>

              Distribución completa.
              Ya puedes crear actividades.

            </div>

          ) : (

            <div className="ra-status warning">

              <span>!</span>

              Faltan {faltante} puntos
              para completar la distribución.

            </div>

          )}

        </div>

      </section>


      {/* =================================================
          SELECTOR DE RA
      ================================================= */}

      {ras.length > 0 && (

        <section className="ra-selector-section">

          <div className="ra-section-heading">

            <div>

              <span className="ra-section-label">
                RESULTADOS DE APRENDIZAJE
              </span>

              <h3>
                Selecciona un RA
              </h3>

            </div>

            <span className="ra-count">
              {ras.length} RA
            </span>

          </div>


          <div className="ra-selector">

            {ras.map((ra) => {

              const activo =
                raSeleccionado ===
                ra.idResultadoAprendizaje;

              const actividadesCount =
                actividades.filter(
                  (a) =>
                    a.idResultadoAprendizaje ===
                    ra.idResultadoAprendizaje
                ).length;

              return (

                <button
                  type="button"
                  key={
                    ra.idResultadoAprendizaje
                  }
                  className={`ra-tab ${
                    activo
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    setRaSeleccionado(
                      ra.idResultadoAprendizaje
                    )
                  }
                >

                  <span className="ra-code">
                    {ra.codigo}
                  </span>

                  <span className="ra-info">

                    <strong>
                      {ra.nombre}
                    </strong>

                    <small>
                      {ra.valorMaximo} puntos ·{" "}
                      {actividadesCount}{" "}
                      {actividadesCount === 1
                        ? "actividad"
                        : "actividades"}
                    </small>

                  </span>

                  {activo && (
                    <span className="ra-check">
                      ✓
                    </span>
                  )}

                </button>

              );
            })}

          </div>

        </section>

      )}


      {/* =================================================
          CREAR RA
      ================================================= */}

      <form
        onSubmit={guardarRA}
        className={`ra-create-card ra-form ${
          raEditando ? "editing" : ""
        }`}
      >

        <div className="ra-create-icon">
          {raEditando ? "✎" : "+"}
        </div>

        <div className="ra-create-title">

          <strong>
            {raEditando
              ? `Editar ${raEditando.codigo}`
              : "Nuevo Resultado de Aprendizaje"}
          </strong>

          <span>
            {raEditando
              ? "Modifica el código, el nombre o el valor máximo."
              : "Define un RA y asigna su valor máximo."}
          </span>

        </div>


        {raEditando && (
          <input
            placeholder="Código"
            value={codigoRA}
            maxLength={10}
            onChange={(e) =>
              setCodigoRA(e.target.value.toUpperCase())
            }
          />
        )}


        <input
          placeholder="Nombre del RA"
          value={nombreRA}
          onChange={(e) =>
            setNombreRA(
              e.target.value
            )
          }
        />


        <input
          type="number"
          placeholder="Valor máximo"
          value={valorMaximo}
          onChange={(e) =>
            setValorMaximo(
              e.target.value
            )
          }
          min="1"
          max="100"
        />


        <button
          type="submit"
          className="ra-create-button"
        >
          {raEditando ? "Guardar cambios" : "Agregar RA"}
        </button>


        <div className="ra-form-options">

          <label className="ra-checkbox">
            <input
              type="checkbox"
              checked={aplicarATodos}
              onChange={(e) =>
                setAplicarATodos(e.target.checked)
              }
            />
            Aplicar también a mis otros cursos de esta materia
          </label>

          {raEditando && (
            <button
              type="button"
              className="ra-cancel-button"
              onClick={limpiarFormularioRA}
            >
              Cancelar edición
            </button>
          )}

        </div>

      </form>


      {/* =================================================
          RESUMEN DE RA
      ================================================= */}

      {ras.length > 0 && (

        <section className="ra-table-card">

          <div className="ra-table-heading">

            <div>

              <span className="ra-section-label">
                RESUMEN
              </span>

              <h3>
                Distribución de Resultados
              </h3>

            </div>

          </div>


          <div className="ra-table-wrapper">

            <table className="ra-table">

              <thead>

                <tr>
                  <th>Código</th>
                  <th>
                    Resultado de Aprendizaje
                  </th>
                  <th>
                    Valor máximo
                  </th>
                  <th>
                    Acciones
                  </th>
                </tr>

              </thead>

              <tbody>

                {ras.map((ra) => (

                  <tr
                    key={
                      ra.idResultadoAprendizaje
                    }
                  >

                    <td>

                      <span className="ra-table-code">
                        {ra.codigo}
                      </span>

                    </td>

                    <td>
                      {ra.nombre}
                    </td>

                    <td>

                      <strong>
                        {ra.valorMaximo}
                      </strong>

                      <span className="pts">
                        pts
                      </span>

                    </td>

                    <td>

                      <button
                        type="button"
                        className="ra-edit-button"
                        onClick={() => iniciarEdicionRA(ra)}
                      >
                        Editar
                      </button>

                    </td>

                  </tr>

                ))}

              </tbody>

            </table>

          </div>

        </section>

      )}


      {/* =================================================
          CREAR ACTIVIDAD
      ================================================= */}

      <form
        onSubmit={crearActividad}
        className="ra-create-card activity-create"
      >

        <div className="ra-create-icon">
          +
        </div>

        <div className="ra-create-title">

          <strong>
            Nueva actividad
          </strong>

          <span>
            Añade una actividad a un Resultado
            de Aprendizaje.
          </span>

        </div>


        <select
          value={idRA}
          onChange={(e) =>
            setIdRA(e.target.value)
          }
          required
        >

          <option value="">
            Seleccione RA
          </option>

          {ras.map((ra) => (

            <option
              key={
                ra.idResultadoAprendizaje
              }
              value={
                ra.idResultadoAprendizaje
              }
            >
              {ra.codigo} - {ra.nombre} (
              {ra.valorMaximo} pts)
            </option>

          ))}

        </select>


        <input
          placeholder="Nombre de la actividad"
          value={nombreActividad}
          onChange={(e) =>
            setNombreActividad(
              e.target.value
            )
          }
          required
        />


        <button
          type="submit"
          className="ra-create-button"
        >
          Crear actividad
        </button>

      </form>


      {/* =================================================
          RA ACTUAL
      ================================================= */}

      {raActual && (

        <section className="ra-grade-section">

          {/* ---------------------------------------------
              CABECERA DEL RA
          --------------------------------------------- */}

          <div className="ra-grade-header">

            <div>

              <span className="ra-current-code">
                {raActual.codigo}
              </span>

              <h3>
                {raActual.nombre}
              </h3>

              <p>
                Valor máximo:{" "}

                <strong>
                  {raActual.valorMaximo} puntos
                </strong>
              </p>

            </div>


            <div className="ra-progress-summary">

              <strong>
                {notasRegistradas}

                <span>
                  / {totalNotas}
                </span>
              </strong>

              <small>
                notas registradas
              </small>

            </div>

          </div>


          {/* =================================================
              EXPLICACIÓN SUMATIVA
          ================================================= */}

          <div className="ra-sumative-info">

            <div className="ra-sumative-icon">
              Σ
            </div>

            <div>

              <strong>
                Calificación sumativa
              </strong>

              <p>
                La calificación de este Resultado
                de Aprendizaje se obtiene
                <strong> sumando </strong>
                las notas de todas sus actividades.
                <strong> No se calcula promedio.</strong>
              </p>

              <span>
                El total de las actividades no puede
                superar los{" "}
                <strong>
                  {raActual.valorMaximo} puntos
                </strong>{" "}
                asignados a este RA.
              </span>

            </div>

          </div>


          {/* =================================================
              ACTIVIDADES
          ================================================= */}

          {actividadesActuales.length > 0 ? (

            <>

              <div className="ra-activity-pills">

                {actividadesActuales.map((actividad) => {
                  const id = actividad.idActividadCompetencia;
                  const ocupada = procesandoActividad === id;

                  if (actividadEditando?.id === id) {
                    return (
                      <form
                        key={id}
                        className="ra-activity-edit"
                        onSubmit={guardarActividad}
                      >
                        <input
                          aria-label="Nombre de la actividad"
                          value={actividadEditando.nombre}
                          autoFocus
                          onChange={(e) =>
                            setActividadEditando({ ...actividadEditando, nombre: e.target.value })
                          }
                        />

                        <select
                          aria-label="Resultado de aprendizaje"
                          value={actividadEditando.idResultadoAprendizaje}
                          onChange={(e) =>
                            setActividadEditando({
                              ...actividadEditando,
                              idResultadoAprendizaje: e.target.value,
                            })
                          }
                        >
                          {ras.map((ra) => (
                            <option key={ra.idResultadoAprendizaje} value={ra.idResultadoAprendizaje}>
                              {ra.codigo} - {ra.nombre}
                            </option>
                          ))}
                        </select>

                        <button type="submit" className="guardar" disabled={ocupada}>
                          {ocupada ? "Guardando..." : "Guardar"}
                        </button>
                        <button
                          type="button"
                          disabled={ocupada}
                          onClick={() => setActividadEditando(null)}
                        >
                          Cancelar
                        </button>
                      </form>
                    );
                  }

                  return (
                    <div key={id} className="ra-activity-pill">
                      <span />

                      {actividad.nombre}

                      <button
                        type="button"
                        className="ra-activity-action"
                        title="Editar actividad"
                        aria-label={`Editar ${actividad.nombre}`}
                        disabled={ocupada}
                        onClick={() => iniciarEdicionActividad(actividad)}
                      >
                        <Pencil size={12} />
                      </button>

                      <button
                        type="button"
                        className="ra-activity-action eliminar"
                        title="Eliminar actividad"
                        aria-label={`Eliminar ${actividad.nombre}`}
                        disabled={ocupada}
                        onClick={() => eliminarActividad(actividad)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })}

              </div>


              {/* =================================================
                  FILTRO DE ESTUDIANTES
              ================================================= */}

              <div className="ra-student-filter">
                <input
                  type="search"
                  placeholder="Buscar estudiante por apellido, nombre o matrícula..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
                <span>
                  {estudiantesVisibles.length} de {estudiantes.length} estudiantes
                </span>
              </div>


              {/* =================================================
                  TABLA
              ================================================= */}

              <div className="ra-table-wrapper grades">

                <table className="ra-grades-table">

                  <thead>

                    <tr>

                      <th className="student-column">
                        Estudiante
                      </th>

                      {actividadesActuales.map(
                        (actividad) => (

                          <th
                            key={
                              actividad.idActividadCompetencia
                            }
                          >
                            {actividad.nombre}
                          </th>

                        )
                      )}

                      <th className="ra-total-column">
                        Total RA
                      </th>

                      <th className="ra-total-column" title="Nota anual por RA calculada por el sistema">
                        Nota final
                      </th>

                    </tr>

                  </thead>


                  <tbody>

                    {estudiantesVisibles.length === 0 && (
                      <tr>
                        <td colSpan={actividadesActuales.length + 3}>
                          No se encontraron estudiantes.
                        </td>
                      </tr>
                    )}

                    {estudiantesVisibles.map(
                      (estudiante) => {

                        const totalEstudiante =
                          obtenerTotalEstudiante(
                            estudiante.idEstudiante
                          );

                        const superaMaximo =
                          raActual &&
                          totalEstudiante >
                            raActual.valorMaximo;

                        return (

                          <tr
                            key={
                              estudiante.idEstudiante
                            }
                          >

                            {/* ESTUDIANTE */}

                            <td className="ra-student-cell">

                              <div className="ra-avatar">

                                {estudiantesOrdenados.indexOf(estudiante) + 1}

                              </div>

                              <div>

                                <strong>
                                  {
                                    estudiante.apellidos
                                  }
                                  {", "}
                                  {
                                    estudiante.nombres
                                  }
                                </strong>

                                <small>
                                  {
                                    estudiante.matricula
                                  }
                                </small>

                              </div>

                            </td>


                            {/* ACTIVIDADES */}

                            {actividadesActuales.map(
                              (actividad) => {

                                const key =
                                  `${actividad.idActividadCompetencia}-${estudiante.idEstudiante}`;

                                const maximo =
                                  obtenerMaximoDisponible(
                                    estudiante.idEstudiante,
                                    actividad.idActividadCompetencia
                                  );

                                return (

                                  <td
                                    key={key}
                                    className="ra-grade-cell"
                                  >

                                    <input
                                      type="number"
                                      min="0"
                                      max={
                                        maximo
                                      }
                                      step="0.01"
                                      disabled={guardando || !notasCargadas}
                                      className={
                                        (notas[key] ?? "").trim() !== (originales[key] ?? "")
                                          ? "sin-guardar"
                                          : ""
                                      }
                                      value={
                                        notas[key] ??
                                        ""
                                      }
                                      placeholder="—"
                                      title={`Máximo disponible: ${maximo} puntos`}
                                      onChange={(e) =>
                                        cambiarNota(
                                          actividad.idActividadCompetencia,
                                          estudiante.idEstudiante,
                                          e.target.value
                                        )
                                      }
                                    />

                                    <small className="ra-input-limit">
                                      máx. {maximo}
                                    </small>

                                  </td>

                                );
                              }
                            )}


                            {/* TOTAL RA */}

                            <td
                              className={`ra-total-cell ${
                                superaMaximo
                                  ? "exceeded"
                                  : ""
                              }`}
                            >

                              <strong>
                                {totalEstudiante}
                              </strong>

                              <span>
                                /{" "}
                                {
                                  raActual.valorMaximo
                                }
                              </span>

                              {superaMaximo && (
                                <small>
                                  Excede el máximo
                                </small>
                              )}

                            </td>

                            {/* NOTA FINAL (backend) */}

                            <td className="ra-final-cell">
                              {notaFinalPorEstudiante[estudiante.idEstudiante] ? (
                                <>
                                  <strong>
                                    {notaFinalPorEstudiante[estudiante.idEstudiante].notaFinal}
                                  </strong>
                                  {notaFinalPorEstudiante[estudiante.idEstudiante].publicada && (
                                    <small>Publicada</small>
                                  )}
                                </>
                              ) : (
                                <span>—</span>
                              )}
                            </td>

                          </tr>

                        );
                      }
                    )}

                  </tbody>

                </table>

              </div>

            </>

          ) : (

            <div className="ra-empty">

              <div className="ra-empty-icon">
                +
              </div>

              <strong>
                Todavía no hay actividades
              </strong>

              <p>
                Crea una actividad para comenzar
                a registrar calificaciones.
              </p>

            </div>

          )}

        </section>

      )}


      {/* =================================================
          ACCIONES GENERALES
      ================================================= */}

      <footer className="ra-actions">

        <div className={`ra-save-state ${hayCambios ? "pendiente" : ""}`}>

          <span />

          <div>
            {hayCambios
              ? `${cambiosPendientes} ${cambiosPendientes === 1 ? "cambio" : "cambios"} sin guardar`
              : "Todo guardado"}

            {estadoRA && (
              <small>
                {estadoRA.calculadas} calculadas · {estadoRA.publicadas} publicadas
                {estadoRA.ultimoCalculo && ` · último cálculo ${formatearFecha(estadoRA.ultimoCalculo)}`}
              </small>
            )}
          </div>

        </div>


        <div className="ra-action-buttons">

          <button
            type="button"
            className="ra-btn outline"
            onClick={guardarTodo}
            disabled={guardando || !notasCargadas || actividades.length === 0}
            title="Guarda todas las notas y calcula la nota anual por RA"
          >
            {guardando ? "Guardando..." : "Guardar"}
          </button>

          <button
            type="button"
            className="ra-btn primary"
            onClick={publicarRA}
            disabled={guardando}
          >
            Publicar nota anual RA
            <span>→</span>
          </button>

        </div>

      </footer>



    </div>
  );
};

export default ModuloRA;