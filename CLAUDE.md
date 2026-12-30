# StareLore Studio

App local (Vite + React + Node). Fale com o usuário em português, direto e curto.

## Regras

- **Toda função nova = versão nova.** Desenvolva, confira a tela, e feche com `npm run versao -- X.Y.Z "o que mudou"` (testa, guarda backup da anterior, atualiza CHANGELOG e faz o commit `vX.Y.Z: …`, que é como o iniciador acha as versões). Função nova sobe o número do meio; correção sobe o último.
- Só envie ao GitHub quando o usuário pedir: `git push origin main`.
- **Gerar custa dinheiro.** Estime antes e espere o ok. Testes usam o provedor falso de `scripts/studio-smoke.ts`.
- Projetos antigos precisam continuar abrindo. Mudou o formato em `.estudio/`? Leia também o anterior.
- Nada é apagado: arquivos vão para `Lixeira`.
- Chaves ficam só em `.onun/`. Nunca no repositório, na pasta de trabalho, em log ou no chat.
- Código de terceiros: confira licença e segurança antes, e registre em `THIRD_PARTY_NOTICES.md`. Instale com `--ignore-scripts`.

## Conferir

`npm run lint`, `npm test`, `npm run build`, `npm run test:estudio -- fotos` (telas em `artifacts/`).

## Mapa

- `shared/studio.ts`: tipos e nomes de arquivo. `server/workspace.ts`: pastas. `server/library.ts`: arquivos, versões, gastos. `server/studio.ts`: rotas. `server/mcp.ts`: ferramentas `studio_*`.
- `src/features/studio/`: interface. `Studio.tsx` (barra, abas, ações), `tabs.ts` (endereços e estado das abas), `context.ts` (o que as telas compartilham), `Pages.tsx` (telas), `Files.tsx` (cartões, filtros, seleção), `Composer.tsx` (criar). Space e Motion (`src/App.tsx`) abrem em iframe e salvam antes de a aba fechar.
- Visual: fundo `#0A0A0B`, destaque `#FF1F5A`, uma única ação em destaque por área, cor chapada com texto preto e raio de 10px. Títulos em Archivo condensada, caixa alta (`.brand-title`). Logo e olho em `src/components/Brand.tsx`; o olho piscando é o indicador de espera. Referência: starelore.vercel.app.
