import React from "react";
import { Button, SectionHeader, Select, TextField } from "../ui";
import type { Profile } from "../../types/api";

/**
 * Datos de la empresa: propuesta que espera el modelo de organización (B10, multi-tenancy).
 * Solo se muestra con VITE_FEATURE_COMPANY=1 (utils/flags.ts) y no guarda nada todavía.
 */
export function CompanySection({ me }: { me: Profile }) {
  const editable = me.permissions.manage_users;
  return (
    <section aria-labelledby="t-empresa">
      <SectionHeader
        id="t-empresa"
        title="Datos de la empresa"
        aside={<span className="text-xs text-tinta-3">solo Master y Admin pueden editar</span>}
      />
      <p className="mt-6 max-w-[64ch] border-l-2 border-linea pl-3 text-sm text-tinta-2">
        Propuesta: hoy la plataforma no separa la información por corredora y todos los usuarios ven la misma cartera. Esta
        sección supone el modelo de organización (multi-tenancy) comprometido en el informe, así que todavía no guarda datos.
      </p>
      <fieldset disabled className="mt-8 max-w-2xl space-y-5">
        <legend className="sr-only">Datos de la empresa (vista previa)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Razón social" />
          <TextField label="Nombre que ven los clientes" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="RUT de la empresa" className="cifra" helperText="Se guarda con puntos y guion." />
          <TextField label="Giro" />
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
          <TextField label="Dirección" />
          <TextField label="Comuna" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Teléfono" className="cifra" />
          <TextField label="Correo de contacto" type="email" />
        </div>
        <div className="space-y-4 border-t border-linea pt-5">
          <p className="text-sm font-medium text-tinta">
            Cuenta para recibir arriendos{" "}
            <span className="font-normal text-tinta-3">· se informa en recordatorios y comprobantes</span>
          </p>
          <Select label="Banco" placeholder="Elige el banco" />
          <div className="grid grid-cols-2 gap-4">
            <Select label="Tipo de cuenta" placeholder="Elige el tipo" />
            <TextField label="Número de cuenta" className="cifra" />
          </div>
        </div>
        {editable ? (
          <div className="pt-2">
            <Button type="button">Guardar datos de la empresa</Button>
          </div>
        ) : null}
      </fieldset>
    </section>
  );
}
