/**
 * Pruebas de páginas con la red simulada en la frontera HTTP (anexos/plan-pruebas-automatizadas.md, 5.3):
 * hooks, TanStack Query y axios (con sus interceptores) son los reales; MSW responde como la API.
 *
 *   const api = useApiServer({ "GET api/users/me/": makeProfile(), ... });
 *   renderPage(<PeoplePage />, "/dashboard/personas");
 *   api.requests  // lo que la página pidió, en orden
 */
import { type ReactElement } from "react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { setupServer } from "msw/node";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ToastProvider } from "../components/ui";
import { shouldRetry } from "../utils/queryRetry";
import { useAuthStore } from "../store/useAuthStore";

type Value = JsonBodyType | { readonly status: number; readonly body: JsonBodyType };
type Reply = Value | ((request: Request, body: unknown) => Value | Promise<Value>);
export type Routes = Record<string, Reply>;

export interface RecordedRequest {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

export const paginated = <T,>(results: T[]) => ({ count: results.length, next: null, previous: null, results });
const ERROR = Symbol("apiError");
/** Una respuesta de error (se arma de nuevo en cada petición: un Response solo se puede leer una vez). */
export const apiError = (status: number, body: JsonBodyType) => ({ [ERROR]: true as const, status, body });
type ApiError = ReturnType<typeof apiError>;
const isApiError = (value: unknown): value is ApiError => Boolean(value && typeof value === "object" && ERROR in value);

/** Un servidor MSW por archivo de pruebas. Una petición sin ruta declarada hace fallar la prueba. */
export function useApiServer(base: Routes) {
  const state = { routes: { ...base }, requests: [] as RecordedRequest[] };
  const server = setupServer(
    http.all("*", async ({ request }) => {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/+/, "");
      const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.clone().json().catch(() => null);
      state.requests.push({ method: request.method, path, search: url.search, body });
      const reply = state.routes[`${request.method} ${path}`];
      if (reply === undefined) return HttpResponse.json({ detail: `Sin ruta simulada: ${request.method} ${path}` }, { status: 599 });
      const value = typeof reply === "function" ? await reply(request, body) : reply;
      return isApiError(value) ? HttpResponse.json(value.body, { status: value.status }) : HttpResponse.json(value as JsonBodyType);
    }),
  );
  beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
  afterEach(() => {
    state.routes = { ...base };
    state.requests = [];
  });
  afterAll(() => server.close());
  return {
    get requests() {
      return state.requests;
    },
    /** Cambia o agrega rutas solo para la prueba en curso. */
    use(routes: Routes) {
      Object.assign(state.routes, routes);
    },
    count(method: string, path: string) {
      return state.requests.filter((r) => r.method === method && r.path === path).length;
    },
  };
}

let location = "";
function LocationProbe() {
  const current = useLocation();
  location = `${current.pathname}${current.search}`;
  return null;
}
export const currentLocation = () => location;

/** Monta la página con lo mismo que main.tsx: QueryClient (misma política de reintentos), router y avisos. */
export function renderPage(page: ReactElement, url: string, path = "*") {
  useAuthStore.getState().setSession("token-de-prueba", { id: "u", username: "u", email: "u@ejemplo.cl" }, false);
  const client = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>
          <LocationProbe />
          <Routes>
            <Route path={path} element={page} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}
