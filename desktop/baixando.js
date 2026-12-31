/** O aplicativo troca o endereço (#43) a cada avanço; a janela não precisa de acesso a nada. */
const mostrar = () => { const parte = Math.max(0, Math.min(100, Number(location.hash.slice(1)) || 0)); document.getElementById('barra').value = parte; document.getElementById('numero').textContent = `${parte}%`; };
addEventListener('hashchange', mostrar); mostrar();
