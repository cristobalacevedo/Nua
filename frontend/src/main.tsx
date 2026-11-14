// Primero: configura zod antes de que otros módulos creen sus esquemas (ver zodConfig.ts).
import "./zodConfig";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import { AppThemeProvider } from "./theme/AppThemeProvider.tsx";
import { ToastProvider } from "./components/ui/Toast.tsx";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { shouldRetry } from "./utils/queryRetry";
// Fuentes autoalojadas (OFL): sin pedirlas a Google Fonts en producción.
import "@fontsource-variable/reddit-sans";
import "@fontsource-variable/reddit-mono";
import "./index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppThemeProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AppThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
