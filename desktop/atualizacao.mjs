/** Avisa que há versão nova e só baixa se a pessoa quiser. "Lembrar depois" volta a perguntar na próxima abertura. */
const novidades = notas => (typeof notas === 'string' ? notas : '').replace(/<[^>]+>/g, '').replace(/\s*Baixe Estudio-IA-Instalador[\s\S]*$/, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim().slice(0, 600);
export function criarAtualizador({ updater, versao, perguntar, progresso, reiniciar }) {
  let adiada = '', ocupado = false, pronta = '';
  updater.autoDownload = false; updater.autoInstallOnAppQuit = true;
  updater.on('error', () => undefined); updater.on('download-progress', ({ percent }) => progresso(percent / 100));
  const oferecerReinicio = async () => { if (await perguntar({ message: `Versão ${pronta} pronta`, detail: 'O Estúdio fecha, mostra o andamento e abre de novo sozinho, em cerca de um minuto. Seus projetos não mudam.', buttons: ['Reiniciar agora', 'Quando eu fechar'] }) === 0) await reiniciar(); };
  /** `manual`: a pessoa clicou em procurar, então vale mesmo se ela tinha adiado. Devolve o que mostrar na tela. */
  return async function procurar(manual = false) {
    if (pronta) { if (manual) await oferecerReinicio(); return `A versão ${pronta} entra quando você fechar o Estúdio.`; }
    if (ocupado) return 'Já estou cuidando disso.';
    ocupado = true;
    try {
      let achado; try { achado = await updater.checkForUpdates(); } catch { return 'Não consegui consultar o GitHub agora. Tente mais tarde.'; }
      if (!achado?.isUpdateAvailable) return `Você já está na versão mais nova, ${versao}.`;
      const { version, releaseNotes } = achado.updateInfo; if (!manual && version === adiada) return '';
      if (await perguntar({ message: `Versão ${version} disponível`, detail: [novidades(releaseNotes), `Você está na ${versao}.`].filter(Boolean).join('\n\n'), buttons: ['Atualizar agora', 'Lembrar depois'] }) !== 0) { adiada = version; return `A versão ${version} fica para depois.`; }
      progresso(0);
      try { await updater.downloadUpdate(); } catch { await perguntar({ message: 'A atualização não baixou', detail: 'Nada mudou. Confira a internet e tente de novo.', buttons: ['Ok'] }); return 'A atualização não baixou. Nada mudou.'; } finally { progresso(-1); }
      pronta = version; await oferecerReinicio(); return `A versão ${version} entra quando você fechar o Estúdio.`;
    } finally { ocupado = false; }
  };
}
