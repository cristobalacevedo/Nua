import axios from "axios"; 
 
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL, // From .env file
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Verifica si la API responde
const apiStatus = async () => {
  try {
    const res = await api.get("/api/status"); // Endpoint de salud
    // Aquí asumo que tu backend devuelve {status: "ok"} o algo similar
    console.log("API status:", res.data.status);
    return res.data.status === "ok" || res.status === 200;
  } catch (error) {
    return false;
  }
};

export { api, apiStatus };

// The previous TypeScript version of this file is below --- IGNORE ---
// import axios, { AxiosInstance } from "axios";
//
// const api: AxiosInstance = axios.create({
//   baseURL: "http://localhost:8080", // tu backend
// });
//
// api.interceptors.request.use((config) => {
//   const token = localStorage.getItem("token");
//   if (token) {
//     config.headers.Authorization = `Bearer ${token}`;
//   }
//   return config;
// });
//
// // Verifica si la API responde
// const apiStatus = async (): Promise<boolean> => {
//   try {
//     const res = await api.get("/api/status"); // Endpoint de salud
//     // Aquí asumo que tu backend devuelve {status: "ok"} o algo similar
//     console.log("API status:", res.data.status);
//     return res.data.status === "ok" || res.status === 200;
//   } catch (error) {
//     return false;
//   }
// };
//
// export { api, apiStatus };
