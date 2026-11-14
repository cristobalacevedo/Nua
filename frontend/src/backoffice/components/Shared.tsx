import React, { useState } from "react";
import { Button, cn } from "../../components/ui";
import { formatMediumDate } from "../../utils/dates";
import { usageLevel, usagePercent } from "../../utils/plan";
import type { OneTimeLink } from "../types";

/** Copia al portapapeles (si el navegador lo permite) y avisa en el botón. */
function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };
  return { copied, copy };
}

/**
 * Enlace de activación o restablecimiento que se muestra UNA vez (plan, 4.8): se copia y se envía solo
 * al correo registrado, mientras no haya correo saliente.
 */
export function OneTimeLinkView({ link, intro }: { link: OneTimeLink; intro?: React.ReactNode }) {
  const { copied, copy } = useCopy();
  return (
    <div className="border-l-2 border-acento-vivo pl-4">
      <p className="text-sm text-tinta-2">
        {intro ?? "Copia el enlace y envíalo solo a"} <span className="text-tinta">{link.sent_to}</span>.{" "}
        <strong className="font-medium text-tinta">No se volverá a mostrar.</strong>
      </p>
      <p className="cifra mt-3 break-all rounded-sm bg-hoja px-3 py-2 text-xs text-tinta" data-testid="enlace-una-vez">
        {link.activation_link}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-tinta-3">
        <Button size="sm" variant="outline" color="neutral" onClick={() => copy(link.activation_link)}>
          {copied ? "Copiado" : "Copiar enlace"}
        </Button>
        {link.expires_at ? <span>Vence el {formatMediumDate(link.expires_at.slice(0, 10))} y sirve una vez.</span> : null}
      </div>
    </div>
  );
}

export function CopyCodes({ codes }: { codes: string[] }) {
  const { copied, copy } = useCopy();
  return (
    <>
      <ul className="cifra mt-6 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm" aria-label="Códigos de recuperación">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button size="sm" variant="outline" color="neutral" className="mt-5" onClick={() => copy(codes.join("\n"))}>
        {copied ? "Copiados" : "Copiar códigos"}
      </Button>
    </>
  );
}

/** "18 de 30", con una raya; en ladrillo al llegar al límite (mockup, base.js barra()). */
export function UsageBar({ used, limit, format = (n: number) => n.toLocaleString("es-CL"), label }: {
  used: number;
  limit: number | null;
  format?: (n: number) => string;
  label: string;
}) {
  const level = usageLevel(used, limit);
  if (level === "unlimited")
    return (
      <span>
        <span className="cifra">{format(used)}</span> <span className="text-tinta-3">· sin límite</span>
      </span>
    );
  const percent = usagePercent(used, limit);
  return (
    <span className="block">
      <span className="block whitespace-nowrap">
        <span className={cn("cifra", level === "full" && "text-ladrillo")}>{format(used)}</span>{" "}
        <span className="text-tinta-3">
          de <span className="cifra">{format(limit!)}</span>
        </span>
      </span>
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
        className="mt-1.5 block h-[3px] w-full max-w-[9rem] bg-linea">
        <span className={cn("block h-full", level === "full" ? "bg-ladrillo" : "bg-acento-vivo")} style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

/** "hoy, 09:12", "3 nov 2026" (fecha y hora en la zona del navegador). */
export function when(iso: string | null | undefined, today: string): string {
  if (!iso) return "nunca";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return day === today ? `hoy, ${time}` : `${formatMediumDate(day)}, ${time}`;
}
