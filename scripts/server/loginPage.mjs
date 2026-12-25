const COPY = {
  'zh-CN': {
    lang: 'zh-CN',
    title: '登录 · 洛希来信',
    eyebrow: 'ROCHE LETTER · 自托管实例',
    heading: '登录洛希来信',
    subtitle: '登录后保持 30 天免登录（日常使用自动续期），支持浏览器自动保存密码。',
    usernameLabel: '用户名',
    usernamePlaceholder: '输入用户名（默认 admin）',
    passwordLabel: '密码',
    passwordPlaceholder: '输入密码…',
    submit: '登录',
    submitting: '正在验证…',
    invalid: '用户名或密码不正确，请重试。',
    rateLimited: '尝试次数过多，请稍后再试。',
    networkError: '网络异常，请稍后重试。',
  },
  en: {
    lang: 'en',
    title: 'Sign in · Roche Letter',
    eyebrow: 'ROCHE LETTER · SELF-HOSTED',
    heading: 'Sign in to Roche Letter',
    subtitle: 'Stays signed in for 30 days with automatic daily renewal. Compatible with browser password managers.',
    usernameLabel: 'Username',
    usernamePlaceholder: 'Enter username (default: admin)',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter password…',
    submit: 'Sign in',
    submitting: 'Checking…',
    invalid: 'Incorrect username or password. Please try again.',
    rateLimited: 'Too many attempts. Please try again later.',
    networkError: 'Network error. Please try again.',
  },
  ja: {
    lang: 'ja',
    title: 'サインイン · Roche Letter',
    eyebrow: 'ROCHE LETTER · SELF-HOSTED',
    heading: 'Roche Letter にサインイン',
    subtitle: '30 日間ログインを維持します（日々の利用で自動延長）。ブラウザのパスワード保存に対応しています。',
    usernameLabel: 'ユーザー名',
    usernamePlaceholder: 'ユーザー名（既定: admin）',
    passwordLabel: 'パスワード',
    passwordPlaceholder: 'パスワードを入力…',
    submit: 'サインイン',
    submitting: '確認中…',
    invalid: 'ユーザー名またはパスワードが正しくありません。',
    rateLimited: '試行回数が多すぎます。しばらくしてから再試行してください。',
    networkError: '通信エラーが発生しました。再試行してください。',
  },
  es: {
    lang: 'es',
    title: 'Iniciar sesión · Roche Letter',
    eyebrow: 'ROCHE LETTER · AUTOALOJADO',
    heading: 'Iniciar sesión en Roche Letter',
    subtitle: 'Mantiene la sesión durante 30 días con renovación diaria automática. Compatible con gestores de contraseñas.',
    usernameLabel: 'Usuario',
    usernamePlaceholder: 'Nombre de usuario (predeterminado: admin)',
    passwordLabel: 'Contraseña',
    passwordPlaceholder: 'Escribe la contraseña…',
    submit: 'Iniciar sesión',
    submitting: 'Verificando…',
    invalid: 'Usuario o contraseña incorrectos. Inténtalo de nuevo.',
    rateLimited: 'Demasiados intentos. Vuelve a intentarlo más tarde.',
    networkError: 'Error de red. Vuelve a intentarlo.',
  },
  de: {
    lang: 'de',
    title: 'Anmelden · Roche Letter',
    eyebrow: 'ROCHE LETTER · SELF-HOSTED',
    heading: 'Bei Roche Letter anmelden',
    subtitle: 'Bleibt 30 Tage angemeldet mit automatischer täglicher Verlängerung. Kompatibel mit Passwortmanagern.',
    usernameLabel: 'Benutzername',
    usernamePlaceholder: 'Benutzername (Standard: admin)',
    passwordLabel: 'Passwort',
    passwordPlaceholder: 'Passwort eingeben…',
    submit: 'Anmelden',
    submitting: 'Wird geprüft…',
    invalid: 'Benutzername oder Passwort falsch. Bitte erneut versuchen.',
    rateLimited: 'Zu viele Versuche. Bitte später erneut versuchen.',
    networkError: 'Netzwerkfehler. Bitte erneut versuchen.',
  },
};

const FAVICON_DATA_URI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' fill='none'%3E%3Crect x='2' y='2' width='60' height='60' rx='14' fill='%230b1518' stroke='%23203840' stroke-width='1.5'/%3E%3Ccircle cx='32' cy='32' r='21' stroke='%23c8dfe4' stroke-width='2.1'/%3E%3Cellipse cx='32' cy='32' rx='10.5' ry='21' stroke='%237ea8b3' stroke-width='1.8' transform='rotate(35 32 32)'/%3E%3Cpath d='M11 35c13.5-12 27-12 42-6' stroke='%23c8dfe4' stroke-width='1.9' stroke-linecap='round'/%3E%3Ccircle cx='45.5' cy='16.5' r='7.5' fill='%23e6bc8a' opacity='.26'/%3E%3Ccircle cx='45.5' cy='16.5' r='4.5' fill='%23e6bc8a' stroke='%230b1518' stroke-width='2.2'/%3E%3C/svg%3E";

export function detectLoginLocale(acceptLanguage = '') {
  const lower = String(acceptLanguage || '').toLowerCase();
  for (const part of lower.split(',')) {
    const tag = part.split(';')[0].trim();
    if (tag.startsWith('zh')) return 'zh-CN';
    if (tag.startsWith('ja')) return 'ja';
    if (tag.startsWith('es')) return 'es';
    if (tag.startsWith('de')) return 'de';
    if (tag.startsWith('en')) return 'en';
  }
  return 'zh-CN';
}

export function renderLoginPage(acceptLanguage = '') {
  const locale = detectLoginLocale(acceptLanguage);
  const t = COPY[locale] ?? COPY['zh-CN'];
  const clientMessages = JSON.stringify({
    submit: t.submit,
    submitting: t.submitting,
    invalid: t.invalid,
    rateLimited: t.rateLimited,
    networkError: t.networkError,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0b1518"><meta name="color-scheme" content="dark"><link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}"><title>${t.title}</title><style>
*{box-sizing:border-box}
html,body{height:100%;margin:0;background:radial-gradient(circle at 50% 28%,#13262c 0%,#0b1518 68%);color:#ede9e0;font:400 14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Noto Sans CJK SC",sans-serif;-webkit-font-smoothing:antialiased}
body{display:grid;place-items:center;padding:max(20px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.card{width:min(400px,100%);padding:24px;border:1px solid rgba(215,229,232,.14);border-radius:14px;background:rgba(13,25,29,.92);box-shadow:0 24px 64px rgba(0,0,0,.48)}
.head{display:flex;align-items:center;gap:12px;padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid rgba(215,229,232,.09)}
.eyebrow{display:block;font:500 10px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.1em;color:rgba(215,229,232,.52)}
h1{margin:3px 0 0;font-size:17px;font-weight:500;color:#ede9e0}
.sub{margin:0 0 16px;font-size:13px;line-height:1.55;color:rgba(237,233,224,.72)}
form{display:grid;gap:12px}
label{display:grid;gap:6px;font-size:12px;color:rgba(237,233,224,.74)}
input{width:100%;min-height:42px;padding:8px 12px;border:1px solid rgba(215,229,232,.18);border-radius:8px;background:rgba(255,255,255,.04);color:#ede9e0;font-size:16px;outline:0;transition:border-color .15s,box-shadow .15s}
input:focus-visible{border-color:#7ec4b4;box-shadow:0 0 0 2px rgba(126,196,180,.24)}
.err{margin:0;min-height:18px;font-size:12.5px;color:#f08a80}
.err:empty{display:none}
button{width:100%;min-height:44px;margin-top:2px;border:1px solid rgba(126,196,180,.42);border-radius:8px;background:rgba(126,196,180,.14);color:#ede9e0;font:500 14px/1 inherit;cursor:pointer;transition:background .15s,border-color .15s}
button:hover:not(:disabled){background:rgba(126,196,180,.22);border-color:rgba(126,196,180,.68)}
button:focus-visible{outline:2px solid #7ec4b4;outline-offset:2px}
button:disabled{opacity:.55;cursor:default}
</style></head><body><main class="card"><header class="head"><svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="14" stroke="#c8dfe4" stroke-width="1.2"/><ellipse cx="20" cy="20" rx="7" ry="14" stroke="#7ea8b3" stroke-width="1.1" transform="rotate(35 20 20)"/><path d="M6 22c9-8 18-8 28-4" stroke="#c8dfe4" stroke-width="1.1"/><circle cx="29" cy="9" r="3" fill="#e6bc8a" stroke="#0b1518" stroke-width="2"/></svg><div><span class="eyebrow">${t.eyebrow}</span><h1>${t.heading}</h1></div></header><p class="sub">${t.subtitle}</p><form id="login-form" method="post" action="/api/auth/login"><label><span>${t.usernameLabel}</span><input id="username" name="username" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="${t.usernamePlaceholder}" required autofocus></label><label><span>${t.passwordLabel}</span><input id="password" name="password" type="password" autocomplete="current-password" placeholder="${t.passwordPlaceholder}" required></label><p id="auth-error" class="auth-error err" role="alert"></p><button id="submit-btn" type="submit">${t.submit}</button></form></main><script>
(()=>{const M=${clientMessages};const f=document.getElementById('login-form'),u=document.getElementById('username'),p=document.getElementById('password'),e=document.getElementById('auth-error'),b=document.getElementById('submit-btn');
f.addEventListener('submit',async ev=>{ev.preventDefault();const user=u.value.trim(),pass=p.value;if(!user||!pass||b.disabled)return;b.disabled=true;b.textContent=M.submitting;e.textContent='';
try{const r=await fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({username:user,password:pass})});
if(r.ok){location.replace('/');return}
e.textContent=r.status===429?M.rateLimited:M.invalid;p.select();p.focus()}
catch{e.textContent=M.networkError}
finally{b.disabled=false;b.textContent=M.submit}})})();
</script></body></html>`;
}
