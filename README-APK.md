# Meu Controle de Entregas — versão com contas locais

## O que foi incluído
- Cadastro, login e recuperação local de senha.
- Contas separadas por usuário no mesmo navegador/aparelho.
- Migração automática dos dados antigos para a primeira conta criada no dispositivo.
- Backup JSON com perfil da conta, hash PBKDF2 da senha e dados; nunca inclui a senha em texto puro.
- Importação do backup na tela inicial para restaurar a conta em outro aparelho.
- Preparação para APK Android com Capacitor e autenticação biométrica nativa opcional.

## Executar no navegador
Requer Node.js 20 ou superior.

```bash
npm install
npm run dev
```

## Gerar APK Android
Requer Android Studio e Android SDK instalados.

```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

No Android Studio, aguarde a sincronização do Gradle e use **Build > Build Bundle(s) / APK(s) > Build APK(s)**. Para compartilhar com poucas pessoas, envie o APK gerado em `android/app/build/outputs/apk/debug/` para testes; para distribuição estável, gere uma versão assinada em **Build > Generate Signed Bundle / APK**.

## Observações importantes
- Não existe sincronização automática entre aparelhos. Para trocar de aparelho, exporte o backup e importe-o no novo dispositivo.
- A recuperação por e-mail é local: não envia código nem confirma que a pessoa controla aquele endereço. Quem souber o e-mail cadastrado no aparelho poderá redefinir a senha.
- No APK, a sessão é bloqueada quando o aplicativo vai para segundo plano; ao voltar, a pessoa precisará autenticar novamente.
- A biometria nativa exige APK instalado; no navegador a opção não aparece. O Android mostra a própria tela do sistema para autenticação.
- O hash de senha é PBKDF2-SHA-256 com salt individual. O arquivo de backup contém esse hash para permitir a restauração da conta, portanto mantenha o backup privado.
- Como não há backend, isso é uma barreira de acesso local, não uma autenticação forte contra alguém com acesso técnico ao aparelho ou aos arquivos do aplicativo.

## Publicar no GitHub Pages
Foi incluído o workflow `.github/workflows/deploy.yml`. No repositório, configure **Settings > Pages > Build and deployment > Source: GitHub Actions**. Depois, envie os arquivos para a branch `main`; o GitHub Actions instalará as dependências, compilará o Vite e publicará a pasta `dist`.
