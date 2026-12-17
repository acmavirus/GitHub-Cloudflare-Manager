import { fetch as tauriFetch } from '@tauri-apps/plugin-http'

export const isTauri = (): boolean => {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/**
 * Universal fetch function:
 * - Uses Tauri's native Rust HTTP client when running as Desktop App (100% bypasses CORS).
 * - Falls back to standard browser fetch when running in normal browser dev mode.
 */
export async function universalFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  if (isTauri()) {
    return tauriFetch(input as any, init as any)
  }
  return window.fetch(input, init)
}

function isBinaryOrFormBody(body: unknown): boolean {
  return (
    body instanceof FormData ||
    body instanceof Blob ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    body instanceof URLSearchParams
  )
}

async function sendRequest(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body?: any,
  headers: Record<string, string> = {}
) {
  const isJson = body && typeof body === 'object' && !isBinaryOrFormBody(body)
  return universalFetch(url, {
    method,
    headers: {
      ...(isJson ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: isJson ? JSON.stringify(body) : body,
  })
}

export const http = {
  get: async (url: string, headers: Record<string, string> = {}) => {
    return universalFetch(url, {
      method: 'GET',
      headers,
    })
  },

  post: (url: string, body?: any, headers: Record<string, string> = {}) =>
    sendRequest('POST', url, body, headers),

  put: (url: string, body?: any, headers: Record<string, string> = {}) =>
    sendRequest('PUT', url, body, headers),

  patch: (url: string, body?: any, headers: Record<string, string> = {}) =>
    sendRequest('PATCH', url, body, headers),

  delete: (url: string, body?: any, headers: Record<string, string> = {}) =>
    sendRequest('DELETE', url, body, headers),
}
