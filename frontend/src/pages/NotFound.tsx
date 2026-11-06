import React from "react";
import { Link } from "react-router-dom";
import { buttonClasses, SearchOffIcon } from "../components/ui";

const NotFound: React.FC = () => {
  return (
    <div className="flex min-h-[80vh] items-center justify-center p-6">
      <div className="max-w-md text-center">
        <SearchOffIcon className="mx-auto mb-4 h-24 w-24 text-slate-300 dark:text-slate-600" />
        <p className="mb-2 text-7xl font-extrabold tracking-tight text-blue-600 dark:text-blue-400">404</p>
        <h1 className="mb-2 text-2xl font-bold text-slate-900 dark:text-white">Página no encontrada</h1>
        <p className="mb-8 text-sm text-slate-500 dark:text-slate-400">
          Lo sentimos, la página que estás buscando no existe o ha sido movida.
        </p>
        <Link to="/dashboard" className={buttonClasses({ size: "lg" })}>
          Volver al Dashboard
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
