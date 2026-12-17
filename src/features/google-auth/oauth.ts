import { invoke } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import { http, isTauri } from '../../lib/http'
import { GoogleAuthConfig } from '../../types'

export const GOOGLE_OAUTH_PORT = 9000
export const GOOGLE_REDIRECT_URI = `http://localhost:${GOOGLE_OAUTH_PORT}/auth/google/callback`
export const GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/webmasters',
  'https://www.googleapis.com/auth/youtube',
  'https://www.googleapis.com/auth/youtube.upload',
]

interface OAuthCallbackResult {
  code: string | null
  state: string | null
  error: string | null
  error_description: string | null
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function generateRandomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return base64UrlEncode(bytes)
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier)
  const digest = await crypto.subtle.digest('SHA-256', encoded)
  return base64UrlEncode(new Uint8Array(digest))
}

export function parseGoogleOAuthClientJson(rawJson: string): { clientId: string; clientSecret: string } {
  const parsed = JSON.parse(rawJson)
  const cfg = parsed.web || parsed.installed || parsed
  const clientId = typeof cfg?.client_id === 'string' ? cfg.client_id.trim() : ''
  const clientSecret = typeof cfg?.client_secret === 'string' ? cfg.client_secret.trim() : ''
  if (!clientId) {
    throw new Error('Không tìm thấy client_id trong file JSON OAuth.')
  }
  return { clientId, clientSecret }
}

export async function cancelGoogleOAuth(): Promise<void> {
  if (!isTauri()) return
  await invoke('cancel_google_oauth_listener').catch(() => {})
}

export async function loginWithGoogleOAuth(params: {
  clientId: string
  clientSecret?: string
}): Promise<GoogleAuthConfig> {
  const clientId = params.clientId.trim()
  const clientSecret = params.clientSecret?.trim() || undefined

  if (!clientId) {
    throw new Error('Vui lòng nhập Google OAuth Client ID trước khi đăng nhập.')
  }
  if (!isTauri()) {
    throw new Error('Đăng nhập OAuth 2.0 loopback cổng 9000 chỉ hoạt động trên ứng dụng Desktop Tauri.')
  }

  const state = generateRandomToken(24)
  const codeVerifier = generateRandomToken(48)
  const codeChallenge = await generateCodeChallenge(codeVerifier)

  // Start Rust TCP listener on localhost:9000 before launching browser
  const callbackPromise = invoke<OAuthCallbackResult>('start_google_oauth_listener', {
    port: GOOGLE_OAUTH_PORT,
  })

  await new Promise((resolve) => setTimeout(resolve, 180))

  const authParams = new URLSearchParams({
    client_id: clientId,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: GOOGLE_OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  })

  await openUrl(`https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`)

  const callback = await callbackPromise
  if (callback.error) {
    throw new Error(callback.error_description || `Google OAuth lỗi: ${callback.error}`)
  }
  if (!callback.code) {
    throw new Error('Không nhận được authorization code từ Google.')
  }
  if (callback.state !== state) {
    throw new Error('OAuth state không khớp. Vui lòng thử lại.')
  }

  const tokenParams = new URLSearchParams({
    client_id: clientId,
    code: callback.code,
    code_verifier: codeVerifier,
    redirect_uri: GOOGLE_REDIRECT_URI,
    grant_type: 'authorization_code',
  })
  if (clientSecret) {
    tokenParams.set('client_secret', clientSecret)
  }

  const tokenRes = await http.post('https://oauth2.googleapis.com/token', tokenParams.toString(), {
    'Content-Type': 'application/x-www-form-urlencoded',
  })
  const tokenData = await tokenRes.json().catch(() => ({}))

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description || tokenData.error || `Đổi token thất bại (${tokenRes.status})`
    )
  }

  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || undefined,
    expiresAt: Date.now() + (Number(tokenData.expires_in) || 3600) * 1000,
    clientId,
    clientSecret,
  }
}
