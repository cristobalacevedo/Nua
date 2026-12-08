import axe from "axe-core";

/**
 * Fallas de accesibilidad (WCAG 2.1 A/AA) de un componente renderizado en jsdom, para las pruebas del kit
 * (anexos/plan-pruebas-automatizadas.md, sección 4.2). El contraste no se revisa aquí: jsdom no calcula
 * estilos; lo revisan los e2e con axe en el navegador (e2e/accesibilidad.spec.ts).
 */
export async function axeViolations(container: Element = document.body): Promise<string[]> {
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}
