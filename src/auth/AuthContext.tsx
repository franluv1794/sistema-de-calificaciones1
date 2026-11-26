import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/axiosConfig";

// Tiempo sin actividad antes de cerrar la sesión y volver al login.
const MINUTOS_INACTIVIDAD = 30;
const EVENTOS_ACTIVIDAD = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];

interface UserData {
  nombreUsuario: string;
  rol: string;
  debeCambiarPassword: boolean;
}

interface AuthContextType {
  user: UserData | null;
  login: (nombreUsuario: string, password: string) => Promise<void>;
  logout: () => void;
  marcarPasswordCambiada: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const storedUser = localStorage.getItem("user");

  const [user, setUser] = useState<UserData | null>(
    storedUser ? JSON.parse(storedUser) : null
  );

  const login = async (nombreUsuario: string, password: string) => {
    const response = await api.post("/Auth/login", {
      nombreUsuario,
      password,
    });

    localStorage.setItem("token", response.data.token);
    localStorage.setItem(
      "user",
      JSON.stringify({
        nombreUsuario: response.data.nombreUsuario,
        rol: response.data.rol,
        debeCambiarPassword: response.data.debeCambiarPassword,
      })
    );

    setUser({
      nombreUsuario: response.data.nombreUsuario,
      rol: response.data.rol,
      debeCambiarPassword: response.data.debeCambiarPassword,
    });
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
  };

  const navigate = useNavigate();

  // Cierra la sesión tras MINUTOS_INACTIVIDAD sin uso. Se guarda la hora de la
  // última actividad para detectarlo también al volver de otra pestaña o de suspensión.
  useEffect(() => {
    if (!user) return;

    const limite = MINUTOS_INACTIVIDAD * 60 * 1000;
    let ultimaActividad = Date.now();
    let temporizador: ReturnType<typeof setTimeout>;

    const expirar = () => {
      logout();
      navigate("/", { replace: true });
    };

    const reiniciar = () => {
      ultimaActividad = Date.now();
      clearTimeout(temporizador);
      temporizador = setTimeout(expirar, limite);
    };

    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - ultimaActividad >= limite) expirar();
      else reiniciar();
    };

    reiniciar();
    EVENTOS_ACTIVIDAD.forEach((e) => window.addEventListener(e, reiniciar, { passive: true }));
    document.addEventListener("visibilitychange", alVolver);

    return () => {
      clearTimeout(temporizador);
      EVENTOS_ACTIVIDAD.forEach((e) => window.removeEventListener(e, reiniciar));
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [user, navigate]);

  // Tras cambiar la contraseña temporal, el usuario ya puede usar el sistema
  const marcarPasswordCambiada = () => {
    setUser((actual) => {
      if (!actual) return actual;

      const actualizado = { ...actual, debeCambiarPassword: false };
      localStorage.setItem("user", JSON.stringify(actualizado));
      return actualizado;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        marcarPasswordCambiada,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);