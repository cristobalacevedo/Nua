// Se importa primero en main.tsx: zod decide si compila sus validadores con `new Function` al crear cada
// esquema (al importar los módulos), y la CSP de producción prohíbe eval. Sin JIT no lo intenta, y el
// navegador deja de reportar la prueba como una violación de la CSP.
import { z } from "zod";

z.config({ jitless: true });
