// Un PDF mínimo con textos en su posición, para subir una cartola como la que se descarga del banco.
// (El tsconfig del frontend no incluye los tipos de Node; Playwright corre en Node y sí tiene `Buffer`.)
declare const Buffer: { from(data: string, encoding: "latin1"): any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Cada texto va en [x, línea, texto]: x en puntos desde la izquierda y las líneas desde arriba. */
export function textPdf(cells: [number, number, string][]) {
  const escape = (text: string) => text.replace(/[\\()]/g, "\\$&");
  const content = cells.map(([x, line, text]) => `BT /F1 9 Tf ${x} ${740 - line * 14} Td (${escape(text)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}
