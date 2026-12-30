/* global boasVindas */
const pega = id => document.getElementById(id), nomes = { atual: 'Pasta em uso', usada: 'Pasta que você já usa', drive: 'Google Drive', local: 'Neste computador', outra: 'Pasta escolhida' };
const parametros = new URLSearchParams(location.search); let lista = [], marcada = '';
pega('aviso').textContent = parametros.get('aviso') ?? ''; pega('voltar').hidden = !parametros.has('voltar');
function mostrar() {
  pega('lista').replaceChildren(...lista.map(({ tipo, pasta }) => {
    const botao = document.createElement('button'), bola = document.createElement('i'), texto = document.createElement('span'), nome = document.createElement('strong'), onde = document.createElement('small');
    botao.className = 'op'; botao.setAttribute('role', 'radio'); botao.setAttribute('aria-checked', String(pasta === marcada)); nome.textContent = nomes[tipo]; onde.textContent = onde.title = pasta;
    texto.append(nome, onde); botao.append(bola, texto); botao.onclick = () => { marcada = pasta; mostrar(); }; return botao;
  }));
  pega('usar').disabled = !marcada;
}
const junta = (tipo, pasta) => { lista = [{ tipo, pasta }, ...lista.filter(item => item.pasta !== pasta)]; marcada = pasta; mostrar(); };
pega('escolher').onclick = async () => { const pasta = await boasVindas.escolher(); if (pasta) junta('outra', pasta); };
pega('voltar').onclick = () => boasVindas.voltar();
pega('usar').onclick = async () => { pega('usar').disabled = true; pega('usar').textContent = 'Abrindo…'; pega('erro').textContent = ''; const erro = await boasVindas.usar(marcada); if (erro) { pega('erro').textContent = erro; pega('usar').disabled = false; pega('usar').textContent = 'Usar esta pasta'; } };
boasVindas.pastas().then(resposta => { lista = resposta.lista; marcada = lista[0]?.pasta ?? ''; if (resposta.atual) junta('atual', resposta.atual); else mostrar(); });
