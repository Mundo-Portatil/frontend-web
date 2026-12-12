import { isAxiosError } from 'axios';

export type AppErrorKind =
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'server'
  | 'network'
  | 'unknown';

/**
 * Application-level error, ready to be consumed by the UI.
 * Messages are user-facing and written in Spanish.
 */
export interface AppError {
  kind: AppErrorKind;
  status?: number;
  message: string;
}

/** Global error payload structure returned by the backend. */
interface BackendErrorPayload {
  message?: string | string[];
  error?: string;
  statusCode?: number;
}

const KIND_MESSAGES: Record<AppErrorKind, string> = {
  validation: 'Datos inválidos. Revisa la información enviada.',
  unauthorized: 'Credenciales inválidas o sesión expirada.',
  forbidden: 'No tienes autorización para realizar esta operación.',
  notFound: 'El recurso solicitado no existe.',
  server: 'Error interno del servidor. Intenta nuevamente.',
  network: 'No se pudo establecer comunicación con el servidor. Verifica tu conexión.',
  unknown: 'Ha ocurrido un error inesperado. Intenta nuevamente.',
};

/**
 * Extracts the backend `message` field, accepting both shapes of the global
 * error contract: a plain string or an array of validation strings (the first
 * meaningful entry is used).
 */
function readBackendMessage(payload: BackendErrorPayload | undefined): string | undefined {
  if (!payload || payload.message === undefined || payload.message === null) {
    return undefined;
  }
  if (Array.isArray(payload.message)) {
    return payload.message.find((item) => typeof item === 'string' && item.trim() !== '');
  }
  return typeof payload.message === 'string' && payload.message.trim() !== ''
    ? payload.message
    : undefined;
}

function kindForStatus(status: number): AppErrorKind {
  if (status === 400 || status === 422) {
    return 'validation';
  }
  if (status === 401) {
    return 'unauthorized';
  }
  if (status === 403) {
    return 'forbidden';
  }
  if (status === 404) {
    return 'notFound';
  }
  if (status >= 500) {
    return 'server';
  }
  return 'unknown';
}

const GENERIC_ENGLISH_HTTP_MESSAGES = new Set([
  'bad request',
  'unauthorized',
  'forbidden',
  'not found',
  'conflict',
  'unprocessable entity',
  'internal server error',
  'bad gateway',
  'service unavailable',
  'gateway timeout',
  'network error',
]);

function toFriendlyBackendMessage(raw: string, kind: AppErrorKind): string {
  const trimmed = raw.trim();
  const normalized = trimmed.toLowerCase();

  if (!trimmed || GENERIC_ENGLISH_HTTP_MESSAGES.has(normalized)) {
    return KIND_MESSAGES[kind];
  }
  if (/request failed with status code|network error|timeout of \d+ms|err_network/i.test(trimmed)) {
    return KIND_MESSAGES[kind];
  }
  if (/must be a uuid/i.test(trimmed)) {
    return 'Uno de los identificadores seleccionados no es válido.';
  }
  if (/should not exist/i.test(trimmed)) {
    return 'Se enviaron datos adicionales no permitidos. Revisa el formulario.';
  }
  if (/should not be empty/i.test(trimmed)) {
    return 'Completa todos los campos obligatorios.';
  }
  if (/must be an email/i.test(trimmed)) {
    return 'Ingresa un correo electrónico válido.';
  }
  if (/must be an integer|must not be less than|must be a number|must be a positive/i.test(trimmed)) {
    return 'Revisa los valores numéricos e inténtalo de nuevo.';
  }
  if (/must be one of the following values/i.test(trimmed)) {
    return 'Selecciona una opción válida de la lista.';
  }
  if (/must contain at least|must be an array/i.test(trimmed)) {
    return 'Agrega al menos un elemento válido antes de continuar.';
  }
  if (/must be a (string|boolean)/i.test(trimmed)) {
    return KIND_MESSAGES.validation;
  }
  if (/already exists/i.test(trimmed)) {
    return 'Ya existe un registro con esos datos.';
  }
  if (/not found/i.test(trimmed)) {
    return 'El registro solicitado no fue encontrado.';
  }
  if (/insufficient stock/i.test(trimmed)) {
    return 'No hay suficiente stock disponible para completar la operación.';
  }
  if (/^(database|prisma|query|syntax|unexpected token|internal server|cannot read|typeerror|referenceerror)/i.test(trimmed)) {
    return KIND_MESSAGES.server;
  }

  return trimmed;
}

const TIMEOUT_ERROR_MESSAGE =
  'El servidor está tardando más de lo habitual en responder. Inténtalo nuevamente en unos segundos.';

function isTimeoutAxiosError(error: { code?: string; message?: string }): boolean {
  return (
    error.code === 'ECONNABORTED' ||
    error.code === 'ETIMEDOUT' ||
    /timeout/i.test(error.message ?? '')
  );
}

/**
 * Converts any thrown error (Axios or otherwise) into a typed AppError with a
 * Spanish, user-friendly message. Internal backend details are never exposed.
 */
export function mapAxiosError(error: unknown): AppError {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === undefined) {
      // No response at all: timeout, network failure, or aborted request.
      return {
        kind: 'network',
        message: isTimeoutAxiosError(error) ? TIMEOUT_ERROR_MESSAGE : KIND_MESSAGES.network,
      };
    }
    const kind = kindForStatus(status);
    const backendMessage = readBackendMessage(error.response?.data as BackendErrorPayload | undefined);
    return {
      kind,
      status,
      // Validation and conflict-style messages from the contract are written
      // for end users and add actionable context. Technical or English strings
      // are mapped to business Spanish, and server errors use curated text.
      message:
        (kind === 'validation' || kind === 'unknown') && backendMessage
          ? toFriendlyBackendMessage(backendMessage, kind)
          : KIND_MESSAGES[kind],
    };
  }
  return { kind: 'unknown', message: KIND_MESSAGES.unknown };
}

/**
 * Returns the error as an AppError when it already has the expected shape
 * (e.g. rejected by the response interceptor), otherwise maps it.
 */
export function asAppError(error: unknown): AppError {
  if (
    typeof error === 'object' &&
    error !== null &&
    'kind' in error &&
    typeof (error as { kind: unknown }).kind === 'string' &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  ) {
    return error as AppError;
  }
  return mapAxiosError(error);
}
