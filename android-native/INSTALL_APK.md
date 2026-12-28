# Como gerar e instalar o APK nativo do Melodify

O projeto `android-native/` é um app Android **100% nativo** (Kotlin + Jetpack Compose + AndroidX Media3), **sem WebView e sem PWA**.

## Opção 1 — Gerar o APK automaticamente no GitHub (mais fácil, sem instalar nada no PC)
1. Envie este projeto para o seu repositório no GitHub.
2. Abra a aba **Actions** → **Build Melodify Native Android APK** → **Run workflow**.
3. Ao terminar, baixe o artefato **`melodify-native-debug-apk`** (pronto para instalar direto no celular Android).
4. Para gerar um **Release assinado** automaticamente, adicione nos **Secrets** do repositório:
   - `MELODIFY_KEYSTORE_BASE64` (conteúdo do `.jks` em base64)
   - `MELODIFY_KEYSTORE_PASSWORD`
   - `MELODIFY_KEY_ALIAS`
   - `MELODIFY_KEY_PASSWORD`

## Opção 2 — Gerar no Android Studio (no PC)
1. Abra a pasta **`android-native/`** no Android Studio (aguarde o sync do Gradle).
2. Para instalar direto no celular via USB: conecte com **Depuração USB** ligada e clique em **Run**.
3. Para gerar o arquivo `.apk`:
   - Teste: menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Release assinado: copie `keystore.properties.example` para `keystore.properties`, gere sua chave com `keytool` e rode `gradle assembleRelease` (ou **Build → Generate Signed Bundle / APK → APK**).

## Instalar o `.apk` no celular Android
1. Transfira o arquivo `.apk` para o celular e toque nele.
2. Se o Android pedir permissão, habilite **Permitir desta fonte** para o gerenciador de arquivos.
3. Confirme **Instalar** e aceite a permissão de notificações (Android 13+) para controles na tela de bloqueio.

## Segurança
- Nenhuma chave privada (`GEMINI_API_KEY`, `YOUTUBE_API_KEY` ou senhas de keystore) fica dentro do APK.
- A URL do servidor pode ser alterada dentro da aba **Conta** do próprio aplicativo.
