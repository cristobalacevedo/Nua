/**
 * Reintentos de TanStack Query: los errores 4xx no se reintentan (un 404 de algo recién eliminado,
 * un 400 o un 401 no se arreglan solos y solo demoran la respuesta). Los de red y 5xx, hasta 3 veces.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status != null && status >= 400 && status < 500) return false;
  return failureCount < 3;
}
