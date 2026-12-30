# Guia do StareLore Studio

## Instalar (uma vez)

1. Instale o [Node.js LTS](https://nodejs.org) e o [Git](https://git-scm.com).
2. Baixe o projeto numa pasta comum, **fora do Google Drive** (são milhares de arquivinhos):
   ```bash
   git clone https://github.com/murillo-cn/StareLore-Studio-AI.git StareLoreStudio
   ```
3. Abra `Iniciar.bat` (Windows) ou `Iniciar.command` (Mac). A primeira vez demora mais.
4. Em **Chaves e Claude**, cole a chave da API do Higgsfield. O saldo da API é separado do plano do site.

Depois disso é só abrir o Iniciar. Ele busca a versão nova sozinho; não precisa baixar de novo.

## Pastas

```
StareLore Studio/                      pasta de trabalho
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

- Colocou, renomeou ou apagou algo pelo Explorer? Clique em **Atualizar pastas**.
- Subpastas funcionam: `Videos/Cena 03/`.
- Trocar o local, inclusive para o Google Drive: **Pasta de trabalho**. As chaves nunca vão junto.
- Com Drive em dois PCs, espere sincronizar e não edite o mesmo projeto nos dois ao mesmo tempo.

## Criar

| Aba | Para quê |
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

## Usar com o Claude

Com o Estúdio aberto, abra o Claude Code na pasta do programa: a conexão já está no `.mcp.json`. Para outro aplicativo, copie a configuração em **Chaves e Claude**.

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
