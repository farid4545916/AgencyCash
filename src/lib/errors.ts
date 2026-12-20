export type FieldErrors = Record<string, string>;

/** Erreur "attendue" (validation, limite d'offre, ressource introuvable). */
export class AppError extends Error {
  constructor(
    message: string,
    public code: "validation" | "limit" | "not_found" | "conflict" | "forbidden" = "validation",
    public fieldErrors: FieldErrors = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}
