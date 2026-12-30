const { contextBridge, ipcRenderer } = require('electron');
const pedir = (nome, ...dados) => ipcRenderer.invoke(nome, ...dados);
if (location.protocol === 'file:') contextBridge.exposeInMainWorld('boasVindas', { pastas: () => pedir('pastas'), escolher: () => pedir('escolher'), usar: pasta => pedir('usar', pasta), voltar: () => pedir('voltar') });
else contextBridge.exposeInMainWorld('estudioApp', { trocarPasta: () => pedir('trocar-pasta'), procurarAtualizacao: () => pedir('procurar-atualizacao') });
