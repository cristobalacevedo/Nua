/** Si la persona pidió menos movimiento en su sistema (prefers-reduced-motion). */
export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

/** Lleva a una sección de la página: con desplazamiento suave, salvo que se prefiera menos movimiento. */
export function scrollToSection(id: string): void {
  // `?.()`: jsdom (los tests) no implementa scrollIntoView.
  document.getElementById(id)?.scrollIntoView?.({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
