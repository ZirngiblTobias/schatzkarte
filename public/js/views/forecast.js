// Bereich "Prognose": Verlauf + Zukunft mit Szenarien, Reglern, Meilensteinen, Zielen und Freiheitszahl.

import { $, $$, html, icon, eur0, eurShort, pct, amt, monthYear, bpLabel } from '../utils.js';
import { patch } from '../api.js';
import { state, refreshAll } from '../state.js';
import { attempt } from '../ui.js';
import { forecastChart } from '../charts.js';
import {
  projectionInputs,
  project,
  blendedRate,
  monthReaching,
  requiredExtra,
  autoMilestones,
  freedomNumber,
  addMonths,
  durationLabel
} from '../finance.js';
import { openGoalForm } from '../forms.js';
import { foldCard, wireFolds } from '../fold.js';

export const title = 'Prognose';
export const fab = { icon: 'target', label: 'Ziel', onClick: () => openGoalForm() };

const HORIZONS = [5, 10, 15, 20, 30, 40];
const SCENARIOS = { low: 0.5, high: 1.5 }; // vorsichtig: halbe Rendite, optimistisch: anderthalbfache

/** Regler-Stellungen: beim ersten Öffnen aus den Einstellungen, danach bis zum Neuladen gemerkt. */
function controls() {
  const s = state.data.settings;
  const base = state.summary.savings;
  if (!state.forecast || state.forecast.baseSavings !== base) {
    state.forecast = {
      years: s.horizon_years,
      savings: base, // gesamte monatliche Sparrate in Cent
      baseSavings: base,
      dynamics: s.dynamics_bp,
      real: false,
      redirect: Boolean(s.redirect_freed)
    };
  }
  return state.forecast;
}

/** Projektions-Optionen aus den Reglern. Mehr/weniger Sparen skaliert die Sparpläne (oder fließt in einen eigenen Topf). */
function options(c, months) {
  const factor = c.baseSavings > 0 ? c.savings / c.baseSavings : 1;
  return {
    months,
    savingsFactor: factor,
    extraMonthly: c.baseSavings > 0 ? 0 : c.savings,
    dynamics: c.dynamics / 10000,
    inflation: c.real ? state.data.settings.inflation_bp / 10000 : 0,
    redirectFreed: c.redirect
  };
}

function compute(c) {
  const positions = projectionInputs(state.data);
  const months = c.years * 12;
  const opts = options(c, months);
  const mid = project(positions, opts);
  const low = project(positions, { ...opts, returnFactor: SCENARIOS.low });
  const high = project(positions, { ...opts, returnFactor: SCENARIOS.high });
  const long = project(positions, { ...opts, months: Math.max(months, 600) }); // für Meilensteine jenseits des Zeitraums
  return { positions, opts, months, mid, low, high, long };
}

function chartData(r) {
  const today = state.data.today;
  const start = addMonths(today, 0);
  const deflate = (iso) => {
    if (!r.opts.inflation) return 1;
    const months = (Date.parse(today) - Date.parse(iso)) / (30.44 * 86_400_000);
    return Math.pow(1 + r.opts.inflation, -months / 12); // Vergangenheit in heutige Kaufkraft
  };
  const history = state.data.history.map((p) => ({ t: Date.parse(`${p.date}T12:00:00`), v: p.net / deflate(p.date) }));
  const forecast = r.mid.map((p, i) => ({
    t: i === 0 ? Date.parse(`${today}T12:00:00`) : new Date(start.getFullYear(), start.getMonth() + i, 1).getTime(),
    v: p.net,
    lo: r.low[i].net,
    hi: r.high[i].net,
    paid: p.contributed
  }));
  return { history, forecast };
}

function goalStatus(goal, r) {
  const m = monthReaching(r.long, goal.target_cents);
  const status = { reachIn: m, reachDate: m !== null ? addMonths(state.data.today, m) : null, onTrack: null, extra: null };
  if (goal.target_date) {
    const [ty, tm] = goal.target_date.split('-').map(Number);
    const [y, mo] = state.data.today.split('-').map(Number);
    const monthsLeft = (ty - y) * 12 + (tm - mo);
    status.monthsLeft = monthsLeft;
    status.onTrack = m !== null && m <= monthsLeft;
    if (!status.onTrack && monthsLeft > 0) status.extra = requiredExtra(r.positions, r.opts, goal.target_cents, monthsLeft);
  }
  return status;
}

export function render(el) {
  const { data, summary } = state;
  if (!data.assets.some((a) => !a.archived)) {
    el.innerHTML = html`<div class="card empty"><div class="big">🔭</div><h2>Noch nichts zu berechnen</h2><p>Sobald du Positionen mit Wert und Sparplan angelegt hast, siehst du hier, wie sich dein Vermögen entwickeln kann.</p><a class="btn btn-primary" href="#vermoegen">Zu „Vermögen“</a></div>`;
    return;
  }
  const c = controls();
  const s = data.settings;
  const hasLoans = summary.liabilities > 0;
  const maxSavings = Math.max(300_000, Math.ceil((c.baseSavings * 3) / 50_000) * 50_000);
  const avgRate = blendedRate(projectionInputs(data));

  el.innerHTML = html`
    <div class="card">
      <div class="muted small" data-out="when"></div>
      <div class="forecast-head"><span class="big amt" data-out="value"></span><span class="pill goal" data-out="real" hidden>heutige Kaufkraft</span></div>
      <div class="forecast-range" data-out="range"></div>
      <div class="split">
        <div><div class="kpi-label">Eingezahlt</div><div class="kpi-value amt" data-out="paid"></div></div>
        <div><div class="kpi-label" data-out="gainsLabel">Erträge</div><div class="kpi-value amt" data-out="gains"></div></div>
      </div>
      <div class="chart" data-chart style="margin-top:4px"></div>
      <div class="legend">
        <span><i></i>Verlauf</span><span><i class="dashed"></i>Erwartet</span><span><i class="band"></i>Vorsichtig – optimistisch</span><span><i class="paid"></i>Eingezahlt</span>${data.goals.length ? html`<span><i class="goal"></i>Ziele</span>` : ''}
      </div>
    </div>

    ${foldCard({
      key: 'prognose.regler',
      title: 'Stell dir vor …',
      extra: html`<button type="button" class="link-btn" data-reset>Zurücksetzen</button>`,
      open: true,
      body: html`
      <div class="field-label">Zeitraum</div>
      <div class="chip-row" data-years>${HORIZONS.map((y) => html`<button type="button" class="chip" data-value="${y}" aria-pressed="${y === c.years}">${y} J.</button>`)}</div>
      <div class="field">
        <div class="slider-label"><span>Sparrate pro Monat</span><output class="amt" data-out="savings"></output></div>
        <input type="range" data-ctl="savings" min="0" max="${maxSavings}" step="2500" value="${c.savings}">
        <p class="field-help" data-out="savingsHint"></p>
      </div>
      <div class="field">
        <div class="slider-label"><span>Jährliche Erhöhung</span><output data-out="dynamics"></output></div>
        <input type="range" data-ctl="dynamics" min="0" max="1000" step="50" value="${c.dynamics}">
      </div>
      <div class="toggle-row"><div><div style="font-weight:650">In heutiger Kaufkraft</div><div class="muted small">rechnet ${bpLabel(s.inflation_bp)} Inflation pro Jahr heraus</div></div>
        <label class="toggle"><input type="checkbox" data-ctl="real" ${c.real ? 'checked' : ''}><span></span></label></div>
      ${hasLoans ? html`<div class="toggle-row"><div><div style="font-weight:650">Abbezahlte Raten weiter sparen</div><div class="muted small">Ist ein Kredit getilgt, fließt die Rate in die Anlage</div></div>
        <label class="toggle"><input type="checkbox" data-ctl="redirect" ${c.redirect ? 'checked' : ''}><span></span></label></div>` : ''}
      <button type="button" class="btn btn-small btn-block" data-save style="margin-top:8px">${icon('check')} Als Standard merken</button>
      `
    })}

    ${foldCard({
      key: 'prognose.meilensteine',
      title: 'Meilensteine',
      extra: '',
      open: true,
      body: html`
      <ul class="list" data-out="milestones"></ul>
      `
    })}

    ${foldCard({
      key: 'prognose.ziele',
      title: 'Deine Ziele',
      extra: html`<button type="button" class="link-btn" data-add-goal>${icon('plus')} Ziel</button>`,
      open: true,
      body: html`
      <div data-out="goals"></div>
      `
    })}

    ${foldCard({
      key: 'prognose.freiheit',
      title: '🕊️ Finanzielle Freiheit',
      extra: html`<span class="pill goal" data-out="freedomPill" hidden></span>`,
      body: html`<div data-out="freedom"></div>`
    })}

    ${foldCard({
      key: 'prognose.rechnung',
      title: html`${icon('info')} So wird gerechnet`,
      extra: '',
      open: false,
      body: html`
      <p class="small muted">Jede Position wächst monatlich mit ihrer erwarteten Rendite (Kategorie oder eigene Annahme), danach kommt der Sparplan dazu. Kredite wachsen mit ihrem Zins und sinken um die Rate. Das Band zeigt dieselbe Rechnung mit halber bzw. anderthalbfacher Rendite. Deine Sparpläne bringen im Schnitt ${bpLabel(Math.round(avgRate * 10000))} p. a.</p>
      <p class="small muted" style="margin-top:8px">Alles vor Steuern und Kosten, ohne Garantie – eine Orientierung, keine Anlageberatung.</p>
      `
    })}`;

  const chartEl = $('[data-chart]', el);
  const out = (name) => $(`[data-out="${name}"]`, el);

  const update = () => {
    const r = compute(c);
    const end = r.mid[r.months];
    const endDate = addMonths(data.today, r.months);
    out('when').textContent = `In ${c.years} Jahren · ${monthYear(endDate)}`;
    out('value').textContent = eur0(end.net);
    out('real').hidden = !c.real;
    out('range').textContent = `vorsichtig ${eurShort(r.low[r.months].net)} · optimistisch ${eurShort(r.high[r.months].net)}`;
    out('paid').textContent = eurShort(end.contributed);
    // Erträge = Ergebnis − Eingezahltes. Negativ, wenn Kreditzinsen die Renditen übersteigen.
    const gains = end.net - end.contributed;
    out('gainsLabel').textContent = gains < 0 ? 'Zinskosten' : 'Erträge';
    out('gains').textContent = `${gains < 0 ? '−' : '+'}${eurShort(Math.abs(gains))}`;
    out('gains').className = `kpi-value amt ${gains < 0 ? 'neg' : 'pos'}`;
    out('savings').textContent = `${eur0(c.savings)}`;
    out('dynamics').textContent = c.dynamics ? `+${bpLabel(c.dynamics)} / Jahr` : 'keine';
    const diff = c.savings - c.baseSavings;
    out('savingsHint').textContent =
      diff === 0 ? 'So viel fließt laut deinen Sparplänen jeden Monat in deine Anlagen.' : `${diff > 0 ? '+' : '−'}${eur0(Math.abs(diff))} gegenüber deinen Sparplänen (${eur0(c.baseSavings)}) – nur ein Gedankenspiel.`;

    const goalLines = data.goals.map((g) => ({ v: g.target_cents, label: `${g.icon} ${g.name}` }));
    const freedom = freedomNumber(s);
    if (freedom) goalLines.push({ v: freedom, label: '🕊️ Freiheit' });
    forecastChart(chartEl, { ...chartData(r), goals: goalLines });

    // Meilensteine
    const milestones = autoMilestones(summary.net, 4);
    out('milestones').innerHTML = String(
      milestones.length
        ? html`${milestones.map((target) => {
            const m = monthReaching(r.long, target);
            return html`<li class="row milestone"><span class="emoji-badge">🏁</span>
              <div class="row-main"><div class="row-title amt">${eur0(target)}</div><div class="row-sub">${m !== null ? `in ${durationLabel(m)}` : 'mit diesen Annahmen nicht in Sicht'}</div></div>
              <div class="row-end"><div style="font-weight:700">${m !== null ? monthYear(addMonths(data.today, m)) : '–'}</div></div></li>`;
          })}`
        : html`<li class="row"><div class="row-main">Alle Standard-Meilensteine erreicht – Respekt! 🎉</div></li>`
    );

    // Ziele
    out('goals').innerHTML = String(
      data.goals.length
        ? html`${data.goals.map((g) => {
            const st = goalStatus(g, r);
            const progress = Math.max(0, Math.min(1, summary.net / g.target_cents));
            const reached = summary.net >= g.target_cents;
            let badge = '';
            if (reached) badge = html`<span class="pill good">${icon('check')} erreicht</span>`;
            else if (st.onTrack === true) badge = html`<span class="pill good">im Plan</span>`;
            else if (st.onTrack === false) badge = html`<span class="pill bad">nicht im Plan</span>`;
            return html`<div class="goal-row" data-goal="${g.id}" role="button" tabindex="0">
              <div class="goal-top"><span class="emoji-badge" style="background:var(--goal-soft)">${g.icon}</span>
                <div class="row-main"><div class="row-title">${g.name}</div><div class="row-sub amt">${eur0(Math.min(summary.net, g.target_cents))} von ${eur0(g.target_cents)}</div></div>${badge}</div>
              <div class="bar goal"><span style="width:${(progress * 100).toFixed(1)}%"></span></div>
              <div class="goal-meta">
                <span>${reached ? 'Geschafft!' : st.reachDate ? `Voraussichtlich ${monthYear(st.reachDate)} (in ${durationLabel(st.reachIn)})` : 'Mit diesen Annahmen nicht erreichbar'}</span>
                ${g.target_date ? html`<span>Ziel: ${monthYear(new Date(`${g.target_date}T12:00:00`))}</span>` : ''}
              </div>
              ${st.extra ? html`<div class="goal-meta"><span class="neg">Dafür ca. ${amt(`+${eur0(st.extra)}`)} pro Monat zusätzlich sparen</span></div>` : ''}
              ${st.extra === null && st.onTrack === false && st.monthsLeft <= 0 ? html`<div class="goal-meta"><span class="neg">Zieldatum ist vorbei</span></div>` : ''}
            </div>`;
          })}`
        : html`<p class="muted">Ob Notgroschen, Eigenkapital fürs Haus oder die erste Million: Leg ein Ziel an und sieh, wann du es erreichst.</p>`
    );
    $$('[data-goal]', el).forEach((row) => {
      const openIt = () => openGoalForm(data.goals.find((g) => g.id === Number(row.dataset.goal)));
      row.addEventListener('click', openIt);
      row.addEventListener('keydown', (e) => e.key === 'Enter' && openIt());
    });

    // Freiheitszahl
    const fEl = out('freedom');
    if (freedom) {
      const m = monthReaching(r.long, freedom);
      const monthlyAtEnd = Math.round((end.net * (s.withdrawal_bp / 10000)) / 12);
      out('freedomPill').hidden = false;
      out('freedomPill').textContent = `${bpLabel(s.withdrawal_bp)}-Regel`;
      fEl.innerHTML = String(html`
        <p>Bei ${amt(eur0(s.expenses_cents))} Lebenskosten im Monat brauchst du etwa <strong class="amt">${eur0(freedom)}</strong>.</p>
        <div class="bar goal" style="margin:12px 0 8px"><span style="width:${Math.max(0, Math.min(100, (summary.net / freedom) * 100)).toFixed(1)}%"></span></div>
        <div class="goal-meta"><span>${pct(Math.max(0, summary.net / freedom))} geschafft</span><span>${m !== null ? `voraussichtlich ${monthYear(addMonths(data.today, m))}` : 'nicht in Sicht'}</span></div>
        <p class="small muted" style="margin-top:10px">In ${c.years} Jahren könntest du nach dieser Regel etwa <span class="amt">${eur0(monthlyAtEnd)}</span> pro Monat entnehmen${c.real ? ' (in heutiger Kaufkraft)' : ''}.</p>`);
    } else {
      out('freedomPill').hidden = true;
      fEl.innerHTML = String(html`<p class="muted">Trag unter „Sparen“ deine monatlichen Lebenskosten ein – dann zeige ich dir, ab welchem Vermögen du davon leben könntest.</p>
        <a class="btn btn-small" href="#sparen" style="margin-top:10px">Lebenskosten eintragen</a>`);
    }
  };

  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  };
  $$('[data-years] .chip', el).forEach((chip) =>
    chip.addEventListener('click', () => {
      c.years = Number(chip.dataset.value);
      $$('[data-years] .chip', el).forEach((x) => x.setAttribute('aria-pressed', x === chip));
      schedule();
    })
  );
  $('[data-ctl="savings"]', el).addEventListener('input', (e) => {
    c.savings = Number(e.target.value);
    schedule();
  });
  $('[data-ctl="dynamics"]', el).addEventListener('input', (e) => {
    c.dynamics = Number(e.target.value);
    schedule();
  });
  $('[data-ctl="real"]', el).addEventListener('change', (e) => {
    c.real = e.target.checked;
    schedule();
  });
  $('[data-ctl="redirect"]', el)?.addEventListener('change', (e) => {
    c.redirect = e.target.checked;
    schedule();
  });
  $('[data-reset]', el).addEventListener('click', () => {
    state.forecast = null;
    render(el);
  });
  $('[data-save]', el).addEventListener('click', async () => {
    const ok = await attempt(
      () => patch('/api/settings', { horizon_years: c.years, dynamics_bp: String(c.dynamics / 100).replace('.', ','), redirect_freed: c.redirect ? 1 : 0 }),
      'Als Standard gespeichert'
    );
    if (ok) {
      const keep = { ...c };
      await refreshAll();
      state.forecast = keep;
    }
  });
  $('[data-add-goal]', el).addEventListener('click', () => openGoalForm());

  wireFolds(el);
  update();
  // Diagramm bei Größenänderung (Drehen des iPhones) neu zeichnen
  const ro = new ResizeObserver(() => schedule());
  ro.observe(chartEl);
  el._cleanup = () => ro.disconnect();
}
