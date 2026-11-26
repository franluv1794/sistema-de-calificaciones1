import axios from "axios";

const api = axios.create({
   baseURL: import.meta.env.PROD ? "/api" : "https://localhost:7023/api",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Si el token venció, el servidor responde 401: se limpia la sesión y se vuelve al login.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const esLogin = error.config?.url?.includes("/Auth/login");

    if (error.response?.status === 401 && !esLogin && localStorage.getItem("token")) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.replace("/");
    }

    return Promise.reject(error);
  }
);

export default api;