import './style.css';

const $ = (id) => document.getElementById(id);
const USERS_KEY = 'entregas:usuarios:v1';
const SESSION_KEY = 'entregas:sessao:v1';
const BIO_KEY = 'entregas:biometria:v1';
const LEGACY_KEYS = ['entregas-dados','entregas-preco','entregas-objetivo','entregas-registros-mensais','entregas-diarios-v2'];

// Carregar Capacitor apenas se necessário e com tratamento de erro
let isNative = false;
let Capacitor = null;
let App = null;
let BiometricAuth = null;

async function loadCapacitor() {
  try {
    const coreModule = await import('@capacitor/core');
    Capacitor = coreModule.Capacitor;
    isNative = Capacitor.isNativePlatform();
    
    if (isNative) {
      const appModule = await import('@capacitor/app');
      App = appModule.App;
      const bioModule = await import('@aparajita/capacitor-biometric-auth');
      BiometricAuth = bioModule.BiometricAuth;
    }
  } catch (e) {
    console.warn('Capacitor não disponível no ambiente web:', e.message);
    isNative = false;
  }
}
let users = read(USERS_KEY, []);
if (!Array.isArray(users)) users = [];
let activeUser = null;

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
function showMessage(message, type='error') {
  const el = $('authMessage');
  el.textContent = message;
  el.dataset.type = type;
  el.hidden = false;
}
function clearMessage() { $('authMessage').hidden = true; $('authMessage').textContent = ''; }
function showPanel(name) {
  document.querySelectorAll('.auth-panel').forEach(p => p.hidden = p.id !== `auth-${name}`);
  clearMessage();
}
function normalizeEmail(v) { return v.trim().toLowerCase(); }
function normalizeUsername(v) { return v.trim().toLowerCase(); }
function toBase64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
function fromBase64(value) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
async function hashPassword(password, saltText) {
  const salt = saltText ? fromBase64(saltText) : crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, material, 256);
  return { salt: toBase64(salt), passwordHash: toBase64(bits) };
}
async function passwordMatches(password, user) {
  const result = await hashPassword(password, user.salt);
  return result.passwordHash === user.passwordHash;
}
function setCurrentUser(user) {
  activeUser = user;
  sessionStorage.setItem(SESSION_KEY, user.id);
  window.ENTREGAS_ACCOUNT_ID = user.id;
  window.ENTREGAS_ACCOUNT_EXPORT = { id:user.id, username:user.username, email:user.email, salt:user.salt, passwordHash:user.passwordHash };
  $('authScreen').hidden = true;
  $('appShell').hidden = false;
  $('accountName').textContent = user.username;
  $('enableBiometric').hidden = !isNative;
  $('enableBiometric').textContent = user.biometricEnabled ? 'Biometria ativada neste aparelho' : 'Ativar biometria neste aparelho';
  if (window.__ENTREGAS_APP_STARTED) { window.location.reload(); return; }
  window.__ENTREGAS_APP_STARTED = true;
  import('./src/app.js');
}
function migrateLegacyData(userId) {
  const hasLegacy = LEGACY_KEYS.some(k => localStorage.getItem(k) !== null);
  if (!hasLegacy) return false;
  for (const key of LEGACY_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null && key !== 'entregas-dados') localStorage.setItem(`entregas:${userId}:${key}`, value);
  }
  return true;
}
async function register(event) {
  event.preventDefault(); clearMessage();
  const username = $('newUsername').value.trim();
  const email = normalizeEmail($('newEmail').value);
  const password = $('newPassword').value;
  const confirmPassword = $('confirmPassword').value;
  if (username.length < 3) return showMessage('O usuário precisa ter pelo menos 3 caracteres.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showMessage('Informe um e-mail válido.');
  if (password.length < 6) return showMessage('A senha precisa ter pelo menos 6 caracteres.');
  if (password !== confirmPassword) return showMessage('As senhas não coincidem.');
  if (users.some(u => u.email === email || u.username.toLowerCase() === username.toLowerCase())) return showMessage('Este usuário ou e-mail já está cadastrado neste dispositivo.');
  const credentials = await hashPassword(password);
  const user = { id: crypto.randomUUID(), username, email, ...credentials, biometricEnabled:false, createdAt:new Date().toISOString() };
  const firstAccount = users.length === 0;
  users.push(user); write(USERS_KEY, users);
  if (firstAccount) migrateLegacyData(user.id);
  $('registerForm').reset();
  setCurrentUser(user);
}
async function login(event) {
  event.preventDefault();
  clearMessage();

  const identity = $('loginIdentity').value.trim().toLowerCase();
  const password = $('loginPassword').value;

  const user = users.find(
    u => u.email === identity || u.username.toLowerCase() === identity
  );

  if (!user || !(await passwordMatches(password, user))) {
    return showMessage('Usuário/e-mail ou senha incorretos.');
  }

  const wantsBiometric = isNative && $('loginBiometricToggle').checked;

  if (wantsBiometric && BiometricAuth) {
    try {
      const check = await BiometricAuth.checkBiometry();

      if (check.isAvailable) {
        await BiometricAuth.authenticate({
          reason: 'Confirme sua identidade para ativar o acesso biométrico.',
          cancelTitle: 'Cancelar',
          allowDeviceCredential: false,
          androidTitle: 'Ativar acesso biométrico',
          androidSubtitle: 'Meu Controle de Entregas'
        });

        // Só ativa depois da confirmação biométrica.
        user.biometricEnabled = true;
        write(USERS_KEY, users);
        write(BIO_KEY, { userId: user.id });

      } else {
        console.warn('Biometria indisponível. Continuando com senha.');
      }
    } catch (e) {
      // Cancelamento ou falha não impedem o login por senha.
      console.warn('Biometria não confirmada. Continuando com senha.');
    }
  }

  $('loginForm').reset();
  setCurrentUser(user);
}
async function recover(event) {
  event.preventDefault(); clearMessage();
  const email = normalizeEmail($('recoverEmail').value);
  const user = users.find(u => u.email === email);
  if (!user) return showMessage('Não encontramos esse e-mail neste dispositivo.');
  const password = $('recoveryPassword').value;
  const confirm = $('recoveryConfirm').value;
  if (password.length < 6) return showMessage('A nova senha precisa ter pelo menos 6 caracteres.');
  if (password !== confirm) return showMessage('As senhas não coincidem.');
  const credentials = await hashPassword(password);
  Object.assign(user, credentials); write(USERS_KEY, users);
  $('recoverForm').reset();
  $('loginPassword').value = '';
  document.querySelectorAll('.password-toggle').forEach(button => {
    const field = $(button.dataset.passwordToggle);
    if (field) field.type = 'password';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Mostrar senha');
  });
  showPanel('login'); showMessage('Senha alterada. Agora você já pode entrar.', 'success');
}
async function enableBiometric() {
  if (!isNative || !activeUser || !BiometricAuth) return;
  try {
    const check = await BiometricAuth.checkBiometry();
    if (!check.isAvailable) return showMessage('Este aparelho não tem biometria disponível ou configurada.');
    await BiometricAuth.authenticate({ reason:'Confirme sua identidade para ativar o acesso biométrico.', cancelTitle:'Cancelar', allowDeviceCredential:false, androidTitle:'Ativar acesso biométrico', androidSubtitle:'Meu Controle de Entregas' });
    activeUser.biometricEnabled = true; write(USERS_KEY, users);
    write(BIO_KEY, { userId:activeUser.id });
    $('enableBiometric').textContent = 'Biometria ativada neste aparelho';
    showMessage('Acesso biométrico ativado!', 'success');
  } catch (e) { showMessage('Não foi possível ativar a biometria. Você continua podendo entrar com senha.'); }
}
async function biometricLogin() {
  clearMessage();
  if (!isNative || !BiometricAuth) return;
  const saved = read(BIO_KEY, null);
  const user = saved && users.find(u => u.id === saved.userId && u.biometricEnabled);
  if (!user) return showMessage('Nenhuma conta está configurada para biometria neste aparelho.');
  try {
    await BiometricAuth.authenticate({ reason:'Entre no Meu Controle de Entregas.', cancelTitle:'Cancelar', allowDeviceCredential:false, androidTitle:'Entrar com biometria', androidSubtitle:'Meu Controle de Entregas' });
    setCurrentUser(user);
  } catch (e) { showMessage('Autenticação cancelada ou não reconhecida. Entre com sua senha.'); }
}
function updateBiometricButton() {
  const saved = read(BIO_KEY, null);
  $('biometricLogin').hidden = !isNative || !saved || !users.some(u => u.id === saved.userId && u.biometricEnabled);
}
function logout() {
  sessionStorage.removeItem(SESSION_KEY); activeUser = null;
  $('appShell').hidden = true; $('authScreen').hidden = false; showPanel('login'); updateBiometricButton();
}
function exportAccountBackup(obj) {
  if (!obj || obj.version !== 3 || !obj.account || !obj.account.id || !obj.account.passwordHash || !obj.account.salt || !obj.diarios) throw new Error('Este arquivo não contém os dados de uma conta válida.');
  const a = obj.account;
  if (users.some(u => u.id === a.id || u.email === a.email)) throw new Error('Essa conta já existe neste dispositivo.');
  const restored = { ...a, biometricEnabled:false, createdAt:new Date().toISOString() };
  users.push(restored); write(USERS_KEY, users);
  for (const [key, value] of Object.entries({
    'entregas-preco':String(obj.preco), 'entregas-objetivo':String(obj.objetivo),
    'entregas-registros-mensais':JSON.stringify(obj.legado || {}), 'entregas-diarios-v2':JSON.stringify(obj.diarios)
  })) localStorage.setItem(`entregas:${restored.id}:${key}`, value);
  showMessage('Conta e dados importados. Entre com o e-mail/usuário e a senha que já utilizava.', 'success');
  showPanel('login');
}
async function importBackup(event) {
  const file = event.target.files?.[0]; if (!file) return;
  try { exportAccountBackup(JSON.parse(await file.text())); }
  catch (e) { showMessage(e.message || 'Não foi possível importar esse backup.'); }
  finally { event.target.value = ''; }
}


document.querySelectorAll('[data-password-toggle]').forEach(button => {
  button.addEventListener('click', () => {
    const field = $(button.dataset.passwordToggle);
    if (!field) return;

    const reveal = field.type === 'password';

    field.type = reveal ? 'text' : 'password';

    button.classList.toggle('is-visible', reveal);

    button.setAttribute('aria-pressed', String(reveal));
    button.setAttribute(
      'aria-label',
      reveal ? 'Ocultar senha' : 'Mostrar senha'
    );
  });
});


$('loginForm').addEventListener('submit', login);
$('registerForm').addEventListener('submit', register);
$('recoverForm').addEventListener('submit', recover);
$('showRegister').onclick = () => showPanel('register');
$('showRecover').onclick = () => showPanel('recover');
$('backToLogin1').onclick = $('backToLogin2').onclick = () => showPanel('login');
$('biometricLogin').onclick = biometricLogin;
$('enableBiometric').onclick = enableBiometric;
$('logoutButton').onclick = logout;
$('importAccountBackup').onclick = () => $('accountBackupFile').click();
$('accountBackupFile').addEventListener('change', importBackup);

// Inicializar aplicação

const menuButton = $('menuButton');
const menuDropdown = $('menuDropdown');

menuButton.addEventListener('click', (event) => {
    event.stopPropagation();

    const isOpen = !menuDropdown.hidden;

    menuDropdown.hidden = isOpen;
    menuButton.setAttribute('aria-expanded', String(!isOpen));
});

// Fechar ao clicar fora do menu
document.addEventListener('click', (event) => {
    if (!event.target.closest('.account-menu-wrapper')) {
        menuDropdown.hidden = true;
        menuButton.setAttribute('aria-expanded', 'false');
    }
});

// Fechar ao selecionar uma opção
menuDropdown.addEventListener('click', (event) => {
    if (event.target.closest('button')) {
        menuDropdown.hidden = true;
        menuButton.setAttribute('aria-expanded', 'false');
    }
});

async function initApp() {
  await loadCapacitor();
  $('loginBiometricOption').hidden = !isNative;
  
  updateBiometricButton();
  if (users.length === 0) showPanel('register');
  else showPanel('login');
  
  const savedSession = sessionStorage.getItem(SESSION_KEY);
  if (savedSession && users.some(u => u.id === savedSession)) {
    // A sessão fica neste dispositivo até a pessoa sair. O APK pode ser configurado para exigir biometria ao voltar.
    setCurrentUser(users.find(u => u.id === savedSession));
  }

  if (isNative && App) {
    App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive && activeUser) {
        sessionStorage.removeItem(SESSION_KEY);
        window.location.reload();
      }
    });
  }
}

initApp();
