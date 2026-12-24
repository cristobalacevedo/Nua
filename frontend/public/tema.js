// Aplica el tema antes del primer render para evitar el destello (misma regla que AppThemeProvider):
// "dark" o "light" guardados mandan; sin valor guardado, se sigue al sistema operativo. Va en un archivo
// aparte (no en línea) para que la CSP de producción prohíba los scripts en línea (nginx).
try {
  var tema = localStorage.getItem("themeMode");
  if (tema === "dark" || (tema !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.classList.add("dark");
  }
} catch {
  // Sin acceso a localStorage: queda el tema claro.
}
