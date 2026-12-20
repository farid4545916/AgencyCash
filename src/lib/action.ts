import { AppError, type FieldErrors } from "./errors";
import { formToObject } from "./validation";

export interface FormState {
  error?: string;
  notice?: string;
  fieldErrors?: FieldErrors;
  values?: Record<string, string>;
  report?: unknown;
}

/**
 * Exécute une action serveur : les AppError (validation, limite d'offre…) deviennent un
 * état de formulaire affichable ; toute autre erreur — y compris les redirections de
 * Next.js — est relancée telle quelle.
 */
export async function guarded(form: FormData, fn: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await fn()) ?? {};
  } catch (e) {
    if (e instanceof AppError) {
      const values = formToObject(form);
      delete values.password; delete values.newPassword;
      return { error: e.message, fieldErrors: e.fieldErrors, values };
    }
    throw e;
  }
}
