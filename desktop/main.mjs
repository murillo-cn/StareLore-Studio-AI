/** Estúdio IA como aplicativo: abre a janela, pergunta a pasta na primeira vez e liga o servidor local. */
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell, utilityProcess } from 'electron';
import updater from 'electron-updater';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { criarAtualizador } from './atualizacao.mjs';
import { livre, pastaFinal, sugestoes } from './pastas.mjs';

const aqui = fileURLToPath(new URL('.', import.meta.url)), programa = join(aqui, 'programa'), boasVindas = join(aqui, 'bem-vindo.html');
app.setAppUserModelId('ia.estudio.app');
// As chaves ficam aqui, neste computador, fora da pasta de trabalho.
const dados = join(app.getPath('userData'), '.onun'), arquivoPasta = join(dados, 'workspace.json'), arquivoJanela = join(app.getPath('userData'), 'janela.json');
const ler = arquivo => { try { return JSON.parse(readFileSync(arquivo, 'utf8')); } catch { return null; } };
let janela = null, servidor = null, endereco = '', saindo = false, fim = '';

const pastaAtual = () => { const { path } = ler(arquivoPasta) ?? {}; return typeof path === 'string' && path ? path : ''; };
async function desligar() {
  const processo = servidor; servidor = null; endereco = ''; if (!processo) return;
  await new Promise(pronto => { const limite = setTimeout(() => processo.kill(), 3000); processo.once('exit', () => { clearTimeout(limite); pronto(); }); processo.postMessage('fechar'); });
}
/** A porta fixa mantém abas, preferências e o endereço do MCP entre uma abertura e outra. */
async function porta() {
  for (;;) {
    if (await livre(4318)) return 4318;
    const nosso = await fetch('http://127.0.0.1:4318/api/health', { signal: AbortSignal.timeout(1500) }).then(resposta => resposta.json()).then(valor => valor.runtime === 'local', () => false);
    if (!nosso) { for (let outra = 4319; outra < 4340; outra++) if (await livre(outra)) return outra; throw new Error('Nenhuma porta livre neste computador.'); }
    const { response } = await dialog.showMessageBox(janela, { type: 'info', title: 'Estúdio IA', message: 'O Estúdio já está aberto pelo Iniciar', detail: 'Feche a janela preta do Iniciar e tente de novo.', buttons: ['Tentar de novo', 'Sair'], cancelId: 1 });
    if (response === 1) { app.quit(); return 0; }
  }
}
async function ligar() {
  const numero = await porta(); if (!numero) return false;
  fim = '';
  const processo = servidor = utilityProcess.fork(join(aqui, 'servidor.mjs'), [], { cwd: programa, stdio: 'pipe', serviceName: 'Estudio IA', env: { ...process.env, ONUN_PORT: String(numero), ONUN_DATA_DIR: dados, ONUN_STATIC_DIR: join(programa, 'dist'), ESTUDIO_DESKTOP: '1', ESTUDIO_PASTA: '' } });
  for (const saida of [processo.stdout, processo.stderr]) saida?.on('data', texto => { fim = (fim + texto).slice(-3000); });
  processo.once('exit', () => { if (servidor === processo && !saindo) { servidor = null; void falhou('O Estúdio parou de responder.'); } });
  const url = `http://127.0.0.1:${numero}`;
  for (let vez = 0; vez < 120 && servidor === processo; vez++) {
    if (await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) }).then(resposta => resposta.ok, () => false)) { endereco = url; await janela.loadURL(url); return true; }
    await new Promise(pronto => setTimeout(pronto, 150));
  }
  if (servidor === processo) { await desligar(); await falhou('O Estúdio não abriu.'); }
  return false;
}
async function falhou(mensagem) {
  const { response } = await dialog.showMessageBox(janela, { type: 'error', title: 'Estúdio IA', message: mensagem, detail: fim.trim().split('\n').slice(-6).join('\n') || 'Seus projetos não foram alterados.', buttons: ['Abrir de novo', 'Trocar pasta', 'Sair'], cancelId: 2 });
  if (response === 0) await ligar(); else if (response === 1) await perguntar(); else app.quit();
}
const perguntar = aviso => janela.loadFile(boasVindas, { query: { ...(aviso ? { aviso } : {}), ...(endereco ? { voltar: '1' } : {}) } });

// ------------------------------------------------------ o que a tela pode pedir
const daTela = evento => { const url = evento.senderFrame?.url ?? ''; return url.startsWith(pathToFileURL(boasVindas).href) || !!endereco && new URL(url).origin === endereco; };
const responder = (nome, acao) => ipcMain.handle(nome, (evento, ...dados) => { if (!daTela(evento)) throw new Error('Pedido recusado.'); return acao(...dados); });
responder('pastas', () => ({ atual: pastaAtual(), lista: sugestoes(process.platform, homedir()) }));
responder('escolher', async () => { const { filePaths: [pasta] } = await dialog.showOpenDialog(janela, { title: 'Onde guardar os projetos', properties: ['openDirectory', 'createDirectory'] }); return pasta ? pastaFinal(pasta) : null; });
responder('usar', async pasta => {
  if (typeof pasta !== 'string' || !pasta.trim()) return 'Escolha uma pasta.';
  const destino = resolve(pasta);
  try { mkdirSync(join(destino, 'Clientes'), { recursive: true }); mkdirSync(dados, { recursive: true }); writeFileSync(arquivoPasta, JSON.stringify({ path: destino }, null, 2)); }
  catch { return 'Não consegui gravar nessa pasta. Escolha outra.'; }
  await desligar(); void ligar().catch(erro => falhou(erro.message)); return '';
});
responder('voltar', () => { if (endereco) void janela.loadURL(endereco); });
responder('procurar-atualizacao', () => procurar(true));
responder('trocar-pasta', () => { void perguntar(); });

// ------------------------------------------------------------------- janela
function abrirJanela() {
  const guardada = ler(arquivoJanela) ?? {};
  janela = new BrowserWindow({
    width: guardada.width || 1440, height: guardada.height || 900, ...(Number.isInteger(guardada.x) && Number.isInteger(guardada.y) ? { x: guardada.x, y: guardada.y } : {}), minWidth: 900, minHeight: 600, backgroundColor: '#0A0A0B', show: false, title: 'Estúdio IA', icon: join(aqui, 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0A0A0B', symbolColor: '#C8C8C9', height: 47 }, trafficLightPosition: { x: 14, y: 16 },
    webPreferences: { preload: join(aqui, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (guardada.maximizada) janela.maximize();
  janela.once('ready-to-show', () => janela.show());
  janela.on('close', () => { try { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(arquivoJanela, JSON.stringify({ ...janela.getNormalBounds(), maximizada: janela.isMaximized() })); } catch { /* Só o tamanho da janela. */ } });
  const tela = janela.webContents;
  // Links de fora abrem no navegador; a janela só mostra o Estúdio.
  const fora = url => { if (/^https:\/\//.test(url)) void shell.openExternal(url); };
  tela.setWindowOpenHandler(({ url }) => { if (endereco && url.startsWith(`${endereco}/`)) return { action: 'allow', overrideBrowserWindowOptions: { titleBarStyle: 'default', titleBarOverlay: false, webPreferences: { preload: undefined } } }; fora(url); return { action: 'deny' }; });
  tela.on('will-navigate', (evento, url) => { if (endereco && new URL(url).origin === endereco) return; evento.preventDefault(); fora(url); });
  tela.on('will-prevent-unload', evento => { if (dialog.showMessageBoxSync(janela, { type: 'question', title: 'Estúdio IA', message: 'Ainda há algo sendo salvo', detail: 'Espere um instante para não perder a última mudança.', buttons: ['Esperar', 'Sair assim mesmo'], cancelId: 0 }) === 1) evento.preventDefault(); });
  tela.on('before-input-event', (evento, tecla) => {
    if (tecla.type !== 'keyDown' || !(tecla.control || tecla.meta)) return;
    const passo = { '=': .5, '+': .5, '-': -.5, 0: 0 }[tecla.key]; if (passo === undefined) return;
    evento.preventDefault(); tela.setZoomLevel(passo ? Math.max(-3, Math.min(4, tela.getZoomLevel() + passo)) : 0);
  });
}
/** Janelinha do download. `parte` vai de 0 a 1; -1 fecha. */
let baixando = null, porcento = -1;
function mostrarDownload(parte) {
  if (!janela || janela.isDestroyed()) return;
  janela.setProgressBar(parte);
  if (parte < 0) { porcento = -1; baixando?.destroy(); baixando = null; return; }
  const agora = Math.floor(Math.min(1, parte) * 100), endereco = `${pathToFileURL(join(aqui, 'baixando.html')).href}#${agora}`;
  if (agora === porcento) return;
  const primeira = porcento < 0; porcento = agora;
  if (primeira) {
    const { x, y, width, height } = janela.getBounds(), largura = 380, altura = 132;
    baixando = new BrowserWindow({ parent: janela, width: largura, height: altura, x: Math.round(x + (width - largura) / 2), y: Math.round(y + (height - altura) / 2), frame: false, resizable: false, minimizable: false, maximizable: false, skipTaskbar: true, show: false, backgroundColor: '#141415', title: 'Atualizando o Estúdio IA', webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    const esta = baixando; esta.once('ready-to-show', () => { if (!esta.isDestroyed()) esta.showInactive(); }); esta.once('closed', () => { if (baixando === esta) baixando = null; });
  }
  void baixando?.loadURL(endereco).catch(() => undefined);
}
let procurar = async () => 'A atualização automática funciona só no aplicativo instalado.';
function atualizar() {
  if (!app.isPackaged) return;
  const { autoUpdater } = updater;
  procurar = criarAtualizador({
    updater: autoUpdater, versao: app.getVersion(), progresso: mostrarDownload,
    perguntar: async opcoes => (await dialog.showMessageBox(janela, { type: 'info', title: 'Estúdio IA', cancelId: opcoes.buttons.length - 1, defaultId: 0, ...opcoes })).response,
    // Sai da tela antes de desligar o servidor: o que ainda está salvando segura a troca.
    reiniciar: async () => { try { await janela.loadURL('about:blank'); } catch { return; } saindo = true; await desligar(); autoUpdater.quitAndInstall(true, true); },
  });
  const olhar = () => void procurar().catch(() => undefined); olhar(); setInterval(olhar, 4 * 60 * 60 * 1000).unref();
}
async function iniciar() {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  const permitidas = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((tela, pedido, responda) => responda(permitidas.has(pedido) && !!endereco && tela.getURL().startsWith(endereco)));
  abrirJanela();
  const pasta = pastaAtual();
  try {
    if (!pasta) await perguntar();
    // Drive fechado: criar a pasta no lugar errado faria os projetos "sumirem".
    else if (!existsSync(pasta)) await perguntar(`Não achei a pasta ${pasta}. Se ela fica no Google Drive, abra o Drive e tente de novo.`);
    else await ligar();
  } catch (erro) { await falhou(erro.message); }
  atualizar();
}

// O Claude e o GPT abrem este executável para usar o MCP. Alguns esquecem o ELECTRON_RUN_AS_NODE, e aí o aplicativo inteiro abria sozinho.
const mcp = process.argv.slice(1).find(item => resolve(item).toLowerCase() === join(programa, 'server', 'mcp.js').toLowerCase());
if (mcp) {
  const filho = spawn(process.execPath, [mcp], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit', windowsHide: true });
  filho.on('error', () => app.exit(1)); filho.on('exit', codigo => app.exit(codigo ?? 0)); app.on('will-quit', () => filho.kill());
} else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (!janela) return; if (janela.isMinimized()) janela.restore(); janela.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', evento => { if (saindo) return; saindo = true; if (!servidor) return; evento.preventDefault(); void desligar().then(() => app.quit()); });
  void app.whenReady().then(iniciar);
}
