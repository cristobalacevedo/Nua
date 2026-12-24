import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { renderPage } from "../test/msw";
import { filePath } from "../hooks/useFile";
import { PrivateImage, PrivateImageLink } from "./PrivateFile";

// Las fotos y boletas se piden con la sesión y se muestran desde la memoria del navegador.

const seen: (string | null)[] = [];
const server = setupServer(
  http.get("*/media/properties/a.png", ({ request }) => {
    seen.push(request.headers.get("Authorization"));
    return new HttpResponse(new Blob(["png"], { type: "image/png" }));
  }),
  http.get("*/media/properties/no.png", () => HttpResponse.json({}, { status: 404 })),
);

beforeEach(() => {
  server.listen({ onUnhandledRequest: "error" });
  seen.length = 0;
  URL.createObjectURL = vi.fn(() => "blob:nua/1");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => server.close());

describe("DEF-19 RF04 archivos con sesión", () => {
  it("pide la foto con el token, la muestra y libera la memoria al salir", async () => {
    const { unmount } = renderPage(
      <PrivateImageLink src="http://localhost:8000/media/properties/a.png">
        <PrivateImage src="http://localhost:8000/media/properties/a.png" alt="Foto" />
      </PrivateImageLink>,
      "/",
    );
    expect(await screen.findByRole("img", { name: "Foto" })).toHaveAttribute("src", "blob:nua/1");
    expect(screen.getByRole("link")).toHaveAttribute("href", "blob:nua/1");
    expect(seen).toEqual(["Bearer token-de-prueba"]); // una sola petición para la imagen y el enlace
    unmount();
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:nua/1"));
  });

  it("si no está o no la puede ver, lo dice en su lugar", async () => {
    renderPage(<PrivateImage src="/media/properties/no.png" alt="Foto" />, "/");
    expect(await screen.findByText("No se pudo cargar")).toBeInTheDocument();
  });

  it("el token solo va a nuestra API, aunque la dirección diga otro servidor", () => {
    expect(filePath("https://otro.cl/media/properties/a.png?x=1")).toBe("media/properties/a.png");
  });
});
