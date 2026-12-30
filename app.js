// App do gerente. Tudo é guardado no celular primeiro; o envio acontece quando há internet.
'use strict';
const VERSAO = '1.2.1', DIAS_ATRAS = 7;
const SITUACOES = ['Trabalhou', 'Folga', 'Falta', 'Atestado'], ALMOCOS = [[0, 'Sem almoço'], [60, '1 hora'], [120, '2 horas']];
const $ = id => document.getElementById(id), esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Guardado no celular ---------- */
const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(GUARDA + '_' + k)) || padrao; } catch (e) { return padrao; } };
const guardar = (k, v) => localStorage.setItem(GUARDA + '_' + k, JSON.stringify(v));
// Quem o RH libera é este celular: o segredo nasce aqui e nunca aparece na tela.
let aparelho = ler('aparelho', '');
if (!aparelho) { aparelho = crypto.randomUUID().replace(/-/g, ''); guardar('aparelho', aparelho); }
const modelo = () => (/Android[^;)]*;\s*([^;)]+)/.exec(navigator.userAgent) || [0, navigator.platform || ''])[1] + '';
let codigo = ler('codigo', ''), base = ler('base', null);
// feitos: { 'funcId|data': { envio, situacao, entrada, almoco, saida, obs, feitoEm, estado, motivo } }. Estado: Pronto (só aqui) > Fila (mandou enviar) > Enviado > No RH > Aceito ou Recusado
let feitos = ler('feitos', {});
const gravarFeitos = () => guardar('feitos', feitos);

/* ---------- Datas e horas ---------- */
const texto = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const somar = (s, n) => { const p = s.split('-').map(Number); return texto(new Date(p[0], p[1] - 1, p[2] + n, 12)); };
const hoje = () => texto(new Date()), br = s => s.slice(8) + '/' + s.slice(5, 7);
const nomeDoDia = s => { const p = s.split('-').map(Number), n = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][new Date(p[0], p[1] - 1, p[2], 12).getDay()]; return n + ', ' + br(s) + (s === hoje() ? ' (hoje)' : ''); };
const minutos = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)), emHora = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

/* ---------- Conversa com a planilha ---------- */
async function pedir(acao, dados) {
  let r;
  try { r = await (await fetch(SERVIDOR, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ acao, codigo, aparelho, modelo: modelo() }, dados)), signal: AbortSignal.timeout(60000) })).json(); }
  catch (e) { throw Object.assign(new Error('Sem internet.'), { rede: true }); }
  if (!r.ok) throw Object.assign(new Error(r.erro), { codigo: r.codigo, numero: r.numero });
  return r.dados;
}
const naFila = () => Object.keys(feitos).filter(k => feitos[k].estado === 'Fila'), prontos = () => Object.keys(feitos).filter(k => feitos[k].estado === 'Pronto');
/** A planilha manda na situação, menos no que ainda não saiu do celular. */
function juntar(envios) {
  envios.forEach(e => { const k = e.funcId + '|' + e.data, meu = feitos[k]; if (!meu || !['Pronto', 'Fila'].includes(meu.estado) || meu.envio === e.envio) feitos[k] = Object.assign({}, e, { almoco: Number(e.almoco) || 0 }); });
  const de = somar(hoje(), -DIAS_ATRAS); // o que já foi para o RH some do celular; Object.keys(feitos).forEach(k => { if (k.split('|')[1] < de && !['Pronto', 'Fila'].includes(feitos[k].estado)) delete feitos[k]; });
  gravarFeitos();
}
/** Tira do celular a lista de nomes. Fica só o que ainda não foi enviado, para seguir quando o acesso voltar. */
function apagarNomes() {
  base = null; guardar('base', null); aberta = null; ['lista', 'nome'].forEach(i => { $(i).textContent = ''; }); if ($('janela').open) $('janela').close();
  Object.keys(feitos).forEach(k => { if (!['Pronto', 'Fila'].includes(feitos[k].estado)) delete feitos[k]; }); gravarFeitos();
}
function codigoTrocado() {
  apagarNomes(); codigo = ''; guardar('codigo', ''); $('codigo').value = ''; mostrar('entrar');
  const n = Object.keys(feitos).length;
  alert('Sua senha não vale mais. Peça outra ao RH.' + (n ? ' Os ' + n + ' lançamento(s) que faltam enviar continuam guardados.' : ''));
}
/** Senha certa em celular que o RH ainda não liberou, ou que bloqueou. */
function esperar(e) {
  if (!codigo) return;
  if (base) apagarNomes(); guardar('codigo', codigo);
  $('esperaTitulo').textContent = e.codigo === 'BLOQUEADO' ? 'Celular bloqueado pelo RH' : 'Aguardando o RH liberar este celular';
  $('numero').textContent = e.numero || ''; $('esperaAviso').textContent = ''; mostrar('espera');
}
const doAparelho = e => ['APARELHO', 'BLOQUEADO'].includes(e.codigo);
let andando = false, aviso = '';
async function sincronizar() {
  if (!codigo || andando) return; andando = true;
  try {
    const fila = naFila().map(k => Object.assign({ funcId: k.split('|')[0], data: k.split('|')[1] }, feitos[k], { estado: undefined, motivo: undefined }));
    for (let i = 0; i < fila.length; i += 200) {
      const r = await pedir('enviar', { itens: fila.slice(i, i + 200) });
      juntar(r.envios);
      r.recusados.forEach(x => { const k = Object.keys(feitos).find(q => feitos[q].envio === x.envio); if (k) Object.assign(feitos[k], { estado: 'Recusado', motivo: x.motivo }); }); gravarFeitos();
    }
    const b = await pedir('entrar', {}); if (!codigo) return;
    juntar(b.envios); delete b.envios; base = b; guardar('base', base); aviso = '';
  } catch (e) {
    aviso = e.rede ? 'Sem internet: fica guardado no celular' : e.message;
    if (e.codigo === 'CODIGO') codigoTrocado(); else if (doAparelho(e)) esperar(e); else if (!$('espera').hidden) $('esperaAviso').textContent = e.message;
  } finally { andando = false; }
  if (base && !$('espera').hidden) { dia = hoje(); mostrar('dia'); }
  if (!$('dia').hidden) desenhar();
}

/* ---------- Lista do dia ---------- */
let dia = hoje(), aberta = null;
function mostrar(tela) { ['entrar', 'espera', 'dia', 'pessoa'].forEach(t => { $(t).hidden = t !== tela; }); window.scrollTo(0, 0); }
const doDia = () => base.pessoas.filter(p => p.dias[dia]).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
const resumo = f => (f.situacao === 'Trabalhou' && f.entrada ? f.entrada + ' às ' + f.saida + ', ' + (f.almoco ? 'almoço ' + f.almoco / 60 + ' h' : 'sem almoço') : f.situacao);
const SELOS = { Pronto: ['pronto', 'Falta enviar'], Fila: ['pronto', 'Esperando internet'], Enviado: ['ok', 'Enviado'], 'No RH': ['ok', 'Enviado'], Aceito: ['ok', 'Aceito'], Recusado: ['ruim', 'Recusado'] };
/** Lançamento que está no celular há mais de um dia sem ir para o RH. */
function avisarParados() {
  const L = prontos().concat(naFila()).map(k => feitos[k]).filter(f => Date.now() - (f.feitoEm || 0) > 86400000), falta = L.some(f => f.estado === 'Pronto');
  $('parados').hidden = !L.length;
  $('parados').textContent = L.length + ' lançamento(s) parado(s) neste celular há mais de um dia. ' + (falta ? 'Toque em Enviar para o RH.' : 'Abra o app onde tiver internet para eles saírem.');
}
function desenhar() {
  avisarParados();
  const P = doDia(), busca = $('busca').value.trim().toLowerCase(), n = prontos().length, fila = naFila().length, feitosHoje = P.filter(p => feitos[p.id + '|' + dia]).length;
  $('fazenda').textContent = base.fazenda.nome; $('ligacao').textContent = aviso || base.gerente;
  $('dataNome').textContent = nomeDoDia(dia); $('data').value = dia; $('data').min = somar(hoje(), -DIAS_ATRAS); $('data').max = hoje();
  $('antes').disabled = dia <= somar(hoje(), -DIAS_ATRAS); $('depois').disabled = dia >= hoje();
  $('contagem').textContent = 'Lançados: ' + feitosHoje + ' de ' + P.length;
  $('lista').innerHTML = P.filter(p => p.nome.toLowerCase().includes(busca)).map(p => {
    const f = feitos[p.id + '|' + dia], s = f ? SELOS[f.estado] : ['', 'Lançar'];
    return '<button type="button" class="linha" data-id="' + esc(p.id) + '"><span><b>' + esc(p.nome) + '</b><small>' + esc(f ? resumo(f) : p.funcao) + '</small></span><span class="selo ' + s[0] + '">' + s[1] + '</span></button>';
  }).join('') || '<p class="suave">Ninguém para mostrar neste dia.</p>';
  $('enviar').textContent = n ? 'Enviar para o RH (' + n + ')' : fila ? 'Tentar enviar agora (' + fila + ')' : 'Enviar para o RH'; $('enviar').hidden = !n && !fila;
}
function irPara(d) { if (d < somar(hoje(), -DIAS_ATRAS) || d > hoje()) return; dia = d; $('busca').value = ''; desenhar(); }

/* ---------- Apontamento ---------- */
let E = null; // o que está na tela
const botoes = (el, lista, valor, atributo) => { el.innerHTML = lista.map(([v, t]) => '<button type="button" data-' + atributo + '="' + v + '" aria-pressed="' + (v === valor) + '">' + t + '</button>').join(''); };
function desenharPessoa() {
  const [livre] = aberta.dias[dia];
  botoes($('situacoes'), SITUACOES.filter(s => !livre || s !== 'Atestado').map(s => [s, s]), E.situacao, 'situacao'); botoes($('almocos'), ALMOCOS, E.almoco, 'almoco');
  $('horas').hidden = !!livre || E.situacao !== 'Trabalhou';
}
function abrir(id) {
  aberta = base.pessoas.find(p => p.id === id); const f = feitos[id + '|' + dia], [, folga, entrada, saida, almoco] = aberta.dias[dia];
  if (f && f.estado === 'Aceito') return alert('O RH já aceitou este dia. Para mudar, fale com o RH.');
  E = f ? { situacao: f.situacao, almoco: f.almoco } : { situacao: folga ? 'Folga' : 'Trabalhou', almoco: almoco };
  $('nome').textContent = aberta.nome; $('qualDia').textContent = nomeDoDia(dia); $('erro').textContent = '';
  $('recado').hidden = !(f && f.estado === 'Recusado'); $('recado').textContent = f && f.motivo ? 'O RH recusou: ' + f.motivo : '';
  $('entrada').value = f && f.situacao === 'Trabalhou' ? f.entrada : entrada; $('saida').value = f && f.situacao === 'Trabalhou' ? f.saida : saida; $('obs').value = f ? f.obs || '' : '';
  desenharPessoa(); mostrar('pessoa');
}
/** O almoço começa na hora da escala. Precisa caber entre a entrada e a saída (a saída pode ser no dia seguinte). */
function erroNasHoras(entrada, saida, almoco, inicio) {
  if (!entrada || !saida) return 'Informe a entrada e a saída.';
  const e = minutos(entrada), s = minutos(saida) - e, i = minutos(inicio) - e, volta = m => (m + 1440) % 1440;
  if (!s) return 'A entrada e a saída estão iguais.';
  if (almoco && (!volta(i) || volta(i) + almoco >= volta(s))) return 'O almoço das ' + inicio + ' às ' + emHora(minutos(inicio) + almoco) + ' não cabe nesse horário. Confira ou marque "Sem almoço".';
  return '';
}
function salvar() {
  const [livre, , , , , inicio] = aberta.dias[dia], horas = E.situacao === 'Trabalhou' && !livre, erro = horas ? erroNasHoras($('entrada').value, $('saida').value, E.almoco, inicio) : '';
  $('erro').textContent = erro; if (erro) return;
  feitos[aberta.id + '|' + dia] = { envio: crypto.randomUUID(), situacao: E.situacao, entrada: horas ? $('entrada').value : '', saida: horas ? $('saida').value : '', almoco: horas ? E.almoco : 0, obs: $('obs').value.trim(), feitoEm: Date.now(), estado: 'Pronto' };
  gravarFeitos();
  const P = doDia(), i = P.findIndex(p => p.id === aberta.id), proximo = P.slice(i + 1).concat(P.slice(0, i)).find(p => !feitos[p.id + '|' + dia]);
  if (proximo) abrir(proximo.id); else { mostrar('dia'); desenhar(); }
}

/* ---------- Envio ---------- */
function janela(html) { $('janelaCorpo').innerHTML = html; if (!$('janela').open) $('janela').showModal(); }
function conferirEnvio() {
  const ks = prontos(); if (!ks.length) return sincronizar();
  const dias = {}; ks.forEach(k => { const d = k.split('|')[1]; (dias[d] = dias[d] || []).push(feitos[k].situacao); });
  janela('<h1>Enviar para o RH?</h1>' + Object.keys(dias).sort().map(d => '<p><b>' + nomeDoDia(d) + '</b><br>' + SITUACOES.map(s => [s, dias[d].filter(x => x === s).length]).filter(x => x[1]).map(x => x[0] + ': ' + x[1]).join(' · ') + '</p>').join('') +
    '<div class="dupla"><button type="button" data-fechar>Voltar</button><button type="button" class="grande" data-mandar>Enviar</button></div>');
}
async function mandar() {
  prontos().forEach(k => { feitos[k].estado = 'Fila'; }); gravarFeitos(); $('janela').close(); desenhar();
  while (andando) await new Promise(r => setTimeout(r, 200));
  await sincronizar();
}
function sair() {
  const n = prontos().length + naFila().length;
  if (n) return alert('Não dá para sair agora: ' + n + ' lançamento(s) ainda não foram para o RH. Envie primeiro, com internet.');
  if (!confirm('Sair do app? Para entrar de novo, precisa da senha.')) return;
  codigo = ''; base = null; feitos = {}; ['codigo', 'base', 'feitos'].forEach(k => localStorage.removeItem(GUARDA + '_' + k)); $('codigo').value = ''; mostrar('entrar');
}

/* ---------- Botões ---------- */
$('formEntrar').onsubmit = async ev => {
  ev.preventDefault(); const b = $('formEntrar').querySelector('button'); codigo = $('codigo').value.trim(); b.disabled = true; b.textContent = 'Entrando...';
  try { const r = await pedir('entrar', {}); juntar(r.envios); delete r.envios; base = r; guardar('base', base); guardar('codigo', codigo); dia = hoje(); mostrar('dia'); desenhar(); }
  catch (e) { if (doAparelho(e)) esperar(e); else { codigo = ''; alert(e.message); } } finally { b.disabled = false; b.textContent = 'Entrar'; }
};
$('lista').onclick = ev => { const b = ev.target.closest('[data-id]'); if (b) abrir(b.dataset.id); };
$('antes').onclick = () => irPara(somar(dia, -1)); $('depois').onclick = () => irPara(somar(dia, 1));
$('data').onchange = () => irPara($('data').value || hoje()); $('data').onclick = () => { try { $('data').showPicker(); } catch (e) { /* navegador antigo abre sozinho */ } };
$('busca').oninput = desenhar; $('menu').onclick = sair; $('enviar').onclick = conferirEnvio;
$('verificar').onclick = async () => { $('esperaAviso').textContent = 'Verificando...'; await sincronizar(); if (!$('espera').hidden && $('esperaAviso').textContent === '') $('esperaAviso').textContent = 'Ainda não foi liberado.'; };
$('outraSenha').onclick = () => { codigo = ''; guardar('codigo', ''); $('codigo').value = ''; mostrar('entrar'); };
$('voltar').onclick = () => { mostrar('dia'); desenhar(); };
$('situacoes').onclick = ev => { const b = ev.target.closest('[data-situacao]'); if (b) { E.situacao = b.dataset.situacao; $('erro').textContent = ''; desenharPessoa(); } };
$('almocos').onclick = ev => { const b = ev.target.closest('[data-almoco]'); if (b) { E.almoco = Number(b.dataset.almoco); $('erro').textContent = ''; desenharPessoa(); } };
$('formPessoa').onsubmit = ev => { ev.preventDefault(); salvar(); };
$('janela').onclick = ev => { if (ev.target.closest('[data-fechar]')) $('janela').close(); if (ev.target.closest('[data-mandar]')) mandar(); };

/* ---------- Instalar no celular ---------- */
let convite = null; // o Android avisa quando o app pode ser instalado
const instalado = () => matchMedia('(display-mode: standalone)').matches;
const botoesInstalar = () => document.querySelectorAll('[data-instalar]').forEach(b => { b.hidden = instalado(); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; });
window.addEventListener('appinstalled', () => { convite = null; document.querySelectorAll('[data-instalar]').forEach(b => { b.hidden = true; }); });
document.addEventListener('click', ev => {
  if (!ev.target.closest('[data-instalar]')) return;
  if (convite) { convite.prompt(); convite = null; } else alert('No menu do Chrome (três pontinhos, no alto), toque em "Instalar app" ou "Adicionar à tela inicial". Se já instalou, abra pelo ícone "Apontamento".');
});
botoesInstalar();

/* ---------- Início ---------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); // pede ao Android para não limpar o que está guardado
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* tenta de novo na próxima abertura */ });
window.addEventListener('online', sincronizar); setInterval(sincronizar, 120000); setInterval(() => { if (!$('espera').hidden && !document.hidden) sincronizar(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (dia > hoje() || dia < somar(hoje(), -DIAS_ATRAS)) dia = hoje(); sincronizar(); } });
if (codigo && base) { mostrar('dia'); desenhar(); sincronizar(); } else if (codigo) { mostrar('espera'); sincronizar(); } else mostrar('entrar');
