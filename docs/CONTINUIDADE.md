# Continuidade do projeto

Passagem de bastão, escrita em 30/12/2026 na versão **1.8.0** e atualizada no mesmo dia, na **1.8.1**, na **1.9.0**, na **1.10.0**, na **1.11.0**, na **1.12.0** e na **1.13.0** (31/12). Até aqui o trabalho foi feito numa sessão do Claude na nuvem. **A partir de agora o projeto segue localmente, no PC do usuário (Windows).**

Leia nesta ordem: [CLAUDE.md](../CLAUDE.md) (regras e mapa do código), este arquivo (o que foi feito, o que falta), [GUIA.md](../GUIA.md) (uso) e [CHANGELOG.md](../CHANGELOG.md).

Este repositório é público: não escreva aqui chaves, e-mails, nomes de clientes nem conteúdo de projetos.

---

## 1. O que muda trabalhando no PC

- **A sessão local é a única que mexe no código.** A da nuvem para. Duas ao mesmo tempo se atropelam.
- **As Releases saem pelo robô do GitHub** (seção 4), que voltou a funcionar. Pelo PC é o plano B.
- **O app pode ser testado no Windows real.**
- **A pasta do código fica fora do Google Drive.** São milhares de arquivos pequenos. A pasta de *trabalho* (projetos, imagens, vídeos) pode ficar no Drive.
- Todo o código está em `main`. O que não veio da nuvem: a conversa, os zips de backup das versões (o histórico do Git tem todas) e a pasta `release/`, que não é versionada.

### Preparar o PC (uma vez)

Precisa de Git, Node.js LTS (22.16 ou mais novo) e GitHub CLI, com `gh auth login` feito. Na pasta do projeto:

```powershell
npm ci --ignore-scripts
```

```powershell
npm ci --prefix desktop --ignore-scripts
```

Para os testes de tela:

```powershell
npx playwright install chromium
```

Para abrir o aplicativo sem empacotar (`desktop/teste.mjs` sem caminho), baixe o Electron, porque o `--ignore-scripts` pula essa parte:

```powershell
node desktop/node_modules/electron/install.js
```

---

## 2. Situação das Releases

`v1.8.0`, `v1.8.1`, `v1.10.0`, `v1.13.0`, `v1.14.0`, `v1.15.1` e `v1.16.0` estão publicadas, montadas, instaladas, testadas e publicadas pelo robô. A 1.9.0 (páginas, grupos e seleção de vários no Space) e a 1.10.0 (vídeo de referência, painel de criar na lateral, botão direito) foram enviadas juntas em 31/12/2026: a Release é a `v1.10.0`, que já inclui a 1.9.0 (sem Release própria). A 1.11.0 mostra o andamento da atualização (download e instalação) e saiu junto com as duas seguintes em 01/01/2027, na Release `v1.13.0`. A 1.12.0 trouxe favoritar modelos, entradas de cada modelo conferidas no esquema oficial e preços; a 1.13.0, o `@` para citar referências e os clipes de movimento de câmera. A 1.11.0 e a 1.12.0 não têm Release própria. A 1.14.0 (01/01/2027) trouxe preço e gastos no Space, a lista de Spaces, a Nova aba no último projeto e o lado do painel de criar. A 1.15.1 (02/01/2027) inclui a 1.15.0, sem Release própria: ativar e desativar o MCP no Claude Code e no Codex, sem abrir janela sozinho. A janela da instalação vem do instalador novo, então já aparece para quem sai da 1.10.0; a do download só a partir da 1.11.0. O instalador foi testado no Windows com um app de mentira, e o robô agora testa a atualização por cima antes de publicar. Vídeo de referência foi testado com provedor falso e com o preço real do VidLab; nenhuma geração paga foi feita. Magnific e OpenRouter não têm essa entrada confirmada, então o app avisa e oferece a troca. Para conferir: `gh release list` e `gh run list --limit 5`.

---

## 3. Como lançar uma versão

Regra do usuário: **toda função nova é uma versão nova, com backup da anterior.** Função nova sobe o número do meio; correção sobe o último.

**1. Fechar a versão.** Feche o Estúdio antes: ele usa a mesma porta dos testes do aplicativo.

```powershell
npm run versao -- X.Y.Z "o que mudou, em linguagem simples"
```

Roda lint, testes, build e teste de tela, guarda o backup, atualiza os números (raiz e `desktop/`) e o CHANGELOG e faz o commit `vX.Y.Z: ...`. Não mude esse formato: é por ele que o Iniciar acha as versões. O texto do CHANGELOG aparece para o usuário no aviso de atualização.

**2. Enviar.**

```powershell
git push origin main
```

Com o robô funcionando, pare aqui: ele faz os passos 3 a 5. Acompanhe com `gh run list` e vá para o passo 6. **Não publique a mesma versão à mão ao mesmo tempo.** Os passos 3 a 5 são o plano B.

**3. Montar o instalador.** Um de cada vez:

```powershell
npm run build
```

```powershell
node desktop/montar.mjs
```

```powershell
npm run --prefix desktop instalador
```

Saem em `release/`: `Estudio-IA-Instalador-X.Y.Z.exe`, o `.exe.blockmap` e o `latest.yml`.

**4. Testar no Windows.** Instale pelo `.exe`, normalmente. Depois, com o Estúdio fechado:

```powershell
node desktop/teste.mjs "$env:LOCALAPPDATA\Programs\Estudio IA\Estudio IA.exe"
```

Esse caminho é o padrão; se o usuário escolheu outra pasta na instalação, use a dele. O teste cria um perfil temporário e não toca nos projetos nem nas chaves. No PC, **não** use a instalação silenciosa em pasta temporária que o robô usa (`/S /D=...`): ela troca o registro e os atalhos da instalação real.

**5. Publicar.** Escreva as notas em `release/notas.md` (o item do CHANGELOG e o aviso do SmartScreen) e rode:

```powershell
gh release create vX.Y.Z "release/Estudio-IA-Instalador-X.Y.Z.exe" "release/Estudio-IA-Instalador-X.Y.Z.exe.blockmap" "release/latest.yml" --target main --title "Estúdio IA X.Y.Z" --notes-file release/notas.md
```

- Os três arquivos precisam ser **da mesma montagem**. O `latest.yml` guarda a assinatura do `.exe`; misturar montagens faz a atualização falhar.
- Não mude os nomes dos arquivos.
- Não marque como rascunho nem pré-lançamento: o aplicativo não enxerga.
- Nunca apague Releases antigas: elas são o caminho para voltar de versão.

**6. Conferir a atualização** a partir de uma versão anterior instalada: deve aparecer **Atualizar agora / Lembrar depois**.

---

## 4. O robô do GitHub

`.github/workflows/instalador.yml` faz os passos 3 a 5 num Windows do GitHub a cada versão nova em `main`. A execução da 1.8.0 ficou horas em `queued` e depois rodou sozinha; a da 1.8.1 começou na hora e terminou em cerca de 3 minutos. A causa da espera não foi descoberta.

No PC do usuário a montagem ainda não funciona (seção 11), então o robô é o único caminho que publica hoje. Se ele voltar a travar, resolva a montagem local antes de desligá-lo.

---

## 5. O que o usuário quer do projeto

Uma plataforma de criação **própria e local**, que junta a **organização do Magnific** com o **visual e os modos de criação do Higgsfield**. Pontos que ele definiu:

- Clientes e projetos como pastas de verdade, que ele abre pelo Explorer e pode pôr no Google Drive.
- Várias abas abertas, projetos diferentes ao mesmo tempo, ícones pequenos no canto.
- Preço antes de gerar, saldo por provedor e gasto por take, cena, projeto e cliente. Sempre claro quem está cobrando.
- Trocar de provedor e de chave livremente.
- Claude e GPT por login, não só por chave.
- Uma versão padrão neutra, **Estúdio IA**, e a versão **StareLore Studio**, as duas com cor ajustável.
- Um Claude capaz de operar o programa.
- Um aplicativo comum: instalador, escolha de pasta na primeira vez, aviso de atualização.
- Pode usar código aberto de terceiros sem perguntar, **desde que a segurança seja conferida antes**.

**Como falar com ele:** português, direto, curto, sem floreio nem validação. Ele manda prints; compare com a tela real antes de responder.

---

## 6. O que já foi feito

| Versão | Entrega |
| --- | --- |
| 1.0.0 | Base: clientes e projetos como pastas, modos Imagem, Vídeo e Cinema, galeria com status e favoritos, vários Spaces por projeto, Motion, gastos com CSV, ferramentas para o Claude (MCP), Iniciar com atualização e backup |
| 1.0.1 | Voltar de versão sem depender de tags do Git |
| 1.0.2 | Nome StareLore Studio |
| 1.1.0 | Identidade visual da StareLore: logo, olho, fonte Archivo |
| 1.2.0 | Abas, tela de projetos com pastas e cores, Biblioteca, tags, filtros, seleção múltipla, busca `Ctrl+K`, Lixeira com restaurar |
| 1.3.0 | Duas marcas no mesmo programa, cor ajustável, Configurações numa tela só |
| 1.4.0 | Magnific e VidLab como provedores, preço e saldo antes de gerar, troca em um clique, painel de saldos, Motion com Claude ou GPT pelo login |
| 1.5.0 | Passo a passo para conectar cada provedor, botões Instalar e Entrar para Claude e GPT |
| 1.6.0 | Régua de duração até 60 s, proporção e qualidade em painéis, Projeto pessoal sempre presente, menu de blocos no ponteiro do Space, fim do anel que girava sem parar |
| 1.7.0 | Aplicativo para Windows com instalador e escolha de pasta, com detecção do Google Drive |
| 1.8.0 | Fio solto no vazio abre o menu e o bloco nasce ligado; soltar em cima de um bloco conecta; atualização pergunta antes, com Lembrar depois |
| 1.8.1 | No Windows, espera o arquivo ocupado (antivírus, Drive) em vez de falhar ao salvar; leitura ocupada não apaga mais favoritos, status e tags |

### Origem do código

- **OnunSpace** (MIT): servidor, canvas, Motion e MCP.
- **OpenStudio** (MIT): opções de cinema, movimentos de câmera e artes de exemplo.
- O Magnific e o Higgsfield serviram de referência de comportamento e visual, por prints. Nenhum código deles foi usado; mantenha assim.
- Registro completo em [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

---

## 7. Como funciona por dentro

O mapa dos arquivos está no CLAUDE.md. Aqui, as decisões que não são óbvias.

**Servidor e interface**
- React + Vite na tela, Node puro no servidor, só em `127.0.0.1:4318`. Em desenvolvimento, `npm run dev`, com a tela em `127.0.0.1:5178`.
- Space e Motion são o editor antigo (`src/App.tsx`), abertos em iframe dentro das abas. Eles salvam antes de a aba fechar.
- Variáveis: `ONUN_PORT` (porta), `ONUN_DATA_DIR` (chaves e estado), `ESTUDIO_PASTA` (pasta de trabalho), `ONUN_STATIC_DIR` (tela pronta), `ESTUDIO_DESKTOP` (dentro do aplicativo).

**Onde ficam os dados**
- *Pasta de trabalho:* `Clientes/`, `Lixeira/`, `Versoes/`. Dentro de cada projeto, `.estudio/` guarda prompts, gastos, status e Spaces.
- *Chaves:* `.onun/`, sempre no computador. Pelo Iniciar, na pasta do programa. No aplicativo, na pasta de dados do usuário no Windows (`%APPDATA%\Estudio IA\.onun`). São lugares diferentes, por isso quem vem do Iniciar cola as chaves de novo.
- O Projeto pessoal é criado pelo servidor e não vai para a Lixeira.

**Provedores**
- Claude e GPT operando o Estúdio: Configurações › Claude e GPT ativa e desativa o MCP com os comandos oficiais `mcp get`, `mcp add` e `mcp remove` (`server/assistants.ts`; o que é gravado vem de `server/mcpConfig.ts`). O Estúdio não abre o arquivo de configuração deles. Estado `outro` = aponta para outra instalação.
- O executável chamado com `server/mcp.js` nunca abre janela, mesmo sem `ELECTRON_RUN_AS_NODE` (`desktop/main.mjs`, coberto por `desktop/teste.mjs`). Até a 1.15.0, a janela do Estúdio abria sozinha com o MCP ligado no app do Codex.
- Space: o preço no botão de cada bloco vem de `NodePrice.tsx` (só consulta bloco visível, três por vez, guarda 5 minutos). Os gastos vêm de `/costs?space=` e acompanham o Space quando ele muda de projeto; exceção: mover o Space principal cria outro id, e o histórico fica com o antigo.
- Áudio e vídeo de referência (1.16.0): valem nos quatro provedores. Higgsfield e VidLab recebem por upload próprio. Magnific recebe dentro do pedido até 10 MB. OpenRouter só lê por link público, então o arquivo sobe pela conta do Higgsfield ou do VidLab, se uma estiver conectada (`publicLink` em `server/providers.ts`). O OpenRouter não publica quantos arquivos cada modelo aceita: os números em `server/openrouter.ts` são conservadores.
- Menu de adicionar blocos do Space (1.17.0): abas, modelos conectados com limites e preço, itens da Biblioteca. Blocos de apoio são `kind: 'text'` com `form` (`list`, `note`, `title`): anotação e título nunca entram no prompt; lista vira uma cópia do bloco por linha (`expandLists` em `shared/prompt.ts`), sempre com o preço total antes. Ainda não vieram dos prints do Magnific: aumentar qualidade, voz, música, efeitos sonoros, sincronizar fala, 3D e vetor.
- Onde se cria: ferramentas do Início usam o projeto pessoal; Nova aba usa o último projeto aberto. Space abre a lista (`spaces`), com filtro de projeto.
- Lado do painel de criar: `side` nas preferências, escolhido em Layout; no celular fica sempre embaixo. No aplicativo, nada pode ficar nos 47px de cima à direita: são os botões da janela.
- `@imagem1` e `@video1` (`shared/mentions.ts`, campo em `src/components/MentionField.tsx`): o texto guardado fica como a pessoa escreveu e cada provedor recebe a forma que o modelo entende. Seedance e Muse: `@Image1`; Kling 4.0 no Higgsfield: `@image_1`; os outros: `reference image 1`. Uma imagem citada vai como referência, não como primeiro quadro, quando o modelo tem essa opção.
- O que cada modelo do Higgsfield aceita sai do esquema oficial (`accepts` em `server/higgsfield.ts`), não de regra escrita à mão. Preço em texto: `server/higgsfieldPricing.ts`. Preço que não existe vira "sem preço antes", com o motivo: nunca inventar.
- Conferência grátis de 31/12/2026: 389 de 421 modelos com preço. O resto é cobrado por uso, está fora do ar ou exige entrada que o app não oferece.
- Higgsfield, Magnific, VidLab e OpenRouter. Magnific e VidLab dão preço exato e saldo real; Higgsfield e OpenRouter, preço estimado (≈).
- Créditos de provedores diferentes nunca são somados.
- Claude e GPT usam só os programas oficiais instalados. O Estúdio não lê token nem mexe no login.

**Aplicativo (`desktop/`)**
- `montar.mjs` junta em `desktop/programa/` o servidor compilado, a tela e as skills. A pasta é gerada: não edite.
- O servidor roda num processo separado. A porta 4318 é preferida, para manter abas, preferências e o endereço do MCP. Se o Iniciar estiver aberto, o aplicativo pede para fechá-lo.
- Se a pasta de trabalho sumir (Drive fechado), ele avisa em vez de criar outra vazia.
- Links de fora abrem no navegador, e a janela só mostra o Estúdio.
- `asar` está desligado de propósito: o servidor lê arquivos ao lado dele.
- As versões das dependências em `desktop/package.json` precisam ser iguais às da raiz. O `montar.mjs` recusa se não forem.
- Dentro do aplicativo, a tela enxerga `window.estudioApp` (trocar pasta, procurar atualização). Fora dele, não existe.

**Space**
- Ligações em `src/features/canvas/useConnections.ts`; menu em `AddPanel.tsx`; criação do bloco em `src/App.tsx` (`add`).
- O bloco nasce onde se clicou e desvia se for cair em cima de outro.

**MCP (Claude operando o Estúdio)**
- Já existe e é local. Funciona enquanto o Estúdio está aberto. A configuração aparece em Configurações, em **Claude e GPT**.
- Ferramentas `studio_*` em `server/mcp.ts`.

---

## 8. O que foi testado e o que não foi

**Passou, na 1.8.0**
- 160 testes automáticos, lint, tipos e build.
- Teste de tela completo com provedor falso (abas, pastas, criar, cinema, Space, Motion, gastos, celular), incluindo o fio solto e o desfazer.
- Aplicativo aberto de verdade **no Linux**: primeira pasta, Projeto pessoal, MCP, troca de pasta, reabertura e Drive fechado.
- Instalador **num simulador de Windows (Wine)**: instalar, criar atalhos, atualizar por cima limpando arquivos velhos e desinstalar preservando os dados.

**Passou, na 1.8.1, no Windows 11 real**
- 159 testes automáticos (2 pulados), lint, tipos, build e teste de tela com provedor falso. Inclui exportar um Motion em MP4 com o FFmpeg do PC.
- Instalador da Release e aplicativo instalado: primeira pasta, Projeto pessoal, MCP, troca de pasta, reabertura e Drive fechado.
- Google Drive real aparece na escolha da pasta. Trabalhar com os projetos dentro dele ainda não foi testado.
- Atualização de verdade da 1.8.0 para a 1.8.1: Lembrar depois e Atualizar agora com Reiniciar agora. Os botões dos avisos foram respondidos pelo teste, não por clique.

**Nunca foi testado**
- [ ] O botão "Quando eu fechar" da atualização.
- [ ] Qualquer geração com chave real, em qualquer provedor. **Custa dinheiro: estime e espere o ok do usuário.**
- [ ] Modelos novos do Higgsfield e edição de vídeo: o preço foi conferido com a API real; gerar, não.
- [ ] Áudio de referência numa geração real, nos quatro provedores, e vídeo de referência no Magnific e no OpenRouter: conferidos só com provedor falso e com a documentação.
- [ ] Citar referência com `@` numa geração real: o texto e o modo enviados foram conferidos com provedor falso.
- [ ] Leitura de saldo com chave real.
- [ ] Instalar e entrar no Claude e no GPT pelos botões, no Windows.
- [ ] Mac, pelo `Iniciar.command`.

---

## 9. Pendências

### Agora
1. [ ] Modo Cinema Studio mais próximo do Higgsfield. O usuário pediu para deixar na lista e melhorar depois.
2. [ ] Ouvir do usuário o que ainda está estranho no uso diário e lapidar. Foi a prioridade que ele deu antes do chat embutido.
3. [ ] Ver no PC do usuário as janelas de andamento da atualização (1.11.0). Só dá para conferir depois de publicar.
4. [ ] Montagem do instalador no PC (seção 11). Só importa se o robô parar.

### Melhorias conhecidas, ainda não pedidas
- Outra API qualquer, fora dos quatro provedores: hoje não dá. Cada provedor tem preço, envio e consulta próprios.
- Personagens treinados (Soul ID) do Higgsfield, que é como o SOUL Cinema aceita pessoa pela API.
- Ferramentas que só transformam um arquivo pronto (aumentar vídeo, melhorar voz, traduzir fala).
- Trazer as chaves do Iniciar para o aplicativo, em vez de colar de novo.
- FFmpeg junto do aplicativo, para exportar o Motion sem instalar nada. Exige conferir a licença.
- Assinatura digital, para sumir o aviso do Windows. É paga: decisão do usuário.
- Aplicativo para Mac.
- Áudio: hoje só importa, não gera.
- Funções de texto, como melhorar prompt. Foram citadas, mas **o usuário não aprovou**.

### Próxima grande etapa: Claude ou GPT dentro do aplicativo

O usuário descreveu a ideia e disse para deixar **para depois da lapidação**. Só comece quando ele mandar.

O que ele quer:
- Um chat num painel lateral, como a extensão do Claude no navegador, com escolha entre Claude e GPT.
- A pessoa diz o que quer fazer, e a IA cria o projeto, as pastas e subpastas, dá os nomes, monta o Space e organiza tudo, **com o aplicativo se mexendo à vista** enquanto a conversa acontece ao lado.
- Aceita imagens de referência.
- As conversas ficam em Markdown na pasta do projeto.
- Esse material alimenta um "cérebro" do aplicativo: a IA lembra de outros projetos quando fizer sentido, pela categoria ou porque a pessoa citou.
- É opcional. Quem não quiser usa a IA por fora, pelo MCP local, que já existe.

Ponto de partida sugerido, a validar com ele:
1. Usar as ferramentas `studio_*` do MCP como as mãos do chat, em vez de criar um segundo caminho.
2. Usar o login oficial do Claude e do GPT, como o Motion já faz em `server/assistants.ts`.
3. Conferir quais ações ainda faltam no MCP, principalmente criar e ligar blocos no Space.
4. Fazer a tela reagir ao vivo ao que o MCP muda.
5. Guardar conversas em Markdown no projeto e um índice geral na pasta de trabalho, sem chaves nem dados sensíveis.
6. Pedir confirmação antes de tudo que gasta ou manda para a Lixeira.

Entregue em partes: primeiro o chat que organiza, depois a memória do projeto, por último a memória entre projetos.

---

## 10. Regras que não podem quebrar

- Gerar custa dinheiro: estimar, mostrar, esperar o ok. Testes usam o provedor falso.
- Projetos antigos continuam abrindo.
- Nada é apagado: vai para a Lixeira.
- Chaves só em `.onun/`. Nunca no repositório, na pasta de trabalho, em log ou no chat.
- Nunca escrever a cor fixa. Conferir telas novas nas duas marcas.
- Código de terceiros: segurança e licença antes, registro depois, instalação com `--ignore-scripts`.
- Conferir a tela de verdade antes de dizer que está pronto, e dizer claramente o que não foi testado.

---

## 11. Problemas já vistos

| Sintoma | Causa e saída |
| --- | --- |
| Actions parado em `queued` | O GitHub não liberou máquina. Causa não descoberta. Na 1.8.0 destravou sozinho depois de horas |
| `electron-builder` some com código 5, sem mensagem, copiando `node_modules` | No PC do usuário, nas 6 tentativas o Kaspersky registrou um evento no mesmo segundo. Excluir a pasta não bastou. Provável, não provado. Use o robô |
| Aplicativo diz que o Estúdio já está aberto pelo Iniciar | A porta 4318 está ocupada. Feche a janela do Iniciar |
| Windows avisa ao abrir o instalador | Falta assinatura paga. **Mais informações**, **Executar assim mesmo** |
| `montar.mjs` reclama de versão diferente | Iguale a dependência em `desktop/package.json` à da raiz e rode `npm install --ignore-scripts` em `desktop/` |
| `teste.mjs` não acha o Electron | Rode `node desktop/node_modules/electron/install.js` |
| `git push` avisa que o repositório mudou de lugar | Só maiúsculas e minúsculas no nome. O envio funciona |

**Se precisar montar o instalador no Linux:** com o Wine num ambiente limpo (`env -i`, `LANG=C.UTF-8`). Sem UTF-8, os atalhos com "ú" não são criados. O PowerShell falso do Wine faz o instalador silencioso achar que o app está aberto e sair com código 2: tire-o do prefixo.
