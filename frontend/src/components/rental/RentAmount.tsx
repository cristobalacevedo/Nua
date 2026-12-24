import React from "react";
import { Cifra, Money, cn } from "../ui";
import { formatUfValue } from "../../utils/property";
import type { DecimalString } from "../../types/api";

/** Monto en pesos y, si se pactó en UF, debajo su valor en UF ("estimado" mientras puede cambiar). */
export function RentAmount({
  amount,
  uf,
  estimated = false,
  className,
}: {
  amount: number;
  uf: DecimalString | null | undefined;
  estimated?: boolean;
  className?: string;
}) {
  if (uf == null) return <Money amount={amount} className={className} />;
  return (
    <span className={cn("inline-block text-right", className)}>
      <Money amount={amount} />
      <span className="mt-0.5 block whitespace-nowrap text-xs text-tinta-3">
        <Cifra>{formatUfValue(uf)}</Cifra>
        {estimated ? " · estimado" : ""}
      </span>
    </span>
  );
}
