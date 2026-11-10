import { Component, ErrorInfo, ReactNode } from "react";
import { Button } from "./ui";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Último recurso ante un error de render: una página con el estilo del Libro (como la 404) que
 * invita a recargar. Se monta fuera del layout, así que pone sus propios márgenes.
 */
class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <main role="alert" className="mx-auto flex min-h-screen max-w-libro items-center bg-papel px-4 text-tinta sm:px-8">
          <div className="w-full">
            <p className="text-sm text-ladrillo">Error inesperado</p>
            <h1 className="mt-2 text-[2.75rem] font-light leading-none tracking-[-0.035em] sm:text-7xl">Algo salió mal</h1>
            <p className="mt-7 max-w-[34em] text-[1.35rem] font-light leading-snug tracking-[-0.01em] text-tinta-2 sm:text-2xl">
              La página tuvo un error y no se pudo mostrar. Recarga para intentarlo de nuevo; tus datos guardados no se pierden.
            </p>
            <Button size="lg" className="mt-9" onClick={() => window.location.reload()}>
              Recargar la página
            </Button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
