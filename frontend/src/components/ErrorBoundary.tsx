import { Component, ErrorInfo, ReactNode } from "react";
import { Button, Card, ErrorOutlineIcon } from "./ui";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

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
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-[#0b0f19]">
          <Card className="w-full max-w-md p-10 text-center shadow-xl">
            <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
              <ErrorOutlineIcon className="h-12 w-12" />
            </div>
            <h1 className="mb-2 text-2xl font-bold text-slate-900 dark:text-white">¡Ups! Algo salió mal</h1>
            <p className="mb-8 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Lo sentimos, ha ocurrido un error inesperado en la aplicación. Por favor, intenta recargar la página.
            </p>
            <Button size="lg" onClick={() => window.location.reload()}>
              Recargar Página
            </Button>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
