# Guia do StareLore Studio

## Instalar (uma vez)

1. Instale o [Node.js LTS](https://nodejs.org) e o [Git](https://git-scm.com).
2. Baixe o projeto numa pasta comum, **fora do Google Drive** (são milhares de arquivinhos):
   ```bash
   git clone https://github.com/murillo-cn/StareLore-Studio-AI.git StareLoreStudio
   ```
3. Abra `Iniciar.bat` (Windows) ou `Iniciar.command` (Mac). A primeira vez demora mais.
4. Na engrenagem, em **Chaves de IA**, cole a chave da API do Higgsfield. O saldo da API é separado do plano do site.

Depois disso é só abrir o Iniciar. Ele busca a versão nova sozinho; não precisa baixar de novo.

## Pastas

```
Estudio IA/                            pasta de trabalho
├── Clientes/
│   └── Nome do cliente/
│       └── Nome do projeto/
│           ├── Imagens/
│           ├── Videos/
│           ├── Audios/          só importação por enquanto
│           ├── Referencias/
│           └── .estudio/        prompts, gastos, status e Spaces (não apague)
├── Lixeira/                     nada é apagado de vez
└── Versoes/                     backup do programa a cada atualização
```

Quem já usava a pasta `StareLore Studio` continua nela.

- Colocou, renomeou ou apagou algo pelo Explorer? Clique em **Atualizar pastas** (setas circulares, no topo).
- Subpastas funcionam: `Videos/Cena 03/`.
- Trocar o local, inclusive para o Google Drive: engrenagem › **Pasta de trabalho**. As chaves nunca vão junto.
- Com Drive em dois PCs, espere sincronizar e não edite o mesmo projeto nos dois ao mesmo tempo.

## Organizar

**Ícones do topo:** Início, Projetos, Biblioteca, Criar e Buscar (`Ctrl+K`).

**Abas:** cada ferramenta, Space ou Motion abre na própria aba, e as abas voltam quando você reabre. Para abrir um projeto em aba própria, use `Ctrl+clique` ou o botão do meio.

| Atalho | O que faz |
| --- | --- |
| `Alt+T` / `Alt+W` | Nova aba / fechar aba |
| `Alt+Shift+T` | Reabrir a última fechada |
| `Alt+1` a `Alt+9` | Ir para a aba |
| `Ctrl+A`, `Shift+clique` | Selecionar vários arquivos |
| `Delete` | Mandar a seleção para a Lixeira (com Desfazer) |

- **Projeto:** Organizado (pastas, Spaces, arquivos por mês), Histórico (por dia), Biblioteca e Gastos.
- **Mover:** arraste arquivos para uma pasta ou para outro projeto na lateral.
- **Importar:** arraste do computador para dentro do projeto.
- **Biblioteca:** marque um arquivo como personagem, estilo, produto ou local. Ele aparece em Referência em qualquer projeto.
- **Status, tags e favoritos** ficam no cartão e valem nos filtros.
- **Lixeira:** dá para restaurar. Para liberar espaço, apague pela pasta no computador.

## Criar

| Ferramenta | Para quê |
| --- | --- |
| Imagem | Keyframes, personagens, cenários |
| Vídeo | Texto ou imagem para vídeo, com movimento de câmera pronto |
| Cinema | Gênero, câmera, lente, abertura, luz e movimento |
| Space | Canvas de blocos conectados. Um projeto pode ter vários |
| Motion | Texto e gráficos animados |

- O botão **Gerar** mostra o preço antes. `Ctrl+Enter` também gera.
- **Nome da cena:** o mesmo nome vira v01, v02, v03. Ex.: `S03 Carro na chuva`.
- **Recriar** preenche prompt, modelo e referências do original. Só gasta quando você clica em Gerar.
- **Referência** aceita arquivo do PC, imagem colada ou de outro projeto.
- **Gastos** soma por cliente, projeto, cena e modelo. No Higgsfield é a estimativa da API; a cobrança oficial é a do painel deles.

## Configurações

Tudo na engrenagem, no canto direito.

- **Aparência:** Estúdio IA (padrão, só o nome) ou StareLore Studio (com logo). Cada uma guarda a sua cor.
- **Chaves de IA:** Higgsfield para imagem, vídeo e cinema. OpenRouter é opcional, para Motion com IA e outros modelos.
- **Claude:** conexão para o Claude operar o Estúdio com a sua conta.
- **Avisos, abas e atalhos** e **Pasta de trabalho**.

## Usar com o Claude

Com o Estúdio aberto, abra o Claude Code na pasta do programa: a conexão já está no `.mcp.json`. Para outro aplicativo, copie a configuração em Configurações › **Claude**.

Exemplo: "Crie o projeto Trailer no cliente Fulano, me diga o preço de 2 takes da cena S01 e espere meu ok."

## Versões

```bash
node scripts/estudio.mjs versoes
```

```bash
node scripts/estudio.mjs voltar 1.0.0
```

```bash
node scripts/estudio.mjs atual
```

Voltar de versão troca só o programa. Seus projetos ficam como estão.

## Exportar do Motion

Precisa do [FFmpeg](https://ffmpeg.org) e, uma vez:

```bash
npx playwright install chromium
```

## Se algo der errado

- **Não abre:** leia a janela preta; ela diz o motivo.
- **Gerou mas o arquivo não veio:** clique em **Atualizar pastas**. O Higgsfield guarda o resultado por pelo menos 7 dias.
- **Falhou:** o motivo aparece no cartão da galeria.
