/**
 * Íconos SVG en línea (sin dependencias).
 *
 * Trazados tomados de Material Design Icons de Google (Apache License 2.0),
 * los mismos que usaba @mui/icons-material, para conservar el aspecto de la UI.
 * Para agregar un ícono, copia su trazado (viewBox 24x24) y crea el componente con `createIcon`.
 */
import React from "react";

export type IconProps = React.SVGProps<SVGSVGElement> & { title?: string };

function createIcon(displayName: string, children: React.ReactNode) {
  const Icon = React.forwardRef<SVGSVGElement, IconProps>(({ className, title, ...props }, ref) => (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      fill="currentColor"
      focusable="false"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      className={className ?? "h-5 w-5"}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  ));
  Icon.displayName = displayName;
  return Icon;
}

export const CloseRoundedIcon = createIcon("CloseRoundedIcon", <path d="M18.3 5.71a.996.996 0 0 0-1.41 0L12 10.59 7.11 5.7a.996.996 0 0 0-1.41 0c-.39.39-.39 1.02 0 1.41L10.59 12 5.7 16.89c-.39.39-.39 1.02 0 1.41s1.02.39 1.41 0L12 13.41l4.89 4.89c.39.39 1.02.39 1.41 0s.39-1.02 0-1.41L13.41 12l4.89-4.89c.38-.38.38-1.02 0-1.4" />);
export const MoreHorizIcon = createIcon("MoreHorizIcon", <path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2m-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2" />);
export const KeyboardArrowDownRoundedIcon = createIcon("KeyboardArrowDownRoundedIcon", <path d="M8.12 9.29 12 13.17l3.88-3.88c.39-.39 1.02-.39 1.41 0s.39 1.02 0 1.41l-4.59 4.59c-.39.39-1.02.39-1.41 0L6.7 10.7a.996.996 0 0 1 0-1.41c.39-.38 1.03-.39 1.42 0" />);
export const CalendarTodayRoundedIcon = createIcon("CalendarTodayRoundedIcon", <path d="M20 3h-1V2c0-.55-.45-1-1-1s-1 .45-1 1v1H7V2c0-.55-.45-1-1-1s-1 .45-1 1v1H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2m-1 18H5c-.55 0-1-.45-1-1V8h16v12c0 .55-.45 1-1 1" />);
export const ChevronLeftRoundedIcon = createIcon("ChevronLeftRoundedIcon", <path d="M14.71 6.71a.996.996 0 0 0-1.41 0L8.71 11.3c-.39.39-.39 1.02 0 1.41l4.59 4.59c.39.39 1.02.39 1.41 0s.39-1.02 0-1.41L10.83 12l3.88-3.88c.39-.39.38-1.03 0-1.41" />);
export const ChevronRightRoundedIcon = createIcon("ChevronRightRoundedIcon", <path d="M9.29 6.71c-.39.39-.39 1.02 0 1.41L13.17 12l-3.88 3.88c-.39.39-.39 1.02 0 1.41s1.02.39 1.41 0l4.59-4.59c.39-.39.39-1.02 0-1.41L10.7 6.7c-.38-.38-1.02-.38-1.41.01" />);
export const CheckRoundedIcon = createIcon("CheckRoundedIcon", <path d="M9 16.17 5.53 12.7a.996.996 0 0 0-1.41 0c-.39.39-.39 1.02 0 1.41l4.18 4.18c.39.39 1.02.39 1.41 0L20.29 7.71c.39-.39.39-1.02 0-1.41a.996.996 0 0 0-1.41 0z" />);
