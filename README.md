# Estúdio IA

Produção de imagem e vídeo com IA no seu computador. Cada projeto é uma pasta; tudo que é gerado cai nela. Também abre com a marca StareLore Studio, em Configurações › Aparência.

![Modo Cinema](docs/telas/cinema.png)

**Baixar para Windows:** [instalador em Releases](https://github.com/murillo-cn/StareLore-Studio-AI/releases/latest). No Mac, ou para mexer no código: `Iniciar.command` ou `Iniciar.bat`. Passo a passo no [GUIA.md](GUIA.md).

![Galeria do projeto](docs/telas/galeria.png)

| Onde | O quê |
| --- | --- |
| `src/features/studio/` | Interface do Estúdio (abas, projetos, criação) |
| `src/features/canvas/`, `motion/` | Space e Motion |
| `server/workspace.ts`, `library.ts` | Pastas, arquivos, prompts e gastos |
| `server/jobs.ts`, `providers.ts` | Geração. Cada provedor em `higgsfield.ts`, `magnific.ts`, `vidlab.ts`, `openrouterPricing.ts` |
| `server/accounts.ts`, `assistants.ts` | Saldos; Claude e GPT pelos programas oficiais |
| `server/mcp.ts` | Ferramentas do Claude |
| `scripts/estudio.mjs` | Iniciar, atualizar, voltar versão |

Construído sobre [OnunSpace](https://github.com/onunbeai/OnunSpace) e partes do [OpenStudio](https://github.com/code-with-antonio/open-studio), ambos MIT. Créditos em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
