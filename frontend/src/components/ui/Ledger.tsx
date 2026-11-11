import React from "react";
import { cn } from "./cn";
import { formatMoney } from "../../utils/formatters";

/*
 * Piezas tipográficas del "Libro" (anexos/mockup/libro/): la marca, encabezado de página con frase,
 * títulos de sección con raya, totales con doble raya, renglones con puntos guía, montos en mono
 * y la regla del mes. Ninguna dibuja cajas ni sombras. Las rayas, lo elegido y lo recaudado van
 * en el acento (azul de libro en claro, tinta dorada en oscuro); lo que avisa, en ladrillo.
 */

/* ------------------------------------------------------------------ */
/* Marca                                                                */
/* ------------------------------------------------------------------ */

/** "nua." con el punto en el acento. Dentro de un enlace, el nombre accesible lo pone el enlace. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("text-[1.6rem] font-semibold leading-none tracking-[-0.04em]", className)}>
      nua<span className="text-acento-vivo" aria-hidden="true">.</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Enlaces                                                              */
/* ------------------------------------------------------------------ */

/** Enlace del Libro: subrayado fino en `linea` que pasa al acento con el puntero. Sirve para <a>, <Link> y <button>. */
export const linkClasses =
  "underline decoration-linea decoration-1 underline-offset-4 transition-colors hover:decoration-acento focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2 focus-visible:ring-offset-papel";

/** Enlace que pide atención (atrasos): en ladrillo. */
export const signalLinkClasses =
  "text-ladrillo underline decoration-ladrillo/40 decoration-1 underline-offset-4 transition-colors hover:decoration-ladrillo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ladrillo/50 focus-visible:ring-offset-2 focus-visible:ring-offset-papel";

/* ------------------------------------------------------------------ */
/* Números                                                              */
/* ------------------------------------------------------------------ */

/** Número puro en Reddit Mono con cifras tabulares (montos, fechas en tablas, RUT, conteos). */
export function Cifra({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("cifra", className)}>{children}</span>;
}

/** Monto en pesos con signo peso: 8420000 → "$8.420.000". `signed` antepone "+" a los positivos. */
export function Money({ amount, signed, className }: { amount: number | null | undefined; signed?: boolean; className?: string }) {
  const text = formatMoney(amount);
  return <span className={cn("cifra whitespace-nowrap", className)}>{signed && (amount ?? 0) > 0 ? `+${text}` : text}</span>;
}

/* ------------------------------------------------------------------ */
/* Encabezados                                                          */
/* ------------------------------------------------------------------ */

interface PageIntroProps {
  /** Línea chica sobre el título, p. ej. "Contratos de arriendo" o la fecha de hoy. */
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  /** Botones a la derecha del título. */
  actions?: React.ReactNode;
  /** La frase que resume el estado de la página. Usa `Highlight` para destacar cifras. */
  children?: React.ReactNode;
  titleId?: string;
  className?: string;
}

/** Encabezado de página del Libro: antetítulo, título grande en Light, acciones y frase resumen. */
export function PageIntro({ eyebrow, title, actions, children, titleId, className }: PageIntroProps) {
  return (
    <section className={cn("pt-2 sm:pt-6", className)} aria-labelledby={titleId}>
      {eyebrow ? <p className="text-sm text-tinta-3">{eyebrow}</p> : null}
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <h1 id={titleId} className="text-[2.75rem] font-light leading-none tracking-[-0.035em] text-tinta sm:text-7xl">
          {title}
        </h1>
        {actions ? <div className="tactil-hijos flex flex-wrap items-center gap-3 sm:gap-5">{actions}</div> : null}
      </div>
      {children ? (
        <p className="mt-7 max-w-[34em] text-[1.35rem] font-light leading-snug tracking-[-0.01em] text-tinta-2 sm:text-2xl sm:leading-snug">
          {children}
        </p>
      ) : null}
    </section>
  );
}

/** Destaca una parte de la frase resumen: en tinta o, si requiere atención, en ladrillo. */
export function Highlight({ children, tone = "ink" }: { children: React.ReactNode; tone?: "ink" | "signal" }) {
  return <span className={tone === "signal" ? "text-ladrillo" : "text-tinta"}>{children}</span>;
}

interface SectionHeaderProps {
  title: React.ReactNode;
  /** Contenido a la derecha: filtros, un enlace, un conteo. */
  aside?: React.ReactNode;
  id?: string;
  as?: "h2" | "h3";
  className?: string;
}

/** Título de sección con raya del acento arriba, como en un libro contable. */
export function SectionHeader({ title, aside, id, as: Heading = "h2", className }: SectionHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-t border-acento-vivo pt-3", className)}>
      <Heading id={id} className="scroll-mt-6 text-2xl font-medium tracking-[-0.015em] text-tinta">
        {title}
      </Heading>
      {aside ? <div className="tactil-hijos flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">{aside}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Totales y renglones                                                  */
/* ------------------------------------------------------------------ */

/** Total al pie de una tabla: etiqueta y monto con doble raya. */
export function TotalLine({ label, value, className }: { label: React.ReactNode; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mt-4 flex items-baseline justify-end gap-6 text-sm", className)}>
      <span className="text-tinta-3">{label}</span>
      <span className="border-b-[3px] border-double border-acento-vivo pb-px font-medium">{value}</span>
    </div>
  );
}

/** Lista de renglones con puntos guía ("Propiedades ........ 24"). */
export function Leaders({ children, className }: { children: React.ReactNode; className?: string }) {
  return <dl className={cn("space-y-2.5 text-sm", className)}>{children}</dl>;
}

interface LeaderRowProps {
  label: React.ReactNode;
  children: React.ReactNode;
  /** El valor es un número puro: va en mono. */
  mono?: boolean;
  labelClassName?: string;
  valueClassName?: string;
}

export function LeaderRow({ label, children, mono, labelClassName, valueClassName }: LeaderRowProps) {
  return (
    <div className="flex items-baseline">
      <dt className={cn("text-tinta-3", labelClassName)}>{label}</dt>
      <span className="mx-2 min-w-6 flex-1 -translate-y-[0.3em] border-b border-dotted border-tinta-3/60" aria-hidden="true" />
      <dd className={cn("text-right", mono && "cifra", valueClassName)}>{children}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Regla del mes                                                        */
/* ------------------------------------------------------------------ */

interface MonthRulerProps {
  expected: number;
  collected: number;
  overdue: number;
  className?: string;
}

const pct = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);

/**
 * Reparte lo esperado del mes en recaudado (acento), atrasado (ladrillo) y por vencer (raya fina),
 * con la leyenda debajo. Entre recaudado y atrasado queda un espacio: en oscuro el oro y el
 * ladrillo casi no se distinguen por luminosidad, y los montos con su nombre van en la leyenda.
 */
export function MonthRuler({ expected, collected, overdue, className }: MonthRulerProps) {
  const pending = Math.max(0, expected - collected - overdue);
  const pCollected = pct(collected, expected);
  const pOverdue = pct(overdue, expected);
  const label =
    `Recaudado ${Math.round(pCollected)} %, atrasado ${Math.round(pOverdue)} %, ` +
    `por vencer ${Math.round(pct(pending, expected))} % de lo esperado`;
  return (
    <figure className={className}>
      <div className="flex h-[3px] w-full" role="img" aria-label={label}>
        <span className="bg-acento-vivo" style={{ width: `${pCollected}%` }} />
        <span className={cn("bg-ladrillo", pCollected > 0 && pOverdue > 0 && "ml-[2px]")} style={{ width: `${pOverdue}%` }} />
        <span className="relative flex-1">
          <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-linea" />
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-4 text-sm">
        <div>
          <dt className="flex items-center gap-2 text-tinta-3">
            <span className="inline-block h-[3px] w-4 bg-acento-vivo" aria-hidden="true" />
            Recaudado
          </dt>
          <dd className="mt-0.5">
            <Money amount={collected} />
            <span className="cifra hidden text-tinta-3 sm:inline"> · {Math.round(pCollected)}&nbsp;%</span>
          </dd>
        </div>
        <div>
          <dt className="flex items-center gap-2 text-ladrillo">
            <span className="inline-block h-[3px] w-4 bg-ladrillo" aria-hidden="true" />
            Atrasado
          </dt>
          <dd className="mt-0.5">
            <Money amount={overdue} />
          </dd>
        </div>
        <div className="text-right">
          <dt className="flex items-center justify-end gap-2 text-tinta-3">
            <span className="inline-block h-px w-4 bg-tinta-3" aria-hidden="true" />
            Por vencer
          </dt>
          <dd className="mt-0.5">
            <Money amount={pending} />
          </dd>
        </div>
      </dl>
    </figure>
  );
}
