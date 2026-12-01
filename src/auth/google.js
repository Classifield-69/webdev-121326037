'use strict';
// Клиентът към Google OAuth 2.0 / OpenID Connect (authorization code + PKCE).
// Единственото място, което знае адресите на Google. Не знае за HTTP заявката, бисквитките
// или базата: route-ът носи state/verifier в бисквитка, а правилата за акаунта са в
// authService.signInWithGoogle. Не е в src/routes/, защото checks/ex3.mjs търси там имена
// на доставчици (виж „Известни бележки“ в docs/PLAN.md).
const crypto = require('node:crypto');

const GOOGLE_CALLBACK_PATH = '/api/auth/google/callback';
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const TIMEOUT_MS = 10_000;

const randomToken = () => crypto.randomBytes(32).toString('base64url'); // 43 знака
const s256 = (verifier) => crypto.createHash('sha256').update(verifier).digest('base64url');

// Съобщенията започват с „Google:“ и никога не съдържат тайната, кода или токена.
const fail = (why) => new Error(`Google: ${why}`);

// Payload-ът на ID token-а (JWT: header.payload.signature).
// Подписът не се проверява: токенът идва директно от token endpoint по TLS, в отговор на заявка,
// удостоверена с client secret (OIDC Core 3.1.3.7). Проверяват се iss, aud и exp.
function decodeIdToken(idToken) {
  const parts = typeof idToken === 'string' ? idToken.split('.') : [];
  if (parts.length !== 3) throw fail('отговорът няма валиден id_token.');
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw fail('id_token не може да се прочете.');
  }
}

function createGoogleClient({ clientId, clientSecret, redirectUri, fetch = (...args) => globalThis.fetch(...args), now = () => Date.now() }) {
  // Адресът, към който браузърът отива, плюс state и PKCE verifier, които route-ът пази в бисквитка.
  function newAuthRequest() {
    const state = randomToken();
    const verifier = randomToken();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: s256(verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return { url: `${AUTH_ENDPOINT}?${params}`, state, verifier };
  }

  // Разменя кода от callback-а за ID token и връща профила. Мрежова грешка или таймаут
  // стигат до извикващия непроменени; route-ът ги превръща в auth_error=google.
  async function exchangeCode({ code, codeVerifier }) {
    const res = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        code_verifier: codeVerifier,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw fail(`token endpoint върна ${res.status}.`);
    const { id_token: idToken } = await res.json();

    const claims = decodeIdToken(idToken);
    if (!ISSUERS.includes(claims.iss)) throw fail('чужд издател (iss).');
    if (claims.aud !== clientId) throw fail('токенът не е за този клиент (aud).');
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now()) throw fail('токенът е изтекъл (exp).');
    if (typeof claims.sub !== 'string' || claims.sub === '') throw fail('липсва sub.');

    return { sub: claims.sub, email: claims.email, emailVerified: claims.email_verified === true, name: claims.name };
  }

  return { newAuthRequest, exchangeCode };
}

module.exports = { createGoogleClient, GOOGLE_CALLBACK_PATH };
