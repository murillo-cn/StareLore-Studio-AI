# Guia do StareLore Studio

## Instalar no Windows

1. Baixe o **Estudio-IA-Instalador** em [Releases](https://github.com/murillo-cn/StareLore-Studio-AI/releases/latest) e abra. Ele ainda não tem assinatura paga: se o Windows avisar, clique em **Mais informações** e em **Executar assim mesmo**.
2. Na primeira abertura, escolha a pasta dos projetos. Se o Google Drive para computador estiver instalado, ele já aparece na lista.
3. Na engrenagem, em **Chaves de IA**, cole a chave de um provedor. A tela mostra o passo a passo.

Quando sai uma versão nova, o app pergunta: **Atualizar agora** ou **Lembrar depois**. Uma janela mostra o download e, depois de **Reiniciar agora**, outra mostra a instalação: espere, o Estúdio abre de novo sozinho. Para olhar na hora: engrenagem, **Procurar atualização**. As antigas continuam em Releases; para voltar, instale a que quiser. Para mudar de pasta: engrenagem, **Pasta**, **Trocar pasta**.

Já usava o Iniciar? Feche-o, escolha a mesma pasta no app e cole as chaves de novo. Os projetos aparecem como estavam.

## Pelo Iniciar (Mac, ou para mexer no código)

1. Instale o [Node.js LTS](https://nodejs.org) e o [Git](https://git-scm.com).
2. Baixe o projeto numa pasta comum, **fora do Google Drive** (são milhares de arquivinhos):
   ```bash
   git clone https://github.com/murillo-cn/StareLore-Studio-AI.git StareLoreStudio
   ```
3. Abra `Iniciar.bat` (Windows) ou `Iniciar.command` (Mac). A primeira vez demora mais.
4. Na engrenagem, em **Chaves de IA**, cole a chave de pelo menos um provedor: Higgsfield, Magnific, VidLab ou OpenRouter. A própria tela mostra o passo a passo de cada um, com o link da página certa. No Higgsfield, o saldo da API é separado do plano do site.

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

**Projeto pessoal:** existe sempre. O que você cria pelo Início ou pela tela Criar cai nele; troque o projeto no canto superior esquerdo.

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
| Space | Canvas de blocos conectados. Um projeto pode ter vários. Botão direito, duplo clique ou `N` adiciona um bloco onde está o ponteiro; puxar o fio de um bloco e soltar no vazio adiciona já ligado |
| Motion | Texto e gráficos animados |

### Dentro do Space

- **Páginas:** o botão embaixo, no centro, mostra a página aberta. Clique para criar, renomear (duplo clique), arrastar para ordenar, duplicar ou excluir. Cada página tem os seus blocos.
- **Selecionar vários:** arraste no fundo. `Shift+clique` soma ou tira, `Ctrl+A` pega a página inteira. Arrastar um leva todos.
- **Barra da seleção:** gerar, ligar, agrupar, organizar (grade, mosaico, fluxo, coluna, linha), alinhar, baixar, duplicar e mover para outra página. O botão direito num bloco selecionado abre as mesmas opções.
- **Grupos:** `Ctrl+G` agrupa, `Ctrl+Shift+G` desfaz. Arraste a moldura para mover tudo, dê duplo clique no nome para trocar, solte um bloco dentro para ele entrar.
- **Andar pelo canvas:** rolagem, `Espaço` + arrastar ou botão do meio. `Ctrl` + rolagem dá zoom.
- **Gerar vários** mostra o preço de cada um e o total. Só gasta depois do seu ok, quatro por vez.

- O botão **Gerar** mostra o preço antes. `Ctrl+Enter` também gera.
- **Nome da cena:** o mesmo nome vira v01, v02, v03. Ex.: `S03 Carro na chuva`.
- **Recriar** preenche prompt, modelo e referências do original. Só gasta quando você clica em Gerar.
- **Referência** aceita imagem, vídeo ou áudio: do PC, colado, arrastado para o painel ou de outro projeto. Vídeo (MP4, MOV ou WebM) e áudio (MP3, WAV, M4A, OGG, AAC ou FLAC) só em Vídeo e Cinema, e nem todo modelo aceita: se não aceitar, o painel avisa e oferece um que aceita. Alguns cobram também pelos segundos do vídeo de referência, e o preço no botão já conta isso. Cite no prompt com `@imagem1`, `@video1` ou `@audio1`. Em alguns modelos o áudio precisa de uma imagem ou de um vídeo junto.
- **No OpenRouter**, vídeo e áudio só entram por link: conecte também o Higgsfield ou o VidLab, e o arquivo sobe por lá.
- **No Space**, um bloco de texto ligado a um bloco de gerar entra no prompt dele.
- **Lista no Space:** uma ideia por linha. Ligada a um bloco de gerar, cada linha vira uma geração, com o preço total antes. **Anotação** e **Título** só organizam e nunca vão para o prompt.
- **Botão direito** em arquivos, Spaces, projetos, pastas, gerações em andamento e abas abre as opções: ver informações, recriar, mover, copiar, renomear, status, Lixeira. Com vários arquivos selecionados, vale para todos. Space aberto numa aba precisa ser fechado antes de renomear, mover ou excluir.
- **Gastos** soma por cliente, projeto, cena, provedor e modelo. Crédito de um provedor nunca é somado ao de outro. A cobrança oficial é a do painel de cada um.

## Configurações

Tudo na engrenagem, no canto direito.

- **Aparência:** Estúdio IA (padrão, só o nome) ou StareLore Studio (com logo). Cada uma guarda a sua cor.
- **Chaves de IA:** Higgsfield, Magnific, VidLab e OpenRouter. Troque ou desconecte quando quiser.
- **Claude e GPT:** login para criar motion, limites do plano e a conexão para o Claude operar o Estúdio.
- **Avisos, abas e atalhos** e **Pasta de trabalho**.

## Provedores, preço e saldo

No painel de criar, à esquerda, o botão do provedor mostra **quem vai cobrar e quanto há na conta**. Clique para comparar o preço do mesmo modelo em cada um e trocar. Se o saldo não cobre, ele fica amarelo.

| Provedor | Preço antes de gerar | Saldo |
| --- | --- | --- |
| Magnific | Exato, em créditos | Real. A chave precisa ser de plano Premium, Premium+, Pro, Business ou Enterprise |
| VidLab | Exato, em dólar | Real |
| Higgsfield | Estimativa da própria API (≈) | Você digita em Chaves de IA e o Estúdio desconta o que gerar aqui |
| OpenRouter | Tabela de preços (≈); o valor final entra em Gastos | Real se a chave tiver limite ou for de administrador; senão, digitado |

O ícone da **carteira**, no alto à direita, abre ao passar o mouse: saldo de cada provedor, qual está em uso e os limites do Claude e do GPT.

## Claude e GPT no Motion

Em **Motion › Criar com IA**, escolha quem escreve: Claude, GPT ou um modelo do OpenRouter. Claude e GPT gastam o limite do seu plano, não a chave. Para conectar, em Configurações › **Claude e GPT**, clique em **Instalar** e depois em **Entrar**: abre uma janela do terminal com o programa oficial, e o login é confirmado no navegador. O Estúdio não vê a senha nem guarda o login.

## Usar com o Claude

Com o Estúdio aberto, abra o Claude Code na pasta do programa: a conexão já está no `.mcp.json`. Para outro aplicativo, copie a configuração em Configurações › **Claude e GPT**.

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

Precisa do [FFmpeg](https://ffmpeg.org) e do Chrome ou do Edge. Sem nenhum dos dois, pelo Iniciar, rode uma vez:

```bash
npx playwright install chromium
```

## Se algo der errado

- **Não abre:** leia a janela preta; ela diz o motivo.
- **Gerou mas o arquivo não veio:** clique em **Atualizar pastas**. O Higgsfield guarda o resultado por pelo menos 7 dias.
- **Falhou:** o motivo aparece no cartão da galeria.
