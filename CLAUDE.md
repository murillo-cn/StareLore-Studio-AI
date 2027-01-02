# StareLore Studio

App local (Vite + React + Node). Fale com o usuário em português, direto e curto.

O projeto segue **localmente, no PC do usuário**. Estado atual, pendências e como lançar versão e Release: [docs/CONTINUIDADE.md](docs/CONTINUIDADE.md). Mantenha esse arquivo em dia.

## Regras

- **Toda função nova = versão nova.** Desenvolva, confira a tela, e feche com `npm run versao -- X.Y.Z "o que mudou"` (testa, guarda backup da anterior, atualiza CHANGELOG e faz o commit `vX.Y.Z: …`, que é como o iniciador acha as versões). Função nova sobe o número do meio; correção sobe o último.
- Só envie ao GitHub quando o usuário pedir: `git push origin main`.
- **Gerar custa dinheiro.** Estime antes e espere o ok. Testes usam o provedor falso de `scripts/studio-smoke.ts`.
- Projetos antigos precisam continuar abrindo. Mudou o formato em `.estudio/`? Leia também o anterior.
- Nada é apagado: arquivos vão para `Lixeira`.
- Chaves ficam só em `.onun/`. Nunca no repositório, na pasta de trabalho, em log ou no chat.
- Código de terceiros: confira licença e segurança antes, e registre em `THIRD_PARTY_NOTICES.md`. Instale com `--ignore-scripts`.

## Conferir

`npm run lint`, `npm test`, `npm run build`, `npm run test:estudio -- fotos` e `npm run test:space -- fotos` (telas em `artifacts/`). Aplicativo: `npm run build && node desktop/montar.mjs && node desktop/teste.mjs` (no Linux, com `xvfb-run`).

## Mapa

- `shared/studio.ts`: tipos e nomes de arquivo. `server/workspace.ts`: pastas. `server/library.ts`: arquivos, versões, gastos. `server/studio.ts`: rotas. `server/mcp.ts`: ferramentas `studio_*`.
- Provedores: ids em `shared/modelCatalog.ts`; `server/providers.ts` (preço, envio, consulta), `server/magnific.ts`, `server/vidlab.ts`, `server/accounts.ts` (saldos), `server/assistants.ts` (Claude e GPT só pelo programa oficial instalado: nunca ler token nem mexer no login; `server/terminal.ts` abre o instalador e o login oficiais numa janela visível, só com comandos fixos; ligar o MCP neles usa `mcp add`/`mcp remove`, com a configuração de `server/mcpConfig.ts`). Créditos de provedores diferentes nunca se somam.
- `src/features/studio/`: interface. `Studio.tsx` (barra, abas, ações), `tabs.ts` (endereços e estado das abas), `context.ts` (o que as telas compartilham), `Pages.tsx` (telas), `Files.tsx` (cartões, filtros, seleção), `Composer.tsx` (criar: painel à esquerda; no celular, embaixo). Botão direito: `menu` do `context.ts`, com os mesmos itens do "…". Vídeo e áudio de referência: campos `videos` e `audios` (endereço, nunca bytes), limites em `capabilities.videoReferences` e `audioReferences` (`capabilities.audio` é outra coisa: o modelo gera som); o servidor só lê o arquivo no envio. Space: renomear, duplicar, mover e Lixeira em `server/library.ts`; o principal tem o id do projeto, então esvazia em vez de sumir. Duração, proporção, qualidade e takes: `src/components/Options.tsx`. O projeto pessoal (`PERSONAL_PROJECT`) é criado pelo servidor e nunca vai para a Lixeira. Space e Motion (`src/App.tsx`) abrem em iframe e salvam antes de a aba fechar.
- Space: `shared/pages.ts` (páginas e grupos: bloco sem `page` aparece na primeira, então Space antigo abre igual), `src/features/canvas/arrange.ts` (organizar e alinhar, só contas), `SelectionBar.tsx`, `PagesPanel.tsx`, `RunDialog.tsx` (preço antes de gerar vários), `AddPanel.tsx` (menu de adicionar), `shared/prompt.ts` (texto ligado entra no prompt; lista vira uma geração por linha; `form` do bloco de texto). Teste de tela próprio: `scripts/space-smoke.ts`.
- `desktop/`: o aplicativo (Electron), com dependências próprias. `main.mjs` (janela, servidor, atualização), `pastas.mjs` (Google Drive), `atualizacao.mjs` (avisa e pergunta), `baixando.*` (janela do download), `installer.nsh` (a atualização instala com janela, sem clique), `bem-vindo.*` (escolha da pasta), `montar.mjs` (junta o programa), `teste.mjs` (abre o app de verdade). Versão nova em `main` faz `.github/workflows/instalador.yml` instalar, testar e publicar em Releases. Dependência do servidor mudou na raiz? Mude igual em `desktop/package.json`.
- Duas marcas no mesmo programa (`src/lib/theme.ts`): **Estúdio IA** (padrão, só o nome, `#D1FE17`) e **StareLore Studio** (logo e olho, `#FF1F5A`). O usuário troca a marca e a cor: nunca escreva a cor fixa, use `--accent` (fundo), `--on-accent` (texto em cima) e `--accent-text` (cor como texto). Confira telas novas nas duas.
- Visual: fundo `#0A0A0B`, uma única ação em destaque por área, cor chapada e raio de 10px. Títulos em Archivo condensada, caixa alta (`.brand-title`). Logo e olho em `src/components/Brand.tsx`; `Eye` é o indicador de espera (anel no Estúdio IA). Referência: starelore.vercel.app.
