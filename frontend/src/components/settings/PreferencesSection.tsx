import React from "react";
import { SectionHeader, Select, Switch, useToast } from "../ui";
import { useProfileActions } from "../../hooks/useUsers";
import { useUIStore } from "../../store/useUIStore";
import { useAppTheme, type ThemePreference } from "../../theme/AppThemeProvider";
import { apiErrorMessage } from "../../utils/apiErrors";
import { timeZoneOffsetLabel } from "../../utils/dates";
import { timeZoneOptionsFor } from "./timezones";
import type { Profile } from "../../types/api";

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

/** Preferencias: tema, recordatorio de cobranza en el resumen y zona horaria (esta última, en el perfil). */
export function PreferencesSection({ me }: { me: Profile }) {
  const toast = useToast();
  const { preference, setPreference } = useAppTheme();
  const showPending = useUIStore((s) => s.showCollectionAlert);
  const setShowPending = useUIStore((s) => s.setShowCollectionAlert);
  const { update } = useProfileActions();
  const zones = timeZoneOptionsFor(me.timezone);

  const togglePending = (checked: boolean) => {
    setShowPending(checked);
    toast.show(checked ? "El resumen mostrará los pendientes." : "El resumen ya no mostrará los pendientes.");
  };

  const changeZone = async (value: string) => {
    if (value === me.timezone) return;
    try {
      await update.mutateAsync({ timezone: value });
      toast.show(`Zona horaria actualizada: ${zones.find((z) => z.value === value)?.label ?? value}`);
    } catch (error) {
      toast.show(apiErrorMessage(error, "No se pudo cambiar la zona horaria."), { tone: "signal" });
    }
  };

  return (
    <section aria-labelledby="t-preferencias">
      <SectionHeader id="t-preferencias" title="Preferencias" />
      <p className="mt-3 max-w-[60ch] text-sm text-tinta-2">
        Cómo se ve Nua para ti. Estos cambios no afectan al resto del equipo.
      </p>
      <div className="mt-8 max-w-2xl divide-y divide-linea-2 border-y border-linea-2">
        <div className="grid gap-4 py-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h3 id="t-tema" className="font-medium text-tinta">
              Tema
            </h3>
            <p className="mt-1 text-sm text-tinta-3">Con «Sistema», Nua sigue la configuración de tu computador o teléfono.</p>
          </div>
          <div role="radiogroup" aria-labelledby="t-tema" className="flex gap-5 text-sm">
            {THEMES.map((theme) => (
              <label key={theme.value} className="tactil flex cursor-pointer items-center gap-2 text-tinta">
                <input
                  type="radio"
                  name="tema"
                  value={theme.value}
                  checked={preference === theme.value}
                  onChange={() => setPreference(theme.value)}
                  className="h-4 w-4 cursor-pointer accent-acento"
                />
                {theme.label}
              </label>
            ))}
          </div>
        </div>

        <div className="grid gap-4 py-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h3 id="t-recordatorio" className="font-medium text-tinta">
              Recordatorio de cobranza en el resumen
            </h3>
            <p className="mt-1 text-sm text-tinta-3">
              Muestra la lista de pendientes en el resumen: cuotas atrasadas, contratos por terminar, propiedades disponibles y
              contratos por comenzar.
            </p>
          </div>
          <Switch aria-labelledby="t-recordatorio" checked={showPending} onChange={(e) => togglePending(e.target.checked)} />
        </div>

        <div className="grid gap-4 py-6 sm:grid-cols-[1fr_18rem] sm:items-center">
          <div>
            <h3 id="t-zona" className="font-medium text-tinta">
              Zona horaria
            </h3>
            <p className="mt-1 text-sm text-tinta-3">
              Define qué día es «hoy» para ti: el mes en curso, las cuotas vencidas y las fechas que se proponen al registrar
              pagos, gastos y contratos.
            </p>
          </div>
          <Select
            aria-labelledby="t-zona"
            value={me.timezone}
            disabled={update.isPending}
            onChange={(e) => changeZone(e.target.value)}
          >
            {zones.map((zone) => (
              <option key={zone.value} value={zone.value}>
                {zone.label} · {timeZoneOffsetLabel(zone.value)}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </section>
  );
}
