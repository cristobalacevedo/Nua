import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConsoleRoutes } from "./ConsoleApp";
import { AppThemeProvider } from "../theme/AppThemeProvider";
import { ToastProvider } from "../components/ui/Toast";
import { shouldRetry } from "../utils/queryRetry";
// Las mismas fuentes y tokens del Libro que la app de la corredora.
import "@fontsource-variable/reddit-sans";
import "@fontsource-variable/reddit-mono";
import "../index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppThemeProvider>
        <ToastProvider>
          <BrowserRouter>
            <ConsoleRoutes />
          </BrowserRouter>
        </ToastProvider>
      </AppThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
