// #region DADOS, CONFIGURAÇÕES E ARMAZENAMENTO
'use strict';

const $ = id => document.getElementById(id);
const scopedKey = key => `entregas:${window.ENTREGAS_ACCOUNT_ID}:${key}`;
const moeda = n => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nomes = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const periodos = ['Almoço', 'Tarde', 'Noite', 'Almoço + Noite', 'Tarde + Noite', 'Dia inteiro'];
const dadosVazios = () => nomes.map(() => ({ ativo: false, qtd: 0, periodo: 'Almoço' }));

const hoje = new Date();
const localDate = d => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const hojeStr = localDate(hoje);
const anoAtual = hoje.getFullYear();
let periodoAtivo = 'hoje';
let diaSelecionado = 0;

function load(k, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(scopedKey(k)));
        return v ?? fallback;
    } catch {
        return fallback;
    }
}

let dados = load('entregas-dados', null);
if (!dados || !Array.isArray(dados) || dados.length !== 7) {
  dados = dadosVazios();
}
const precoSalvo = Number(localStorage.getItem(scopedKey('entregas-preco')));
let preco = Number.isFinite(precoSalvo) && precoSalvo >= 0 ? precoSalvo : null;
const objetivoSalvo = localStorage.getItem(scopedKey('entregas-objetivo'));
let objetivo = objetivoSalvo !== null ? Math.max(1, Number(objetivoSalvo)) : null;
let legado = load('entregas-registros-mensais', {});
if (!legado || typeof legado !== 'object' || Array.isArray(legado)) legado = {};
let diarios = load('entregas-diarios-v2', {});
if (!diarios || typeof diarios !== 'object' || Array.isArray(diarios)) diarios = {};

const save = () => {
    localStorage.setItem(scopedKey('entregas-dados'), JSON.stringify(dados));
    localStorage.setItem(scopedKey('entregas-preco'), preco);
    localStorage.setItem(scopedKey('entregas-objetivo'), objetivo);
    localStorage.setItem(scopedKey('entregas-registros-mensais'), JSON.stringify(legado));
    localStorage.setItem(scopedKey('entregas-diarios-v2'), JSON.stringify(diarios));
};

const showToast = (title, message, type = 'info', duration = 3000) => {
    const container = $('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icons = { success: '✓', error: '✕', info: 'ℹ' };
    toast.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><div class="toast-content"><div class="toast-title">${title}</div><div class="toast-message">${message}</div></div><button class="toast-close" aria-label="Fechar notificação">×</button>`;
    container.appendChild(toast);
    const closeBtn = toast.querySelector('.toast-close');
    closeBtn.onclick = () => {
        toast.classList.add('exiting');
        setTimeout(() => toast.remove(), 200);
    };
    setTimeout(() => {
        if (!toast.isConnected) return;
        toast.classList.add('exiting');
        setTimeout(() => toast.remove(), 200);
    }, duration);
};

const parseNum = v => Math.max(0, Number(v) || 0);
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T12:00:00').getTime()) && localDate(new Date(s + 'T12:00:00')) === s;
const validMonthKey = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const sum = (arr, key) => arr.reduce((s, x) => s + Number(x[key] || 0), 0);
const entries = () => Object.entries(diarios)
    .filter(([k, v]) => validDate(k) && v && typeof v === 'object')
    .map(([date, v]) => ({ date, qtd: parseNum(v.qtd), ganho: parseNum(v.ganho), gorjeta: parseNum(v.gorjeta) }));
const entriesAteHoje = () => entries().filter(e => e.date <= hojeStr);
const totalEntry = e => e.ganho + e.gorjeta;
const monthKey = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
const monthEntries = (y, m) => entries().filter(e => e.date.startsWith(monthKey(y, m)));
const monthData = (y, m) => {
    const list = monthEntries(y, m);
    return {
        qtd: sum(list, 'qtd'),
        gorjeta: sum(list, 'gorjeta'),
        diario: list.reduce((s, e) => s + totalEntry(e), 0),
        anterior: parseNum(legado[monthKey(y, m)])
    };
};
const monthTotal = (y, m) => {
    const d = monthData(y, m);
    return d.diario + d.anterior;
};

function bar(id, v, max) {
    const el = $(id);
    if (!el) return;
    const percentage = max > 0 ? (v / max) * 100 : 0;
    el.style.width = Math.min(100, Math.max(0, percentage)) + '%';
}
// #endregion

// #region FILTROS DA VISÃO GERAL
function getWeekStart(date) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    const weekday = start.getDay() || 7;
    start.setDate(start.getDate() - weekday + 1);
    return start;
}

function getWeekEntries() {
    const start = localDate(getWeekStart(hoje));
    return entriesAteHoje().filter(e => e.date >= start);
}

function getMonthEarnedUntilToday() {
    const key = monthKey(hoje.getFullYear(), hoje.getMonth());
    const daily = entriesAteHoje()
        .filter(e => e.date.startsWith(key))
        .reduce((total, e) => total + totalEntry(e), 0);
    return daily + parseNum(legado[key]);
}

function getAllTimeSummary() {
    const savedEntries = entriesAteHoje();
    const currentKey = monthKey(hoje.getFullYear(), hoje.getMonth());
    const legacyEntries = Object.entries(legado)
        .filter(([key]) => validMonthKey(key) && key <= currentKey);

    const trackedMonths = new Set(savedEntries.map(e => e.date.slice(0, 7)));
    legacyEntries.forEach(([key, value]) => {
        if (parseNum(value) > 0) trackedMonths.add(key);
    });

    const sortedMonths = [...trackedMonths].sort();
    const firstMonth = sortedMonths[0] || currentKey;
    const [firstYear, firstMonthNumber] = firstMonth.split('-').map(Number);
    const monthsTracked = Math.max(1, (hoje.getFullYear() - firstYear) * 12 + (hoje.getMonth() + 1 - firstMonthNumber) + 1);

    const dailyTotal = savedEntries.reduce((total, e) => total + totalEntry(e), 0);
    const legacyTotal = legacyEntries.reduce((total, [, value]) => total + parseNum(value), 0);

    return {
        ganho: dailyTotal + legacyTotal,
        meta: objetivo !== null ? objetivo * monthsTracked : 0,
        primeiroMes: firstMonth,
        mesesContabilizados: monthsTracked
    };
}

function renderFiltroAtivo() {
    document.querySelectorAll('.period-btn').forEach(button => {
        const active = button.dataset.period === periodoAtivo;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    });
}

function setPeriodoVisaoGeral(periodo) {
    const permitidos = ['hoje', 'semana', 'mes', 'acumulado'];
    if (!permitidos.includes(periodo)) return;
    periodoAtivo = periodo;
    renderFiltroAtivo();
    renderVisaoGeral();
}
// #endregion

// #region PLANEJAMENTO SEMANAL
function renderPlan() {
    const abreviados = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
    const diasHtml = dados.map((d, i) => `
        <button type="button" class="planning-day ${d.ativo ? 'is-active' : ''} ${i === diaSelecionado ? 'is-selected' : ''}"
            data-select-day="${i}" aria-pressed="${i === diaSelecionado ? 'true' : 'false'}">
            <span>${abreviados[i]}</span>
            <small>${d.ativo ? 'Ativo' : 'Folga'}</small>
        </button>`).join('');
    const dia = dados[diaSelecionado];
    const detalheHtml = `
        <div class="planning-day-editor">
            <div class="planning-day-title">
                <div><span class="planning-eyebrow">CONFIGURAÇÃO DO DIA</span><h3>${nomes[diaSelecionado]}</h3></div>
                <label class="planning-toggle"><input type="checkbox" data-i="${diaSelecionado}" data-c="ativo" ${dia.ativo ? 'checked' : ''}><span>Trabalhar neste dia</span></label>
            </div>
            <div class="planning-day-fields">
                <div class="field"><label for="periodoDia">Período de trabalho</label><select id="periodoDia" data-i="${diaSelecionado}" data-c="periodo" ${dia.ativo ? '' : 'disabled'}>${periodos.map(p => `<option ${p === dia.periodo ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
                <div class="field"><label for="qtdDia">Entregas previstas</label><input id="qtdDia" type="number" min="0" step="1" aria-label="Entregas planejadas" data-i="${diaSelecionado}" data-c="qtd" value="${dia.qtd}" ${dia.ativo ? '' : 'disabled'}></div>
                <div class="planning-day-estimate"><small>Ganho estimado no dia</small><strong>${moeda(dia.ativo && preco !== null ? dia.qtd * preco : 0)}</strong></div>
            </div>
            ${dia.ativo ? '' : '<p class="planning-rest-note">Este dia está marcado como folga e não entra na projeção semanal.</p>'}
        </div>`;
    $('days').innerHTML = `<div class="planning-day-picker">${diasHtml}</div>${detalheHtml}`;

    const qtd = dados.reduce((s, d) => s + (d.ativo ? parseNum(d.qtd) : 0), 0);
    const sem = preco !== null ? qtd * preco : 0;
    const mes = sem * 4;
    $('qtd').textContent = qtd;
    $('sem').textContent = moeda(sem);
    $('mes').textContent = moeda(mes);
    $('media').textContent = moeda(sem * 52 / 12);
    if (objetivo !== null) {
        bar('barraPlan', mes, objetivo);
        $('metaPlan').textContent = mes >= objetivo ? `Projeção acima da meta em ${moeda(mes - objetivo)}.` : `Projeção: faltam ${moeda(objetivo - mes)} para a meta.`;
    } else {
        bar('barraPlan', 0, 1);
        $('metaPlan').textContent = 'Configure sua meta mensal para ver a projeção.';
    }
    save();
}
// #endregion

// #region HISTÓRICO DE ENTREGAS
function renderHistorico() {
    const prefix = $('historicoMes').value;
    const list = entries().filter(e => !prefix || e.date.startsWith(prefix)).sort((a, b) => b.date.localeCompare(a.date));
    $('historicoLista').innerHTML = list.length
        ? list.map(e => `<div class="entry"><div class="detail"><b>${new Date(e.date + 'T12:00:00').toLocaleDateString('pt-BR')}</b><div class="tiny">${e.qtd} entregas · ${moeda(e.ganho)} + ${moeda(e.gorjeta)} gorjetas</div></div><span class="money">${moeda(totalEntry(e))}</span><span></span><span></span><div class="actions"><button class="outline" data-edit="${e.date}">Editar</button><button class="alt" data-delete="${e.date}">Excluir</button></div></div>`).join('')
        : '<div class="empty">Nenhum registro neste período.</div>';
}
// #endregion

// #region DESEMPENHO - RECORDS E GRÁFICOS
function renderDesempenho() {
    const all = entriesAteHoje();
    const maxGanho = all.length ? Math.max(...all.map(e => totalEntry(e))) : 0;
    const maxQtd = all.length ? Math.max(...all.map(e => e.qtd)) : 0;

    // O melhor mês deve comparar a soma mensal, não apenas o maior dia isolado.
    const mesAtualKey = monthKey(hoje.getFullYear(), hoje.getMonth());
    const mesesComDados = new Set([
        ...all.map(e => e.date.slice(0, 7)),
        ...Object.keys(legado).filter(key => validMonthKey(key) && key <= mesAtualKey)
    ]);
    const melhorMes = [...mesesComDados]
        .map(key => ({
            key,
            total: all.filter(e => e.date.startsWith(key)).reduce((total, e) => total + totalEntry(e), 0) + parseNum(legado[key])
        }))
        .sort((a, b) => b.total - a.total)[0];

    $('recordeGanhoDia').textContent = moeda(maxGanho);
    $('recordeQtdDia').textContent = String(maxQtd);
    $('recordeMelhorMes').textContent = melhorMes && melhorMes.total > 0
        ? new Date(melhorMes.key + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
        : '-';

    renderGraficoGanhos();
    renderGraficoMeses();
}

function renderGraficoGanhos() {
    const prefix = $('graficoMes').value || hojeStr.slice(0, 7);
    const list = entries().filter(e => e.date.startsWith(prefix)).sort((a, b) => a.date.localeCompare(b.date));
    if (list.length === 0) {
        $('graficoGanhos').innerHTML = '<div class="empty-chart">Nenhum registro neste mês.</div>';
        return;
    }
    const max = Math.max(...list.map(e => totalEntry(e)));
    const html = `<div class="bar-chart">${list.map((e, i) => {
        const val = totalEntry(e);
        const height = max > 0 ? (val / max * 100) : 0;
        const day = new Date(e.date + 'T12:00:00').getDate();
        return `<div class="bar-item"><div class="bar-value">${moeda(val)}</div><div class="bar-visual ${val === 0 ? 'zero' : ''} animate" style="height:${height}%;animation-delay:${i * 50}ms"></div><div class="bar-label">${day}</div></div>`;
    }).join('')}</div>`;
    $('graficoGanhos').innerHTML = html;
}

function renderGraficoMeses() {
    const ano = Number($('graficoAno').value);
    const monthTotals = meses.map((_, i) => ({ nome: meses[i], valor: monthTotal(ano, i), qtd: monthData(ano, i).qtd }));
    const max = Math.max(...monthTotals.map(m => m.valor));
    if (max === 0) {
        $('graficoMeses').innerHTML = '<div class="empty-chart">Nenhum registro neste ano.</div>';
        return;
    }
    const html = `<div class="bar-chart">${monthTotals.map(m => {
        const height = m.valor / max * 100;
        return `<div class="bar-item"><div class="bar-value">${moeda(m.valor)}</div><div class="bar-visual ${m.valor === 0 ? 'zero' : ''} animate" style="height:${height}%"></div><div class="bar-label">${m.nome.substring(0, 3)}</div></div>`;
    }).join('')}</div>`;
    $('graficoMeses').innerHTML = html;
}
// #endregion

// #region ATUALIZAÇÃO DA TELA E NAVEGAÇÃO
function renderVisaoGeral() {
    let ganho = 0;
    let meta = objetivo;
    let etiquetaGanho = 'Ganhos no mês';
    let etiquetaMeta = 'Meta mensal';
    let etiquetaPeriodo = meses[hoje.getMonth()] + ' / ' + hoje.getFullYear();
    let textoMeta = 'meta mensal';

    if (periodoAtivo === 'hoje') {
        const today = entriesAteHoje().find(e => e.date === hojeStr);
        ganho = today ? totalEntry(today) : 0;
        const diasNoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
        meta = objetivo !== null ? objetivo / diasNoMes : null;
        etiquetaGanho = 'Ganhos hoje';
        etiquetaMeta = 'Meta diária estimada';
        etiquetaPeriodo = hoje.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
        textoMeta = 'meta diária';
    } else if (periodoAtivo === 'semana') {
        const week = getWeekEntries();
        ganho = week.reduce((total, e) => total + totalEntry(e), 0);
        meta = objetivo !== null ? objetivo * 12 / 52 : null;
        etiquetaGanho = 'Ganhos na semana';
        etiquetaMeta = 'Meta semanal';
        etiquetaPeriodo = 'Semana atual';
        textoMeta = 'meta semanal';
    } else if (periodoAtivo === 'acumulado') {
        const acumulado = getAllTimeSummary();
        ganho = acumulado.ganho;
        meta = acumulado.meta;
        etiquetaGanho = 'Ganhos acumulados';
        etiquetaMeta = 'Meta acumulada';
        etiquetaPeriodo = 'Desde ' + meses[Number(acumulado.primeiroMes.slice(5, 7)) - 1] + ' / ' + acumulado.primeiroMes.slice(0, 4);
        textoMeta = 'meta acumulada';
    } else {
        ganho = getMonthEarnedUntilToday();
    }

    const falta = meta !== null ? Math.max(0, meta - ganho) : 0;
    const percentual = meta !== null && meta > 0 ? Math.round(ganho / meta * 100) : 0;

    $('mesAtualTag').textContent = etiquetaPeriodo;
    $('labelGanhosPrincipal').textContent = etiquetaGanho;
    $('labelMetaPrincipal').textContent = etiquetaMeta;
    $('realMesPrincipal').textContent = moeda(ganho);
    $('metaMesPrincipal').textContent = meta !== null ? moeda(meta) : 'R$ 0';
    $('faltaMesPrincipal').textContent = moeda(falta);
    $('textoPrincipal').textContent = meta !== null ? `${percentual}% da ${textoMeta} alcançada` : 'Configure sua meta para acompanhar o progresso';
    bar('barraPrincipal', ganho, meta !== null ? meta : 1);

    const weekEntries = getWeekEntries();
    $('qtdSemana').textContent = sum(weekEntries, 'qtd');
    $('ganhoSemana').textContent = moeda(weekEntries.reduce((total, e) => total + totalEntry(e), 0));
    $('gorjetaSemana').textContent = moeda(sum(weekEntries, 'gorjeta'));

    const today = entries().find(e => e.date === hojeStr);
    $('qtdHoje').textContent = today ? today.qtd : 0;
    $('ganhoHoje').textContent = moeda(today ? today.ganho : 0);
    $('gorjetaHoje').textContent = moeda(today ? today.gorjeta : 0);
}

function refresh() {
    renderPlan();
    renderVisaoGeral();
    renderFiltroAtivo();
    renderDesempenho();
    renderHistorico();
}

function openView(name) {
    const currentView = document.querySelector('.view:not([hidden])');
    const newView = document.getElementById('view-' + name);
    if (!newView) return;
    if (currentView && currentView !== newView) {
        currentView.classList.add('exiting');
        setTimeout(() => {
            currentView.hidden = true;
            currentView.classList.remove('exiting');
        }, 200);
    }
    setTimeout(() => {
        newView.hidden = false;
        newView.classList.add('entering');
        setTimeout(() => newView.classList.remove('entering'), 300);
    }, currentView && currentView !== newView ? 150 : 0);
    document.querySelectorAll('.nav-item').forEach(b => {
        const active = b.dataset.view === name;
        b.classList.toggle('active', active);
        if (active) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    });
    if (name === 'visao-geral') renderVisaoGeral();
    if (name === 'planejamento') renderPlan();
    if (name === 'desempenho') renderDesempenho();
    if (name === 'historico') renderHistorico();
    if (name === 'registrar') $('dataReal').focus();
    window.scrollTo(0, 0);
}
// #endregion

// #region EVENTOS E INTERAÇÕES
$('dataReal').value = hojeStr;
$('historicoMes').value = hojeStr.slice(0, 7);
$('graficoMes').value = hojeStr.slice(0, 7);
if (preco !== null) $('valor').value = preco;
if (objetivo !== null) $('objetivo').value = objetivo;
for (let a = anoAtual - 3; a <= anoAtual + 3; a++) {
    $('graficoAno').add(new Option(a, a));
    $('graficoAno').value = anoAtual;
}

document.querySelectorAll('.nav-item').forEach(b => b.onclick = () => openView(b.dataset.view));
$('periodFilter').addEventListener('click', e => {
    const button = e.target.closest('[data-period]');
    if (button) setPeriodoVisaoGeral(button.dataset.period);
});

$('days').addEventListener('click', e => {
    const button = e.target.closest('[data-select-day]');
    if (!button) return;
    diaSelecionado = Number(button.dataset.selectDay);
    renderPlan();
});

$('days').addEventListener('change', e => {
    const t = e.target;
    if (!t.dataset.c) return;
    const i = Number(t.dataset.i);
    const c = t.dataset.c;
    dados[i][c] = c === 'ativo' ? t.checked : c === 'qtd' ? Math.floor(parseNum(t.value)) : t.value;
    renderPlan();
});
$('valor').addEventListener('input', () => {
    const val = $('valor').value;
    preco = val === '' ? null : parseNum(val);
    renderPlan();
});
$('objetivo').addEventListener('input', () => {
    const val = $('objetivo').value;
    objetivo = val === '' ? null : Math.max(1, parseNum(val));
    refresh();
});
$('graficoMes').onchange = renderGraficoGanhos;
$('graficoAno').onchange = renderGraficoMeses;
// #endregion

// #region REGISTRO DE ENTREGAS E GORJETAS
$('salvarReal').onclick = () => {
    const date = $('dataReal').value;
    const qtd = Number($('qtdReal').value);
    const ganho = Number($('ganhoReal').value);
    const gorjeta = Number($('gorjetaReal').value || 0);
    if (!validDate(date) || !Number.isInteger(qtd) || qtd < 1 || !$('ganhoReal').value.trim() || ![ganho, gorjeta].every(v => Number.isFinite(v) && v >= 0)) {
        $('msgReal').textContent = 'Preencha uma data válida, a quantidade e os valores recebidos.';
        $('ganhoReal').classList.add('error');
        setTimeout(() => $('ganhoReal').classList.remove('error'), 400);
        return;
    }
    if (diarios[date] && !confirm('Já existe um registro nesta data. Deseja substituir os valores?')) return;
    diarios[date] = { qtd, ganho, gorjeta };
    save();
    showToast('Registro salvo', `${qtd} entregas, total ${moeda(ganho + gorjeta)}`, 'success');
    $('msgReal').textContent = `Registro salvo: ${qtd} entregas, total ${moeda(ganho + gorjeta)}.`;
    $('qtdReal').value = '';
    $('ganhoReal').value = '';
    $('gorjetaReal').value = '';
    refresh();
};

$('limparReal').onclick = () => {
    $('dataReal').value = hojeStr;
    $('qtdReal').value = '';
    $('ganhoReal').value = '';
    $('gorjetaReal').value = '';
    $('msgReal').textContent = '';
};
$('historicoMes').onchange = renderHistorico;

function edit(date) {
    const e = diarios[date];
    if (!e) return;
    $('dataReal').value = date;
    $('qtdReal').value = e.qtd;
    $('ganhoReal').value = e.ganho;
    $('gorjetaReal').value = e.gorjeta;
    openView('registrar');
    $('msgReal').textContent = 'Editando ' + date + ': clique em Registrar dia para substituir.';
}

document.addEventListener('click', e => {
    const btn = e.target.closest('[data-edit],[data-delete]');
    if (!btn) return;
    if (btn.dataset.edit) edit(btn.dataset.edit);
    if (btn.dataset.delete && confirm('Excluir o registro de ' + btn.dataset.delete + '?')) {
        delete diarios[btn.dataset.delete];
        save();
        refresh();
    }
});
// #endregion

// #region BACKUP E IMPORTAÇÃO
$('exportar').onclick = () => {
    const blob = new Blob([JSON.stringify({ version: 3, account: window.ENTREGAS_ACCOUNT_EXPORT, diarios, legado, dados, preco, objetivo }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'backup-entregas-' + hojeStr + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
};
$('importar').onclick = () => $('arquivoImport').click();
$('arquivoImport').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
        const obj = JSON.parse(await file.text());
        if (![2, 3].includes(obj.version) || !obj.diarios || typeof obj.diarios !== 'object' || Array.isArray(obj.diarios)) throw Error('Arquivo inválido');
        if (!confirm('Importar este backup? Os registros atuais serão substituídos.')) return;
        diarios = obj.diarios;
        legado = obj.legado || {};
        if (Array.isArray(obj.dados) && obj.dados.length === 7) dados = obj.dados;
        preco = obj.preco !== null && obj.preco !== undefined ? parseNum(obj.preco) : null;
        objetivo = obj.objetivo !== null && obj.objetivo !== undefined ? Math.max(1, parseNum(obj.objetivo)) : null;
        if (preco !== null) $('valor').value = preco;
        if (objetivo !== null) $('objetivo').value = objetivo;
        save();
        refresh();
        showToast('Backup importado', 'Seus dados foram restaurados com sucesso', 'success');
    } catch (err) {
        showToast('Erro ao importar', err.message, 'error');
    } finally {
        e.target.value = '';
    }
};

refresh();
// #endregion

// #region MENU DROPDOWN
function initMenuDropdown() {
  const menuButton = $('menuButton');
  const menuDropdown = $('menuDropdown');
  if (menuButton && menuDropdown) {
    menuButton.onclick = (e) => {
      e.stopPropagation();
      const isHidden = menuDropdown.hidden;
      menuDropdown.hidden = isHidden;
      menuButton.setAttribute('aria-expanded', String(!isHidden));
    };
    document.addEventListener('click', (e) => {
      if (!menuDropdown.contains(e.target) && e.target !== menuButton) {
        menuDropdown.hidden = true;
        menuButton.setAttribute('aria-expanded', 'false');
      }
    });
  }
}

// Inicializar o menu quando o DOM estiver pronto
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMenuDropdown);
} else {
  initMenuDropdown();
}
// #endregion
